"""Local interface. Run `python -m octorig --help`."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import wave
from . import __version__
from .glb import GLB,AssetError
from .jobs import save_json,sha256,approve_skeleton
from .motion_presets import ACTIONS
from .quality import measure,compare

def pixel(text):
    x,y=map(int,text.split(','))
    return x,y

def run_blender(exe, script, arguments, out):
    from .unirig import environment
    blender = Path(exe).resolve()
    if not blender.is_file():
        raise ValueError('Blender must be an existing executable')
    if out.exists():
        raise ValueError('A new destination is required')
    out.parent.mkdir(parents=True, exist_ok=True)
    log = out.with_name(out.name + '.blender.log')
    cmd = [str(blender), '--background', '--factory-startup', '--disable-autoexec',
           '--python-exit-code', '1', '--python', str(Path(__file__).with_name(script)),
           '--', *arguments, '--output', str(out)]
    with log.open('x', encoding='utf-8') as stream:
        process = subprocess.run(cmd, env=environment(), stdout=stream, stderr=subprocess.STDOUT, timeout=1800)
    if process.returncode:
        raise RuntimeError(f'{script} failed, see {log}')


def main(argv=None):
    p=argparse.ArgumentParser(description='OctoRig Studio — local character workflow')
    p.add_argument('--version',action='version',version=__version__)
    sub=p.add_subparsers(dest='command',required=True)
    library=str(Path.home()/'octorig')
    q=sub.add_parser('talk',help='Make a character speak: a GLB and a recording in, a video and an animated GLB out')
    q.add_argument('character',help='Character in a .glb file, rigged or static')
    q.add_argument('voice',help='Recording of up to 26 seconds: wav, mp3, m4a, ogg, opus or flac')
    q.add_argument('--text',required=True,help='The words spoken in the recording')
    q.add_argument('--lang',choices=('en','es'),default='en',help='Language spoken')
    q.add_argument('--output',default='.',help='Folder for the results')
    q.add_argument('--height',type=float,help='Height in metres, 0.4 to 2.2')
    q.add_argument('--mood',choices=('cheerful','calm','attentive'),help='Taken from the voice and the text by default')
    q.add_argument('--no-video',action='store_true',help='Only the animated GLB')
    q.add_argument('--face',nargs=3,type=pixel,metavar=('EYE','EYE','MOUTH'),help='Pixels of the eyes and the mouth, when the command asks for them')
    q.add_argument('--home',default=library,help='Library of characters and takes')
    q=sub.add_parser('rig',help='Give a static character a skeleton and six actions: a GLB in, an animated GLB out')
    q.add_argument('character',help='Standing character on two legs, in a .glb file')
    q.add_argument('--actions',nargs='+',choices=tuple(ACTIONS),help='All six by default')
    q.add_argument('--output',default='.',help='Folder for the result')
    q.add_argument('--height',type=float,help='Height in metres, 0.4 to 2.2')
    q.add_argument('--home',default=library,help='Library of characters and takes')
    q=sub.add_parser('crew',help='Direct three actors on a moving ship and optionally animate a native GLB')
    q.add_argument('character',nargs='?',help='Optional native OctoRig GLB')
    q.add_argument('--role',choices=['lookout','port','starboard'],default='lookout')
    q.add_argument('--run-bvh',help='Run performance accents')
    q.add_argument('--dodge-bvh',help='Evasion performance accents')
    q.add_argument('--fps',type=int,default=24)
    q.add_argument('--sea',type=float,default=.84,help='Deck movement from 0 to 1')
    q.add_argument('--alarm',type=float,default=3,help='Alarm time, 2.6 to 3.5 seconds')
    q.add_argument('--home',default=library)
    q.add_argument('--output',required=True,help='New folder for crew.json and the optional GLB')
    q=sub.add_parser('suspense',help='Direct a silent reaction with synchronized breathing and a reveal')
    q.add_argument('character',help='GLB with the native OctoRig skeleton')
    q.add_argument('--reveal',type=float,default=4,help='Time of the reaction in seconds, 3 to 12')
    q.add_argument('--intensity',type=float,default=1,help='Reaction strength, 0.1 to 1')
    q.add_argument('--morph',help='Optional custom shape that opens during the reveal')
    q.add_argument('--air',help='JSON file with [second,volume] pairs, or an edited timing.json')
    q.add_argument('--home',default=library)
    q.add_argument('--output',required=True,help='New folder for GLB, WAV and timing JSON')
    q=sub.add_parser('studio',help='MCP server for your AI assistant: characters, voices and scenes')
    q.add_argument('--home',default=library,help='Library of characters and takes')
    q.add_argument('--all-tools',action='store_true',help='Offer every tool, including quadrupeds, dialogue and mesh editing')
    q=sub.add_parser('inspect',help='Validate GLB structure, weights and clips');q.add_argument('asset');q.add_argument('--out')
    q=sub.add_parser('doctor',help='Check Blender, CUDA, software and hashes');q.add_argument('--runtime',required=True);q.add_argument('--out')
    q=sub.add_parser('lip-sync',help='Add a timed expression track to a GLB body clip')
    q.add_argument('asset')
    for flag in ('clip', 'profile', 'cues', 'output'):
        q.add_argument('--'+flag,required=True)
    q.add_argument('--fps',type=int,default=30)
    q=sub.add_parser('speech',help='Time mouth shapes for recorded or locally synthesized dialogue')
    mode=q.add_mutually_exclusive_group(required=True)
    mode.add_argument('--rhubarb',help='Rhubarb executable for recordings or Qwen3-TTS')
    mode.add_argument('--model',help='Local Piper model with phoneme durations')
    q.add_argument('--qwen',help='Local Qwen3-TTS 1.7B CustomVoice directory')
    q.add_argument('--speaker',help='Preset voice, e.g. Ryan')
    q.add_argument('--language',help='Language name, e.g. English or Spanish')
    q.add_argument('--instruct',help='Acting direction for one line')
    q.add_argument('--seed',type=int,help='Random seed for local Qwen synthesis')
    lines=q.add_mutually_exclusive_group()
    lines.add_argument('--text')
    lines.add_argument('--script',help='JSON list with start, text and optional instruct per line')
    q.add_argument('--input')
    q.add_argument('--output',required=True)
    q=sub.add_parser('from-image',help='Experimental local image reconstruction (TripoSR, TripoSG, TRELLIS.2)')
    for name in ('runtime','input','job'):q.add_argument('--'+name,required=True)
    q=sub.add_parser('infer',help='Run UniRig inference in stages');ph=q.add_subparsers(dest='phase',required=True)
    z=ph.add_parser('skeleton');z.add_argument('--runtime',required=True);z.add_argument('--input',required=True);z.add_argument('--job',required=True);z.add_argument('--seed',type=int,default=123);z.add_argument('--height',type=float,default=3.);z.add_argument('--rotate-z',type=float,default=0.)
    z=ph.add_parser('approve');z.add_argument('--job',required=True);z.add_argument('--sha256',required=True)
    z=ph.add_parser('skin');z.add_argument('--job',required=True)
    def blender_command(name, help_text):
        command=sub.add_parser(name,help=help_text)
        for key in ('blender','input','output'):command.add_argument('--'+key,required=True)
        return command
    q=blender_command('prepare','Normalize a static GLB and optionally reduce its triangles')
    q.add_argument('--triangles',type=int)
    q=blender_command('face','Create jaw and expression tracks in a new Blender file')
    q.add_argument('--config',required=True)
    q.add_argument('--voice',help='PCM16 WAV envelope or timed mouthCues JSON')
    q=blender_command('animate','Bake editable motion on a rigged GLB')
    mode=q.add_mutually_exclusive_group(required=True)
    mode.add_argument('--actions',nargs='+',choices=tuple(ACTIONS))
    mode.add_argument('--profile',help='Explicit body-motion JSON')
    q.add_argument('--armature')
    q=sub.add_parser('retarget',help='Transfer existing animation between compatible rigs (experimental)')
    q.add_argument('--blender',required=True);q.add_argument('--source',required=True);q.add_argument('--target',required=True);q.add_argument('--output',required=True)
    mode=q.add_mutually_exclusive_group(required=True)
    mode.add_argument('--mapping')
    mode.add_argument('--same-rig',nargs='+',metavar='CLIP',help='Copy selected tracks between matching skeletons')
    q=sub.add_parser('quality',help='Measure surfaces, cycles and grip');q.add_argument('asset');q.add_argument('--clips');q.add_argument('--profile');q.add_argument('--fps',type=int,default=60);q.add_argument('--out',required=True)
    q=sub.add_parser('compare',help='Measure A and B using the same contract');q.add_argument('--a',required=True);q.add_argument('--b',required=True);q.add_argument('--clips');q.add_argument('--profile');q.add_argument('--fps',type=int,default=60);q.add_argument('--out',required=True)
    a=p.parse_args(argv)
    try:
        if a.command=='studio':
            from .estudio import iniciar
            return iniciar(a.home,a.all_tools)
        if a.command=='inspect':
            result=GLB(a.asset).validate();result['sha256']=sha256(a.asset)
            if a.out:save_json(a.out,result)
            print(json.dumps(result,ensure_ascii=False,indent=2))
            return 0 if result['valid'] else 2
        if a.command=='talk':
            from .estudio import hablar
            result=hablar(a)
        elif a.command=='crew':
            from .estudio import tripulacion
            result=tripulacion(a)
        elif a.command=='suspense':
            from .estudio import suspense
            result=suspense(a)
        elif a.command=='rig':
            from .estudio import vestir
            result=vestir(a)
        elif a.command=='doctor':
            from .unirig import doctor
            result=doctor(a.runtime)
        elif a.command=='lip-sync':
            from .performance import lip_sync
            result=lip_sync(a)
        elif a.command=='speech':
            from .speech import speech
            result=speech(a)
        elif a.command=='from-image':
            from .from_image import from_image
            result=from_image(a.runtime,a.input,a.job)
        elif a.command=='infer':
            from .unirig import infer_skeleton,infer_skin
            if a.phase=='skeleton':result=infer_skeleton(a.runtime,a.input,a.job,a.seed,a.height,a.rotate_z)
            elif a.phase=='approve':
                approve_skeleton(a.job,a.sha256);result={'status':'skeleton_reviewed','sha256':a.sha256}
            else:result=infer_skin(a.job)
        elif a.command in ('prepare','face'):
            source=Path(a.input).resolve()
            out=Path(a.output).resolve()
            args=['--input',str(source)]
            if a.command=='prepare':
                if out.suffix.lower()!='.glb' or source.suffix.lower()!='.glb':
                    raise ValueError('Expected .glb paths')
                info=GLB(source).validate()
                if not info['valid'] or info['bones'] or info['clips'] or not info['triangles']:
                    raise ValueError('Expected an unanimated, static triangle mesh')
                if a.triangles is not None:args.extend(['--triangles',str(a.triangles)])
                run_blender(a.blender,'prepare_mesh.py',args,out)
                result=GLB(out).validate()
                if not result['valid'] or not result['triangles']:raise AssetError('Invalid prepared GLB')
                result.update(input_triangles=info['triangles'],review_required=True)
            else:
                args.extend(['--config',str(Path(a.config).resolve())])
                if a.voice is not None:args.extend(['--voice',str(Path(a.voice).resolve())])
                run_blender(a.blender,'face_blender.py',args,out)
                result={'status':'review_muted_tracks'}
            result.update(output=str(out),sha256=sha256(out))
        elif a.command=='animate':
            source=Path(a.input).resolve()
            out=Path(a.output).resolve()
            validation=GLB(source).validate()
            if not validation['valid'] or not validation['bones']:
                raise AssetError('Expected a valid rigged GLB. Use infer skeleton on a static mesh first.')
            args=['--input',str(source)]
            if a.armature:args.extend(['--armature',a.armature])
            args.extend(['--profile',str(Path(a.profile).resolve())] if a.profile is not None else ['--actions',*a.actions])
            run_blender(a.blender,'body_blender.py',args,out)
            final=out/'body-motion.glb'
            result=GLB(final).validate()
            expected=json.loads((out/'body-motion.json').read_text(encoding='utf-8'))['clips']
            exported={c['name']:c['duration'] for c in result['clips']}
            if not result['valid'] or not result['bones'] or any(c['name'] not in exported or exported[c['name']]<=0 for c in expected):
                raise AssetError('Missing or invalid motion in the exported GLB')
            result.update(output=str(final),sha256=sha256(final))
            save_json(out/'validation.json',result)
        elif a.command=='retarget':
            source=Path(a.source).resolve();target=Path(a.target).resolve()
            out=Path(a.output).resolve()
            if not source.is_file() or not target.is_file() or (a.mapping is not None and not Path(a.mapping).is_file()):
                raise ValueError('Source, target and mapping must be existing files')
            args=['--source',str(source),'--target',str(target)]
            args.extend(['--mapping',str(Path(a.mapping).resolve())] if a.mapping is not None else ['--same-rig',*a.same_rig])
            run_blender(a.blender,'retarget.py',args,out)
            final=out/'retarget.glb';result=GLB(final).validate()
            if not result['valid']:raise AssetError('; '.join(result['errors']))
            if a.same_rig and set(a.same_rig)!={c['name'] for c in result['clips']}:
                raise AssetError('Exported clips differ from the selected tracks')
            result.update(output=str(final),sha256=sha256(final));save_json(out/'validation.json',result)
        elif a.command=='quality':result=measure(a.asset,a.clips,a.fps,a.profile)
        elif a.command=='compare':result=compare(a.a,a.b,a.clips,a.fps,a.profile)
        if getattr(a,'out',None):save_json(a.out,result)
        print(json.dumps(result,ensure_ascii=False,indent=2))
        return 0
    except (ValueError,OSError,RuntimeError,subprocess.SubprocessError,KeyError,IndexError,wave.Error,EOFError) as e:
        print('ERROR: '+str(e),file=sys.stderr);return 2

if __name__=='__main__':raise SystemExit(main())
