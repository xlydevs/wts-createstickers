import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { WAMessage, proto } from 'baileys';
import { StickerBot, type ChatIO, type Workers } from '../src/bot.ts';
import { loadConfig } from '../src/config.ts';
import type { Link } from '../src/sources/links.ts';
import { parseCommand } from '../src/whatsapp/message.ts';

const GROUP = '120363000000000001@g.us';

function message(content: proto.IMessage, opts: { chat?: string; fromMe?: boolean } = {}): WAMessage {
  return {
    key: { remoteJid: opts.chat ?? GROUP, fromMe: opts.fromMe ?? false, id: Math.random().toString(36) },
    message: content,
  } as WAMessage;
}

const image = (caption?: string): proto.IMessage => ({
  imageMessage: { mimetype: 'image/jpeg', caption, mediaKey: new Uint8Array([1]), directPath: '/x' },
});

function harness(env: Record<string, string> = {}, workers: Partial<Workers> = {}) {
  const config = loadConfig({ ALLOWED_CHATS: GROUP, ...env });
  const sent = { stickers: 0, texts: [] as string[], reactions: [] as string[], links: [] as Link[] };
  const io: ChatIO = {
    sendSticker: async () => void sent.stickers++,
    sendText: async (_chat, text) => void sent.texts.push(text),
    react: async (_chat, _key, emoji) => void sent.reactions.push(emoji),
    downloadMedia: async () => Buffer.from('img'),
  };
  const bot = new StickerBot(config, {
    fetchLink: async (link) => {
      sent.links.push(link);
      return [{ kind: 'video', data: Buffer.from('v'), ext: 'mp4' }];
    },
    render: async () => Buffer.from('webp'),
    ...workers,
  });
  const handle = async (msg: WAMessage) => {
    await bot.handle(msg, io);
    await bot.queue.idle();
  };
  return { sent, handle };
}

describe('StickerBot', () => {
  test('turns a photo into a sticker and reacts', async () => {
    const { sent, handle } = harness();
    await handle(message(image()));
    assert.equal(sent.stickers, 1);
    assert.deepEqual(sent.reactions, ['⏳', '✅']);
  });

  test('ignores chats that are not allowed', async () => {
    const { sent, handle } = harness();
    await handle(message(image(), { chat: '123@g.us' }));
    assert.equal(sent.stickers, 0);
    assert.equal(sent.reactions.length, 0);
  });

  test('converts supported links but not random pages', async () => {
    const { sent, handle } = harness();
    await handle(message({ conversation: 'https://x.com/a/status/1 https://example.com' }));
    assert.deepEqual(sent.links.map((l) => l.source), ['x']);
    assert.equal(sent.stickers, 1);
  });

  test('!s on a reply converts the quoted media with crop', async () => {
    let fit = '';
    const { sent, handle } = harness({ AUTO_STICKER: 'off' }, {
      render: async (_m, f) => {
        fit = f;
        return Buffer.from('webp');
      },
    });
    await handle(message(image()));
    assert.equal(sent.stickers, 0, 'auto mode is off');
    await handle(
      message({
        extendedTextMessage: { text: '!s crop', contextInfo: { quotedMessage: image() } },
      }),
    );
    assert.equal(sent.stickers, 1);
    assert.equal(fit, 'crop');
  });

  test('!s with any link uses it', async () => {
    const { sent, handle } = harness();
    await handle(message({ conversation: '!s https://example.com/video' }));
    assert.deepEqual(sent.links.map((l) => l.source), ['other']);
  });

  test('!s with nothing to convert explains how to use it', async () => {
    const { sent, handle } = harness();
    await handle(message({ conversation: '!s' }));
    assert.equal(sent.texts.length, 1);
    assert.equal(sent.stickers, 0);
  });

  test('a failed download reacts ❌ and says why', async () => {
    const { sent, handle } = harness({}, {
      fetchLink: async () => {
        throw new Error('yt-dlp: ERROR: private video');
      },
    });
    await handle(message({ conversation: 'https://www.tiktok.com/@a/video/1' }));
    assert.deepEqual(sent.reactions, ['⏳', '❌']);
    assert.match(sent.texts[0] ?? '', /descargar/);
  });

  test('carousels are capped at 10 stickers', async () => {
    const { sent, handle } = harness({}, {
      fetchLink: async () => Array.from({ length: 15 }, () => ({ kind: 'image' as const, data: Buffer.from('i'), ext: 'jpg' })),
    });
    await handle(message({ conversation: 'https://www.instagram.com/p/abc/' }));
    assert.equal(sent.stickers, 10);
  });

  test('stickers are never converted again', async () => {
    const { sent, handle } = harness();
    await handle(message({ stickerMessage: { mimetype: 'image/webp' } }, { fromMe: true }));
    assert.equal(sent.reactions.length, 0);
  });

  test('!id answers anywhere while nothing is configured, then only to the owner', async () => {
    const open = harness({ ALLOWED_CHATS: '' });
    await open.handle(message({ conversation: '!id' }, { chat: '999@g.us' }));
    assert.match(open.sent.texts[0] ?? '', /999@g\.us/);

    const closed = harness();
    await closed.handle(message({ conversation: '!id' }, { chat: '999@g.us' }));
    assert.equal(closed.sent.texts.length, 0);
    await closed.handle(message({ conversation: '!id' }, { chat: '999@g.us', fromMe: true }));
    assert.equal(closed.sent.texts.length, 1);
  });
});

describe('parseCommand', () => {
  test('aliases and options', () => {
    assert.deepEqual(parseCommand('!S recorte'), { name: 'sticker', fit: 'crop', rest: 'recorte' });
    assert.equal(parseCommand('/sticker')?.name, 'sticker');
    assert.equal(parseCommand('!ayuda')?.name, 'help');
    assert.equal(parseCommand('hola !s'), null);
    assert.equal(parseCommand('!unknown'), null);
  });
});
