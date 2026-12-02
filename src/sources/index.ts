import { extForMime, mediaKindForExt, type Media } from '../media.ts';
import { download } from './http.ts';
import { fetchInstagram } from './instagram.ts';
import type { Link } from './links.ts';
import { fetchX } from './x.ts';
import { ytdlpDownload, type YtdlpOptions } from './ytdlp.ts';

export { findLinks, type Link, type Source } from './links.ts';

const FILE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'mp4', 'mov', 'webm', 'm4v']);

/** A link straight to an image or video file; null when it is a web page. */
async function fetchDirect(url: string): Promise<Media[] | null> {
  const { data, mime } = await download(url);
  const isMedia = /^(image|video)\//.test(mime ?? '');
  const ext = extForMime(mime) ?? new URL(url).pathname.split('.').pop()?.toLowerCase() ?? '';
  if (!isMedia && !FILE_EXT.has(ext)) return null;
  return [{ kind: mediaKindForExt(ext), data, ext: ext || 'bin' }];
}

/** Download the media behind a link. */
export async function fetchLink(link: Link, options: YtdlpOptions): Promise<Media[]> {
  switch (link.source) {
    case 'x':
      return fetchX(link.url, options);
    case 'instagram':
      return fetchInstagram(link.url, options);
    case 'tiktok':
      return ytdlpDownload(link.url, options);
    case 'direct':
    case 'other': {
      const direct = await fetchDirect(link.url).catch(() => null);
      return direct ?? ytdlpDownload(link.url, options);
    }
  }
}
