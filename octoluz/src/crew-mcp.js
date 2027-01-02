// SPDX-License-Identifier: MIT
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {renders} from './files.js'
import {capture,crewScore,crewClip,serialize,roles} from './crew.js'

function input(p,ext,limit){
  if(!path.isAbsolute(p)||path.extname(p).toLowerCase()!==ext)throw Error('Use an absolute '+ext+' path')
  const s=fs.lstatSync(p)
  if(!s.isFile()||s.size>limit*1048576)throw Error('Expected local file of at most '+limit+' MiB')
  return fs.readFileSync(p)
}
export function installCrew(tool){
  tool('octorig_crew','Stage a deck sequence',{
    character:z.string().optional(),role:z.enum(roles).default('lookout'),
    run_bvh:z.string().optional(),dodge_bvh:z.string().optional(),
    fps:z.number().int().min(24).max(60).optional(),
    sea:z.number().min(0).max(1).optional(),alarm:z.number().min(2.6).max(3.5).optional()
  },({character,role,run_bvh,dodge_bvh,...opts})=>{
    const motion=p=>p?capture(input(p,'.bvh',8).toString('utf8')):null
    const score=crewScore({...opts,run:motion(run_bvh),dodge:motion(dodge_bvh)})
    const output=character?crewClip(input(character,'.glb',128),score,role):null
    const dir=path.join(renders,'crew-'+randomUUID())
    fs.mkdirSync(dir)
    function save(file,bytes){
      const p=path.join(dir,file)
      fs.writeFileSync(p,bytes,{flag:'wx'})
      return p
    }
    const timing=save('crew.json',serialize(score))
    return {timing,roles,alarm:score.alarm,seconds:score.duration,
      ...(output?{glb:save(role+'.glb',output.glb),clip:output.clip}:{})}
  })
}
