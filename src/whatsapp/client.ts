import { randomBytes } from 'node:crypto';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadContentFromMessage,
  fetchLatestBaileysVersion,
  isJidGroup,
  jidNormalizedUser,
  makeCacheableSignalKeyStore,
  normalizeMessageContent,
  prepareWAMessageMedia,
  useMultiFileAuthState,
  type GroupMetadata,
  type WAMessage,
  type WAMessageKey,
  type WASocket,
  type proto,
} from 'baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import type { ChatIO } from '../bot.ts';
import { TtlCache } from '../cache.ts';
import { log } from '../log.ts';
import type { Sticker } from '../stickers/render.ts';
import type { MediaRef } from './message.ts';
import { decryptChoices, type SentPoll } from './polls.ts';
import { attachAudio, installSoundStickers } from './sound-sticker.ts';

export interface ClientOptions {
  authDir: string;
  /** Send videos' sound along with the sticker. */
  sound: boolean;
  pairingPhone: string | null;
  onMessage(msg: WAMessage, io: ChatIO): Promise<void>;
  /** Someone voted on one of our polls; `choices` are the option texts picked. */
  onPollVote(pollId: string, choices: string[]): Promise<void>;
}


const MAX_MEDIA_BYTES = 64 * 1024 * 1024;

/**
 * One WhatsApp connection that reconnects by itself. Every reconnect tears the
 * old socket down first, so listeners and timers never pile up.
 */
export class WhatsAppClient implements ChatIO {
  readonly #options: ClientOptions;
  readonly #baileysLog = pino({ level: process.env.BAILEYS_LOG_LEVEL ?? 'silent' });
  /** Messages we sent, so WhatsApp can ask for a resend and we never answer ourselves. */
  readonly #sent = new TtlCache<proto.IMessage>(30 * 60_000, 300);
  readonly #groups = new TtlCache<GroupMetadata>(10 * 60_000, 200);
  readonly #retries = new TtlCache<number>(10 * 60_000, 1000);
  readonly #polls = new TtlCache<SentPoll>(60 * 60_000, 200);
  /** Send time (seconds) of our messages; "delete for me" needs it. */
  readonly #sentAt = new TtlCache<number>(60 * 60_000, 300);
  #socket: WASocket | null = null;
  #attempt = 0;
  #reconnectTimer: NodeJS.Timeout | null = null;
  #stopped = false;
  #pairingRequested = false;

  constructor(options: ClientOptions) {
    this.#options = options;
    if (options.sound) installSoundStickers();
  }

  async start(): Promise<void> {
    await this.#connect();
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    if (this.#reconnectTimer) clearTimeout(this.#reconnectTimer);
    this.#teardown();
  }

  #teardown(): void {
    const socket = this.#socket;
    this.#socket = null;
    if (!socket) return;
    try {
      socket.end(undefined);
    } catch {
      // already closed
    }
    // Called with no argument it drops every listener (an explicit undefined would not).
    (socket.ev.removeAllListeners as () => void)();
  }

  async #connect(): Promise<void> {
    this.#teardown();
    const { state, saveCreds } = await useMultiFileAuthState(this.#options.authDir);
    const version = await fetchLatestBaileysVersion()
      .then((r) => r.version)
      .catch(() => undefined);

    const socket = makeWASocket({
      ...(version ? { version } : {}),
      logger: this.#baileysLog,
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, this.#baileysLog) },
      browser: Browsers.ubuntu('wts-createstickers'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      msgRetryCounterCache: this.#retries.asStore(),
      getMessage: async (key) => (key.id ? this.#sent.get(key.id) : undefined),
      cachedGroupMetadata: async (jid) => this.#groups.get(jid),
    });
    this.#socket = socket;

    socket.ev.on('creds.update', saveCreds);

    socket.ev.on('connection.update', (update) => {
      if (socket !== this.#socket) return;
      const { connection, lastDisconnect, qr } = update;

      if (qr) void this.#showLogin(socket, qr, Boolean(state.creds.registered));

      if (connection === 'open') {
        this.#attempt = 0;
        log.info('connected to WhatsApp');
      }

      if (connection === 'close') {
        const code = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
          ?.output?.statusCode;
        this.#onClose(code);
      }
    });

    socket.ev.on('groups.update', (updates) => {
      for (const update of updates) if (update.id) this.#groups.delete(update.id);
    });
    socket.ev.on('group-participants.update', ({ id }) => this.#groups.delete(id));

    socket.ev.on('messages.upsert', ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        if (msg.key.id && this.#sent.has(msg.key.id)) continue;
        const vote = normalizeMessageContent(msg.message)?.pollUpdateMessage;
        if (vote) {
          this.#onVote(msg, vote);
          continue;
        }
        this.#options.onMessage(msg, this).catch((error) => log.error('message handler failed', error));
      }
    });
  }

  async #showLogin(socket: WASocket, qr: string, registered: boolean): Promise<void> {
    const phone = this.#options.pairingPhone;
    if (phone && !registered) {
      if (this.#pairingRequested) return;
      this.#pairingRequested = true;
      try {
        const code = await socket.requestPairingCode(phone);
        log.info(`pairing code: ${code} — WhatsApp > Linked devices > Link with phone number`);
        return;
      } catch (error) {
        log.warn('could not get a pairing code, showing a QR instead', error);
      }
    }
    log.info('scan this QR in WhatsApp > Linked devices:');
    qrcode.generate(qr, { small: true });
  }

  #onClose(code: number | undefined): void {
    this.#teardown();
    if (this.#stopped) return;

    if (code === DisconnectReason.loggedOut) {
      log.error('logged out from WhatsApp: delete the auth folder and link the device again');
      process.exitCode = 2;
      void this.stop();
      return;
    }
    if (code === DisconnectReason.connectionReplaced) {
      log.error('another session took over this device (is the bot running twice?)');
      process.exitCode = 3;
      void this.stop();
      return;
    }

    // restartRequired comes right after linking and wants an immediate reconnect.
    const delay =
      code === DisconnectReason.restartRequired ? 0 : Math.min(60_000, 1000 * 2 ** this.#attempt);
    this.#attempt = Math.min(this.#attempt + 1, 6);
    log.warn(`connection closed (code ${code ?? '?'}), reconnecting in ${delay / 1000}s`);
    this.#reconnectTimer = setTimeout(() => {
      this.#reconnectTimer = null;
      this.#connect().catch((error) => {
        log.error('reconnect failed', error);
        this.#onClose(undefined);
      });
    }, delay);
  }

