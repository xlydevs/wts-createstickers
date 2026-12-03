# wts-createstickers

**Paste a link, get a sticker.** [Español](README.es.md)

[![CI](https://github.com/xlydevs/wts-createstickers/actions/workflows/ci.yml/badge.svg)](https://github.com/xlydevs/wts-createstickers/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

<p align="center"><img src="docs/demo.gif" width="460" alt="Demo: a photo, an X link and a TikTok link become stickers; for the video with sound a poll asks whether to keep the audio"></p>
<p align="center"><sub>Scripted demo with made-up people and pictures.</sub></p>

wts-createstickers is a small WhatsApp bot. Send it a photo, a video, a GIF or a link from X, TikTok or Instagram, and it replies with the sticker. It runs on your own computer, a mini PC or an old phone, linked to your WhatsApp like WhatsApp Web.

## Features

- **Any media:** photos, videos, GIFs, and images or videos sent as documents.
- **Links:** X / Twitter posts (every photo and video), TikTok videos, Instagram reels, videos and photo posts, and direct links to image or video files.
- **Stickers with sound:** for videos with audio the bot asks in a poll whether you want it, then sends WhatsApp's new sound sticker or a silent one.
- **No commands:** just send the photo or the link.
- **Your shape or a square:** stickers keep the original shape with transparent borders; write `crop` (or `cuadrado`) in the text to fill the square instead.
- **Fits WhatsApp's limits:** quality, frame rate and length step down until the sticker is light enough.
- **Only where you want it:** the bot answers only in the chats you list.
- **Stays connected:** reconnects on its own with backoff, and stops cleanly if the session is closed.

## Install

You need **Node.js 22.18 or newer**, **ffmpeg** (with libwebp, as most builds are) and **yt-dlp**. Run the commands in a terminal: on macOS, Spotlight → Terminal; on Windows, PowerShell (not `cmd`); on Linux, your terminal app.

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

### Or paste this to your AI agent

```text
Set up wts-createstickers on this computer, from https://github.com/xlydevs/wts-createstickers.
1. Install Node.js 22.18+, ffmpeg and yt-dlp: macOS `brew install node ffmpeg yt-dlp`; Debian/Ubuntu `sudo apt install nodejs npm ffmpeg && pipx install yt-dlp`; Windows `winget install OpenJS.NodeJS.LTS Gyan.FFmpeg yt-dlp.yt-dlp`.
2. `git clone https://github.com/xlydevs/wts-createstickers && cd wts-createstickers && npm install && cp .env.example .env`
3. Run `npm start`, show me the QR code and wait while I link WhatsApp (Settings → Linked devices). If it works over SSH, set PAIRING_PHONE in .env to my number instead.
4. Then tell me how to add an allowed chat with !id and ALLOWED_CHATS. Do not change anything else or send messages to anyone.
```

## Usage

In an allowed chat:

```text
(photo or GIF)               → sticker
(video)                      → animated sticker; if it has sound, a poll asks
                               "with sound?" and the answer decides
https://x.com/…/status/…     → one sticker per photo or video in the post
https://www.tiktok.com/…     → animated sticker (same poll if it has sound)
https://www.instagram.com/…  → sticker from the reel or photo
… crop  /  … cuadrado        → in the caption or next to the link: fill the square
!ayuda  /  !help             → what the bot can do
!id                          → this chat's ID
```

The bot reacts ⏳ while it works, ✅ when done and ❌ (with a short reason) if it fails. Links to other websites are ignored.

The first vote on the sound poll decides; the poll is then deleted. If nobody answers in 3 minutes the silent sticker is sent.

## Configuration

Everything lives in `.env` ([example](.env.example)):

| Variable | Default | What it does |
|---|---|---|
| `ALLOWED_CHATS` | empty | Chat IDs the bot answers in |
| `SOUND_STICKERS` | `ask` | Videos with sound: `ask` (poll), `on` (always) or `off` |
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

Every sticker is a 512×512 WebP: up to 100 KB for still ones and 500 KB for animated ones, as WhatsApp requires.

Sound stickers are new in WhatsApp and Baileys doesn't support them yet, so the bot adds them itself: the audio (mono Ogg/Opus, as long as the animation) is uploaded next to the sticker and attached to it in the new `audioStickerMessage` field. See [`src/whatsapp/sound-sticker.ts`](src/whatsapp/sound-sticker.ts).

What doesn't work, and why:

- **Instagram carousels give only the first photo.** Without an account Instagram only exposes that one. Videos in carousels do come through.
- **Private posts and accounts** can't be read.
- **TikTok photo slideshows** aren't supported by yt-dlp yet.
- **Sound stickers need a recent WhatsApp.** They're still rolling out; people without them may see nothing or an unsupported message. Answer "without sound" in the poll, or set `SOUND_STICKERS=off`, if that's a problem.
- **Animated stickers are short:** longer clips don't fit WhatsApp's size limit (10 s at most, often less).

If links stop working, update yt-dlp first (`yt-dlp -U` or `pipx upgrade yt-dlp`): sites change often.

## Privacy and risks

The bot only reads messages in the chats you allow, keeps nothing after sending the sticker, and talks to no server except WhatsApp and the sites of the links you send. The `auth` folder is your WhatsApp session: don't share it.

It uses [Baileys](https://github.com/WhiskeySockets/Baileys), an unofficial WhatsApp Web client. WhatsApp doesn't allow unofficial clients, so there is some risk of the number being banned; a secondary number is safer.

## Development

```bash
npm install
npm test           # node:test; conversion tests skip if ffmpeg lacks libwebp
npm run typecheck  # tsc, no build step: Node runs the TypeScript directly
npm run demo       # re-record docs/demo.gif and docs/demo.es.gif (needs Chrome and ffmpeg)
```

The demo is a scripted chat in [`scripts/demo/chat.html`](scripts/demo/chat.html), recorded frame by frame; re-record it when the bot's behaviour changes.

Code map:

| Path | What's there |
|---|---|
| `src/main.ts` | Entry point: config, bot, connection, shutdown |
| `src/bot.ts` | Decides what to convert and replies |
| `src/whatsapp/` | Connection, reconnection, message parsing and sound stickers |
| `src/sources/` | Links: X, TikTok, Instagram, direct files, yt-dlp |
| `src/stickers/` | ffmpeg conversion and sticker-pack metadata |

## License

[MIT](LICENSE)
