import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const joints = [
  'Cadera', 'Torso', 'Cabeza', 'Antena',
  'BrazoI', 'CodoI', 'ManoI', 'BrazoD', 'CodoD', 'ManoD',
  'MusloI', 'RodillaI', 'PieI', 'MusloD', 'RodillaD', 'PieD',
];

const rad = THREE.MathUtils.degToRad;
const tau = Math.PI * 2;
const lados = [['I', 1], ['D', -1]];

// Superelipsoide con normales analíticas. El exponente controla la curvatura
// de las esquinas sin introducir caras planas en el cristal del visor.
function carcasa(ancho, alto, fondo, e = .7, columnas = 40, filas = 24) {
  const g = new THREE.BufferGeometry();
  const puntos = [], normales = [], caras = [];
  const pot = (x, p) => Math.sign(x) * Math.pow(Math.abs(x), p);
  for (let j = 0; j <= filas; ++j) {
    const v = Math.PI * (j / filas - .5);
    for (let i = 0; i < columnas; ++i) {
      const u = tau * i / columnas;
      const x = Math.cos(v) * Math.sin(u), y = Math.sin(v), z = Math.cos(v) * Math.cos(u);
      puntos.push(ancho * pot(x, e) / 2, alto * pot(y, e) / 2, fondo * pot(z, e) / 2);
      const normal = new THREE.Vector3(pot(x, 2-e) / ancho, pot(y, 2-e) / alto, pot(z, 2-e) / fondo);
      normales.push(...normal.normalize().toArray());
      const a = j * columnas + i, b = j * columnas + (i + 1) % columnas;
      if (j < filas) {
        if (j > 0) caras.push(a, b, a + columnas);
        if (j < filas - 1) caras.push(b, b + columnas, a + columnas);
      }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(puntos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normales, 3));
  g.setIndex(caras);
  return g;
}

function pieza(padre, geometria, material, x, y, z) {
  const m = new THREE.Mesh(geometria, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = material.emissive.getHex() === 0;
  padre.add(m);
  return m;
}

function caja(padre, mat, x, y, z, a, h, f, r = .015) {
  return pieza(padre, new RoundedBoxGeometry(a, h, f, 2, r), mat, x, y, z);
}

function eje(padre, mat, x, y, z, radio, largo, direccion = 'y', lados = 28, base = radio) {
  const m = pieza(padre, new THREE.CylinderGeometry(radio, base, largo, lados), mat, x, y, z);
  if (direccion === 'x') m.rotation.z = Math.PI / 2;
  if (direccion === 'z') m.rotation.x = Math.PI / 2;
  return m;
}

function bola(padre, mat, x, y, z, radio) {
  return pieza(padre, new THREE.SphereGeometry(radio, 24, 16), mat, x, y, z);
}

function arco(padre, mat, puntos, radio) {
  const curva = new THREE.CatmullRomCurve3(puntos.map(p => new THREE.Vector3(...p)));
  pieza(padre, new THREE.TubeGeometry(curva, 18, radio, 8), mat, 0, 0, 0);
  bola(padre, mat, ...puntos[0], radio);
  bola(padre, mat, ...puntos.at(-1), radio);
}

function hueso(padre, nombre, x, y, z, rx = 0, ry = 0, rz = 0) {
  const b = new THREE.Bone();
  b.name = nombre;
  b.position.set(x, y, z);
  b.rotation.set(rad(rx), rad(ry), rad(rz));
  padre.add(b);
  return b;
}

function casco(cabeza, p) {
  pieza(cabeza, carcasa(1.38, .93, 1.04, .72), p.marfil, 0, .45, 0);
  pieza(cabeza, carcasa(1.29, .77, .70, .76), p.goma, 0, .44, .208);
  pieza(cabeza, carcasa(1.234, .72, .665, .76), p.metal, 0, .44, .245);
  pieza(cabeza, carcasa(1.195, .678, .624, .76), p.cristal, 0, .44, .286);
  for (const [, s] of lados) {
    const ojo = pieza(cabeza, carcasa(.106, .222, .042, .85, 24, 16), p.luz, s*.227, .463, .591);
    ojo.rotation.y = s*.11;
    pieza(ojo, carcasa(.066, .163, .012, .94, 20, 12), p.blanco, 0, .009, .017);
    for (let i = 0; i < 3; i++) {
      const marca = caja(cabeza, p.ambar, s*(.318 + .037*i), .345, .567 - .009*i, .017, .05, .012, .006);
      marca.rotation.set(.13, s*.27, -.32);
    }
    // Auriculares con abrazadera, corona de ajuste y testigos de radio.
    eje(cabeza, p.goma, s*.66, .442, -.018, .211, .131, 'x');
    eje(cabeza, p.coral, s*.705, .442, -.018, .188, .104, 'x');
    eje(cabeza, p.marfil, s*.755, .442, -.018, .139, .04, 'x');
    eje(cabeza, p.metal, s*.776, .442, -.018, .086, .022, 'x', 12);
    eje(cabeza, p.goma, s*.79, .442, -.018, .065, .012, 'x');
    eje(cabeza, p.luz, s*.798, .442, -.018, .039, .01, 'x');
    for (let i = -1; i <= 1; i++) {
      caja(cabeza, p.metal, s*.29, .45 + i*.064, -.495, .169, .03, .028).rotation.y = -s*.19;
    }
  }
  arco(cabeza, p.luz, [[-.082,.35,.595], [0,.317,.592], [.082,.35,.595]], .012);
  // Banda señalizadora asimétrica y antena telescópica.
  caja(cabeza, p.coral, -.22, .903, 0, .093, .032, .31, .014).rotation.z = .07;
  const antena = hueso(cabeza, 'Antena', -.409, .84, -.086, -6, 0, 20);
  eje(antena, p.goma, 0, .018, 0, .075, .096);
  eje(antena, p.metal, 0, .16, 0, .018, .225);
  eje(antena, p.coral, 0, .074, 0, .042, .058);
  bola(antena, p.coral, 0, .28, 0, .066);
  bola(antena, p.ambar, 0, .284, .036, .044);
}

function pecho(torso, p) {
  pieza(torso, carcasa(.865, .56, .658, .7), p.marfil, 0, .316, 0);
  eje(torso, p.goma, 0, .597, 0, .236, .136);
  eje(torso, p.coral, 0, .571, 0, .305, .071);
  eje(torso, p.metal, 0, .617, 0, .28, .025);
  caja(torso, p.goma, 0, .314, -.336, .689, .514, .332, .108);
  caja(torso, p.coral, 0, .326, -.46, .626, .485, .235, .084);
  caja(torso, p.metal, 0, .317, -.574, .395, .292, .053, .025);
  for (let i = -2; i <= 2; ++i) {
    caja(torso, p.goma, 0, .317 + i*.046, -.603, .304, .023, .017);
  }
  for (const [, s] of lados) {
    caja(torso, p.coral, .311*s, .359, .268, .071, .192, .041, .019).rotation.y = s*.58;
    eje(torso, p.metal, .218*s, .226, .305, .02, .015, 'z', 6);
    eje(torso, p.marfil, .272*s, .311, -.531, .035, .234);
  }
  // Faro con iris octogonal.
  eje(torso, p.goma, 0, .33, .319, .166, .078, 'z');
  eje(torso, p.coral, 0, .33, .359, .145, .034, 'z');
  eje(torso, p.metal, 0, .33, .382, .108, .023, 'z', 8);
  eje(torso, p.goma, 0, .33, .394, .087, .016, 'z', 8);
  eje(torso, p.luz, 0, .33, .406, .066, .017, 'z', 8);
  for (let i = -1; i <= 1; ++i) {
    caja(torso, p.metal, i*.055, .129, .293, .025, .049, .026).rotation.z = -.37;
  }
}

function brazo(torso, lado, s, p) {
  const hombro = hueso(torso, 'Brazo'+lado, s*.468, .444, 0, 5, 0, 15*s);
  const codo = hueso(hombro, 'Codo'+lado, 0, -.393, 0, -16);
  const mano = hueso(codo, 'Mano'+lado, 0, -.336, 0, 0, -53*s, -6*s);
  bola(hombro, p.goma, 0, 0, 0, .144);
  eje(hombro, p.metal, 0, -.213, 0, .085, .322);
  pieza(hombro, carcasa(.325,.28,.334), p.coral, 0,-.074,0);
  eje(hombro, p.marfil, 0, -.207, 0, .132, .044);
  eje(hombro, p.goma, 0, -.264, 0, .1, .031);
  bola(codo, p.goma, 0, 0, 0, .115);
  eje(codo, p.metal, 0, 0, 0, .073, .246, 'x');
  eje(codo, p.coral, s*.123, 0, 0, .042, .018, 'x', 6);
  eje(codo, p.metal, 0, -.188, 0, .085, .315);
  pieza(codo, carcasa(.273,.238,.275,.63), p.marfil, 0,-.186,0);
  eje(codo, p.coral, 0, -.267, 0, .128, .05);
  caja(codo, p.goma, 0, -.175, .133, .107, .059, .019);
  caja(codo, p.luz, 0, -.175, .145, .062, .015, .009);
  bola(mano, p.goma, 0, 0, 0, .077);
  caja(mano, p.goma, 0, -.091, 0, .238, .184, .133, .046);
  caja(mano, p.marfil, 0, -.09, -.054, .235, .155, .069, .034);
  eje(mano, p.coral, 0, -.092, .066, .062, .016, 'z', 8);
  for (let i = -1; i <= 1; ++i) {
    const dedo = new THREE.Group();
    mano.add(dedo);
    dedo.position.set(i*.079,-.158,0);
    dedo.rotation.z = i*.117;
    caja(dedo, p.metal, 0, -.047, 0, .06, .105, .078, .019);
    caja(dedo, p.marfil, 0, -.106 + Math.abs(i)*.016, .009, .073, .096, .09, .031).rotation.x = -.21;
  }
  caja(mano, p.metal, s*.12, -.071, .028, .092,.114,.076,.033).rotation.z = s*.72;
  caja(mano, p.marfil, s*.166, -.111, .049, .084,.111,.087,.033).rotation.z = s*.49;
}

function pierna(cadera, lado, s, p) {
  const muslo = hueso(cadera, 'Muslo'+lado, s*.23, 0, 0);
  const rodilla = hueso(muslo, 'Rodilla'+lado, 0, -.342, 0);
  const pie = hueso(rodilla, 'Pie'+lado, 0, -.34, 0, 0, s*8);
  eje(muslo, p.metal, 0, -.156, 0, .109, .335);
  pieza(muslo, carcasa(.305,.247,.326), p.marfil, 0,-.132,0);
  eje(muslo, p.coral, 0, -.224, 0, .136, .043);
  bola(rodilla, p.goma, 0, 0, 0, .136);
  eje(rodilla, p.metal, 0, 0, 0, .088, .304, 'x');
  eje(rodilla, p.goma, s*.151, 0, 0, .06, .023, 'x', 8);
  eje(rodilla, p.metal, 0, -.216, 0, .103, .23);
  pieza(rodilla, carcasa(.317,.248,.341), p.marfil, 0,-.185,0);
  caja(rodilla, p.coral, 0, -.144, .151, .176,.112,.053,.026);
  bola(pie, p.goma, 0, 0, 0, .129);
  caja(pie, p.goma, 0, -.11, .073, .384, .072, .548, .032);
  caja(pie, p.coral, 0, -.072, .073, .387, .043, .537, .02);
  caja(pie, p.marfil, 0, -.002, .075, .373, .158, .513, .079);
  for (let i = -2; i <= 2; ++i) caja(pie, p.goma, 0, -.15, .073+i*.098, .326,.024,.065,.01);
}

// Las anillas del fuelle se reparten entre cadera y torso. Se construyen
// en el espacio del grupo, después de colocar el esqueleto en reposo.
function fuelle(actor, material) {
  const perfil = Array.from({length: 17}, (_, i) =>
    new THREE.Vector2(i % 2 ? .316 : .29, .872 + i*.014));
  const g = new THREE.LatheGeometry(perfil, 36);
  g.scale(1, 1, .81);
  const indices = [], pesos = [], colores = [];
  for (let i = 0; i < g.attributes.position.count; ++i) {
    const t = THREE.MathUtils.smoothstep(g.attributes.position.getY(i), .91, 1.056);
    indices.push(joints.indexOf('Cadera'), joints.indexOf('Torso'), 0, 0);
    pesos.push(1-t, t, 0, 0);
    const brillo = (i % perfil.length) % 2 ? 1 : .12;
    colores.push(brillo, brillo, brillo);
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(pesos, 4));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colores, 3));
  const acero = material.clone();
  acero.vertexColors = true;
  const piel = new THREE.SkinnedMesh(g, acero);
  piel.name = 'Fuelle';
  piel.castShadow = piel.receiveShadow = true;
  actor.add(piel);
  actor.updateMatrixWorld(true);
  piel.bind(new THREE.Skeleton(joints.map(nombre => actor.getObjectByName(nombre))));
}

