# wts-createstickers

**Paste a link, get a sticker.** [Español](README.es.md)

wts-createstickers is a small WhatsApp bot. Send it a photo, a video, a GIF or a link from X, TikTok or Instagram, and it replies with the sticker. It runs on your own computer, a mini PC or an old phone, linked to your WhatsApp like WhatsApp Web.

## Features

- **Any media:** photos, videos, GIFs, and images or videos sent as documents.
- **Links:** X / Twitter posts (every photo and video), TikTok videos, Instagram reels, videos and photo posts, and direct links to image or video files.
- **Reply to convert:** answer any message with `!s` to turn what it has into a sticker.
- **Your shape or a square:** stickers keep the original shape with transparent borders; `!s crop` fills the square instead.
- **Fits WhatsApp's limits:** quality, frame rate and length step down until the sticker is light enough.
- **Only where you want it:** the bot answers only in the chats you list, automatically or only with `!s`.
- **Stays connected:** reconnects on its own with backoff, and stops cleanly if the session is closed.

## Install

You need **Node.js 22.18 or newer**, **ffmpeg** (with libwebp, as most builds are) and **yt-dlp**.

```bash
# macOS
brew install node ffmpeg yt-dlp
# Debian / Ubuntu
sudo apt install nodejs npm ffmpeg && pipx install yt-dlp
# Windows
winget install OpenJS.NodeJS.LTS Gyan.FFmpeg yt-dlp.yt-dlp
```

Then:

```bash
git clone https://github.com/xlydevs/wts-createstickers.git
cd wts-createstickers
npm install
cp .env.example .env
npm start
```

The first time it prints a QR code. In WhatsApp open **Settings → Linked devices → Link a device** and scan it. If you can't scan (for example over SSH), set `PAIRING_PHONE` in `.env` to your number and it prints a code to type instead.

Then pick the chats:

1. Send `!id` in the group (or private chat) where you want stickers.
2. Copy the ID it replies with into `ALLOWED_CHATS` in `.env` (several separated by commas).
3. Restart the bot.

To keep it running in the background on Linux, use the systemd unit in [`deploy/`](deploy/wts-createstickers.service).

## Usage

In an allowed chat:

```text
(photo, video or GIF)        → sticker
https://x.com/…/status/…     → one sticker per photo or video in the post
https://www.tiktok.com/…     → animated sticker
https://www.instagram.com/…  → sticker from the reel or photo
!s                           → as a reply: convert the quoted message
!s crop                      → same, cropped to a square
!s https://any-site/…        → try any other link (anything yt-dlp supports)
!ayuda  /  !help             → what the bot can do
!id                          → this chat's ID
```

The bot reacts ⏳ while it works, ✅ when done and ❌ (with a short reason) if it fails.

With `AUTO_STICKER=off` it ignores plain photos and links and only answers `!s`, which suits busy groups.

## Configuration

Everything lives in `.env` ([example](.env.example)):

| Variable | Default | What it does |
|---|---|---|
| `ALLOWED_CHATS` | empty | Chat IDs the bot answers in |
| `AUTO_STICKER` | `on` | Convert everything, or only on `!s` |
| `PACK_NAME` | `wts-createstickers` | Pack name shown on stickers |
| `PACK_AUTHOR` | `github.com/xlydevs/wts-createstickers` | Author shown on stickers |
| `BOT_LANG` | `es` | Reply language: `es` or `en` |
| `MAX_VIDEO_SECONDS` | `8` | Longest animated sticker (1–10) |
| `CONCURRENCY` | `2` | Stickers made at the same time |
| `PAIRING_PHONE` | empty | Link with a code instead of a QR |
| `AUTH_DIR` | `auth` | Where the WhatsApp session is kept |
| `FFMPEG_BIN`, `YTDLP_BIN` | from `PATH` | Paths to the programs |

## How it works

| Source | How it's read |
|---|---|
| WhatsApp media | Downloaded from WhatsApp and converted with ffmpeg |
| X / Twitter | Public [FxTwitter](https://github.com/FixTweet/FxTwitter) API, yt-dlp as fallback |
| TikTok | yt-dlp |
| Instagram | yt-dlp; photo posts fall back to the post's preview image |
| Direct file links | Plain download |
| Anything else (`!s <link>`) | yt-dlp |

Every sticker is a 512×512 WebP: up to 100 KB for still ones and 500 KB for animated ones, as WhatsApp requires.

What doesn't work, and why:

- **Instagram carousels give only the first photo.** Without an account Instagram only exposes that one. Videos in carousels do come through.
- **Private posts and accounts** can't be read.
- **TikTok photo slideshows** aren't supported by yt-dlp yet.
- **Animated stickers are silent and short:** WhatsApp stickers have no sound, and longer clips don't fit the size limit.

If links stop working, update yt-dlp first (`yt-dlp -U` or `pipx upgrade yt-dlp`): sites change often.

## Privacy and risks

The bot only reads messages in the chats you allow, keeps nothing after sending the sticker, and talks to no server except WhatsApp and the sites of the links you send. The `auth` folder is your WhatsApp session: don't share it.

It uses [Baileys](https://github.com/WhiskeySockets/Baileys), an unofficial WhatsApp Web client. WhatsApp doesn't allow unofficial clients, so there is some risk of the number being banned; a secondary number is safer.

## Development

```bash
npm install
npm test           # node:test; conversion tests skip if ffmpeg lacks libwebp
npm run typecheck  # tsc, no build step: Node runs the TypeScript directly
```

Code map:

| Path | What's there |
|---|---|
| `src/main.ts` | Entry point: config, bot, connection, shutdown |
| `src/bot.ts` | Decides what to convert and replies |
| `src/whatsapp/` | Connection, reconnection and message parsing |
| `src/sources/` | Links: X, TikTok, Instagram, direct files, yt-dlp |
| `src/stickers/` | ffmpeg conversion and sticker-pack metadata |

## License

[MIT](LICENSE)
