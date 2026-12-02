import type { Media } from '../media.ts';
import { download } from './http.ts';
import { ytdlpDownload, type YtdlpOptions } from './ytdlp.ts';

interface FxMedia {
  type?: string;
  url?: string;
}

/** Media of a post, read through the public fxtwitter API (no account needed). */
async function viaFxTwitter(url: URL, maxItems: number): Promise<Media[]> {
  const match = url.pathname.match(/^\/([^/]+)\/status(?:es)?\/(\d+)/);
  if (!match) return [];
  const [, user, id] = match;
  const res = await fetch(`https://api.fxtwitter.com/${user}/status/${id}`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) return [];
  const body = (await res.json()) as { tweet?: { media?: { all?: FxMedia[] } } };
  const items = (body.tweet?.media?.all ?? []).slice(0, maxItems);

  const media: Media[] = [];
  for (const item of items) {
    if (!item.url) continue;
    const { data } = await download(item.url);
    if (item.type === 'photo') media.push({ kind: 'image', data, ext: 'jpg' });
    else if (item.type === 'video' || item.type === 'gif') media.push({ kind: 'video', data, ext: 'mp4' });
  }
  return media;
}

export async function fetchX(link: string, options: YtdlpOptions): Promise<Media[]> {
  try {
    const media = await viaFxTwitter(new URL(link), options.maxItems);
    if (media.length > 0) return media;
  } catch {
    // fall back to yt-dlp below
  }
  return ytdlpDownload(link, options);
}
