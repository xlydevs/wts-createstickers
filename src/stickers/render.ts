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
  /** Keep the video's sound as a sound sticker. */
  sound: boolean;
}

export interface StickerAudio {
  /** Ogg/Opus, the only format WhatsApp plays on stickers. */
  data: Buffer;
  seconds: number;
}

export interface Sticker {
  webp: Buffer;
  audio: StickerAudio | null;
}

const SIZE = 512;
/** WhatsApp rejects heavier stickers. */
export const STATIC_MAX_BYTES = 100 * 1024;
export const ANIMATED_MAX_BYTES = 500 * 1024;
/** Sound stickers stop playing somewhere around 1 MB of audio. */
export const AUDIO_MAX_BYTES = 900 * 1024;

const STATIC_STEPS = [{ quality: 85 }, { quality: 65 }, { quality: 45 }, { quality: 25 }];
/**
 * From nice to desperate. The last steps also shrink the picture inside the
 * transparent canvas, which costs almost nothing to store.
 */
const ANIMATED_STEPS = [
  { fps: 15, quality: 65, maxSeconds: 10, size: SIZE },
  { fps: 12, quality: 50, maxSeconds: 8, size: SIZE },
  { fps: 10, quality: 35, maxSeconds: 6, size: SIZE },
  { fps: 8, quality: 20, maxSeconds: 4, size: SIZE },
  { fps: 8, quality: 8, maxSeconds: 3, size: SIZE },
  { fps: 6, quality: 5, maxSeconds: 3, size: 384 },
  { fps: 5, quality: 0, maxSeconds: 2, size: 320 },
];
/** A try this many times over the limit skips the next step. */
const SKIP_RATIO = 2.5;

/**
 * ffmpeg filter that fits the input into a 512×512 canvas, drawing it at
 * `size` px (smaller sizes leave a transparent margin).
 */
export function canvasFilter(fit: Fit, fps?: number, size = SIZE): string {
  const steps: string[] = [];
  if (fps) steps.push(`fps=${fps}`);
  if (fit === 'crop') {
    steps.push(
      `scale=${size}:${size}:force_original_aspect_ratio=increase`,
      `crop=${size}:${size}`,
      'format=rgba',
    );
  } else {
    steps.push(`scale=${size}:${size}:force_original_aspect_ratio=decrease`, 'format=rgba');
  }
  if (fit === 'contain' || size < SIZE) {
    steps.push(`pad=${SIZE}:${SIZE}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`);
  }
  return steps.join(',');
}

/**
 * Turn an image, GIF or video into a WhatsApp sticker (512×512 WebP with pack
 * metadata). Quality, frame rate and length step down until it fits the size limit.
 */
export async function renderSticker(media: Media, options: RenderOptions): Promise<Sticker> {
  const dir = await mkdtemp(join(tmpdir(), 'wts-render-'));
  const input = join(dir, `in.${media.ext}`);
  const output = join(dir, 'out.webp');
  try {
    await writeFile(input, media.data);
    const animated = media.kind === 'video';
    const limit = animated ? ANIMATED_MAX_BYTES : STATIC_MAX_BYTES;
    let webp: Buffer | null = null;
    let seconds = 0;

    if (animated) {
      for (let i = 0; i < ANIMATED_STEPS.length; i++) {
        const step = ANIMATED_STEPS[i]!;
        seconds = Math.min(options.maxVideoSeconds, step.maxSeconds);
        await run(options.ffmpeg, [
          '-hide_banner', '-loglevel', 'error', '-y',
          '-i', input,
          '-t', String(seconds),
          '-an',
          '-vf', canvasFilter(options.fit, step.fps, step.size),
          '-c:v', 'libwebp',
          '-quality', String(step.quality),
          '-compression_level', '4',
          '-loop', '0',
          output,
        ]);
        webp = await readFile(output);
        if (webp.length <= limit) break;
        if (webp.length > limit * SKIP_RATIO && i < ANIMATED_STEPS.length - 2) i++;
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
    const audio = animated && options.sound ? await extractAudio(input, seconds, dir, options.ffmpeg) : null;
    return { webp: await withStickerMeta(webp, options), audio };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * The first audio track as mono Ogg/Opus, cut to the sticker's length.
 * Null when the clip has no sound. Only the audio stream is mapped, since
 * stray video streams (cover art) in the .ogg stop WhatsApp from playing it.
 */
async function extractAudio(
  input: string,
  seconds: number,
  dir: string,
  ffmpeg: string,
): Promise<StickerAudio | null> {
  if (!(await hasAudio(input, ffmpeg))) return null;
  const output = join(dir, 'sound.ogg');
  for (const bitrate of ['64k', '32k']) {
    await run(ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-i', input,
      '-t', String(seconds),
      '-vn', '-map', '0:a:0',
      '-c:a', 'libopus', '-b:a', bitrate, '-ac', '1', '-ar', '48000',
      '-f', 'ogg',
      output,
    ]);
    const data = await readFile(output);
    if (data.length <= AUDIO_MAX_BYTES) return data.length > 0 ? { data, seconds: durationOf(data, seconds) } : null;
  }
  return null;
}

/** Whether the file has an audio stream, read from ffmpeg's stream listing. */
async function hasAudio(input: string, ffmpeg: string): Promise<boolean> {
  try {
    // With no output file ffmpeg lists the streams on stderr and exits with an error.
    await run(ffmpeg, ['-hide_banner', '-i', input], { timeoutMs: 20_000, fullError: true });
    return false;
  } catch (error) {
    return /Stream #\d+:\d+.*: Audio:/.test(String(error));
  }
}

/** Real length of an Ogg file from its last granule position (Opus runs at 48 kHz). */
export function durationOf(ogg: Buffer, fallback: number): number {
  const last = ogg.lastIndexOf('OggS');
  if (last < 0 || last + 14 > ogg.length) return fallback;
  const granule = Number(ogg.readBigUInt64LE(last + 6));
  const seconds = Math.round(granule / 48_000);
  return seconds > 0 ? seconds : fallback;
}
