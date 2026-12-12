# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a reviewable body profile for a simple forward-facing FK humanoid."""
from math import atan2, cos, degrees, radians, sin, tau

ACTIONS = {"idle": 2, "wave": 2, "run": .8, "jump": 1.2, "punch": 1}


def humanoid(bones):
    """Match landmarks by forks and rest position, never by joint numbers."""
    def child(b):
        kids = list(b.children)
        if len(kids) != 1:
            raise ValueError(f"Expected one child of {b.name}. Use a mapped profile.")
        return kids[0]

    def fork(b):
        if len(b.children) != 3:
            raise ValueError(f"Expected a three-way fork at {b.name}. Use a mapped profile.")
        right, middle, left = sorted(b.children, key=lambda x: x.head_local.x)
        if not right.head_local.x < middle.head_local.x < left.head_local.x:
            raise ValueError("Ambiguous left and right limbs")
        return middle, {"L": left, "R": right}

    roots = [b for b in bones if not b.parent]
    if len(roots) != 1:
        raise ValueError("Expected one FK root. For control rigs use --profile or retarget.")
    hips = roots[0]
    while len(hips.children) == 1:
        hips = child(hips)
    chest, legs = fork(hips)
    while len(chest.children) == 1:
        chest = child(chest)
    neck, shoulders = fork(chest)
    head = child(neck)
    if not hips.head_local.z < chest.head_local.z < head.head_local.z:
        raise ValueError("Expected a Z-up armature with a vertical torso")
    result = {"hips": hips, "chest": chest, "head": head}
    for side in "LR":
        thigh = legs[side]
        shin = child(thigh)
        foot = child(shin)
        upper = child(shoulders[side])
        elbow = child(upper)
        wrist = child(elbow)
        sign = 1 if side == "L" else -1
        if not (foot.head_local.z < shin.head_local.z < thigh.head_local.z < chest.head_local.z
                and sign * (elbow.head_local.x - upper.head_local.x) > 0
                and sign * (wrist.head_local.x - elbow.head_local.x) > 0
                and foot.children and any(c.head_local.y < foot.head_local.y for c in foot.children)):
            raise ValueError("Expected an A/T pose facing -Y with forward toes in Blender")
        for role, bone in zip(("thigh", "shin", "foot", "arm", "elbow", "hand"),
                              (thigh, shin, foot, upper, elbow, wrist)):
            result[role + side] = bone
    return result