export function createActor() {
  const actor = new THREE.Group();
  actor.name = 'Faro';
  const acabado = (color, roughness, metalness = .08) =>
    new THREE.MeshStandardMaterial({color, roughness, metalness});
  const luz = (color, potencia) => new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: potencia, roughness: .34,
  });
  const p = {
    marfil: acabado(0xfff1d8,.36), coral: acabado(0xff552c,.32,.19),
    metal: acabado(0x587282,.32,.64), goma: acabado(0x172734,.62,.18),
    cristal: acabado(0x061927,.19,.38), luz: luz(0x2beeff,1.52),
    blanco: luz(0xbfffff,1.45), ambar: luz(0xff683a,1.05),
  };
  const cadera = hueso(actor, 'Cadera', 0, .844, 0);
  const torso = hueso(cadera, 'Torso', 0, .142, 0);
  const cabeza = hueso(torso, 'Cabeza', 0, .628, 0);
  casco(cabeza, p);
  pecho(torso, p);
  pieza(cadera, carcasa(.712,.247,.498), p.goma, 0, -.007, 0);
  for (const [lado, s] of lados) {
    brazo(torso, lado, s, p);
    pierna(cadera, lado, s, p);
  }
  fuelle(actor, p.metal);
  return actor;
}

// Pistas de rotación local XYZ en grados, aditivas sobre la pose de enlace.
export function gesture(name) {
  const claves = [];
  const pista = (bone, filas) => {
    for (const [frame, x, y, z] of filas) claves.push({bone, frame, rotation:[x, y, z]});
  };
  if (name === 'wave') {
    pista('Torso', [[0,0,0,0],[10,3,-4,-3],[24,-5,5,6],[46,-2,7,5],[64,-4,4,6],[82,3,-3,-2],[96,0,0,0]]);
    pista('Cabeza', [[0,0,0,0],[10,6,9,2],[24,-2,13,5],[39,4,12,2],[56,-2,15,6],[76,4,10,1],[96,0,0,0]]);
    pista('Antena', [[0,0,0,0],[13,0,0,-12],[26,0,0,11],[37,0,0,-5],[60,0,0,7],[82,0,0,-7],[96,0,0,0]]);
    pista('BrazoD', [[0,0,0,0],[24,-13,4,-12],[58,-8,2,-9],[96,0,0,0]]);
    pista('BrazoI', [[0,0,0,0],[8,-13,-4,8],[18,1,0,76],[24,4,1,83],[52,6,3,82],[65,3,0,84],[84,-15,0,6],[96,0,0,0]]);
    pista('CodoI', [[0,0,0,0],[10,-20,0,5],[18,-9,0,36],[24,12,0,44],[32,13,0,31],
      [40,12,0,44],[48,13,0,31],[56,12,0,44],[64,9,0,36],[78,-21,0,18],[96,0,0,0]]);
    pista('ManoI', [[0,0,0,0],[14,2,27,-16],[24,0,59,43],[32,0,52,18],[40,0,58,44],
      [48,0,52,18],[56,0,59,44],[64,0,53,21],[78,0,19,10],[96,0,0,0]]);
  } else if (name === 'idle') {
    pista('Torso', [[0,0,0,0],[24,-4,1,2],[48,1,0,0],[72,-3,-1,-2],[96,0,0,0]]);
    pista('Cabeza', [[0,0,0,0],[18,1,12,-4],[36,-3,14,-3],[54,6,1,1],[72,1,-9,5],[96,0,0,0]]);
    pista('Antena', [[0,0,0,0],[22,9,0,5],[48,0,0,0],[74,-7,0,-6],[96,0,0,0]]);
    for (const [lado,s] of lados) {
      pista('Brazo'+lado, [[0,0,0,0],[24,6,0,4*s],[48,0,0,0],[72,4,0,3*s],[96,0,0,0]]);
      pista('Codo'+lado, [[0,0,0,0],[24,-6,0,0],[48,1,0,0],[72,-4,0,0],[96,0,0,0]]);
    }
  } else if (name === 'walk') {
    for (let frame = 0; frame <= 96; frame += 4) {
      const fase = tau * (frame % 32) / 32;
      const paso = Math.cos(fase), cruce = Math.sin(fase);
      pista('Torso', [[frame,4+2*Math.cos(2*fase), 9*paso, -3*cruce]]);
      pista('Cabeza', [[frame,-3-Math.cos(2*fase), -7*paso, 2*cruce]]);
      pista('Antena', [[frame,5*Math.sin(2*fase), 0, 5*cruce]]);
      for (const [lado, s] of lados) {
        const rodilla = 39*Math.max(0, -s*cruce);
        const muslo = -21*s*paso - rodilla*.56;
        pista('Muslo'+lado, [[frame,muslo,0,0]]);
        pista('Rodilla'+lado, [[frame,rodilla,0,0]]);
        pista('Pie'+lado, [[frame,-muslo-rodilla,0,0]]);
        pista('Brazo'+lado, [[frame,26*s*paso,0,0]]);
        pista('Codo'+lado, [[frame,-10+9*s*paso,0,0]]);
      }
    }
  } else {
    throw new RangeError('Gesto desconocido: '+name);
  }
  return claves.sort((a,b) => a.frame - b.frame);
}
