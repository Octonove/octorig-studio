# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Octonove
"""Geometry and configuration helpers for explicit facial controls.

The graph-distance weighting and soft Gaussian displacements follow the same
general techniques used in the project's earlier Blender facial-rig experiments.
The character configuration supplies the coordinates and landmarks.
"""
import heapq
import math
import numbers
import numpy as np

SPEECH_SCHEMA = "octorig.speech/1"


def _vector(value, name):
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        raise ValueError(f'{name} must contain three numbers')
    try:
        result = np.asarray(value, dtype=float)
    except (TypeError, ValueError) as exc:
        raise ValueError(f'{name} must contain three numbers') from exc
    if result.shape != (3,) or not np.isfinite(result).all():
        raise ValueError(f'{name} must contain three finite numbers')
    return result


def _number(value, name):
    if isinstance(value, bool) or not isinstance(value, numbers.Real) or not math.isfinite(value):
        raise ValueError(f'{name} must be a finite number')
    return float(value)


def _name(value, label):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f'{label} must be a non-empty string')
    return value


def _expressions(row):
    values = row.get('expressions', {})
    if not isinstance(values, dict):
        raise ValueError('Keyframe references an unknown expression')
    if any(not 0 <= _number(v, 'expression value') <= 1 for v in values.values()):
        raise ValueError('Expression values must be between 0 and 1')
    return values


def _coarticulate(frames, labels, fps, rest):
    # Anticipate the next shape slightly longer than the previous one lingers.
    left, right = int(.060 * fps), int(.085 * fps)
    times = np.arange(-left, right + 1) / fps
    weights = np.maximum(0, 1 - np.abs(times) / np.where(times < 0, .060, .085))
    weights /= weights.sum()
    hold = np.array([label == 'A' for label in labels])
    source = np.flatnonzero(hold)
    span = round(.065 * fps)

    def blend(values, idle):
        padded = np.pad(values, (left, right), constant_values=idle)
        result = np.correlate(padded, weights, mode='valid')
        # Ease into brief contacts instead of snapping to them on the closure frame.
        values = np.asarray(values)
        for offset in range(1, span):
            influence = 1 - offset / span
            for direction in (-1, 1):
                dest = source + direction * offset
                ok = (dest >= 0) & (dest < len(result))
                result[dest[ok]] += influence * (values[source[ok]] - result[dest[ok]])
        result[hold] = values[hold]
        return result

    jaw = blend([_number(f['jaw_degrees'], 'jaw_degrees') for f in frames], rest['jaw_degrees'])
    shapes = [_expressions(f) for f in frames]
    for f, angle in zip(frames, jaw):
        f.update(jaw_degrees=float(angle), expressions={})
    for key in sorted({k for pose in shapes for k in pose} | rest['expressions'].keys()):
        curve = blend([float(p.get(key, 0)) for p in shapes], rest['expressions'].get(key, 0))
        for f, amount in zip(frames, curve):
            if amount > 0:
                f['expressions'][key] = min(1., float(amount))


