# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a lit portrait from a local OctoRig suspense take in Blender 5.2+."""
import json
from pathlib import Path
import sys
import bpy
from mathutils import Vector

def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat('-Z','Y').to_euler()

def stage(folder):
    folder = folder.resolve(strict=True)
    target = folder / 'portrait.blend'
    if target.exists() or target.is_symlink():
        raise FileExistsError(target)
    timing = json.loads((folder / 'timing.json').read_text(encoding='utf-8'))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = timing['fps']
    scene.frame_start = 0
    scene.frame_end = len(timing['frames']) - 2
    # Blender imports the first glTF clip as active. Select the new take on all slots.
    bpy.ops.import_scene.gltf(filepath=str(folder / 'suspense.glb'))
    action = bpy.data.actions['suspense']
    rig, = [o for o in scene.objects if o.type == 'ARMATURE']
    for data in [rig, *bpy.data.shape_keys]:
        slot = next((s for s in action.slots if data in s.users()), None)
        if not slot:
            slots = [s for s in action.slots if s.target_id_type == data.id_type]
            if len(slots) != 1:
                if len(slots)>1:
                    raise ValueError('Expected a single facial mesh')
                continue
            slot = slots[0]
        anim = data.animation_data_create()
        anim.use_nla = False
        anim.action = action
        anim.action_slot = slot
    scene.frame_set(0)
    # The glTF importer maps time zero to Blender frame zero.
    height = (rig.matrix_world @ rig.pose.bones['Head'].head).z
    unit = height / 1.5
    def pos(x,y,z):
        return Vector((x*unit,y*unit,height+z*unit))
    world = bpy.data.worlds.new('Night')
    world.color = (.009,.017,.031)
    scene.world = world
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 12
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 720
    scene.render.resolution_y = 1280
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.lens = 53
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_fstop = 13
    cam.data.clip_start = .01*unit
    cam.data.clip_end = 90*unit
    def panel(name, xyz, color, size, power, point=(0,0,-.14)):
        data = bpy.data.lights.new(name, 'AREA')
        data.energy, data.color, data.shape = power*unit**2, color, 'DISK'
        data.size = size*unit
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = pos(*xyz)
        aim(obj, pos(*point))
        return data
    panel('Window', (-1.35,-1.2,1.05), (.37,.72,1), 1.12, 72)
    panel('Bounce', (.6,-1.4,.15), (.48,.69,.91), 1.6, 14)
    panel('Contour', (1.1,.68,.44), (.94,.37,.14), .78, 110)
    flash = panel('Door', (-.68,-.68,-.56), (1,.23,.09), .38, 0)
    bpy.ops.mesh.primitive_plane_add(size=24*unit,location=pos(0,2,0),rotation=(1.57079633,0,0))
    wall = bpy.context.object
    mat = bpy.data.materials.new('Slate')
    if not mat.node_tree:
        mat.use_nodes = True
    surface = mat.node_tree.nodes.get('Principled BSDF')
    surface.inputs['Base Color'].default_value = (.011, .033, .052, 1)
    surface.inputs['Roughness'].default_value = 1
    surface.inputs['Specular IOR Level'].default_value = 0
    wall.data.materials.append(mat)
    panel('Background',(-.4,.89,.2), (.24,.64,1), .9, 13, (.18,2,-.12))
    frames = timing['frames']
    for i, f in enumerate(frames):
        t = i / scene.frame_end
        cam.location = pos(-.61+.84*t,-2.28+.58*t-.26*f['recoil'],.17-.26*t)
        focus = pos(-.065-.069*f['watch'], -.091, -.196+.15*t-.039*f['recoil'])
        aim(cam, focus)
        cam.data.dof.focus_distance = (focus-cam.location).length
        cam.data.dof.keyframe_insert('focus_distance',frame=i)
        cam.keyframe_insert('location',frame=i)
        cam.keyframe_insert('rotation_euler',frame=i)
        flash.energy = (1+43*f['light'])*unit**2
        flash.keyframe_insert('energy',frame=i)
    scene.render.use_sequencer = False
    editor = scene.sequence_editor_create()
    editor.strips.new_sound('Breath',str(folder / 'breath.wav'),channel=1,frame_start=0)
    for name, dt in [('Glance',-1.41),('Hold',-0.27*timing['reveal']),('Reveal',0),('Recover',.6)]:
        scene.timeline_markers.new(name, frame=round((timing['reveal']+dt)*scene.render.fps))
    scene.frame_set(0)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(target),check_existing=True)

if __name__ == '__main__':
    stage(Path(sys.argv[sys.argv.index('--')+1]))
