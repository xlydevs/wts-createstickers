import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROJECT_URL, loadConfig } from '../src/config.ts';

test('defaults point stickers at the project', () => {
  const config = loadConfig({});
  assert.equal(config.packName, 'wts-createstickers');
  assert.equal(config.packAuthor, PROJECT_URL);
  assert.equal(config.allowedChats.size, 0);
  assert.equal(config.sound, 'ask');
  assert.equal(config.lang, 'es');
  assert.equal(config.pairingPhone, null);
});

test('reads and clamps values', () => {
  const config = loadConfig({
    ALLOWED_CHATS: ' a@g.us , b@s.whatsapp.net ,',
    MAX_VIDEO_SECONDS: '60',
    CONCURRENCY: '0',
    SOUND_STICKERS: 'off',
    BOT_LANG: 'en',
    PAIRING_PHONE: '+34 600 11 22 33',
  });
  assert.deepEqual([...config.allowedChats], ['a@g.us', 'b@s.whatsapp.net']);
  assert.equal(config.maxVideoSeconds, 10);
  assert.equal(config.concurrency, 1);
  assert.equal(config.sound, 'off');
  assert.equal(config.lang, 'en');
  assert.equal(config.pairingPhone, '34600112233');
});
