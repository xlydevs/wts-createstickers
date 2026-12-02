import type { Media } from '../media.ts';
import { download, getText } from './http.ts';
import { ytdlpDownload, type YtdlpOptions } from './ytdlp.ts';

/** The preview image a public post shares with link previews (first photo only). */
export function findPreviewImage(html: string): string | null {
  const match =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  return match ? match[1]!.replaceAll('&amp;', '&') : null;
}

/**
 * Reels and videos come through yt-dlp. Photo posts have no video, so they fall
 * back to the post's preview image; without an account Instagram only exposes
 * the first photo of a carousel.
 */
export async function fetchInstagram(link: string, options: YtdlpOptions): Promise<Media[]> {
  try {
    return await ytdlpDownload(link, options);
  } catch (error) {
    if (!new URL(link).pathname.startsWith('/p/')) throw error;
    const image = findPreviewImage(await getText(link));
    if (!image) throw error;
    const { data } = await download(image);
    return [{ kind: 'image', data, ext: 'jpg' }];
  }
}