def voice_frames(source, fps, settings):
    """Turn a mono/stereo PCM16 take or timed mouth poses into editable keys."""
    import json
    import wave
    if not isinstance(settings, dict) or not 1 <= fps <= 240:
        raise ValueError('Expected voice settings and a frame rate from 1 to 240')
    closed = _number(settings.get('rest', 0), 'rest')
    opened = _number(settings.get('open', 12), 'open')
    rest = {'jaw_degrees': closed}
    if source.suffix.lower() == '.wav':
        with wave.open(str(source), 'rb') as wav:
            rate, count, channels = wav.getframerate(), wav.getnframes(), wav.getnchannels()
            if (wav.getsampwidth() != 2 or channels not in (1, 2) or not 8000 <= rate <= 96000
                    or not 0 < count <= rate * 120):
                raise ValueError('Use mono/stereo PCM16 WAV, 8–96 kHz, up to 120 seconds')
            samples = np.frombuffer(wav.readframes(count), dtype='<i2')
            if len(samples) != count * channels:
                raise ValueError('Truncated WAV data')
        edges = np.arange(math.ceil(count * fps / rate)) * rate / fps
        energy = np.mean(np.square(samples.reshape(-1, channels), dtype=np.float32), axis=1)
        starts = edges.astype(int)
        rms = np.sqrt(np.add.reduceat(energy, starts) / np.diff(np.append(starts, count)))
        peak = np.percentile(rms, 95)
        if peak < 1:
            peak = rms.max()
        if peak < 1:
            raise ValueError('No signal in WAV')
        envelope = np.clip((rms / peak - .08) / .92, 0, 1)
        envelope = np.convolve(np.pad(envelope, 1), [.2, .6, .2], 'valid')
        frames = [{'frame': i + 1, 'jaw_degrees': float(closed + level * (opened - closed))}
                  for i, level in enumerate(envelope)]
    elif source.suffix.lower() == '.json':
        doc = json.loads(source.read_text(encoding='utf-8-sig'))
        cues = doc.get('mouthCues') if isinstance(doc, dict) else None
        poses = settings.get('poses')
        automatic = isinstance(doc, dict) and doc.get('schema') == SPEECH_SCHEMA
        if automatic and 'poses' not in settings:
            poses = {key: {'jaw_degrees': closed + amount * (opened - closed)}
                     for key, amount in zip('XABCDEFGH', (0, 0, .23, .62, 1, .6, .32, .12, .39))}
        if not isinstance(cues, list) or not cues or not isinstance(poses, dict):
            raise ValueError('Timed mouthCues require a voice.poses mapping')
        last = 0
        frames, labels = [], []
        if automatic:
            pause = poses.get('X', {})
            if not isinstance(pause, dict):
                raise ValueError('Expected a rest pose for X')
            rest = {'jaw_degrees': _number(pause.get('jaw_degrees', closed), 'jaw_degrees'),
                    'expressions': _expressions(pause)}
        phones = settings.get('phones', {}) if automatic else {}
        if not isinstance(phones, dict):
            raise ValueError('Expected a phone to pose mapping')
        for cue in cues:
            if not isinstance(cue, dict):
                raise ValueError('Invalid mouth cue')
            start = _number(cue.get('start'), 'start')
            end = _number(cue.get('end'), 'end')
            value = _name(cue.get('value'), 'cue value')
            if phones and 'phone' in cue:
                value = _name(phones.get(_name(cue['phone'], 'phone'), value), 'phone pose')
            if not last <= start < end <= 120 or not isinstance(poses.get(value), dict):
                raise ValueError('Overlapping, out-of-range or unmapped mouth cue: ' + value)
            first, stop = round(start * fps), round(end * fps)
            if automatic and value == 'A' and first == stop and first < 120 * fps:
                stop += 1
            for i in range(len(frames), stop):
                # Keep the lips moving across tiny gaps between phones in a word.
                label = value if i >= first else 'X'
                if automatic and i < first and last and start - last < .08:
                    label = labels[-1] if labels and labels[-1] != 'A' else value
                labels.append(label)
                pose = poses[value] if i >= first else (poses.get(label, rest) if automatic else {})
                frames.append({'frame': i + 1, 'jaw_degrees': pose.get('jaw_degrees', closed),
                               'expressions': pose.get('expressions', {})})
            last = end
        if not frames:
            raise ValueError('Mouth cues shorter than one frame')
        if automatic:
            _coarticulate(frames, labels, fps, rest)
            if 'blink' in settings:
                lid = _name(settings['blink'], 'blink')
                last_blink = -2 * fps
                quiet = np.array(labels) == 'X'
                edges = np.flatnonzero(np.diff(quiet, prepend=False, append=False))
                for i, end in edges.reshape(-1, 2):
                    peak = i + round(.4 * (end - i))
                    if end - i < .28 * fps or peak - last_blink < 2 * fps:
                        continue
                    for j in range(i, end):
                        u = (j - peak) / (fps * (.08 if j < peak else .15))
                        if abs(u) < 1:
                            values = frames[j]['expressions']
                            values[lid] = float(max(values.get(lid, 0), .5 + .5 * math.cos(math.pi * u)))
                    last_blink = peak
    else:
        raise ValueError('Expected .wav or .json')
    frames.append({'frame': len(frames) + 1, **rest})
    return frames


