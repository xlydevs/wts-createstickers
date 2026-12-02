# Changelog

## 0.1.0 — unreleased

First version.

- Photos, videos, GIFs and image/video documents become stickers (512×512 WebP, transparent borders or square crop).
- Links from X, TikTok and Instagram (reels, videos, photo posts) and direct image/video links.
- `!s` on a reply converts the quoted message; `!s crop`, `!s <any link>`, `!id`, `!ayuda`.
- Automatic mode can be turned off so the bot only reacts to `!s`.
- Stable reconnection with backoff; stops cleanly on logout or when another session takes over.
- Bounded job queue, size and time limits on downloads, up to 10 stickers per message.
- Replies in Spanish or English.
