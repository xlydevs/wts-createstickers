import type { WAMessage, WAMessageKey } from 'baileys';
import type { Config } from './config.ts';
import { log } from './log.ts';
import type { Media } from './media.ts';
import { JobQueue } from './queue.ts';
import { findLinks, type Link } from './sources/index.ts';
import type { Fit, Sticker } from './stickers/render.ts';
import { TEXTS, type Texts } from './texts.ts';
import { parseCommand, parseMessage, wantsCrop, type MediaRef } from './whatsapp/message.ts';

/** What the bot needs from the WhatsApp connection. */
export interface ChatIO {
  sendSticker(chat: string, sticker: Sticker, quoted: WAMessage): Promise<void>;
  sendText(chat: string, text: string, quoted: WAMessage): Promise<void>;
  react(chat: string, key: WAMessageKey, emoji: string): Promise<void>;
  downloadMedia(ref: MediaRef): Promise<Buffer>;
  /** Send a single-choice poll; votes come back through `StickerBot.handleVote`. */
  sendPoll(chat: string, question: string, options: string[], quoted: WAMessage): Promise<WAMessageKey>;
  deleteMessage(chat: string, key: WAMessageKey): Promise<void>;
}

/** Heavy lifting, injected so tests can replace it. */
export interface Workers {
  fetchLink(link: Link): Promise<Media[]>;
  render(media: Media, fit: Fit): Promise<Sticker>;
}

type Item = { kind: 'media'; ref: MediaRef } | { kind: 'link'; link: Link };

/** Most stickers sent for a single message (e.g. a long carousel). */
const MAX_STICKERS_PER_MESSAGE = 10;
/** Unanswered "with sound?" polls send the silent sticker after this long. */
export const POLL_TIMEOUT_MS = 3 * 60_000;

interface PendingChoice {
  chat: string;
  quoted: WAMessage;
  sticker: Sticker;
  poll: WAMessageKey;
  io: ChatIO;
  timer: NodeJS.Timeout;
}

export class StickerBot {
  readonly #config: Config;
  readonly #workers: Workers;
  readonly #texts: Texts;
  readonly queue: JobQueue;
  readonly #pending = new Map<string, PendingChoice>();

  constructor(config: Config, workers: Workers) {
    this.#config = config;
    this.#workers = workers;
    this.#texts = TEXTS[config.lang];
    this.queue = new JobQueue(config.concurrency);
  }