def validate_config(config):
    """Validate all settings without touching a Blender scene."""
    if not isinstance(config, dict) or config.get('schema') != 'octorig.face/1':
        raise ValueError('Expected octorig.face/1 configuration')
    _name(config.get('mesh'), 'mesh')
    _name(config.get('armature'), 'armature')
    jaw = config.get('jaw')
    if not isinstance(jaw, dict) or jaw.get('mode') not in ('create', 'existing'):
        raise ValueError('jaw.mode must be create or existing')
    _name(jaw.get('bone'), 'jaw.bone')
    axis = _vector(jaw.get('axis'), 'jaw.axis')
    if np.linalg.norm(axis) < 1e-9:
        raise ValueError('jaw.axis must be non-zero')
    if jaw['mode'] == 'create':
        if len(jaw['bone'].encode('utf-8')) > 55:
            raise ValueError('New jaw bone name must be at most 55 UTF-8 bytes')
        _name(jaw.get('parent_bone'), 'jaw.parent_bone')
        if np.linalg.norm(_vector(jaw.get('tail'), 'jaw.tail') - _vector(jaw.get('head'), 'jaw.head')) < 1e-9:
            raise ValueError('jaw head and tail must be distinct')
        for group in ('jaw_seeds', 'face_seeds'):
            seeds = jaw.get(group)
            if not isinstance(seeds, list) or not seeds or any(isinstance(i, bool) or not isinstance(i, int) or i < 0 for i in seeds):
                raise ValueError(f'jaw.{group} must be a non-empty list of vertex indices')
        limits = jaw.get('blend', [0.35, 0.65])
        if not isinstance(limits, list) or len(limits) != 2:
            raise ValueError('jaw.blend must contain two numbers')
        lo, hi = (_number(n, 'jaw.blend') for n in limits)
        if not 0 <= lo < hi <= 1:
            raise ValueError('jaw.blend must satisfy 0 <= low < high <= 1')
    expressions = config.get('expressions', [])
    if not isinstance(expressions, list):
        raise ValueError('expressions must be a list')
    names = set()
    for expression in expressions:
        if not isinstance(expression, dict):
            raise ValueError('Each expression must be an object')
        name = _name(expression.get('name'), 'expression.name')
        if len(name.encode('utf-8')) > 55:
            raise ValueError('Expression name must be at most 55 UTF-8 bytes')
        if name == 'Basis' or name in names:
            raise ValueError('Expression names must be unique and cannot be Basis')
        names.add(name)
        if 'existing' in expression:
            if expression['existing'] is not True or set(expression) != {'name', 'existing'}:
                raise ValueError('Reused expressions require only name and existing=true')
            continue
        pushes = expression.get('pushes')
        if not isinstance(pushes, list) or not pushes:
            raise ValueError(f'Expression {name} requires at least one push')
        for push in pushes:
            if not isinstance(push, dict):
                raise ValueError('Each push must be an object')
            _vector(push.get('center'), 'push.center')
            _vector(push.get('offset'), 'push.offset')
            if _number(push.get('radius'), 'push.radius') <= 0:
                raise ValueError('push.radius must be positive')
        if not isinstance(expression.get('attenuate_jaw', True), bool):
            raise ValueError('attenuate_jaw must be true or false')
    clips = config.get('clips', [])
    if not isinstance(clips, list):
        raise ValueError('clips must be a list')
    clip_names = set()
    for clip in clips:
        if not isinstance(clip, dict):
            raise ValueError('Each clip must be an object')
        name = _name(clip.get('name'), 'clip.name')
        if len(name.encode('utf-8')) > 55:
            raise ValueError('Clip name must be at most 55 UTF-8 bytes')
        if name in clip_names:
            raise ValueError('Clip names must be unique')
        clip_names.add(name)
        frames = clip.get('frames')
        if not isinstance(frames, list) or len(frames) < 2:
            raise ValueError(f'Clip {name} requires at least two frames')
        previous = 0
        for row in frames:
            if not isinstance(row, dict):
                raise ValueError('Each keyframe must be an object')
            frame = row.get('frame')
            if isinstance(frame, bool) or not isinstance(frame, int) or frame <= previous:
                raise ValueError('Frame numbers must be positive and strictly increasing')
            previous = frame
            _number(row.get('jaw_degrees', 0), 'jaw_degrees')
            if not set(_expressions(row)) <= names:
                raise ValueError('Keyframe references an unknown expression')
    return config


