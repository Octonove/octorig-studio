# Una frase en español, tres interpretaciones

Prueba «Yo no tengo miedo» con tu personaje. Primero presume delante del micrófono. Después intenta que el león no se despierte. En la tercera toma descubre que el león se ha escapado.

Este ejemplo reúne el guion usado para las pruebas de voz de Lucio y las marcas de boca ajustadas a mano para esas tres tomas. Puedes usar los archivos con otro personaje. Las expresiones, el movimiento del cuerpo, la cámara y la mezcla se trabajan aparte.

Para montar la escena larga con las dos voces, prepara el entorno del apartado 1 y pasa a los [apartados 4](#4-dale-al-director-una-voz-de-españa) y [5](#5-interpreta-la-escena-de-23-segundos).

## 1. Dirige la voz

Desde la raíz del repositorio, prepara [el entorno de voz, los pesos locales de Qwen3-TTS CustomVoice 1.7B y Rhubarb](../../docs/FACE.md#direct-a-local-voice). Sustituye `PATH_TO_RHUBARB` por la ruta del ejecutable. Elige carpetas de salida nuevas. Para montar los fragmentos necesitas también FFmpeg.

```console
python -m octorig speech --qwen ".local/Qwen3-TTS-12Hz-1.7B-CustomVoice" --rhubarb "PATH_TO_RHUBARB" --speaker Aiden --language Spanish --script examples/acting-es/lines.json --seed 321 --output jobs/acting-es
```

Escucha `jobs/acting-es/speech.wav`. [El guion](lines.json) incluye dos réplicas de prueba que no usaremos. Conservamos el orden porque la semilla se aplica una vez a toda la sesión. Cambiar una línea puede cambiar las siguientes. El timbre, el acento y los tiempos varían según la ejecución y el equipo.

| Línea | Inicio en la pista original | Dirección | Qué mirar en la cara |
| --- | --- | --- | --- |
| 1 | 0 s | Presume de valiente | Sostén la mirada y marca la primera palabra. |
| 3 | 11 s | Susurra para no despertar al león | Acércate al micro. Escucha el aire entre sílabas. |
| 4 | 17 s | La voz se quiebra de miedo | Deja descansar la mandíbula en la pausa después de «Yo». |

## 2. Compara las tomas

El siguiente corte conserva la velocidad y deja un poco de aire entre frases. Antes de usarlo comprueba que cada frase cabe en su tramo. Si cambia la duración, ajusta los límites al oído.

```console
ffmpeg -n -i jobs/acting-es/speech.wav -filter_complex "[0:a]asplit=3[a][b][c];[a]atrim=start=0:end=2,asetpts=PTS-STARTPTS[x];[b]atrim=start=11:end=13.5,asetpts=PTS-STARTPTS[y];[c]atrim=start=17:end=21,asetpts=PTS-STARTPTS[z];[x][y][z]concat=n=3:v=0:a=1[out]" -map "[out]" -c:a pcm_s16le jobs/acting-es/takes.wav
```

Con esos límites, la pista dura 8,5 segundos. Las tomas empiezan en 0, 2 y 4,5 segundos. Analiza la voz aislada para evitar que la boca se mueva con otra persona o con los efectos.

```console
python -m octorig speech --rhubarb "PATH_TO_RHUBARB" --input jobs/acting-es/takes.wav --output jobs/acting-es-phonetic
```

## 3. Comprueba los labios

Usa `jobs/acting-es-phonetic/cues.json` con [tu GLB preparado](../../docs/FACE.md#speech-on-a-glb-clip) o [tu personaje en Blender](../../docs/FACE.md#combine-with-movement). Reproduce `takes.wav` desde el principio. Necesitas un personaje con controles de boca y su perfil. El archivo GLB no incluye sonido.

Prueba también [las marcas revisadas](cues.json) con el montaje de 8,5 segundos. En nuestras tomas, la **m** de «miedo» cierra los labios en 0,56, 3,05 y 6,57 segundos. La forma A corresponde a los labios juntos. Si oyes la **m** antes o después del cierre, mueve el intervalo y ajusta los vecinos sin solaparlos. Las marcas son una referencia para estas tomas concretas.

Para adaptar el ejercicio, cambia `text` e `instruct` en tu copia de `lines.json`. Mantén la voz y cambia una intención cada vez. Vuelve a obtener las marcas con tu nuevo audio. Para usar [una grabación propia](../../docs/FACE.md#piper-and-recorded-audio), pasa directamente al análisis de la pista de voz.

## 4. Dale al director una voz de España

Puedes hacer esta parte por separado. El director habla por el interfono mientras el personaje escucha con la boca cerrada. La pronunciación de la **c** de «Lucio» viene de la voz española que elegimos. El filtro solo cambia el sonido del interfono.

Usa el [entorno de Piper de OctoRig](../../docs/FACE.md#piper-and-recorded-audio) con `onnx` y FFmpeg. Descarga [davefx medium (es_ES)](https://huggingface.co/rhasspy/piper-voices/tree/main/es/es_ES/davefx/medium) y deja `es_ES-davefx-medium.onnx` y `es_ES-davefx-medium.onnx.json` juntos en `voices/`. La ficha actual de la voz pide Piper 1.5 o superior. En la prueba usamos `piper-tts` 1.4.1 con la adaptación de OctoRig para este modelo concreto.

Desde la raíz del proyecto, genera los dos avisos en carpetas nuevas. Las exclamaciones dan más energía a «Eso es» y los puntos suspensivos dejan respirar al director antes de la indicación.

```console
python -m octorig speech --model voices/es_ES-davefx-medium.onnx --text "¡Muy bien, Lucio! Ahora… sin despertar al león." --output jobs/director-1
python -m octorig speech --model voices/es_ES-davefx-medium.onnx --text "¡Eso es! Y ahora… como si se hubiera escapado." --output jobs/director-2
```

Escucha cada `speech.wav` antes de recortarlo. En nuestras tomas la primera **m** empieza a los 0,31 s y la **e** de «Eso» a los 0,22 s. Comprueba el primer sonido en cada `cues.json`. Si empieza antes del corte, reduce el valor de `atrim` para conservarlo.

Este es el montaje del interfono. Recorta el silencio inicial, ajusta el ritmo sin cambiar el tono y coloca los avisos a 1,90 y 8,85 s desde el comienzo de la escena. El silencio entre ambos es intencionado.

```console
ffmpeg -n -i jobs/director-1/speech.wav -i jobs/director-2/speech.wav -filter_complex "[0:a]atrim=start=0.20,asetpts=PTS-STARTPTS,atempo=0.94,adelay=1900:all=1[a];[1:a]atrim=start=0.12,asetpts=PTS-STARTPTS,atempo=0.92,adelay=8850:all=1[b];[a][b]amix=inputs=2:normalize=0,highpass=f=194,lowpass=f=5410,equalizer=f=2300:t=q:w=1.2:g=1.5,aresample=48000[out]" -map "[out]" -c:a pcm_s16le jobs/director.wav
```

Coloca `jobs/director.wav` en una pista aparte desde el segundo cero. Para repetir el diálogo largo, coloca las tomas originales 1, 3 y 4 del personaje a 0,25, 6,75 y 14,25 s. Deja hueco para que termine cada aviso. Si cambias el texto, ajusta los retardos de `adelay` en milisegundos. Para animar la boca usa solo la voz aislada del personaje y vuelve a calcular las marcas de esa pista. Las marcas de 8,5 s del apartado 3 corresponden al montaje corto.

## 5. Interpreta la escena de 23 segundos

Para este montaje mantenemos la misma voz de Lucio al presumir, susurrar y perder la calma. La pista del director del apartado 4 encaja en los silencios. Puedes probar la escena con tu propio personaje.

**Dale al actor una frase de entrada.** En la primera toma le pedimos «¡Qué dices, hombre! ¡Yo no tengo miedo!». En la segunda, «Silencio, por favor… Yo no tengo miedo». Corta las frases de entrada después de grabar. Escucha cómo cambia el arranque de «yo» aunque las palabras que quedan sean las mismas.

Buscamos una entonación de España. Aiden es una voz sintética multilingüe y el acento puede variar entre tomas. Escucha en especial la pronunciación de «yo», la pausa antes de «no» y la pregunta final.

### Genera y elige

Usa el entorno del apartado 1. Los dos guiones conservan las pruebas previas a cada toma elegida porque la semilla se aplica al guion completo. Puedes leer [las indicaciones para la cabina](cabina-es.json) y [las del miedo](miedo-es.json) antes de generar.

```console
python -m octorig speech --qwen ".local/Qwen3-TTS-12Hz-1.7B-CustomVoice" --rhubarb "PATH_TO_RHUBARB" --speaker Aiden --language Spanish --script examples/acting-es/cabina-es.json --seed 129 --output jobs/lucio-tomas
python -m octorig speech --qwen ".local/Qwen3-TTS-12Hz-1.7B-CustomVoice" --rhubarb "PATH_TO_RHUBARB" --speaker Aiden --language Spanish --script examples/acting-es/miedo-es.json --seed 2635 --output jobs/lucio-miedo
```

### Monta la voz aislada

Comprueba los cortes en cada `speech.wav` antes de usar este montaje. Adapta `atrim` a tus grabaciones si difieren, mantén el principio de cada consonante y asegúrate de que las réplicas no se pisan. Los retardos de `adelay` van en milisegundos. La referencia usa estas posiciones.

| Interpretación | Pista y línea | Recorte en segundos | Entrada en escena |
| --- | --- | --- | --- |
| Seguro de sí mismo | Cabina 1 | 1,34–2,40 | 0,25 s |
| Sin despertar al león | Cabina 2 | 9,65–11,20 | 6,75 s |
| Asustado | Miedo 7 | 45,26–48,40 | 14,25 s |
| «Vale… ¿y por dónde se sale de aquí?» | Cabina 4 | 22,00–22,62 y 22,86–24,65 | 19,75 s |

```console
ffmpeg -n -i jobs/lucio-tomas/speech.wav -i jobs/lucio-miedo/speech.wav -filter_complex "[0:a]asplit=4[a][b][d][e];[a]atrim=start=1.34:end=2.40,asetpts=PTS-STARTPTS,adelay=250:all=1[seguro];[b]atrim=start=9.65:end=11.20,asetpts=PTS-STARTPTS,adelay=6750:all=1[bajo];[1:a]atrim=start=45.26:end=48.40,asetpts=PTS-STARTPTS,adelay=14250:all=1[miedo];[d]atrim=start=22:end=22.62,asetpts=PTS-STARTPTS[vale];[e]atrim=start=22.86:end=24.65,asetpts=PTS-STARTPTS[pregunta];[vale][pregunta]concat=n=2:v=0:a=1,adelay=19750:all=1[salida];[seguro][bajo][miedo][salida]amix=inputs=4:normalize=0,apad=whole_dur=23[voz]" -map "[voz]" -c:a pcm_s16le jobs/lucio-23s.wav
python -m octorig speech --rhubarb "PATH_TO_RHUBARB" --input jobs/lucio-23s.wav --output jobs/lucio-fonemas
```

Pon `jobs/lucio-23s.wav` y, si lo generaste, `jobs/director.wav` en canales separados desde el segundo cero. Para animar a Lucio usa solo `jobs/lucio-fonemas/cues.json`. En la pausa larga de la tercera toma deja que se note la respiración.

### Revisa la eme de «miedo»

Compara las marcas automáticas con [las 69 marcas revisadas para los 23 s](cues-23s.json). En estas tomas los labios se cierran de 0,74 a 0,83 s, de 7,59 a 7,70 s y de 16,50 a 16,60 s. A 24 fotogramas por segundo, contando desde cero, comprueba los fotogramas 19, 184 y 397. Si tu voz cambia, mueve los cierres para que coincidan con el sonido y revisa también la **p** de «por». Las marcas cortas del apartado 3 solo sirven para aquel corte de 8,5 segundos.

Los archivos JSON de este ejemplo se ofrecen bajo la licencia MIT del repositorio. El personaje, las voces grabadas y los pesos de los modelos no se distribuyen aquí.
