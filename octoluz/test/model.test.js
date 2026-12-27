import test from 'node:test';
import assert from 'node:assert/strict';
import {shapes, geometry, defaultsFor, validateModel} from '../src/model.js';

test('primitivas finitas y centradas con opciones implícitas',()=>{
  for (const type of shapes) {
    const g=geometry({type});
    for (const attr of ['position','normal']) assert.ok(g.attributes[attr].array.every(Number.isFinite),type);
    for (const axis of ['x','y','z']) assert.ok(Math.abs(g.boundingBox.min[axis]+g.boundingBox.max[axis])<1e-5,type);
    assert.ok(g.boundingSphere.radius>0);
    g.dispose();
  }
});
test('datos inválidos y límites antes de construir',()=>{
  for (const node of [null,{type:'unknown'},{type:'box',params:{bevel:4}},{type:'sphere',params:{segments:1e10}},
    {type:'lathe',params:{profile:new Array(200000)}},{type:'mesh',params:{indices:[0,1,99]}},
    {type:'cone',modifiers:[{type:'twist',amount:Infinity}]},{type:'mesh',params:{vertices:[[0,0,NaN]]}}])
    assert.throws(()=>validateModel(node));
});
test('vasija torneada, estrechada y curvada sin mutar el perfil original',()=>{
  const node={type:'lathe',params:{profile:[[0,-1],[0.25,-1],[0.6,-0.4],[0.45,0.15],[0.2,0.35],[0.21,0.5]],segments:48},
    modifiers:[{type:'taper',amount:-0.22},{type:'bend',amount:0.6}]};
  const copy=structuredClone(node);
  const g=geometry(node);
  assert.deepEqual(node,copy);
  assert.ok(g.attributes.normal.array.every(Number.isFinite));
  assert.notDeepEqual(g.attributes.position.array,geometry({...node,modifiers:[]}).attributes.position.array);
  const p=defaultsFor('lathe');
  p.profile.length=0;
  assert.ok(defaultsFor('lathe').profile.length>0);
});
