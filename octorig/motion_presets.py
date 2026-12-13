# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a reviewable body profile for a simple forward-facing FK humanoid."""
from math import acos, atan2, cos, degrees, hypot, radians, sin, tau

ACTIONS = {"idle": 2, "wave": 2.4, "run": .8, "jump": 1.6, "punch": 1, "approach": 7.5}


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
        breath = (1 - cos(tau * t)) / 2
        lift, lean, twist, pitch = 0, 5 - 4 * breath, 0, 0
        def bell(a, b):
            return sin((t - a) * tau / (2 * (b - a))) ** 2 if a < t < b else 0
        wind = bell(.04, .42)
        hit = bell(.29, .60)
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
            # Two compressions per stride. The head follows the chest only slightly.
            pitch = 10
            load = cos(2*tau*(t-.135))
            drive = cos(tau*(t+.078))
            lift = -leg*(.121 + .046*load)
            sway = .054*leg*sin(tau*(t+.072))
            yaw, tilt = -10*drive, -3*sin(tau*(t+.11))
            lean, twist, roll = 19 + 3*load, 14*cos(tau*(t+.036)), 4*sin(tau*t)
        elif action == "jump":
            # Push off at frame 13, touch down at 32. Keep vertical speed through
            # both contacts, then let the upper body catch up with the legs.
            f = t * ACTIONS[action] * 30
            flight = max(0, 1 - ((f-22.5)/9.5)**2)
            coil = bell(.01, .308)
            absorb = bell(.626, .872)
            reach = ease(.162, .408) - ease(.468, .771)
            pitch = 12*coil - 3*flight + 13*absorb
            tuck = bell(.283, .661)
            lift = leg*(.37*flight - .242*coil - .215*absorb - .026*bell(.85,1) - .035)
            travel = leg*(.057*reach - .059*coil - .054*absorb)
            lean = 5 + 29*bell(.038,.332) - 13*reach + 20*tuck + 32*bell(.65,.89)
            roll, twist = 5*tuck - 3*absorb, -6*coil + 13*reach - 6*absorb
            yaw, tilt = -9*tuck, -5*tuck
        elif action == "wave":
            salute = ease(.083,.30) - ease(.704,.925)
            raise_arm = ease(.112,.337) - ease(.737,.927)
            greeting = bell(.246,.463) + .47*bell(.49,.67)
            load = ease(.01,.265) - ease(.71,.99)
            sway = leg*(-.119*load + .022*greeting)
            lift = -leg*(.041 + .037*bell(.024,.225) + .033*bell(.76,.966) - .013*load)
            tilt, yaw = 3.2*load, 6*salute
            lean, roll, twist = 5 + 4*greeting - 4*load, -6*load, -12*salute
        elif action == "punch":
            twist, lean = -24 * wind + 32 * hit, 3 + 8 * hit
            lift = -leg * .035 * wind
        frame = {"chest": {"rotation": [lean, roll, twist]},
                 "head": {"rotation": [-lean * .65, 0, -twist * .75]}}
        full_body = action in ("approach", "wave", "run", "jump")
        if full_body:
            pelvis = Euler(tuple(map(radians, (pitch, tilt, yaw)))).to_matrix()
            displacement = Vector((sway, -travel, lift))
            torso = Euler(tuple(map(radians, (lean, roll, twist)))).to_matrix()
            frame["chest"]["rotation"] = angles(pelvis.transposed() @ torso)
            frame["head"]["rotation"] = [-.86*lean, -.77*roll, -.82*twist]
        if action == "wave":
            frame["head"]["rotation"] = [-lean + 10*greeting - 5*salute,
                                         -roll + 8*load, -twist + 9*bell(.008,.209)]
        elif action == "jump":
            frame["head"]["rotation"][0] += 12*bell(.64,.83) - 10*bell(.085,.317)
        elif action == "approach":
            nod = 4*bell(.121,.198) - 6*bell(.20,.328) + 4.5*bell(.40,.50) + 3*accent
            frame["head"]["rotation"] = [-.91*lean + nod - 3*bell(.85,.98),
                                          -roll + 8*bell(.171,.389) - 6*bell(.70,.963),
                                          -.87*twist + 4*bell(.29,.434) - 4*bell(.59,.782)]
        curl = {"punch": .95, "run": .59}.get(action, .23)
        for key, angle in fingers.items():
            amount = curl
            if action == "wave" and key.startswith("digitL"):
                delay = .009*int(key[-2])
                amount = .24 - .26*(ease(.18+delay,.31+delay) - ease(.73+delay,.858+delay))
            elif action == "jump":
                amount = .32 + .31*coil - .27*reach + .18*tuck
            elif action == "approach":
                digit = int(key[-2])
                delay = .007 * digit
                opening = ease(.414+delay,.537+delay) - ease(.654+delay,.789+delay)
                amount = .25 + .032*digit + .052*sin(tau*(2*t-delay))
                amount += -.29*opening if key.startswith("digitR") else .15*gesture
            frame[key] = {"rotation": [0, angle * amount, 0]}
        for side, sign in (("L", 1), ("R", -1)):
            swing, spread, flex = -5, 24, -12
            toe = 0
            foot_offset = Vector()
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
                # Offsets are measured in hip-to-ankle heights. Roll off the toe
                # before the heel folds up, then sweep back at ground speed.
                k = (round(t*24) + (0 if side == "L" else 12)) % 24
                if k <= 8:
                    y, z, toe = (k-3.5)*.10, 0, (0, 0, 0, 0, 0, 0, 4, 13, 26)[k]
                else:
                    y, z, toe = (
                        (.413,.207,39), (.459,.304,52), (.46,.384,61),
                        (.411,.423,68), (.316,.439,70), (.19,.433,66),
                        (.052,.421,58), (-.094,.413,47), (-.244,.382,35),
                        (-.383,.329,23), (-.481,.266,12), (-.533,.202,4),
                        (-.538,.141,0), (-.503,.086,-3), (-.437,.039,-2)
                    )[k-9]
                foot_offset = leg*Vector((-sign*.095, y, z))
                swing, flex, spread = -9 + 51*sign*drive, -73 + 12*sign*drive, 14
            elif action == "jump":
                toe = 24*flight - sign*9*tuck
                foot_offset = leg*Vector((-sign*.058*tuck, (.081 - sign*.237)*tuck,
                                           .37*flight + (.246 + sign*.069)*tuck))
                swing = 40*coil - (108 - sign*16)*reach + 24*bell(.679,.877) - 12*bell(.837,.99)
                flex = -12 - 16*coil - 27*reach + 15*tuck
                spread = 22 + 37*bell(.45,.796) + sign*6*reach
            elif action == "wave":
                swing, flex, spread = -5 + 14*salute, -14 - 7*greeting, 20 + 4*load
                if side == "L":
                    swing -= 40*salute
                    spread += 39*salute
                    flex -= 111*raise_arm
                    cycle = tau*(3.74*t - .084)
                    wave = (11 + 24*sin(cycle))*raise_arm
            elif action == "punch":
                reach = hit if side == "R" else 0
                swing, flex = -39 - 58 * reach + 17 * wind, -80 + 78 * reach
                spread = 18 - 12 * reach
            if action == "run" and 6 <= k <= 8:
                pivot = rig["foot"+side]
                tip = min(pivot.children, key=lambda b: b.head_local.y)
                offset = tip.head_local - pivot.head_local
                # The toe joint sits behind the front of the shoe.
                offset.y -= .095*leg
                foot_offset += offset - Matrix.Rotation(radians(toe), 3, 'X') @ offset
            if full_body:
                thigh, knee, foot = step_leg(side, pelvis, displacement, foot_offset, toe)
            else:
                u, v = planted_leg(*segments[side], 0, -lift) if lift else (0, 0)
                thigh, knee, foot = [u, 0, 0], [v, 0, 0], [-u - v, 0, 0]
            def arm_turn(part, pitch, roll):
                return (Matrix.Rotation(radians(pitch), 3, 'X') @
                        Matrix.Rotation(radians(sign * (drops[part + side] - roll)), 3, 'Y'))
            upper = arm_turn("arm", swing, spread)
            forearm = arm_turn("elbow", swing + flex, spread)
            wrist = [0, 0, 0]
            if action == "wave" and side == "L":
                # Turn the palm out, with a delayed wrist flick after the elbow.
                normal = rig["handL"].head_local - rig["elbowL"].head_local
                goal = normal.rotation_difference(Vector((sin(radians(wave)), -.38, .95))).to_matrix() @ (
                    Matrix.Rotation(radians(50), 3, normal))
                forearm = forearm.to_quaternion().slerp(goal.to_quaternion(), raise_arm).to_matrix()
                if "digitL00" in fingers:
                    palm = Euler((radians(-178), radians(8), radians(83))).to_matrix()
                    palm = Matrix.Rotation(radians(wave - 12*cos(cycle)), 3, 'Y') @ palm
                    wrist = angles(Matrix.Identity(3).to_quaternion().slerp(
                        (forearm.transposed() @ palm).to_quaternion(), raise_arm).to_matrix())
                else:
                    # No thumb landmark to orient the palm. Keep the forearm's
                    # twist instead of flipping the wrist on outstretched rigs.
                    wrist = [0, -12*cos(cycle)*raise_arm, 0]
            lower = upper.transposed() @ forearm
            if action == "approach":
                wrist = [-5*sign*shift, -6*sign*breath, 3*shift]
                if side == "R":
                    wrist = [8*gesture - 9*accent, -9*gesture, -34*gesture - 6*accent]
            for role, rotation in (("arm", angles(upper)), ("elbow", angles(lower)),
                                   ("hand", wrist), ("thigh", thigh), ("shin", knee), ("foot", foot)):
                frame[role + side] = {"rotation": rotation}
        frame["hips"] = {"translation": [sway, -travel, lift], "rotation": [pitch, tilt, yaw]}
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
