# wts-createstickers

**Pega un enlace y recibe un sticker.** [English](README.md)

wts-createstickers es un bot pequeño de WhatsApp. Le mandas una foto, un vídeo, un GIF o un enlace de X, TikTok o Instagram, y te contesta con el sticker. Funciona en tu ordenador, en un mini PC o en un móvil viejo, vinculado a tu WhatsApp igual que WhatsApp Web.

## Qué hace

- **Cualquier archivo:** fotos, vídeos, GIFs, e imágenes o vídeos enviados como documento.
- **Enlaces:** posts de X / Twitter (todas sus fotos y vídeos), vídeos de TikTok, reels, vídeos y fotos de Instagram, y enlaces directos a imágenes o vídeos.
- **Responder para convertir:** contesta a cualquier mensaje con `!s` y convierte lo que tenga.
- **Tu forma o un cuadrado:** el sticker mantiene la forma original con bordes transparentes; `!s crop` rellena el cuadrado.
- **Dentro de los límites de WhatsApp:** baja calidad, fotogramas y duración hasta que el sticker pesa lo que toca.
- **Solo donde quieras:** responde solo en los chats que indiques, en automático o solo con `!s`.
- **Se mantiene conectado:** reconecta solo, esperando cada vez un poco más, y se detiene limpio si cierras la sesión.

## Instalación

Necesitas **Node.js 22.18 o superior**, **ffmpeg** (con libwebp, como casi todas las versiones) y **yt-dlp**.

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

## Uso

En un chat permitido:

```text
(foto, vídeo o GIF)          → sticker
https://x.com/…/status/…     → un sticker por cada foto o vídeo del post
https://www.tiktok.com/…     → sticker animado
https://www.instagram.com/…  → sticker del reel o de la foto
!s                           → respondiendo: convierte el mensaje citado
!s crop                      → igual, recortado en cuadrado
!s https://cualquier-web/…   → prueba con otro enlace (lo que soporte yt-dlp)
!ayuda                       → qué sabe hacer el bot
!id                          → el ID de este chat
```

El bot reacciona con ⏳ mientras trabaja, ✅ al terminar y ❌ (con el motivo) si falla.

Con `AUTO_STICKER=off` ignora las fotos y enlaces sueltos y solo responde a `!s`, que va mejor en grupos con mucho movimiento.

## Configuración

Todo va en `.env` ([ejemplo](.env.example)):

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `ALLOWED_CHATS` | vacío | IDs de los chats donde responde |
| `AUTO_STICKER` | `on` | Convertir todo, o solo con `!s` |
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
| Cualquier otro (`!s <enlace>`) | yt-dlp |

Cada sticker es un WebP de 512×512: hasta 100 KB los fijos y 500 KB los animados, como exige WhatsApp.

Lo que no funciona, y por qué:

- **De los carruseles de Instagram solo sale la primera foto.** Sin cuenta, Instagram solo enseña esa. Los vídeos de un carrusel sí salen.
- **Posts y cuentas privadas** no se pueden leer.
- **Las presentaciones de fotos de TikTok** aún no las soporta yt-dlp.
- **Los animados no tienen sonido y son cortos:** los stickers de WhatsApp no llevan audio, y los clips largos no caben en el límite de tamaño.

Si los enlaces dejan de ir, actualiza yt-dlp primero (`yt-dlp -U` o `pipx upgrade yt-dlp`): las webs cambian a menudo.

## Privacidad y riesgos

El bot solo lee los mensajes de los chats que permitas, no guarda nada después de mandar el sticker y no habla con más servidores que WhatsApp y las webs de los enlaces que mandes. La carpeta `auth` es tu sesión de WhatsApp: no la compartas.

Usa [Baileys](https://github.com/WhiskeySockets/Baileys), un cliente no oficial de WhatsApp Web. WhatsApp no permite clientes no oficiales, así que hay cierto riesgo de que bloqueen el número; con un número secundario estás más tranquilo.

## Desarrollo

```bash
npm install
npm test           # node:test; los de conversión se saltan si ffmpeg no trae libwebp
npm run typecheck  # tsc, sin compilar: Node ejecuta el TypeScript directamente
```

Mapa del código:

| Ruta | Qué hay |
|---|---|
| `src/main.ts` | Arranque: config, bot, conexión, apagado |
| `src/bot.ts` | Decide qué convertir y responde |
| `src/whatsapp/` | Conexión, reconexión y lectura de mensajes |
| `src/sources/` | Enlaces: X, TikTok, Instagram, archivos directos, yt-dlp |
| `src/stickers/` | Conversión con ffmpeg y metadatos del pack |

## Licencia

[MIT](LICENSE)
