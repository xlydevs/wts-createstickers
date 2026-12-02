import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { run } from '../exec.ts';
import { mediaKindForExt, type Media } from '../media.ts';

export interface YtdlpOptions {
  ytdlp: string;
  ffmpeg: string;
  maxItems: number;
}

/**
 * Download every video of a post with yt-dlp, with its sound (for sound
 * stickers) and at a modest resolution, since stickers are only 512 px.
 */
export async function ytdlpDownload(url: string, options: YtdlpOptions): Promise<Media[]> {
  const dir = await mkdtemp(join(tmpdir(), 'wts-ytdlp-'));
  try {
    const args = [
      '--quiet', '--no-warnings', '--no-progress',
      '--yes-playlist', '--playlist-items', `1:${options.maxItems}`,
      '--max-filesize', '80M',
      '-f', 'b[height<=720][ext=mp4]/bv*[height<=720]+ba/b[height<=720]/bv*+ba/b',
      '--merge-output-format', 'mp4',
      '-o', '%(autonumber)02d.%(ext)s',
    ];
    if (options.ffmpeg.includes('/')) args.push('--ffmpeg-location', dirname(options.ffmpeg));
    args.push(url);
    await run(options.ytdlp, args, { cwd: dir, timeoutMs: 150_000 });

    const files = (await readdir(dir)).filter((f) => !f.endsWith('.part')).sort();
    const media: Media[] = [];
    for (const file of files) {
      const ext = extname(file).slice(1).toLowerCase();
      media.push({ kind: mediaKindForExt(ext), data: await readFile(join(dir, file)), ext });
    }
    if (media.length === 0) throw new Error('yt-dlp found no video in that link');
    return media;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
