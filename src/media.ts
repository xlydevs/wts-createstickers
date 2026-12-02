/** A downloaded piece of media ready to be turned into a sticker. */
export interface Media {
  kind: 'image' | 'video';
  data: Buffer;
  /** File extension used to hint the format to ffmpeg. */
  ext: string;
}

const VIDEO_EXT = new Set(['mp4', 'mov', 'webm', 'mkv', 'm4v', 'gif']);

export function mediaKindForExt(ext: string): Media['kind'] {
  return VIDEO_EXT.has(ext.toLowerCase()) ? 'video' : 'image';
}

/** Guess an extension from a MIME type such as `image/png` or `video/mp4`. */
export function extForMime(mime: string | null | undefined): string | null {
  if (!mime) return null;
  const type = mime.split(';')[0]!.trim().toLowerCase();
  const known: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
  };
  return known[type] ?? null;
}
