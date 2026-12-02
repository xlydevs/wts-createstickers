import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export const PROJECT_URL = 'github.com/xlydevs/wts-createstickers';

export interface Config {
  packName: string;
  packAuthor: string;
  /** Chats (group or private JIDs) the bot answers in. Empty: nobody. */
  allowedChats: Set<string>;
  /** Turn every photo, video and supported link into a sticker without `!s`. */
  auto: boolean;
  lang: 'es' | 'en';
  maxVideoSeconds: number;
  concurrency: number;
  authDir: string;
  ffmpeg: string;
  ytdlp: string;
  /** Phone number (digits only) to link with a pairing code instead of a QR. */
  pairingPhone: string | null;
  logLevel: string;
}

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function int(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(value ?? '', 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const phone = (env.PAIRING_PHONE ?? '').replace(/\D/g, '');
  return {
    packName: env.PACK_NAME?.trim() || 'wts-createstickers',
    packAuthor: env.PACK_AUTHOR?.trim() || PROJECT_URL,
    allowedChats: new Set(list(env.ALLOWED_CHATS)),
    auto: !/^(0|false|no|off)$/i.test(env.AUTO_STICKER?.trim() ?? ''),
    lang: env.BOT_LANG?.trim().toLowerCase().startsWith('en') ? 'en' : 'es',
    maxVideoSeconds: int(env.MAX_VIDEO_SECONDS, 8, 1, 10),
    concurrency: int(env.CONCURRENCY, 2, 1, 8),
    authDir: resolve(env.AUTH_DIR?.trim() || 'auth'),
    ffmpeg: env.FFMPEG_BIN?.trim() || 'ffmpeg',
    ytdlp: env.YTDLP_BIN?.trim() || 'yt-dlp',
    pairingPhone: phone.length > 0 ? phone : null,
    logLevel: env.LOG_LEVEL?.trim() || 'info',
  };
}

/** Load `.env` from the working directory into process.env, if present. */
export function loadDotEnv(path = '.env'): void {
  if (existsSync(path)) process.loadEnvFile(path);
}
