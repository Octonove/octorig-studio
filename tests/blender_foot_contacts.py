"""Check both support phases with a synthetic Blender skeleton, without character assets."""
import sys
from math import radians
from pathlib import Path
import bpy
from mathutils import Euler, Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from octorig.motion_presets import preset_profile


def check(width, height):
    bpy.ops.object.armature_add(enter_editmode=True)
    obj = bpy.context.object
    joints = obj.data.edit_bones
    hips = joints[0]
    hips.name = 'hips'
    hips.head, hips.tail = (0, 0, height), (0, 0, height + .25)

    def add(name, parent, x, y, z):
        bone = joints.new(name)
        bone.parent = parent
        bone.head, bone.tail = (x, y, z), (x, y, z + .08)
        return bone

    chest = add('chest', hips, 0, 0, height + .45)
    neck = add('neck', chest, 0, 0, height + .56)
    add('head', neck, 0, 0, height + .66)
    for side, sign in [('L', 1), ('R', -1)]:
        shoulder = add('collar'+side, chest, sign*.15, 0, height+.51)
        arm = add('arm'+side, shoulder, sign*.32, 0, height+.47)
        elbow = add('elbow'+side, arm, sign*.64, 0, height+.42)
        add('hand'+side, elbow, sign*.87, -.08, height+.35)
        thigh = add('thigh'+side, hips, sign*width, 0, height-.04)
        shin = add('shin'+side, thigh, sign*width*1.25, -.04, height*.52)
        foot = add('foot'+side, shin, sign*width*1.5, 0, .1)
        add('toe'+side, foot, sign*width*1.5, -.2, .02)
    bpy.ops.object.mode_set(mode='OBJECT')
    bones = obj.data.bones
    poses = preset_profile(bones, ['approach'])['clips'][0]['poses']
    assert len(poses) == 226
    for side, start, end in [('L', 9, 32), ('R', 39, 63)]:
        ankle = []
        for i, pose in enumerate(poses):
            rotation = Euler().to_matrix()
            position = bones['hips'].head_local + Vector(pose['bones']['hips']['translation'])
            prev = 'hips'
            for name in ['hips', 'thigh'+side, 'shin'+side, 'foot'+side]:
                position += rotation @ (bones[name].head_local - bones[prev].head_local)
                rotation @= Euler(tuple(map(radians, pose['bones'][name]['rotation']))).to_matrix()
                prev = name
            if i <= start or i >= end:
                assert (rotation @ Vector((0, 0, 1))).z > .99999
            ankle.append(position)
        assert max((p - ankle[0]).length for p in ankle[:start+1]) < 1e-5
        assert max((p - ankle[-1]).length for p in ankle[end:]) < 1e-5
        assert min(p.z for p in ankle) >= .1 - 1e-5
        assert max(p.z for p in ankle) > .15
        assert ankle[-1].y < -.2
    assert poses[17]['bones']['hips']['translation'][0] < 0
    assert poses[47]['bones']['hips']['translation'][0] > 0


check(.13, 1.15)
check(.22, .89)
