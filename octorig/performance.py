"""Bake timed speech onto a named morph mesh without changing body animation."""
import json
from pathlib import Path
import numpy as np
from .glb import GLB, AssetError, write_glb
from .face_math import voice_frames


def add_expression_track(asset, clip, node, frames, fps):
    anim = asset.animations[clip]
    dst = {'node': node, 'path': 'weights'}
    if any(c['target'].get('path')=='weights' and c['target'].get('node')==node
           for c in anim['channels']):
        raise AssetError('Clip already has a weight track on this node')
    defaults = asset.morph_weights(node)
    mesh = asset.doc['meshes'][asset.nodes[node]['mesh']]
    names = mesh.get('extras', {}).get('targetNames', [])
    if (not isinstance(names, list) or not len(defaults) or len(names) != len(defaults)
            or not all(isinstance(s, str) and s.strip() for s in names)
            or len(set(names)) != len(names)):
        raise AssetError('Expected a unique target name for each morph')
    if not frames or not isinstance(fps, int) or not 1 <= fps <= 240:
        raise AssetError('Expected frames and an integer rate from 1 to 240')
    times = (np.array([f['frame'] for f in frames], dtype=float) - 1) / fps
    if not np.isfinite(times).all() or times[0]<0 or (np.diff(times.astype('<f4'))<=0).any():
        raise AssetError('Non-monotonic expression times')
    columns = {s:i for i,s in enumerate(names)}
    samples = np.tile(defaults, (len(frames), 1))
    seen = set()
    for row, frame in zip(samples, frames):
        for name, value in frame.get('expressions', {}).items():
            if name not in columns:
                raise AssetError('Unknown morph: '+name)
            row[columns[name]] = value
            seen.add(name)
    if not seen or not np.isfinite(samples).all():
        raise AssetError('Expected finite expression samples, not jaw rotations alone')
    if times[-1] > asset.duration(clip) + 1 / fps + 1e-6:
        raise AssetError("Speech exceeds the clip duration")
    anim['samplers'].append({'input':asset.add_floats(times,'SCALAR',True),
                             'output':asset.add_floats(samples,'SCALAR'),'interpolation':'LINEAR'})
    anim['channels'].append({'sampler':len(anim['samplers'])-1,'target':dst})


def lip_sync(args):
    asset = GLB(args.asset)
    cfg = json.loads(Path(args.profile).read_text(encoding='utf-8-sig'))
    if not isinstance(cfg, dict) or not isinstance(cfg.get('mesh'), str):
        raise AssetError('Expected a profile with a mesh node name')
    nodes = [i for i,n in enumerate(asset.nodes) if n.get('name') == cfg['mesh'] and 'mesh' in n]
    if len(nodes)!=1 or args.clip not in asset.animations:
        raise AssetError('Expected one named mesh and an existing body clip')
    cues = Path(args.cues)
    if cues.suffix.lower() != '.json':
        raise AssetError('Expected JSON mouth cues from speech')
    frames = voice_frames(cues,args.fps,cfg.get('voice'))
    add_expression_track(asset,args.clip,nodes[0],frames,args.fps)
    report = asset.validate()
    if not report['valid']:
        raise AssetError(str(report['errors']))
    output = Path(args.output)
    if output.exists() or output.is_symlink():
        raise AssetError('A new destination is required')
    write_glb(output,asset.doc,asset.binary)
    return dict(output=str(output),clip=args.clip,frames=len(frames))
