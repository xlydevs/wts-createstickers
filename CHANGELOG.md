# Changelog

## 0.1.0 — unreleased

First version.

- Photos, videos, GIFs and image/video documents become stickers (512×512 WebP, transparent borders or square crop).
- Links from X, TikTok and Instagram (reels, videos, photo posts) and direct image/video links.
- Sound stickers: videos with audio keep it, using WhatsApp's new `audioStickerMessage` (not in Baileys yet, added by the bot).
- No commands needed; `crop` / `cuadrado` in the text fills the square. `!id` and `!ayuda` remain.
- Stable reconnection with backoff; stops cleanly on logout or when another session takes over.
- Bounded job queue, size and time limits on downloads, up to 10 stickers per message.
- Replies in Spanish or English.
