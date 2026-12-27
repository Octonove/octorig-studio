// SPDX-License-Identifier: MIT
import test from 'node:test'
import assert from 'node:assert/strict'
import {islasMetalicas} from '../src/accesorios05.js'
import {abrirGLB} from '../src/face-glb.js'
import {corregirPliegues} from '../src/eye-cierre05.js'
import {comisura} from '../src/comisura05.js'

const P=new Float32Array([0,0,0, 1,0,0, 1,1,0, 1,0,0, 2,1,0, 1,1,0, 2,0,0])
const T=new Uint16Array([0,1,2, 3,4,5, 3,6,4])

test('Una costura UV no divide una placa ni arrastra los triángulos de tela',()=>{
 const {piezas,alias,borde}=islasMetalicas(P,T,[.85,.85,.85,.85,.85,.85,.1])
 assert.equal(piezas.length,1)
 assert.deepEqual(piezas[0].ids,[0,1,2,3,4,5])
 assert.equal(alias[1],alias[3])
 assert.equal(alias[2],alias[5])
 assert.equal(borde[alias[1]],1)
 assert.equal(borde[alias[0]],0)
})

test('Un reflejo aislado en un solo lado de la costura no convierte el panel en metal',()=>{
 assert.deepEqual(islasMetalicas(P,T,[.89,.91,.93,.01,.88,.86,.02]).piezas,[])
})

// Un plano de piel detrás de otro de pelo con el mismo contorno proyectado.
// Dos triángulos por plano y una rejilla palpebral vacía para reconstruir.
function orbita(hueco=false){
 const json=JSON.stringify({asset:{version:'2.0'},buffers:[{byteLength:0}],accessors:[],bufferViews:[]})
 const n=(json.length+3)&~3,b=Buffer.alloc(28+n,32)
 b.write('glTF')
 b.writeUInt32LE(2,4)
 b.writeUInt32LE(b.length,8)
 b.writeUInt32LE(n,12)
 b.write('JSON',16)
 b.write(json,20)
 b.writeUInt32LE(0,n+20)
 b.writeUInt32LE(0x004e4942,n+24)
 const io=abrirGLB(b),vertices=2*11*59,total=vertices+8
 const pos=new Float32Array(total*3)
 for(const [j,z] of [0,.52].entries())pos.set([-1,-1,z,1,-1,z,1,1,z,-1,1,z],12*j)
 const indices=io.atributo(new Uint16Array(hueco?[0,1,2]:[0,1,2,0,2,3,4,5,6,4,6,7]),'SCALAR')
 const attributes={POSITION:io.atributo(pos,'VEC3'),NORMAL:io.atributo(new Float32Array(total*3),'VEC3')}
 const targetNames=['Parpadeo1','ArcoOcular1'],targets=targetNames.map(()=>({POSITION:io.forma(total,new Map())}))
 const pliegues=[{primero:8,centro:[0,0,0],vertices}]
 const extras={targetNames,parpados33:{pliegues},octoluzPiel:{ojos:[[0,0,0,1,.41]]}}
 io.doc.meshes=[{extras,primitives:[{attributes,indices,targets}]}]
 return io.cerrar()
}

test('El pliegue se apoya en piel detrás del pelo y conserva las dos superficies originales',()=>{
 const fuente=orbita(),original=abrirGLB(fuente)
 const resultado=corregirPliegues(fuente),io=abrirGLB(resultado.bytes)
 const p=io.doc.meshes[0].primitives[0],pos=io.leer(p.attributes.POSITION,'VEC3')
 assert.ok(resultado.resumen[0].oclusiones>0)
 assert.deepEqual(pos.slice(0,24),original.leer(p.attributes.POSITION,'VEC3').slice(0,24))
 for(let i=26;i<pos.length;i+=3)assert.ok(pos[i]>0&&pos[i]<.04)
 for(const t of p.targets)assert.ok(io.doc.accessors[t.POSITION].sparse.count>1000)
})

test('El remallado se detiene si falta soporte para parte del párpado',()=>{
 assert.throws(()=>corregirPliegues(orbita(true)),/Hueco en el soporte/)
})

test('Los cruces dentales aislados no activan la separación de comisuras',()=>{
 const bytes=orbita(),antes={pares:{'labioSuperior-labioInferior':{cruces:0},'diente-labio':{cruces:1}}}
 const r=comisura(bytes,'parkour',antes)
 assert.strictEqual(r.bytes,bytes)
 assert.strictEqual(r.informe.despues,antes)
})
