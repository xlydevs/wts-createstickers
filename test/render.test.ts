import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import webpmux from 'node-webpmux';
import type { Media } from '../src/media.ts';
import { buildStickerExif } from '../src/stickers/metadata.ts';
import {
  ANIMATED_MAX_BYTES,
  AUDIO_MAX_BYTES,
  STATIC_MAX_BYTES,
  canvasFilter,
  renderSticker,
  type RenderOptions,
} from '../src/stickers/render.ts';

function hasLibwebp(): boolean {
  try {
    return execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).includes('libwebp');
  } catch {
    return false;
  }
}
const skip = hasLibwebp() ? false : 'ffmpeg with libwebp is not installed';

const dir = mkdtempSync(join(tmpdir(), 'wts-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));

function fixture(name: string, args: string[]): Buffer {
  const out = join(dir, name);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, out]);
  return readFileSync(out);
}

const options: RenderOptions = {
  fit: 'contain',
  maxVideoSeconds: 3,
  ffmpeg: 'ffmpeg',
  packName: 'test-pack',
  packAuthor: 'test-author',
  sound: true,
};

async function inspect(webp: Buffer) {
  const image = new webpmux.Image();
  await image.load(webp);
  return image;
}

describe('buildStickerExif', () => {
  test('stores the pack JSON after a 22-byte TIFF header', () => {
    const exif = buildStickerExif({ packName: 'p', packAuthor: 'a' });
    assert.equal(exif.toString('latin1', 0, 2), 'II');
    assert.equal(exif.readUInt16LE(10), 0x5741);
    const json = JSON.parse(exif.subarray(22).toString('utf8'));
    assert.equal(exif.readUInt32LE(14), exif.length - 22);
    assert.equal(json['sticker-pack-name'], 'p');
    assert.equal(json['sticker-pack-publisher'], 'a');
  });
});

describe('canvasFilter', () => {
  test('pads with transparency when containing', () => {
    assert.match(canvasFilter('contain'), /pad=512:512/);
    assert.doesNotMatch(canvasFilter('contain'), /crop/);
  });
  test('crops to a square and sets the frame rate', () => {
    assert.match(canvasFilter('crop', 12), /^fps=12,.*crop=512:512/);
    assert.doesNotMatch(canvasFilter('crop', 12), /pad=/);
  });
  test('smaller sizes are centred on the 512 canvas', () => {
    assert.match(canvasFilter('crop', 5, 320), /crop=320:320.*pad=512:512/);
    assert.match(canvasFilter('contain', 5, 384), /decrease.*pad=512:512/);
  });
});

describe('renderSticker', { skip }, () => {
  test('wide image becomes a transparent-padded 512×512 static sticker', async () => {
    const png = fixture('wide.png', ['-f', 'lavfi', '-i', 'testsrc=size=1000x400', '-frames:v', '1']);
    const media: Media = { kind: 'image', data: png, ext: 'png' };
    const { webp, audio } = await renderSticker(media, options);
    assert.equal(audio, null);
    const image = await inspect(webp);
    assert.equal(image.width, 512);
    assert.equal(image.height, 512);
    assert.equal(image.hasAnim, false);
    assert.ok(image.hasAlpha);
    assert.ok(webp.length <= STATIC_MAX_BYTES);
    assert.ok(image.exif?.toString('utf8').includes('test-pack'));
  });

  test('crop mode fills the square', async () => {
    const png = fixture('tall.png', ['-f', 'lavfi', '-i', 'testsrc=size=300x900', '-frames:v', '1']);
    const { webp } = await renderSticker({ kind: 'image', data: png, ext: 'png' }, { ...options, fit: 'crop' });
    const image = await inspect(webp);
    assert.equal(image.width, 512);
    assert.equal(image.height, 512);
  });

  test('video becomes an animated sticker under the size limit', async () => {
    const mp4 = fixture('clip.mp4', [
      '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30', '-t', '5', '-pix_fmt', 'yuv420p',
    ]);
    const { webp, audio } = await renderSticker({ kind: 'video', data: mp4, ext: 'mp4' }, options);
    const image = await inspect(webp);
    assert.equal(image.width, 512);
    assert.ok(image.hasAnim);
    assert.ok(webp.length <= ANIMATED_MAX_BYTES);
    assert.ok(image.exif?.toString('utf8').includes('test-author'));
    assert.equal(audio, null, 'silent video gives no audio');
  });

  test('worst-case noise still fits under the limit', async () => {
    const mp4 = fixture('noise.mp4', [
      '-f', 'lavfi', '-i', 'nullsrc=s=512x512:r=30,geq=random(1)*255:random(2)*255:random(3)*255',
      '-t', '10', '-pix_fmt', 'yuv420p', '-crf', '0',
    ]);
    const { webp } = await renderSticker({ kind: 'video', data: mp4, ext: 'mp4' }, { ...options, maxVideoSeconds: 10 });
    assert.ok(webp.length <= ANIMATED_MAX_BYTES, `${webp.length} bytes`);
  });

  test('video with sound keeps it as Ogg/Opus cut to the sticker length', async () => {
    const mp4 = fixture('loud.mp4', [
      '-f', 'lavfi', '-i', 'testsrc2=size=480x480:rate=25',
      '-f', 'lavfi', '-i', 'sine=frequency=440',
      '-t', '6', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest',
    ]);
    const { audio } = await renderSticker({ kind: 'video', data: mp4, ext: 'mp4' }, options);
    assert.ok(audio);
    assert.equal(audio.data.toString('latin1', 0, 4), 'OggS');
    assert.ok(audio.data.includes('OpusHead'));
    assert.equal(audio.seconds, 3);
    assert.ok(audio.data.length <= AUDIO_MAX_BYTES);
  });

  test('sound can be turned off', async () => {
    const mp4 = readFileSync(join(dir, 'loud.mp4'));
    const { audio } = await renderSticker({ kind: 'video', data: mp4, ext: 'mp4' }, { ...options, sound: false });
    assert.equal(audio, null);
  });
});
