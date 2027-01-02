"""Entry point of the local engine. Reading GLB files does not need Node."""
from importlib.util import find_spec
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def preparar(home):
    motor = Path(os.getenv('OCTORIG_OCTOLUZ', Path(__file__).resolve().parents[1] / 'octoluz')).resolve()
    node = shutil.which('node')
    if not node:
        raise ValueError('Install Node.js 22.16 or later from https://nodejs.org')
    if not (motor / 'mcp.js').is_file():
        raise ValueError('The octoluz folder is missing. Run OctoRig from a copy of its repository.')
    if not (motor / 'node_modules' / 'three').is_dir():
        raise ValueError(f'Run once: npm ci --prefix "{motor}"')
    entorno = dict(os.environ, OCTOLUZ_HOME=str(Path(home).resolve()), OCTORIG_PYTHON=sys.executable)
    entorno.setdefault('OCTOLUZ_PYTHON', sys.executable)
    return node, motor, entorno


def iniciar(home, todas=False):
    node, motor, entorno = preparar(home)
    if todas:
        entorno['OCTOLUZ_TOOLS'] = 'all'
    return subprocess.call([node, str(motor / 'mcp.js')], cwd=motor.parent, env=entorno)


def encargar(motor, herramienta, pedido):
    """Run one engine task. Returns its exit code and its report."""
    node, carpeta_motor, entorno = motor
    with tempfile.TemporaryDirectory() as carpeta:
        entrada, informe = Path(carpeta) / 'request.json', Path(carpeta) / 'result.json'
        entrada.write_text(json.dumps(pedido), encoding='utf-8')
        codigo = subprocess.call([node, str(carpeta_motor / 'scripts' / 'ia.js'), herramienta, '@' + str(entrada), str(informe)],
                                 cwd=carpeta_motor.parent, env=entorno, stdout=subprocess.DEVNULL)
        return codigo, None if codigo else json.loads(informe.read_text(encoding='utf-8'))


def entregar(toma, destino):
    """Copy the files of a finished task next to the user's work."""
    for clave in ('video', 'glb'):
        if toma.get(clave):
            toma[clave] = str(shutil.copyfile(toma[clave], destino.with_name(destino.name + Path(toma[clave]).suffix)))
    return toma


def carpeta_salida(a):
    salida = Path(a.output).resolve()
    salida.mkdir(parents=True, exist_ok=True)
    return salida


def vestir(a):
    """One static character in, a GLB with a skeleton and actions out."""
    motor = preparar(a.home)
    pedido = dict(character=str(Path(a.character).resolve()))
    if a.actions:
        pedido['actions'] = a.actions
    if a.height:
        pedido['height'] = a.height
    codigo, toma = encargar(motor, 'octorig_rig', pedido)
    if codigo:
        raise RuntimeError('The character could not be rigged. The reason is shown above.')
    return entregar(toma, carpeta_salida(a) / (Path(a.character).stem + '-rigged'))


def tripulacion(a):
    out = Path(a.output).absolute()
    if out.exists() or out.is_symlink():
        raise ValueError('A new destination is required')
    if not (24 <= a.fps <= 60 and 0 <= a.sea <= 1 and 2.6 <= a.alarm <= 3.5):
        raise ValueError('Expected 24–60 fps, sea 0–1 and alarm 2.6–3.5 seconds')
    request = dict(role=a.role, alarm=a.alarm, sea=a.sea, fps=a.fps)
    for name in ('character', 'run_bvh', 'dodge_bvh'):
        value = getattr(a, name)
        if value:
            request[name] = str(Path(value).resolve(strict=True))
    code, take = encargar(preparar(a.home), 'octorig_crew', request)
    if code:
        raise RuntimeError('Cannot direct this crew. Check the rig and BVH files.')
    out.mkdir(parents=True)
    for key, name in [('timing', 'crew.json'), ('glb', a.role + '.glb')]:
        if key in take:
            take[key] = str(shutil.copyfile(take[key], out / name))
    return take


def suspense(a):
    """Keep the original actions. Every take gets its own directory."""
    if not 3 <= a.reveal <= 12 or not .1 <= a.intensity <= 1:
        raise ValueError('Expected reveal in [3,12] and intensity in [0.1,1]')
    out = Path(a.output).absolute()
    if out.exists() or out.is_symlink():
        raise ValueError('A new destination is required')
    request = dict(character=str(Path(a.character).resolve()), reveal=a.reveal, intensity=a.intensity)
    if a.air:
        keys = json.loads(Path(a.air).read_text(encoding='utf-8-sig'))
        if isinstance(keys, dict):
            keys = keys.get('air')
        if not isinstance(keys, list):
            raise ValueError('Expected an air array')
        request['air'] = keys
    if a.morph is not None:
        request['morph'] = a.morph
    code, take = encargar(preparar(a.home), 'octorig_suspense', request)
    if code:
        raise RuntimeError('Cannot direct this character. Check the rig and morph names above.')
    out.mkdir(parents=True)
    for key, name in [('glb','suspense.glb'), ('wav','breath.wav'), ('timing','timing.json')]:
        take[key] = str(shutil.copyfile(take[key], out / name))
    return take


def hablar(a):
    """One character and one recording in, a video and a talking GLB out."""
    motor = node, carpeta_motor, entorno = preparar(a.home)
    if not (entorno.get('OCTOLUZ_FFMPEG') or shutil.which('ffmpeg')):
        raise ValueError('Install FFmpeg from https://ffmpeg.org/download.html and open the terminal again')
    if entorno['OCTOLUZ_PYTHON'] == sys.executable and not (find_spec('cv2') and find_spec('onnxruntime')):
        raise ValueError('Run once: python -m pip install -e ".[vision]"')
    pedido = dict(character=str(Path(a.character).resolve()), voice=str(Path(a.voice).resolve()),
                  text=a.text, lang=a.lang, video=not a.no_video)
    if a.height:
        pedido['height'] = a.height
    if a.mood:
        pedido['mood'] = a.mood
    salida, nombre = carpeta_salida(a), Path(a.character).stem
    foto = salida / (nombre + '-face.png')

    def retratar():
        vista = subprocess.run([node, str(carpeta_motor / 'scripts' / 'frente.js'), pedido['character'], str(foto)],
                               cwd=carpeta_motor.parent, env=entorno, capture_output=True, text=True, encoding='utf-8')
        if vista.returncode:
            raise RuntimeError(vista.stderr.strip())
        return vista.stdout.strip()

    if a.face:
        pedido['guide'] = dict(hash=retratar(), ojos=a.face[:2], boca=a.face[2])
    codigo, toma = encargar(motor, 'octorig_talk', pedido)
    if codigo == 3 and not a.face:
        retratar()
        raise RuntimeError(f'Open {foto} and note the pixels of both eyes, from left to right, and of the mouth. '
                           'Then repeat the command with your numbers: --face 262,398 506,398 386,600')
    if codigo:
        raise RuntimeError('The character could not be animated. The reason is shown above.')
    return entregar(toma, salida / (nombre + '-talk'))
