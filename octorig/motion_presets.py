# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a reviewable body profile for a simple forward-facing FK humanoid."""
from math import acos, atan2, cos, degrees, hypot, radians, sin, tau

ACTIONS = {"idle": 2, "wave": 2, "run": .8, "jump": 1.2, "punch": 1, "approach": 7.5}


def planted_leg(upper, lower, shift, height):
    """Solve a two-link leg in the sagittal plane, using rest offsets (Y, Z)."""
    a, b = hypot(*upper), hypot(*lower)
    y = upper[0] + lower[0] + shift
    z = upper[1] + lower[1] + height
    reach = hypot(y, z)
    if min(a, b) < 1e-6 or reach < 1e-6 or not abs(a-b)-1e-5 <= reach <= a+b+1e-5:
        raise ValueError("Foot target out of reach. Use a mapped profile.")
    angle = atan2(y, -z)
    bend = acos(max(-1, min(1, (reach*reach-a*a-b*b)/(2*a*b))))
    hip = angle - atan2(b*sin(bend), a+b*cos(bend))
    thigh = hip - atan2(upper[0], -upper[1])
    shin = hip + bend - atan2(lower[0], -lower[1])
    return degrees(thigh), degrees(shin - thigh)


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
    segments = {}
    drops = {}
    for side in "LR":
        segments[side] = [(rig[b + side].head_local - rig[a + side].head_local)[1:]
                          for a, b in (("thigh", "shin"), ("shin", "foot"))]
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
        travel = roll = 0
        def ease(a, b):
            u = max(0, min(1, (t-a)/(b-a)))
            return u*u*(3-2*u)

        if action == "approach":
            # Two strides, a pause, an open-hand gesture, then lean in.
            steps = (ease(.035, .124), ease(.24, .343))
            travel = .38 * leg * (ease(.005, .17) + ease(.195, .385)) / 2
            shift = bell(.005, .16) - bell(.19, .37)
            gesture = ease(.385, .535) - ease(.69, .845)
            lean = 6 + 8*bell(.12, .32) + 10*bell(.64, .94)
            twist = -9*shift + 11*gesture - 6*bell(.745, .995)
            roll = 7*shift - 3*gesture
            lift = -leg*(.044 + .022*(bell(.106, .179)+bell(.32, .397)) + .019*bell(.62,.95))
        elif action == "run":
            lift = -leg*(.092 + .024*cos(2*tau*(t-.1)))
            lean, twist = 12, 11 * turn
        elif action == "jump":
            lean = 4 + 24 * bend - 6 * air
            lift = leg * (.46 * air - .18 * bend)
        elif action == "punch":
            twist, lean = -24 * wind + 32 * hit, 3 + 8 * hit
            lift = -leg * .035 * wind
        elif action == "wave":
            look, twist = -8 * raise_arm, -6 * raise_arm
        frame = {"chest": {"rotation": [lean, roll, twist]},
                 "head": {"rotation": [-lean * .65, look, -twist * .75]}}
        if action == "approach":
            frame["head"]["rotation"] = [-.78*lean + 6*bell(.18,.31) - 5*bell(.37,.54) + 4*bell(.76,.88),
                                          -roll + 8*bell(.17,.43) - 5*bell(.69,.98), -.89*twist]
        curl = {"punch": .95, "run": .64, "wave": 0}.get(action, .23)
        for key, angle in fingers.items():
            amount = .32-.28*gesture if action == "approach" and key.startswith("digitR") else curl
            frame[key] = {"rotation": [0, angle * amount, 0]}
        for side, sign in (("L", 1), ("R", -1)):
            swing, spread, flex, wave = -5, 24, -12, 0
            shift_y = clearance = toe = 0
            if action == "approach":
                progress = steps[0 if side == "L" else 1]
                shift_y = travel - .38*leg*progress
                clearance = .105*leg*sin(progress*tau/2)
                swing, flex = -9 + sign*18*shift, -18 - 6*sign*shift
                if side == "R":
                    swing -= 24*gesture
                    flex -= 48*gesture
                    spread += 11*gesture
            elif action == "run":
                phase = (t + (0 if side == "L" else .5)) % 1
                recovery = max(0, (phase-.4)/.6)
                shift_y = leg*(1.15*(phase-.2) - 1.15*recovery**2*(3-2*recovery))
                clearance = leg*.34*sin(recovery*tau/2)**2
                swing, flex, spread = -30 - 41*sign*cos(tau*(t-.04)), -62 + 11*sign*turn, 16
                toe = 35*sin(recovery*tau/2)**2
            elif action == "jump":
                clearance = leg * .56 * air
                shift_y = leg * .13 * air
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
            thigh, knee = planted_leg(*segments[side], shift_y, clearance - lift) if shift_y or clearance != lift else (0, 0)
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
        frame["hips"] = {"translation": [0, -travel, lift]}
        return frame

    profile = {"schema": "octorig.body-motion/1", "fps": 30,
               "roles": {role: bone.name for role, bone in rig.items()}, "clips": []}
    for action in actions:
        length = ACTIONS[action]
        count = round(30 * length)
        poses = [{"phase": i / count, "bones": pose(action, i / count)} for i in range(count)]
        poses.append({"phase": 1, "bones": pose(action, 1 if action == "approach" else 0)})
        profile["clips"].append({"name": action, "duration_seconds": length, "poses": poses,
                                 "loop": action in ("idle", "run")})
    return profile
