import { StickerBot } from './bot.ts';
import { loadConfig, loadDotEnv } from './config.ts';
import { log, setLogLevel } from './log.ts';
import { quietSignalLogs } from './quiet-console.ts';
import { fetchLink } from './sources/index.ts';
import { renderSticker } from './stickers/render.ts';
import { WhatsAppClient } from './whatsapp/client.ts';

loadDotEnv();
const config = loadConfig();
setLogLevel(config.logLevel);
quietSignalLogs();

const bot = new StickerBot(config, {
  fetchLink: (link) =>
    fetchLink(link, { ytdlp: config.ytdlp, ffmpeg: config.ffmpeg, maxItems: 10 }),
  render: (media, fit) =>
    renderSticker(media, {
      fit,
      maxVideoSeconds: config.maxVideoSeconds,
      ffmpeg: config.ffmpeg,
      sound: config.sound !== 'off',
      packName: config.packName,
      packAuthor: config.packAuthor,
    }),
});

const client = new WhatsAppClient({
  authDir: config.authDir,
  sound: config.sound !== 'off',
  onPollVote: (pollId, choices) => bot.handleVote(pollId, choices),
  pairingPhone: config.pairingPhone,
  onMessage: (msg, io) => bot.handle(msg, io),
});

if (config.allowedChats.size === 0) {
  log.warn('ALLOWED_CHATS is empty: send "!id" in a chat to get its ID, then add it to .env');
}

let stopping = false;
async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  log.info(`${signal} received, finishing queued stickers…`);
  await Promise.race([bot.queue.idle(), new Promise((r) => setTimeout(r, 15_000))]);
  await bot.settlePolls();
  await client.stop();
  process.exit();
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await client.start();
