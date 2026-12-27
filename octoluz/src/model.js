import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const presets = {
  box: {width: 1, height: 1, depth: 1, bevel: 0, segments: 3},
  sphere: {radius: 0.5, segments: 32},
  cylinder: {radius: 0.5, height: 1, segments: 32},
  torus: {radius: 0.65, tube: 0.18, segments: 48},
  cone: {radius: 0.5, height: 1, segments: 32},
  capsule: {radius: 0.3, height: 0.8, segments: 32},
  lathe: {profile: [[0,-0.5],[0.35,-0.5],[0.48,-0.25],[0.22,0.28],[0.28,0.5],[0.22,0.5]], segments: 48},
  extrude: {profile: [[-0.5,-0.4],[0.5,-0.4],[0,0.5]], depth: 0.3, bevel: 0},
  mesh: {vertices: [[0,0.6,0],[-0.5,-0.4,0.4],[0.5,-0.4,0.4],[0,-0.4,-0.5]], indices: [0,1,2,0,2,3,0,3,1,1,3,2]}
};
export const shapes = Object.freeze(Object.keys(presets));
const requireValid = (condition, message) => { if (!condition) throw new Error(message); };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
export function defaultsFor(type) {
  requireValid(shapes.includes(type), 'Tipo de geometría desconocido');
  return structuredClone(presets[type]);
}
export const modelHelp = {
  defaults: structuredClone(presets), units: 'Y up. Sizes in scene units, centred on the origin. capsule.height is the straight part. Torus in XZ.',
  profile: 'lathe: [radius,y] from the bottom; extrude: simple XY polygon without repeating the closing point, extruded along Z. From 2 (lathe) or 3 (extrude) to 128 points.',
  mesh: 'vertices: up to 16384 XYZ triplets; indices: up to 98304 integers in a flat list, in groups of three, counterclockwise from outside. local:true keeps coordinates and pivot when editing with mesh_edit.',
  limits: 'Sizes from 0.0001 to 10000. Coordinates ±10000. segments integer 3–128 (box 1–12). bevel of a box up to half its smallest side.',
  modifiers: 'Up to 8, in order. flute gives a profile 12 flutes with amplitude 0 to 0.25. twist and bend in total radians from base to top (±6.2832); bend curves Y towards X. taper ±0.95 changes the radius proportionally from base to top.'
};
function parameters(node) {
  requireValid(object(node) && shapes.includes(node.type), 'Tipo de geometría desconocido');
  const template = presets[node.type];
  const p = {};
  requireValid(node.params === undefined || object(node.params), 'params debe ser un objeto');
  for (const key in node.params) {
    if (node.type==='mesh' && key==='local') {
      requireValid(typeof node.params.local === 'boolean','local debe ser booleano');
      continue;
    }
    requireValid(Object.hasOwn(template,key), 'Parámetro de geometría desconocido');
  }
  for (const [key, fallback] of Object.entries(template)) {
    const value = node.params && Object.hasOwn(node.params,key) ? node.params[key] : fallback;
    p[key] = value;
    if (typeof fallback !== 'number') continue;
    if (key === 'segments') {
      const box = node.type === 'box';
      requireValid(Number.isInteger(value) && within(value, box ? 1 : 3, box ? 12 : 128), 'Número de segmentos fuera de rango');
    } else {
      requireValid(within(value,key === 'bevel' ? 0 : 0.0001,10000), 'Dimensión fuera de rango: ' + key);
    }
  }
  if (node.type === 'box') requireValid(p.bevel <= Math.min(p.width,p.height,p.depth)/2, 'Bisel demasiado grande para la caja');
  const points = p.profile ?? p.vertices;
  if ('profile' in p || 'vertices' in p) {
    const mesh = node.type === 'mesh';
    requireValid(Array.isArray(points) && within(points.length,node.type === 'lathe' ? 2 : 3,mesh ? 16384 : 128), 'Número de puntos inválido');
    for (const pt of points) {
      requireValid(Array.isArray(pt) && pt.length === (mesh ? 3 : 2), 'Formato de punto inválido');
      for (const axis of pt) requireValid(within(axis,-10000,10000), 'Coordenada inválida');
      if (node.type === 'lathe') requireValid(pt[0] >= 0, 'Radio de perfil negativo');
    }
    if (!mesh) {
      for (let i=1;i<points.length;i++) requireValid(points[i][0] !== points[i-1][0] || points[i][1] !== points[i-1][1], 'Puntos consecutivos idénticos');
    }
    if (node.type === 'extrude') {
      const area = points.reduce((sum,[x,y],i) => {
        const [nx,ny] = points[(i+1)%points.length];
        return sum+x*ny-y*nx;
      },0);
      requireValid(Math.abs(area)>1e-12,'Perfil sin área');
    }
    if (mesh) {
      requireValid(Array.isArray(p.indices) && within(p.indices.length,3,98304) && p.indices.length%3===0, 'Lista de índices inválida');
      for (const index of p.indices) requireValid(Number.isInteger(index) && within(index,0,points.length-1),'Índice fuera de la malla');
    }
  }
  if (node.modifiers !== undefined) {
    requireValid(Array.isArray(node.modifiers) && node.modifiers.length <= 8,'Lista de modificadores inválida');
    for (const mod of node.modifiers) {
      requireValid(object(mod) && ['twist','taper','bend','flute'].includes(mod.type),'Modificador desconocido');
      const limit = mod.type === 'taper' ? 0.95 : mod.type === 'flute' ? .25 : 6.2832;
      requireValid(within(mod.amount,mod.type==='flute'?0:-limit,limit),'Intensidad del modificador fuera de rango');
    }
  }
  return p;
}
export function validateModel(node) { parameters(node); }

