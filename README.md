# Observatorio Galáctico

Un universo en miniatura que vive solo. En él crecen tres civilizaciones, Aethel, Kryll y Vesper, que al principio no saben que existen las demás. Tú las miras desde fuera, y de vez en cuando metes mano.

## Arrancarlo

Hace falta [Node.js](https://nodejs.org). La primera vez, desde esta carpeta:

```powershell
npm install --legacy-peer-deps
```

Y cada vez que quieras jugar:

```powershell
npm run dev
```

Después abre <http://localhost:3000>. La partida se guarda sola en ese navegador.

Si lo bajas de GitHub, hazlo con `git clone` y con [Git LFS](https://git-lfs.com) (ya viene con Git para Windows). Con el botón «Download ZIP» puede faltar la voz de Vesper, que pesa más de 100 MB.

## Las dos formas de jugar

- **Modo libre.** El universo avanza a la velocidad que elijas. El tiempo se para cuando ocurre algo importante. Puedes influir en ellas, abrir agujeros de gusano, hacerlas hablar o aceptar un **reto**: conseguir algo antes de una fecha interviniendo muy pocas veces.
- **Modo guardián.** Algo enorme viene hacia la galaxia y tienes unos siglos para prepararlas. Hay decisiones, diez minijuegos y una batalla final. Se puede perder.

## Las IA locales (opcional)

Con [Ollama](https://ollama.com) abierto y estos modelos descargados, cada civilización usa su propia IA. No sale nada de tu ordenador.

| Civilización | Modelo |
| --- | --- |
| Aethel | `gemma3:4b` |
| Kryll | `qwen2.5:3b` |
| Vesper | `llama3.2:3b` |

Se activan con el botón «Sin IA» de arriba. La IA decide qué hace cada gobierno, de qué habla en las llamadas y qué postura defiende. Las frases salen de textos escritos a mano, y la IA les da algún retoque: los modelos tan pequeños, escribiendo con total libertad, se contradicen. Sin IA, todo eso lo decide el propio programa.

## Dónde está cada cosa

| Carpeta | Qué hay |
| --- | --- |
| `src/sim` | La simulación: historia, decisiones, modo guardián, llamadas, retos |
| `src/render` | Todo lo que se ve en 3D |
| `src/games` | Las reglas de los minijuegos |
| `src/components` | Ventanas, paneles y botones |
| `src/ui` | Textos, sonido, preferencias y partidas guardadas |
| `voces` | Las voces de las llamadas, sin conexión. Las buenas (neuronales) están en `voces/motor` y necesitan Windows de 64 bits; si falta esa carpeta se usan las de Windows |
| `copias` | Copias del código de antes de cambios grandes |

Para cambiar lo que dicen y piensan:

- `src/sim/callTexts.ts`: saludos, charlas y asuntos de las llamadas.
- `src/ui/moments.ts`: qué escena le toca a cada decisión y a cada suceso. Las de los sucesos están en `src/render/scenes/events.ts`.
- `src/sim/whispers.ts`: lo que puedes susurrar en una llamada y cómo reaccionan.
- `src/sim/talks.ts`: lo que opinan de la amenaza y de ti.
- `src/sim/musings.ts`: lo que piensa cada gobierno.

## De quién son las voces

Lo que hay en `voces/motor` es de otras personas y conserva su licencia:

| Qué | De dónde sale | Licencia |
| --- | --- | --- |
| Voz de Kryll | [Piper](https://huggingface.co/rhasspy/piper-voices), voz «davefx», con grabaciones de [NabuCasa](https://github.com/NabuCasa/voice-datasets) | Grabaciones: CC0 |
| Voz de Aethel | Piper, voz «sharvard», con el [Sharvard Corpus](https://datashare.ed.ac.uk/handle/10283/574) | Grabaciones: [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| Voz de Vesper | Piper, voz «daniela», entrenada por [larcanio](https://huggingface.co/larcanio/piper-voices) con [OpenSLR 61](https://www.openslr.org/61/) | Grabaciones: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Motor | [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | Apache 2.0 |
| Pronunciación | [eSpeak NG](https://github.com/espeak-ng/espeak-ng) | GPL 3.0 |

La ficha de cada voz está en su carpeta, en `MODEL_CARD`.
