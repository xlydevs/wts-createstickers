import type { WAMessage, WAMessageKey } from 'baileys';
import type { Config } from './config.ts';
import { log } from './log.ts';
import type { Media } from './media.ts';
import { JobQueue } from './queue.ts';
import { findLinks, type Link } from './sources/index.ts';
import type { Fit } from './stickers/render.ts';
import { TEXTS, type Texts } from './texts.ts';
import { parseCommand, parseMessage, type MediaRef } from './whatsapp/message.ts';

/** What the bot needs from the WhatsApp connection. */
export interface ChatIO {
  sendSticker(chat: string, sticker: Buffer, quoted: WAMessage): Promise<void>;
  sendText(chat: string, text: string, quoted: WAMessage): Promise<void>;
  react(chat: string, key: WAMessageKey, emoji: string): Promise<void>;
  downloadMedia(ref: MediaRef): Promise<Buffer>;
}

/** Heavy lifting, injected so tests can replace it. */
export interface Workers {
  fetchLink(link: Link): Promise<Media[]>;
  render(media: Media, fit: Fit): Promise<Buffer>;
}

type Item = { kind: 'media'; ref: MediaRef } | { kind: 'link'; link: Link };

/** Most stickers sent for a single message (e.g. a long carousel). */
const MAX_STICKERS_PER_MESSAGE = 10;

export class StickerBot {
  readonly #config: Config;
  readonly #workers: Workers;
  readonly #texts: Texts;
  readonly queue: JobQueue;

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

    if (command?.name === 'id') {
      // Anyone may ask while nothing is configured; afterwards only the linked account.
      if (msg.key.fromMe || this.#config.allowedChats.size === 0 || this.#isAllowed(msg)) {
        await io.sendText(chat, this.#texts.chatId(chat), msg);
      }
      return;
    }
    if (!this.#isAllowed(msg)) return;

    if (command?.name === 'help') {
      const note = this.#config.auto ? '' : this.#texts.helpManual;
      await io.sendText(chat, this.#texts.help + note, msg);
      return;
    }

    const items: Item[] = [];
    let fit: Fit = 'contain';
    if (command?.name === 'sticker') {
      fit = command.fit;
      const media = parsed.media ?? parsed.quoted?.media;
      if (media) items.push({ kind: 'media', ref: media });
      let links = findLinks(command.rest);
      if (links.length === 0 && !parsed.media) links = findLinks(parsed.quoted?.text ?? '');
      for (const link of links) items.push({ kind: 'link', link });
      if (items.length === 0) {
        await io.sendText(chat, this.#texts.nothing, msg);
        return;
      }
    } else if (this.#config.auto) {
      if (parsed.media) items.push({ kind: 'media', ref: parsed.media });
      for (const link of findLinks(parsed.text)) {
        if (link.source !== 'other') items.push({ kind: 'link', link });
      }
    }
    if (items.length === 0) return;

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
          await io.sendSticker(chat, await this.#workers.render(piece, fit), msg);
          made++;
        } catch (error) {
          lastError = error;
          log.warn(`sticker failed (${piece.kind}/${piece.ext})`, error);
        }
      }
    }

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
