import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../exec.ts';
import type { Media } from '../media.ts';
import { withStickerMeta, type StickerMeta } from './metadata.ts';

export type Fit = 'contain' | 'crop';

export interface RenderOptions extends StickerMeta {
  fit: Fit;
  maxVideoSeconds: number;
  ffmpeg: string;
}

const SIZE = 512;
/** WhatsApp rejects heavier stickers. */
export const STATIC_MAX_BYTES = 100 * 1024;
export const ANIMATED_MAX_BYTES = 500 * 1024;

const STATIC_STEPS = [{ quality: 85 }, { quality: 65 }, { quality: 45 }, { quality: 25 }];
const ANIMATED_STEPS = [
  { fps: 15, quality: 65, maxSeconds: 10 },
  { fps: 12, quality: 50, maxSeconds: 8 },
  { fps: 10, quality: 35, maxSeconds: 6 },
  { fps: 8, quality: 20, maxSeconds: 4 },
];

/** ffmpeg filter that fits the input into a 512×512 canvas. */
export function canvasFilter(fit: Fit, fps?: number): string {
  const steps: string[] = [];
  if (fps) steps.push(`fps=${fps}`);
  if (fit === 'crop') {
    steps.push(
      `scale=${SIZE}:${SIZE}:force_original_aspect_ratio=increase`,
      `crop=${SIZE}:${SIZE}`,
      'format=rgba',
    );
  } else {
    steps.push(
      `scale=${SIZE}:${SIZE}:force_original_aspect_ratio=decrease`,
      'format=rgba',
      `pad=${SIZE}:${SIZE}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
    );
  }
  return steps.join(',');
}

/**
 * Turn an image, GIF or video into a WhatsApp sticker (512×512 WebP with pack
 * metadata). Quality, frame rate and length step down until it fits the size limit.
 */
export async function renderSticker(media: Media, options: RenderOptions): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'wts-render-'));
  const input = join(dir, `in.${media.ext}`);
  const output = join(dir, 'out.webp');
  try {
    await writeFile(input, media.data);
    const animated = media.kind === 'video';
    const limit = animated ? ANIMATED_MAX_BYTES : STATIC_MAX_BYTES;
    let webp: Buffer | null = null;

    if (animated) {
      for (const step of ANIMATED_STEPS) {
        const seconds = Math.min(options.maxVideoSeconds, step.maxSeconds);
        await run(options.ffmpeg, [
          '-hide_banner', '-loglevel', 'error', '-y',
          '-i', input,
          '-t', String(seconds),
          '-an',
          '-vf', canvasFilter(options.fit, step.fps),
          '-c:v', 'libwebp',
          '-quality', String(step.quality),
          '-compression_level', '4',
          '-loop', '0',
          output,
        ]);
        webp = await readFile(output);
        if (webp.length <= limit) break;
      }
    } else {
      for (const step of STATIC_STEPS) {
        await run(options.ffmpeg, [
          '-hide_banner', '-loglevel', 'error', '-y',
          '-i', input,
          '-frames:v', '1',
          '-vf', canvasFilter(options.fit),
          '-c:v', 'libwebp',
          '-quality', String(step.quality),
          '-compression_level', '6',
          output,
        ]);
        webp = await readFile(output);
        if (webp.length <= limit) break;
      }
    }

    if (!webp) throw new Error('ffmpeg produced nothing');
    if (webp.length > limit) {
      throw new Error(`the sticker is still too big (${Math.round(webp.length / 1024)} KB)`);
    }
    return await withStickerMeta(webp, options);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
