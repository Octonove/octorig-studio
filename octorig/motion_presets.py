# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a reviewable body profile for a simple forward-facing FK humanoid."""
from math import acos, atan2, cos, degrees, hypot, radians, sin, tau

ACTIONS = {"idle": 2, "wave": 2, "run": .8, "jump": 1.2, "punch": 1, "approach": 7.5}


def _knee_angle(a, b, reach):
    if min(a, b) < 1e-6 or reach < 1e-6 or not abs(a-b)-1e-5 <= reach <= a+b+1e-5:
        raise ValueError("Foot target out of reach. Use a mapped profile.")
    return acos(max(-1, min(1, (reach*reach-a*a-b*b)/(2*a*b))))


def planted_leg(upper, lower, shift, height):
    """Solve a two-link leg in the sagittal plane, using rest offsets (Y, Z)."""
    a, b = hypot(*upper), hypot(*lower)
    y = upper[0] + lower[0] + shift
    z = upper[1] + lower[1] + height
    reach = hypot(y, z)
    bend = _knee_angle(a, b, reach)
    angle = atan2(y, -z)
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
    from mathutils import Matrix, Vector, Euler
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

    def angles(matrix):
        return list(map(degrees, matrix.to_euler()))

    def step_leg(side, pelvis, displacement, foot_offset, pitch):
        # Solve the knee in a forward-facing plane while the pelvis moves in 3D.
        hip, knee, ankle = [rig[name + side].head_local for name in ("thigh", "shin", "foot")]
        upper, lower = knee - hip, ankle - knee
        root = rig["hips"].head_local
        moved = root + displacement + pelvis @ (hip - root)
        target = ankle + foot_offset - moved
        a, b, reach = upper.length, lower.length, target.length
        bend = _knee_angle(a, b, reach)
        axis = target.normalized()
        pole = Vector((.1 if side == "L" else -.1, -1, 0))
        forward = (pole - axis * pole.dot(axis)).normalized()
        angle = atan2(b * sin(bend), a + b * cos(bend))
        thigh = a * (cos(angle) * axis + sin(angle) * forward)
        up = upper.rotation_difference(thigh).to_matrix()
        down = lower.rotation_difference(target - thigh).to_matrix()
        sole = Matrix.Rotation(radians(pitch), 3, 'X')
        return (angles(pelvis.transposed() @ up), angles(up.transposed() @ down),
                angles(down.transposed() @ sole))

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
        travel = roll = sway = yaw = tilt = 0
        def ease(a, b):
            u = max(0, min(1, (t-a)/(b-a)))
            return u*u*(3-2*u)

        if action == "approach":
            steps = (ease(.042, .139), ease(.174, .276))
            drive = ease(.015, .163)
            settle = ease(.149, .312)
            travel = leg * (.243 * drive + .193 * settle + .028 * bell(.66, .90))
            load = -bell(.0, .153) + bell(.125, .30)
            shift = bell(.034, .185) - .8 * bell(.166, .322)
            gesture = ease(.364, .521) - ease(.681, .851)
            accent = bell(.551, .708) + .62 * bell(.743, .862)
            breath = sin(tau * (2.12*t - .097))
            sway = leg * (.143*load + .037 * bell(.28, .52) - .033*bell(.47, .77))
            yaw = -8 * shift - 3.2 * settle + 5.2 * gesture
            tilt = -3.2*load + 1.5*gesture
            lean = 6 + 4*bell(.037, .182) + 5*bell(.168, .301) + 10*bell(.626, .90) + .9*breath
            twist = 10*shift - 13*gesture + 6*bell(.72, .953)
            roll = 3.5*load - 4.5*gesture + 2.8*bell(.702,.93)
            lift = leg * (-.076 - .028*(bell(.103,.179) + bell(.244,.321))
                          - .019*bell(.65,.94) + .006*breath)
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
            pelvis = Euler((0, radians(tilt), radians(yaw))).to_matrix()
            displacement = Vector((sway, -travel, lift))
            torso = Euler(tuple(map(radians, (lean, roll, twist)))).to_matrix()
            frame["chest"]["rotation"] = angles(pelvis.transposed() @ torso)
            nod = 4*bell(.121,.198) - 6*bell(.20,.328) + 4.5*bell(.40,.50) + 3*accent
            frame["head"]["rotation"] = [-.91*lean + nod - 3*bell(.85,.98),
                                          -roll + 8*bell(.171,.389) - 6*bell(.70,.963),
                                          -.87*twist + 4*bell(.29,.434) - 4*bell(.59,.782)]
        curl = {"punch": .95, "run": .64, "wave": 0}.get(action, .23)
        for key, angle in fingers.items():
            amount = curl
            if action == "approach":
                digit = int(key[-2])
                delay = .007 * digit
                opening = ease(.414+delay,.537+delay) - ease(.654+delay,.789+delay)
                amount = .25 + .032*digit + .052*sin(tau*(2*t-delay))
                amount += -.29*opening if key.startswith("digitR") else .15*gesture
            frame[key] = {"rotation": [0, angle * amount, 0]}
        for side, sign in (("L", 1), ("R", -1)):
            swing, spread, flex, wave = -5, 24, -12, 0
            shift_y = clearance = toe = 0
            if action == "approach":
                progress = steps[0 if side == "L" else 1]
                lift_phase = sin(progress * tau/2)
                stride = .52 if side == "L" else .348
                toe = (17 - 31*progress) * lift_phase
                foot_offset = leg * Vector((-sign*.052*progress, -stride*progress, .12*lift_phase))
                swing, flex, spread = -5 + sign*14*shift, -15 + sign*6*shift, 18 + 2*breath
                if side == "R":
                    swing -= 33*gesture + 7*accent
                    flex -= 56*gesture - 14*accent
                    spread += 7*gesture + 4*accent
                else:
                    swing -= 9*bell(.672,.912)
                    flex -= 16*bell(.681,.955)
            elif action == "run":
                phase = (t + (0 if side == "L" else .5)) % 1
                recovery = max(0, (phase-.4)/.6)
                shift_y = leg*(1.15*(phase-.2) - 1.15*recovery**2*(3-2*recovery))
                clearance = leg*.34*sin(recovery*tau/2)**2
                swing, flex, spread = -30 + 41*sign*cos(tau*(t-.04)), -62 - 11*sign*turn, 16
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
            if action == "approach":
                thigh, knee, foot = step_leg(side, pelvis, displacement, foot_offset, toe)
            else:
                u, v = planted_leg(*segments[side], shift_y, clearance - lift) if shift_y or clearance != lift else (0, 0)
                thigh, knee, foot = [u, 0, 0], [v, 0, 0], [toe - u - v, 0, 0]
            def arm_turn(part, pitch, roll):
                return (Matrix.Rotation(radians(pitch), 3, 'X') @
                        Matrix.Rotation(radians(sign * (drops[part + side] - roll)), 3, 'Y'))
            upper = arm_turn("arm", swing, spread)
            lower = upper.transposed() @ arm_turn("elbow", swing + flex, spread + wave)
            wrist = [0, -.26 * wave, 0]
            if action == "approach":
                wrist = [-5*sign*shift, -6*sign*breath, 3*shift]
                if side == "R":
                    wrist = [8*gesture - 9*accent, -9*gesture, -34*gesture - 6*accent]
            for role, rotation in (("arm", angles(upper)), ("elbow", angles(lower)),
                                   ("hand", wrist), ("thigh", thigh), ("shin", knee), ("foot", foot)):
                frame[role + side] = {"rotation": rotation}
        frame["hips"] = {"translation": [sway, -travel, lift], "rotation": [0, tilt, yaw]}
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