def graph_distances(vertices, edges, seeds):
    """Shortest edge-path distance from supplied vertex indices; inf if disconnected."""
    points = np.asarray(vertices, dtype=float)
    if points.ndim != 2 or points.shape[1] != 3 or not len(points) or not np.isfinite(points).all():
        raise ValueError('vertices must be a non-empty finite Nx3 array')
    if not seeds or any(isinstance(i, bool) or not isinstance(i, (int, np.integer)) or not 0 <= i < len(points) for i in seeds):
        raise ValueError('seed vertex is out of range')
    neighbors = [[] for _ in points]
    for pair in edges:
        if len(pair) != 2 or any(isinstance(i, bool) or not isinstance(i, (int, np.integer)) or not 0 <= i < len(points) for i in pair):
            raise ValueError('edge vertex is out of range')
        a, b = pair
        length = float(np.linalg.norm(points[a] - points[b]))
        neighbors[a].append((b, length))
        neighbors[b].append((a, length))
    distances = np.full(len(points), np.inf)
    queue = []
    for seed in set(seeds):
        distances[seed] = 0
        heapq.heappush(queue, (0.0, seed))
    while queue:
        distance, vertex = heapq.heappop(queue)
        if distance > distances[vertex]:
            continue
        for neighbor, cost in neighbors[vertex]:
            candidate = distance + cost
            if candidate < distances[neighbor]:
                distances[neighbor] = candidate
                heapq.heappush(queue, (candidate, neighbor))
    return distances


def jaw_weights(vertices, edges, jaw_seeds, face_seeds, blend=(0.35, 0.65)):
    low, high = blend
    if not (0 <= low < high <= 1):
        raise ValueError('blend must satisfy 0 <= low < high <= 1')
    edges = list(edges)
    d_jaw = graph_distances(vertices, edges, jaw_seeds)
    d_face = graph_distances(vertices, edges, face_seeds)
    if not np.isfinite(d_jaw).all() or not np.isfinite(d_face).all():
        raise ValueError('Every connected mesh component needs both jaw and face seeds')
    total = d_jaw + d_face
    if np.any(total <= 1e-12):
        raise ValueError('Jaw and face seeds must not overlap or have zero-length paths')
    t = np.clip((d_face / total - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def expression_offsets(vertices, pushes, attenuation=None):
    """Sum Gaussian displacements around caller-supplied landmarks in local units."""
    points = np.asarray(vertices, dtype=float)
    if points.ndim != 2 or points.shape[1] != 3 or not np.isfinite(points).all():
        raise ValueError('vertices must be a finite Nx3 array')
    result = np.zeros_like(points)
    for push in pushes:
        center = _vector(push.get('center'), 'push.center')
        offset = _vector(push.get('offset'), 'push.offset')
        radius = _number(push.get('radius'), 'push.radius')
        if radius <= 0:
            raise ValueError('push.radius must be positive')
        factor = np.exp(-np.sum((points - center) ** 2, axis=1) / (2 * radius * radius))
        result += factor[:, None] * offset
    if attenuation is not None:
        weights = np.asarray(attenuation, dtype=float)
        if weights.shape != (len(points),) or not np.isfinite(weights).all() or np.any((weights < 0) | (weights > 1)):
            raise ValueError('attenuation must contain one weight between 0 and 1 per vertex')
        result *= (1 - weights[:, None])
    return result
