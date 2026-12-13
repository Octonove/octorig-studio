# Una frase en español, tres interpretaciones

Prueba «Yo no tengo miedo» con tu personaje. Primero presume delante del micrófono. Después intenta que el león no se despierte. En la tercera toma descubre que el león se ha escapado.

Este ejemplo reúne el guion usado para las pruebas de voz de Lucio y las marcas de boca ajustadas a mano para esas tres tomas. Puedes usar los archivos con otro personaje. Las expresiones, el movimiento del cuerpo, la cámara y la mezcla se trabajan aparte.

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

Los dos archivos JSON de este ejemplo se ofrecen bajo la licencia MIT del repositorio. El personaje, las voces grabadas y los pesos de los modelos no se distribuyen aquí.
