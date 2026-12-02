import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { WAMessage, proto } from 'baileys';
import { POLL_TIMEOUT_MS, StickerBot, type ChatIO, type Workers } from '../src/bot.ts';
import { loadConfig } from '../src/config.ts';
import type { Link } from '../src/sources/links.ts';
import { parseCommand, wantsCrop } from '../src/whatsapp/message.ts';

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
  const sent = {
    stickers: 0,
    withAudio: 0,
    texts: [] as string[],
    reactions: [] as string[],
    links: [] as Link[],
    polls: [] as string[][],
    deleted: 0,
  };
  const io: ChatIO = {
    sendSticker: async (_chat, sticker) => {
      sent.stickers++;
      if (sticker.audio) sent.withAudio++;
    },
    sendPoll: async (_chat, _question, options) => {
      sent.polls.push(options);
      return { id: `poll${sent.polls.length}`, remoteJid: GROUP };
    },
    deleteMessage: async () => void sent.deleted++,
    sendText: async (_chat, text) => void sent.texts.push(text),
    react: async (_chat, _key, emoji) => void sent.reactions.push(emoji),
    downloadMedia: async () => Buffer.from('img'),
  };
  const bot = new StickerBot(config, {
    fetchLink: async (link) => {
      sent.links.push(link);
      return [{ kind: 'video', data: Buffer.from('v'), ext: 'mp4' }];
    },
    render: async () => ({ webp: Buffer.from('webp'), audio: null }),
    ...workers,
  });
  const handle = async (msg: WAMessage) => {
    await bot.handle(msg, io);
    await bot.queue.idle();
  };
  return { sent, handle, bot };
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

  test('"cuadrado" in the caption crops', async () => {
    const fits: string[] = [];
    const { handle } = harness({}, {
      render: async (_m, fit) => {
        fits.push(fit);
        return { webp: Buffer.from('webp'), audio: null };
      },
    });
    await handle(message(image()));
    await handle(message(image('cuadrado')));
    assert.deepEqual(fits, ['contain', 'crop']);
  });

  test('replies to a message are not converted', async () => {
    const { sent, handle } = harness();
    await handle(message({ extendedTextMessage: { text: 'jaja', contextInfo: { quotedMessage: image() } } }));
    assert.equal(sent.reactions.length, 0);
  });

  const withSound = async () => ({ webp: Buffer.from('webp'), audio: { data: Buffer.from('OggS'), seconds: 3 } });
  const tiktok = () => message({ conversation: 'https://www.tiktok.com/@a/video/1' });

  test('a video with sound asks first, then sends what was voted', async () => {
    const { sent, handle, bot } = harness({}, { render: withSound });
    await handle(tiktok());
    assert.equal(sent.stickers, 0);
    assert.deepEqual(sent.polls, [['🔊 Con audio', '🔇 Sin audio']]);
    assert.equal(bot.pendingPolls, 1);

    await bot.handleVote('poll1', ['🔊 Con audio']);
    assert.equal(sent.stickers, 1);
    assert.equal(sent.withAudio, 1);
    assert.equal(sent.deleted, 1, 'the poll is removed');
    await bot.handleVote('poll1', ['🔇 Sin audio']);
    assert.equal(sent.stickers, 1, 'later votes are ignored');
  });

  test('voting without sound drops the audio', async () => {
    const { sent, handle, bot } = harness({}, { render: withSound });
    await handle(tiktok());
    await bot.handleVote('poll1', []);
    assert.equal(sent.stickers, 0, 'a withdrawn vote decides nothing');
    await bot.handleVote('poll1', ['🔇 Sin audio']);
    assert.equal(sent.stickers, 1);
    assert.equal(sent.withAudio, 0);
  });

  test('an unanswered poll sends the silent sticker after the timeout', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { sent, handle, bot } = harness({}, { render: withSound });
    await handle(tiktok());
    t.mock.timers.tick(POLL_TIMEOUT_MS);
    await new Promise((r) => setImmediate(r));
    assert.equal(sent.stickers, 1);
    assert.equal(sent.withAudio, 0);
    assert.equal(bot.pendingPolls, 0);
  });

  test('SOUND_STICKERS=on skips the poll', async () => {
    const { sent, handle } = harness({ SOUND_STICKERS: 'on' }, { render: withSound });
    await handle(tiktok());
    assert.equal(sent.polls.length, 0);
    assert.equal(sent.withAudio, 1);
  });

  test('silent videos never ask', async () => {
    const { sent, handle } = harness();
    await handle(tiktok());
    assert.equal(sent.polls.length, 0);
    assert.equal(sent.stickers, 1);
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
  test('only help and id are commands', () => {
    assert.equal(parseCommand('!ayuda'), 'help');
    assert.equal(parseCommand('/help'), 'help');
    assert.equal(parseCommand(' !ID '), 'id');
    assert.equal(parseCommand('!s'), null);
    assert.equal(parseCommand('!id please'), null);
    assert.equal(parseCommand('hola'), null);
  });

  test('crop keywords', () => {
    assert.ok(wantsCrop('Cuadrado'));
    assert.ok(wantsCrop('https://x.com/a/status/1 crop'));
    assert.ok(!wantsCrop('cuadradito'));
    assert.ok(!wantsCrop(''));
  });
});
