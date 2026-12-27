import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createActor, gesture, joints } from '../src/actor.js';

const punto = objeto => objeto.getWorldPosition(new THREE.Vector3());
const limites = objeto => new THREE.Box3().setFromObject(objeto, true);

test('Faro tiene una jerarquía inequívoca y mallas con geometría finita', () => {
  const actor = createActor();
  assert.ok(actor.isGroup);
  const huesos = [];
  actor.traverse(objeto => {
    if (objeto.isBone) {
      assert.match(objeto.name, /^[A-Za-z]+$/);
      huesos.push(objeto.name);
    }
    if (!objeto.isMesh) return;
    const g = objeto.geometry;
    assert.ok(g.attributes.position.count > 2);
    assert.equal(g.attributes.normal.count, g.attributes.position.count);
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    assert.ok(g.attributes.normal.array.every(Number.isFinite));
    if (g.index) assert.ok(g.index.array.every(i => i < g.attributes.position.count));
    if (!objeto.isSkinnedMesh) {
      let padre = objeto.parent;
      while (padre && !padre.isBone) padre = padre.parent;
      assert.ok(padre, 'Pieza rígida fuera del esqueleto');
    }
  });
  assert.equal(new Set(huesos).size, huesos.length);
  assert.deepEqual(huesos.sort(), [...joints].sort());
  assert.equal(actor.getObjectByName('Cabeza').parent.name, 'Torso');
  for (const lado of ['I','D']) {
    assert.equal(actor.getObjectByName('Mano'+lado).parent.name, 'Codo'+lado);
    assert.equal(actor.getObjectByName('Pie'+lado).parent.name, 'Rodilla'+lado);
    assert.ok(Math.abs(limites(actor.getObjectByName('Pie'+lado)).min.y) < 1e-6);
  }
  const altura = limites(actor).max.y;
  assert.ok(altura >= 2.4 && altura <= 2.8);
});

test('El fuelle mezcla influencias normalizadas y se deforma al girar el torso', () => {
  const actor = createActor();
  const piel = actor.getObjectByName('Fuelle');
  assert.ok(piel.isSkinnedMesh);
  const { position, skinIndex, skinWeight } = piel.geometry.attributes;
  assert.equal(position.count, skinIndex.count);
  assert.equal(position.count, skinWeight.count);
  const reposo = [];
  const mixtos = [];
  for (let i = 0; i < position.count; ++i) {
    let suma = 0;
    for (let j = 0; j < 4; ++j) {
      const indice = skinIndex.getComponent(i, j);
      const peso = skinWeight.getComponent(i, j);
      assert.ok(piel.skeleton.bones[indice].isBone);
      assert.ok(peso >= 0 && peso <= 1);
      suma += peso;
    }
    assert.ok(Math.abs(suma-1) < 1e-6);
    reposo.push(piel.getVertexPosition(i, new THREE.Vector3()));
    assert.ok(reposo[i].distanceTo(new THREE.Vector3().fromBufferAttribute(position,i)) < 1e-6);
    if (skinWeight.getX(i) > .1 && skinWeight.getY(i) > .1) mixtos.push(i);
  }
  actor.getObjectByName('Torso').rotation.z = .38;
  actor.updateMatrixWorld(true);
  const desplazamiento = i => reposo[i].distanceTo(piel.getVertexPosition(i, new THREE.Vector3()));
  assert.ok(mixtos.some(i => desplazamiento(i) > .01));
  assert.ok(desplazamiento(0) < 1e-6);
});

test('Cada pista usa claves válidas y cierra su ciclo a los cuatro segundos', () => {
  for (const nombre of ['wave', 'idle', 'walk']) {
    const pistas = new Map();
    for (const {bone,frame,rotation} of gesture(nombre)) {
      assert.ok(joints.includes(bone));
      assert.equal(rotation.length, 3);
      assert.ok(rotation.every(Number.isFinite));
      assert.ok(Number.isInteger(frame) && frame >= 0 && frame <= 96);
      if (!pistas.has(bone)) pistas.set(bone, []);
      const pista = pistas.get(bone);
      if (pista.length) assert.ok(pista.at(-1).frame < frame);
      pista.push({frame, rotation});
    }
    assert.ok(pistas.size > 0);
    for (const pista of pistas.values()) {
      assert.equal(pista[0].frame, 0);
      assert.equal(pista.at(-1).frame, 96);
      assert.deepEqual(pista[0].rotation, pista.at(-1).rotation);
      assert.ok(pista.some(k => k.rotation.some((v,i) => v !== pista[0].rotation[i])));
    }
  }
  assert.throws(() => gesture('ausente'), RangeError);
});

test('En el fotograma 24 el saludo eleva la mano izquierda y mantiene los pies en su sitio', () => {
  const actor = createActor();
  const mano = actor.getObjectByName('ManoI');
  const origen = punto(mano);
  const pies = ['PieI','PieD'].map(n => actor.getObjectByName(n));
  const apoyos = pies.map(punto);
  for (const {bone, frame, rotation} of gesture('wave')) {
    if (frame !== 24) continue;
    const rot = actor.getObjectByName(bone).rotation;
    const base = rot.toArray();
    rot.set(...rotation.map((v,i) => base[i] + THREE.MathUtils.degToRad(v)));
  }
  actor.updateMatrixWorld(true);
  assert.ok(punto(mano).y > origen.y + 1);
  assert.ok(limites(mano).min.x > limites(actor.getObjectByName('Cabeza')).max.x);
  assert.ok(limites(mano).max.y > 2.1);
  for (const [i, pie] of pies.entries()) assert.ok(punto(pie).distanceTo(apoyos[i]) < 1e-6);
});
