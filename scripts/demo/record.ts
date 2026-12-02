/**
 * Record docs/demo.gif (English) and docs/demo.es.gif (Spanish) from the
 * scripted chat in chat.html: headless Chrome draws each frame, ffmpeg builds
 * the GIF with a palette made for it.
 *
 *   npm run demo                # needs Chrome and ffmpeg
 *   CHROME_PATH=/path/to/chrome npm run demo
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const FPS = 15;
const WIDTH = 460;
const HEIGHT = 780;
const root = resolve(import.meta.dirname, '../..');
const page = pathToFileURL(join(root, 'scripts/demo/chat.html')).href;

const chrome =
  process.env.CHROME_PATH ??
  [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].find((p) => existsSync(p));
if (!chrome) throw new Error('Chrome not found: set CHROME_PATH');

const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
try {
  for (const [lang, file] of [['en', 'docs/demo.gif'], ['es', 'docs/demo.es.gif']] as const) {
    const tab = await browser.newPage();
    await tab.setViewport({ width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 });
    await tab.goto(`${page}?lang=${lang}&t=0`, { waitUntil: 'load' });
    const duration = await tab.evaluate(() => (window as unknown as { DEMO_DURATION: number }).DEMO_DURATION);

    const frames = mkdtempSync(join(tmpdir(), 'wts-demo-'));
    const count = Math.round(duration * FPS);
    for (let i = 0; i < count; i++) {
      await tab.evaluate((t) => (window as unknown as { render(t: number): void }).render(t), i / FPS);
      await tab.screenshot({ path: join(frames, `${String(i).padStart(4, '0')}.png`) as `${string}.png` });
    }
    await tab.close();

    const out = join(root, file);
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-framerate', String(FPS), '-i', join(frames, '%04d.png'),
      '-filter_complex', '[0]split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
      '-loop', '0', out,
    ]);
    rmSync(frames, { recursive: true, force: true });
    console.log(`${file}: ${count} frames, ${Math.round(statSync(out).size / 1024)} KB`);
  }
} finally {
  await browser.close();
}
