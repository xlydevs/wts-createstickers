# wts-createstickers

**Pega un enlace y recibe un sticker.** [English](README.md)

[![CI](https://github.com/xlydevs/wts-createstickers/actions/workflows/ci.yml/badge.svg)](https://github.com/xlydevs/wts-createstickers/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

<p align="center"><img src="docs/demo.es.gif" width="460" alt="Demo: una foto, un enlace de X y uno de TikTok se convierten en stickers; para el vídeo con sonido una encuesta pregunta si mantener el audio"></p>
<p align="center"><sub>Demo simulada, con personas e imágenes inventadas.</sub></p>

wts-createstickers es un bot pequeño de WhatsApp. Le mandas una foto, un vídeo, un GIF o un enlace de X, TikTok o Instagram, y te contesta con el sticker. Funciona en tu ordenador, en un mini PC o en un móvil viejo, vinculado a tu WhatsApp igual que WhatsApp Web.

## Qué hace

- **Cualquier archivo:** fotos, vídeos, GIFs, e imágenes o vídeos enviados como documento.
- **Enlaces:** posts de X / Twitter (todas sus fotos y vídeos), vídeos de TikTok, reels, vídeos y fotos de Instagram, y enlaces directos a imágenes o vídeos.
- **Stickers con sonido:** si el vídeo tiene audio, el bot pregunta con una encuesta si lo quieres y manda el nuevo sticker con sonido de WhatsApp o uno sin sonido.
- **Sin comandos:** mandas la foto o el enlace y ya.
- **Tu forma o un cuadrado:** el sticker mantiene la forma original con bordes transparentes; escribe `cuadrado` (o `crop`) en el texto para rellenar el cuadrado.
- **Dentro de los límites de WhatsApp:** baja calidad, fotogramas y duración hasta que el sticker pesa lo que toca.
- **Solo donde quieras:** responde solo en los chats que indiques.
- **Se mantiene conectado:** reconecta solo, esperando cada vez un poco más, y se detiene limpio si cierras la sesión.

## Instalación

Necesitas **Node.js 22.18 o superior**, **ffmpeg** (con libwebp, como casi todas las versiones) y **yt-dlp**. Los comandos van en una terminal: en macOS, Spotlight → Terminal; en Windows, PowerShell (no `cmd`); en Linux, tu terminal.

```bash
# macOS
brew install node ffmpeg yt-dlp
# Debian / Ubuntu
sudo apt install nodejs npm ffmpeg && pipx install yt-dlp
# Windows
winget install OpenJS.NodeJS.LTS Gyan.FFmpeg yt-dlp.yt-dlp
```

Después:

```bash
git clone https://github.com/xlydevs/wts-createstickers.git
cd wts-createstickers
npm install
cp .env.example .env
npm start
```

La primera vez muestra un código QR. En WhatsApp abre **Ajustes → Dispositivos vinculados → Vincular un dispositivo** y escanéalo. Si no puedes escanear (por ejemplo, por SSH), pon tu número en `PAIRING_PHONE` dentro de `.env` y te dará un código para escribir.

Luego elige los chats:

1. Escribe `!id` en el grupo (o chat privado) donde quieras los stickers.
2. Copia el ID que responde en `ALLOWED_CHATS` dentro de `.env` (varios, separados por comas).
3. Reinicia el bot.

Para dejarlo en segundo plano en Linux tienes una unidad de systemd en [`deploy/`](deploy/wts-createstickers.service).

### O pega esto en tu agente de IA

```text
Configura wts-createstickers en este ordenador, desde https://github.com/xlydevs/wts-createstickers.
1. Instala Node.js 22.18+, ffmpeg y yt-dlp: macOS `brew install node ffmpeg yt-dlp`; Debian/Ubuntu `sudo apt install nodejs npm ffmpeg && pipx install yt-dlp`; Windows `winget install OpenJS.NodeJS.LTS Gyan.FFmpeg yt-dlp.yt-dlp`.
2. `git clone https://github.com/xlydevs/wts-createstickers && cd wts-createstickers && npm install && cp .env.example .env`
3. Ejecuta `npm start`, enséñame el código QR y espera mientras vinculo WhatsApp (Ajustes → Dispositivos vinculados). Si va por SSH, pon mi número en PAIRING_PHONE dentro de .env.
4. Después dime cómo añadir un chat permitido con !id y ALLOWED_CHATS. No cambies nada más ni envíes mensajes a nadie.
```

## Uso

En un chat permitido:

```text
(foto o GIF)                 → sticker
(vídeo)                      → sticker animado; si tiene sonido, una encuesta
                               pregunta "¿con audio?" y la respuesta decide
https://x.com/…/status/…     → un sticker por cada foto o vídeo del post
https://www.tiktok.com/…     → sticker animado (misma encuesta si tiene sonido)
https://www.instagram.com/…  → sticker del reel o de la foto
… cuadrado  /  … crop        → en el texto o junto al enlace: rellena el cuadrado
!ayuda                       → qué sabe hacer el bot
!id                          → el ID de este chat
```

El bot reacciona con ⏳ mientras trabaja, ✅ al terminar y ❌ (con el motivo) si falla. Los enlaces a otras webs los ignora.

Decide el primer voto de la encuesta, que luego se borra. Si nadie contesta en 3 minutos, manda el sticker sin sonido.

## Configuración

Todo va en `.env` ([ejemplo](.env.example)):

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `ALLOWED_CHATS` | vacío | IDs de los chats donde responde |
| `SOUND_STICKERS` | `ask` | Vídeos con sonido: `ask` (encuesta), `on` (siempre) u `off` |
| `PACK_NAME` | `wts-createstickers` | Nombre del pack en los stickers |
| `PACK_AUTHOR` | `github.com/xlydevs/wts-createstickers` | Autor en los stickers |
| `BOT_LANG` | `es` | Idioma de las respuestas: `es` o `en` |
| `MAX_VIDEO_SECONDS` | `8` | Duración máxima del sticker animado (1–10) |
| `CONCURRENCY` | `2` | Stickers que hace a la vez |
| `PAIRING_PHONE` | vacío | Vincular con código en vez de QR |
| `AUTH_DIR` | `auth` | Dónde guarda la sesión de WhatsApp |
| `FFMPEG_BIN`, `YTDLP_BIN` | del `PATH` | Ruta a los programas |

## Cómo funciona

| Origen | Cómo se lee |
|---|---|
| Archivos de WhatsApp | Se descargan de WhatsApp y se convierten con ffmpeg |
| X / Twitter | API pública de [FxTwitter](https://github.com/FixTweet/FxTwitter), con yt-dlp de reserva |
| TikTok | yt-dlp |
| Instagram | yt-dlp; en posts de fotos, la imagen de vista previa |
| Enlaces directos | Descarga normal |

Cada sticker es un WebP de 512×512: hasta 100 KB los fijos y 500 KB los animados, como exige WhatsApp.

Los stickers con sonido son nuevos en WhatsApp y Baileys aún no los soporta, así que el bot los monta él: sube el audio (Ogg/Opus mono, tan largo como la animación) junto al sticker y lo engancha en el campo nuevo `audioStickerMessage`. Lo tienes en [`src/whatsapp/sound-sticker.ts`](src/whatsapp/sound-sticker.ts).

Lo que no funciona, y por qué:

- **De los carruseles de Instagram solo sale la primera foto.** Sin cuenta, Instagram solo enseña esa. Los vídeos de un carrusel sí salen.
- **Posts y cuentas privadas** no se pueden leer.
- **Las presentaciones de fotos de TikTok** aún no las soporta yt-dlp.
- **Los stickers con sonido necesitan un WhatsApp reciente.** Aún se están desplegando; quien no los tenga puede no ver nada o ver un mensaje no compatible. Si te da problemas, vota "sin audio" o pon `SOUND_STICKERS=off`.
- **Los animados son cortos:** los clips largos no caben en el límite de tamaño de WhatsApp (10 s como mucho, a menudo menos).

Si los enlaces dejan de ir, actualiza yt-dlp primero (`yt-dlp -U` o `pipx upgrade yt-dlp`): las webs cambian a menudo.

## Privacidad y riesgos

El bot solo lee los mensajes de los chats que permitas, no guarda nada después de mandar el sticker y no habla con más servidores que WhatsApp y las webs de los enlaces que mandes. La carpeta `auth` es tu sesión de WhatsApp: no la compartas.

Usa [Baileys](https://github.com/WhiskeySockets/Baileys), un cliente no oficial de WhatsApp Web. WhatsApp no permite clientes no oficiales, así que hay cierto riesgo de que bloqueen el número; con un número secundario estás más tranquilo.

## Desarrollo

```bash
npm install
npm test           # node:test; los de conversión se saltan si ffmpeg no trae libwebp
npm run typecheck  # tsc, sin compilar: Node ejecuta el TypeScript directamente
npm run demo       # vuelve a grabar docs/demo.gif y docs/demo.es.gif (necesita Chrome y ffmpeg)
```

La demo es un chat con guion en [`scripts/demo/chat.html`](scripts/demo/chat.html), grabado fotograma a fotograma; vuelve a grabarla cuando cambie lo que hace el bot.

Mapa del código:

| Ruta | Qué hay |
|---|---|
| `src/main.ts` | Arranque: config, bot, conexión, apagado |
| `src/bot.ts` | Decide qué convertir y responde |
| `src/whatsapp/` | Conexión, reconexión, lectura de mensajes y stickers con sonido |
| `src/sources/` | Enlaces: X, TikTok, Instagram, archivos directos, yt-dlp |
| `src/stickers/` | Conversión con ffmpeg y metadatos del pack |

## Licencia

[MIT](LICENSE)