function base(type,p,deform) {
  const s = p.segments;
  switch (type) {
    case 'box': return p.bevel > 0 ? new RoundedBoxGeometry(p.width,p.height,p.depth,s,p.bevel) : new THREE.BoxGeometry(p.width,p.height,p.depth,1,deform ? Math.max(12,s) : 1,1);
    case 'sphere': return new THREE.SphereGeometry(p.radius,s,Math.max(3,Math.ceil(s/2)));
    case 'cone': return new THREE.ConeGeometry(p.radius,p.height,s,deform ? 24 : 1);
    case 'cylinder': return new THREE.CylinderGeometry(p.radius,p.radius,p.height,s,deform ? 24 : 1);
    case 'torus': return new THREE.TorusGeometry(p.radius,p.tube,Math.max(6,Math.ceil(s/3)),s).rotateX(Math.PI/2);
    case 'capsule': return new THREE.CapsuleGeometry(p.radius,p.height,Math.max(3,Math.ceil(s/4)),s);
    case 'lathe': return new THREE.LatheGeometry(p.profile.map(([x,y])=>new THREE.Vector2(x,y)),s);
    case 'extrude': {
      const shape = new THREE.Shape(p.profile.map(([x,y])=>new THREE.Vector2(x,y)));
      return new THREE.ExtrudeGeometry(shape,{depth:p.depth,bevelEnabled:p.bevel>0,bevelSize:p.bevel,bevelThickness:p.bevel,bevelSegments:3});
    }
    case 'mesh': {
      const result = new THREE.BufferGeometry();
      result.setAttribute('position',new THREE.Float32BufferAttribute(p.vertices.flat(),3));
      result.setIndex(p.indices.slice());
      result.computeVertexNormals();
      return result;
    }
  }
}
function deformShape(g,mod) {
  if (Math.abs(mod.amount)<1e-8) return;
  g.computeBoundingBox();
  const low = g.boundingBox.min.y;
  const span = g.boundingBox.max.y-low;
  if (span < 1e-8) return;
  const pos = g.getAttribute('position');
  for (let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    const t=(y-low)/span;
    const angle=(t-0.5)*mod.amount;
    const c=Math.cos(angle), s=Math.sin(angle);
    if (mod.type==='flute') {
      const wave=1+mod.amount*Math.cos(Math.atan2(z,x)*12)*Math.sin(Math.PI*t);
      pos.setXYZ(i,x*wave,y,z*wave);
    }
    if (mod.type==='twist') pos.setXYZ(i,x*c+z*s,y,z*c-x*s);
    if (mod.type==='taper') pos.setXYZ(i,x*(1+t*mod.amount),y,z*(1+t*mod.amount));
    if (mod.type==='bend') {
      const r=span/mod.amount;
      pos.setXYZ(i,r*(1-c)+x*c,low+span/2+(r-x)*s,z);
    }
  }
  pos.needsUpdate=true;
  g.computeVertexNormals();
}
export function geometry(node) {
  const p = parameters(node);
  const local = node.type==='mesh' && node.params?.local;
  let result = base(node.type,p,Boolean(node.modifiers?.length || node.rig));
  if (!local) result.center();
  for (const modifier of node.modifiers ?? []) deformShape(result,modifier);
  // El torno duplica la primera columna para envolver las UV. Al
  // recalcular las normales de una superficie deformada, unimos la costura.
  if(node.type==='lathe' && node.modifiers?.length) {
    const normal=result.getAttribute('normal'), len=p.profile.length;
    const a=new THREE.Vector3(), b=new THREE.Vector3();
    for(let i=0;i<len;i++){
      const end=i+len*p.segments;
      a.fromBufferAttribute(normal,i).add(b.fromBufferAttribute(normal,end)).normalize();
      normal.setXYZ(i,a.x,a.y,a.z);
      normal.setXYZ(end,a.x,a.y,a.z);
    }
  }
  if (local) {
    const indexed = result;
    result = toCreasedNormals(indexed, Math.PI/4);
    indexed.dispose();
    result.computeBoundingBox();
  } else result.center();
  result.computeBoundingSphere();
  return result;
}