  #requireSocket(): WASocket {
    if (!this.#socket) throw new Error('not connected to WhatsApp');
    return this.#socket;
  }

  /**
   * Votes arrive encrypted with the poll's secret and both people's JIDs. With
   * WhatsApp's LIDs either side may be addressed by phone number or by LID, so
   * every pairing is tried; AES-GCM rejects the wrong ones.
   */
  #onVote(msg: WAMessage, update: proto.Message.IPollUpdateMessage): void {
    const pollId = update.pollCreationMessageKey?.id;
    const poll = pollId ? this.#polls.get(pollId) : undefined;
    const me = this.#socket?.user;
    if (!pollId || !poll || !update.vote || !me) return;

    const unique = (jids: Array<string | null | undefined>) => [
      ...new Set(jids.filter((j): j is string => Boolean(j)).map((j) => jidNormalizedUser(j))),
    ];
    const mine = unique([me.id, me.lid]);
    const { key } = msg;
    const voters = key.fromMe
      ? mine
      : isJidGroup(key.remoteJid ?? '')
        ? unique([key.participant, key.participantAlt])
        : unique([key.remoteJid, key.remoteJidAlt]);

    const choices = decryptChoices(update.vote, { pollId, ...poll, creators: mine, voters });
    if (choices) {
      log.info(`poll vote: ${choices.join(', ') || '(withdrawn)'}`);
      this.#options.onPollVote(pollId, choices).catch((error) => log.error('poll vote handler failed', error));
      return;
    }
    log.warn('could not decrypt a poll vote');
  }

  async #send(chat: string, content: Parameters<WASocket['sendMessage']>[1], quoted?: WAMessage) {
    const socket = this.#requireSocket();
    if (chat.endsWith('@g.us') && !this.#groups.has(chat)) {
      const meta = await socket.groupMetadata(chat).catch(() => null);
      if (meta) this.#groups.set(chat, meta);
    }
    const sent = await socket.sendMessage(chat, content, quoted ? { quoted } : {});
    if (sent?.key.id && sent.message) {
      this.#sent.set(sent.key.id, sent.message);
      this.#sentAt.set(sent.key.id, Number(sent.messageTimestamp ?? Math.floor(Date.now() / 1000)));
    }
    return sent;
  }

  async sendPoll(chat: string, question: string, options: string[], quoted: WAMessage): Promise<WAMessageKey> {
    const secret = randomBytes(32);
    const sent = await this.#send(
      chat,
      { poll: { name: question, values: options, selectableCount: 1, messageSecret: secret } },
      quoted,
    );
    if (!sent?.key.id) throw new Error('poll was not sent');
    this.#polls.set(sent.key.id, { secret, options });
    return sent.key;
  }

  /**
   * Delete one of our messages for everyone, then also "for me", so the linked
   * phone doesn't keep a "You deleted this message" placeholder.
   */
  async deleteMessage(chat: string, key: WAMessageKey): Promise<void> {
    await this.#send(chat, { delete: key });
    const timestamp = key.id ? this.#sentAt.get(key.id) : undefined;
    await this.#requireSocket().chatModify(
      { deleteForMe: { key, timestamp: timestamp ?? Math.floor(Date.now() / 1000), deleteMedia: false } },
      chat,
    );
  }

  async sendSticker(chat: string, sticker: Sticker, quoted: WAMessage): Promise<void> {
    if (sticker.audio && this.#options.sound) {
      const { audioMessage } = await prepareWAMessageMedia(
        {
          audio: sticker.audio.data,
          mimetype: 'audio/ogg; codecs=opus',
          ptt: false,
          seconds: sticker.audio.seconds,
        },
        { upload: this.#requireSocket().waUploadToServer },
      );
      if (audioMessage) attachAudio(sticker.webp, audioMessage);
    }
    await this.#send(chat, { sticker: sticker.webp }, quoted);
  }

  async sendText(chat: string, text: string, quoted: WAMessage): Promise<void> {
    await this.#send(chat, { text }, quoted);
  }

  async react(chat: string, key: WAMessage['key'], emoji: string): Promise<void> {
    try {
      await this.#send(chat, { react: { text: emoji, key } });
    } catch {
      // reactions are cosmetic
    }
  }

  async downloadMedia(ref: MediaRef): Promise<Buffer> {
    const stream = await downloadContentFromMessage(ref.source, ref.type);
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of stream) {
      total += chunk.length;
      if (total > MAX_MEDIA_BYTES) {
        stream.destroy();
        throw new Error('the file is too big');
      }
      chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks);
  }
}
