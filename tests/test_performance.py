import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
import numpy as np
from test_core import fixture, TEST_TMP
from octorig.glb import AssetError, GLB, write_glb
from octorig.face_math import voice_frames
from octorig.performance import add_expression_track, lip_sync


class PerformanceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=TEST_TMP)
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.path = self.root/'rig.glb'
        fixture(self.path)
        g = GLB(self.path)
        mesh = g.doc['meshes'][0]
        mesh['extras'] = {'targetNames':['boca', 'ojos']}
        mesh['weights'] = [0, .1]
        mesh['primitives'][0]['targets'] = [
            {'POSITION':g.add_floats([v]*3,'VEC3',True)}
            for v in ([0,1,0],[1,0,0])]
        write_glb(self.path,g.doc,g.binary)
        self.g = GLB(self.path)
        self.rows = [{'frame':1,'expressions':{'boca':0}},
                     {'frame':31,'expressions':{'boca':1}}]

    def test_roundtrip_blends_before_skinning_and_preserves_body(self):
        g = self.g
        add_expression_track(g,'move',1,self.rows,30)
        out = self.root/'anim.glb'
        write_glb(out,g.doc,g.binary)
        result = GLB(out)
        self.assertTrue(result.validate()['valid'])
        np.testing.assert_allclose(result.pose('move',.5)['meshes'][0]['positions'][0],[.1,.5,1])
        self.assertEqual(len(GLB(self.path).animations['move']['channels']),1)
        with self.assertRaises(AssetError):
            add_expression_track(result,'move',1,self.rows,30)

    def test_cubic_weights_and_step(self):
        g = self.g
        add_expression_track(g,'move',1,self.rows,30)
        sampler = g.animations['move']['samplers'][-1]
        sampler['interpolation']='STEP'
        np.testing.assert_allclose(g.local_channels('move',.9)[1]['weights'],[0,.1])
        sampler['interpolation']='CUBICSPLINE'
        with self.assertRaises(AssetError):
            g.pose('move',.5)
        sampler['output']=g.add_floats([0,0,0,0,0,0,0,0,1,.5,0,0],'SCALAR')
        np.testing.assert_allclose(g.local_channels('move',.5)[1]['weights'],[.5,.25])

    def test_bad_tracks_and_default_weights(self):
        for bad in [dict(frame=1),dict(frame=2,expressions={'otra':1}),
                    dict(frame=2,expressions={'boca':float('nan')}),dict(frame=34)]:
            with self.assertRaises(AssetError):
                add_expression_track(self.g,'move',1,[self.rows[0],bad],30)
        self.g.nodes[1]['weights']=[1]
        with self.assertRaises(AssetError):
            self.g.pose()

    def test_phones_and_contact(self):
        cues = self.root/'voz.json'
        cues.write_text(json.dumps({'schema':'octorig.speech/1','mouthCues':[
            {'start':0,'end':.3,'value':'B','phone':'i'},
            {'start':.3,'end':.34,'value':'A','phone':'m'},
            {'start':.34,'end':.6,'value':'B','phone':'s'}]}))
        cfg = {'poses':{'B':{'expressions':{'boca':.4}},
                        'I':{'expressions':{'boca':1}},'A':{}},'phones':{'i':'I'}}
        rows=voice_frames(cues,30,cfg)
        self.assertAlmostEqual(rows[4]['expressions']['boca'],1)
        self.assertLess(rows[8]['expressions']['boca'],.5)
        self.assertEqual(rows[9]['expressions'],{})
        self.assertAlmostEqual(rows[14]['expressions']['boca'],.4)
        profile = self.root/'perfil.json'
        profile.write_text(json.dumps(dict(mesh='body',voice=cfg)))
        args = SimpleNamespace(asset=self.path,clip='move',profile=profile,
                               output=self.root/'voz.glb',cues=cues,fps=30)
        lip_sync(args)
        result = GLB(args.output)
        self.assertEqual(result.duration('move'),1)
        np.testing.assert_allclose(result.local_channels('move',.9)[1]['weights'],[0,.1])
        with self.assertRaises(AssetError):
            lip_sync(args)