def preset_profile(bones, actions):
    from mathutils import Matrix
    rig = humanoid(bones)
    if not actions or len(set(actions)) != len(actions) or any(a not in ACTIONS for a in actions):
        raise ValueError("Choose distinct actions from " + ", ".join(ACTIONS))
    fingers = {}
    for side in "LR":
        wrist = rig["hand" + side]
        digits = sorted(wrist.children, key=lambda b: (b.head_local - wrist.head_local).length)
        if len(digits) != 5 or any(len(d.children_recursive) != 2 for d in digits):
            continue
        if (digits[0].head_local - wrist.head_local).length >= .8 * (digits[1].head_local - wrist.head_local).length:
            continue
        for n, digit in enumerate(digits):
            for i, joint in enumerate([digit, *digit.children_recursive]):
                key = f"digit{side}{n}{i}"
                fingers[key] = (1 if side == "L" else -1) * ((6, 14, 14) if n == 0 else (55, 70, 70))[i]
                rig[key] = joint
    height = rig["hips"].head_local.z
    leg = height - sum(rig["foot" + s].head_local.z for s in "LR") / 2
    drops = {}
    for side in "LR":
        for a, b in (("arm", "elbow"), ("elbow", "hand")):
            v = rig[b + side].head_local - rig[a + side].head_local
            drops[a + side] = degrees(atan2(abs(v.x), -v.z))

    def pose(action, t):
        turn = sin(tau * t)
        breath = (1 - cos(tau * t)) / 2
        lift, lean, twist, look = 0, 5 - 4 * breath, 0, 0
        # The lunge and jump use a wind-up, release, and recovery.
        def bell(a, b):
            return sin((t - a) * tau / (2 * (b - a))) ** 2 if a < t < b else 0
        wind = bell(.04, .42)
        hit = bell(.29, .60)
        air = max(0, 1 - ((t - .52) / .22) ** 2)
        bend = bell(.02, .32) + bell(.72, .98)
        raise_arm = min(1, t / .22, (1 - t) / .23)
        raise_arm = raise_arm ** 2 * (3 - 2 * raise_arm)
        if action == "run":
            lean, twist = 12, 11 * turn
        elif action == "jump":
            lean = 4 + 24 * bend - 6 * air
            lift = leg * .46 * air
        elif action == "punch":
            twist, lean = -24 * wind + 32 * hit, 3 + 8 * hit
        elif action == "wave":
            look, twist = -8 * raise_arm, -6 * raise_arm
        frame = {"chest": {"rotation": [lean, 0, twist]},
                 "head": {"rotation": [-lean * .65, look, -twist * .75]}}
        curl = {"punch": .95, "run": .64, "wave": 0}.get(action, .23)
        for key, angle in fingers.items():
            frame[key] = {"rotation": [0, angle * curl, 0]}
        offsets = []
        for side, sign in (("L", 1), ("R", -1)):
            swing, spread, flex, wave = -5, 24, -12, 0
            thigh, knee, toe = 0, 0, 0
            if action == "run":
                swing, flex, spread = 45 * sign * turn, -63 + 13 * sign * turn, 16
                thigh = -14 - 44 * sign * turn
                knee = 22 + 60 * max(0, sign * cos(tau * t))
            elif action == "jump":
                thigh, knee = -36 * bend - 25 * air, 72 * bend + 50 * air
                swing, flex = 40 * bend - 109 * air, -12 - 15 * bend
                toe = 16 * air
            elif action == "wave" and side == "L":
                spread += 65 * raise_arm
                wave = raise_arm * (71 + 23 * sin(3 * tau * t))
                flex = -12 - 9 * raise_arm
            elif action == "punch":
                reach = hit if side == "R" else 0
                swing, flex = -39 - 58 * reach + 17 * wind, -80 + 78 * reach
                spread = 18 - 12 * reach
                thigh, knee = -12 * wind, 24 * wind
            def arm_turn(part, pitch, roll):
                return (Matrix.Rotation(radians(pitch), 3, 'X') @
                        Matrix.Rotation(radians(sign * (drops[part + side] - roll)), 3, 'Y'))
            upper = arm_turn("arm", swing, spread)
            lower = upper.transposed() @ arm_turn("elbow", swing + flex, spread + wave)
            for role, angles in (("arm", list(map(degrees, upper.to_euler()))),
                                 ("elbow", list(map(degrees, lower.to_euler()))),
                                 ("hand", [0, -.26 * wave, 0]),
                                 ("thigh", [thigh, 0, 0]), ("shin", [knee, 0, 0]),
                                 ("foot", [toe - thigh - knee, 0, 0])):
                frame[role + side] = {"rotation": angles}
            # Forward kinematics of the two leg segments in the sagittal plane.
            delta = 0
            for a, b, angle in (("thigh", "shin", thigh), ("shin", "foot", thigh + knee)):
                segment = rig[b + side].head_local - rig[a + side].head_local
                delta += segment.z * (cos(radians(angle)) - 1) + segment.y * sin(radians(angle))
            offsets.append(delta)
        if action == "run":
            # Limit toe drop to the free ankle's height above the supporting foot.
            for side, offset in zip("LR", offsets):
                foot = rig["foot" + side]
                length = max((c.head_local - foot.head_local).length for c in foot.children)
                pitch = frame["foot" + side]["rotation"]
                toe = 38 * max(0, (1 if side == "L" else -1) * cos(tau * t))
                pitch[0] += min(toe, degrees(atan2(offset - min(offsets), length)))
        frame["hips"] = {"translation": [0, 0, lift - min(offsets)]}
        return frame

    profile = {"schema": "octorig.body-motion/1", "fps": 30,
               "roles": {role: bone.name for role, bone in rig.items()}, "clips": []}
    for action in actions:
        length = ACTIONS[action]
        count = round(30 * length)
        poses = [{"phase": i / count, "bones": pose(action, i / count)} for i in range(count)]
        poses.append({"phase": 1, "bones": pose(action, 0)})
        profile["clips"].append({"name": action, "duration_seconds": length, "poses": poses,
                                 "loop": action in ("idle", "run")})
    return profile