  #isAllowed(msg: WAMessage): boolean {
    const { remoteJid, remoteJidAlt } = msg.key;
    const allowed = this.#config.allowedChats;
    return Boolean(
      (remoteJid && allowed.has(remoteJid)) || (remoteJidAlt && allowed.has(remoteJidAlt)),
    );
  }

  async handle(msg: WAMessage, io: ChatIO): Promise<void> {
    const chat = msg.key.remoteJid;
    if (!chat || chat === 'status@broadcast' || !msg.message) return;

    const parsed = parseMessage(msg.message);
    if (parsed.isSticker) return;
    const command = parseCommand(parsed.text);

    if (command === 'id') {
      // Anyone may ask while nothing is configured; afterwards only the linked account.
      if (msg.key.fromMe || this.#config.allowedChats.size === 0 || this.#isAllowed(msg)) {
        await io.sendText(chat, this.#texts.chatId(chat), msg);
      }
      return;
    }
    if (!this.#isAllowed(msg)) return;

    if (command === 'help') {
      await io.sendText(chat, this.#texts.help, msg);
      return;
    }

    // No commands needed: media and links to supported sites just become stickers.
    const items: Item[] = [];
    if (parsed.media) items.push({ kind: 'media', ref: parsed.media });
    for (const link of findLinks(parsed.text)) {
      if (link.source !== 'other') items.push({ kind: 'link', link });
    }
    if (items.length === 0) return;
    const fit: Fit = wantsCrop(parsed.text) ? 'crop' : 'contain';

    const queued = this.queue.push(() => this.#process(chat, msg, items, fit, io));
    if (!queued) await io.sendText(chat, this.#texts.busy, msg);
  }

  async #process(chat: string, msg: WAMessage, items: Item[], fit: Fit, io: ChatIO): Promise<void> {
    await io.react(chat, msg.key, '⏳');
    let made = 0;
    let attempted = 0;
    let lastError: unknown = null;

    for (const item of items) {
      if (attempted >= MAX_STICKERS_PER_MESSAGE) break;
      let media: Media[];
      try {
        media =
          item.kind === 'media'
            ? [{ kind: item.ref.kind, ext: item.ref.ext, data: await io.downloadMedia(item.ref) }]
            : await this.#workers.fetchLink(item.link);
      } catch (error) {
        attempted++;
        lastError = markDownloadError(error);
        log.warn(`download failed (${item.kind === 'link' ? item.link.url : 'attached media'})`, error);
        continue;
      }
      for (const piece of media) {
        if (attempted >= MAX_STICKERS_PER_MESSAGE) break;
        attempted++;
        try {
          const sticker = await this.#workers.render(piece, fit);
          if (sticker.audio && this.#config.sound === 'ask') await this.#askForSound(chat, msg, sticker, io);
          else await io.sendSticker(chat, sticker, msg);
          made++;
        } catch (error) {
          lastError = error;
          const from = item.kind === 'link' ? item.link.url : 'attached media';
          log.warn(`sticker failed (${piece.kind}/${piece.ext} from ${from})`, error);
        }
      }
    }

    log.info(`stickers: ${made}/${attempted} from ${items.map((i) => (i.kind === 'link' ? i.link.source : i.ref.kind)).join(', ')}`);
    if (made === attempted) {
      await io.react(chat, msg.key, '✅');
      return;
    }
    await io.react(chat, msg.key, made > 0 ? '⚠️' : '❌');
    const text =
      made > 0
        ? this.#texts.partial(made, attempted)
        : this.#texts.failed(explain(lastError, this.#texts));
    await io.sendText(chat, text, msg);
  }

  /** Stickers waiting for a "with sound?" answer. */
  get pendingPolls(): number {
    return this.#pending.size;
  }

  async #askForSound(chat: string, quoted: WAMessage, sticker: Sticker, io: ChatIO): Promise<void> {
    const t = this.#texts;
    const poll = await io.sendPoll(chat, t.soundQuestion, [t.withSound, t.withoutSound], quoted);
    if (!poll.id) throw new Error('poll was not sent');
    const timer = setTimeout(() => void this.#settle(poll.id!, false), POLL_TIMEOUT_MS);
    timer.unref();
    this.#pending.set(poll.id, { chat, quoted, sticker, poll, io, timer });
  }

  /** A vote on one of our polls: the first answer decides. */
  async handleVote(pollId: string, choices: string[]): Promise<void> {
    if (!this.#pending.has(pollId)) return;
    if (choices.includes(this.#texts.withSound)) await this.#settle(pollId, true);
    else if (choices.includes(this.#texts.withoutSound)) await this.#settle(pollId, false);
  }

  async #settle(pollId: string, withSound: boolean): Promise<void> {
    const choice = this.#pending.get(pollId);
    if (!choice) return;
    this.#pending.delete(pollId);
    clearTimeout(choice.timer);
    const sticker = withSound ? choice.sticker : { ...choice.sticker, audio: null };
    try {
      await choice.io.sendSticker(choice.chat, sticker, choice.quoted);
      log.info(`sticker sent ${withSound ? 'with' : 'without'} sound`);
    } catch (error) {
      log.warn('sticker failed after the poll', error);
    }
    await choice.io
      .deleteMessage(choice.chat, choice.poll)
      .catch((error) => log.warn('could not delete the poll', error));
  }

  /** Send every unanswered sticker without sound (on shutdown). */
  async settlePolls(): Promise<void> {
    await Promise.all([...this.#pending.keys()].map((id) => this.#settle(id, false)));
  }
}

class DownloadError extends Error {}

function markDownloadError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (/too big|too long/.test(message)) return error as Error;
  return new DownloadError(message);
}

/** Short, user-facing reason for a failure. */
export function explain(error: unknown, texts: Texts): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/too big|max-filesize|larger than/i.test(message)) return texts.reasons.tooBig;
  if (/too long|timed? ?out|aborted/i.test(message)) return texts.reasons.timeout;
  if (error instanceof DownloadError) return texts.reasons.download;
  return texts.reasons.convert;
}
