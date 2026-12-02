import assert from 'node:assert/strict';
import { test } from 'node:test';
import { proto } from 'baileys';
import protobuf from 'protobufjs/minimal.js';
import { attachAudio, encodeAudioSticker, installSoundStickers } from '../src/whatsapp/sound-sticker.ts';
import { createHash } from 'node:crypto';

/** Split an encoded message into its top-level fields. */
function fields(bytes: Uint8Array): Map<number, Uint8Array | number> {
  const reader = protobuf.Reader.create(bytes);
  const out = new Map<number, Uint8Array | number>();
  while (reader.pos < reader.len) {
    const key = reader.uint32();
    const field = key >>> 3;
    const wire = key & 7;
    if (wire === 2) out.set(field, reader.bytes());
    else if (wire === 0) out.set(field, reader.int32());
    else reader.skipType(wire);
  }
  return out;
}

const webp = Buffer.from('fake webp bytes');
const sticker: proto.Message.IStickerMessage = {
  url: 'https://mmg.whatsapp.net/x',
  mimetype: 'image/webp',
  fileSha256: createHash('sha256').update(webp).digest(),
  isAnimated: true,
};
const audio: proto.Message.IAudioMessage = { mimetype: 'audio/ogg; codecs=opus', seconds: 3, ptt: false };

test('wraps the sticker and its audio as Message.134 → 1 → 26', () => {
  const wrapper = fields(encodeAudioSticker(sticker, audio));
  const inner = fields(wrapper.get(1) as Uint8Array);
  const stickerBytes = inner.get(26) as Uint8Array;
  const stickerFields = fields(stickerBytes);
  assert.equal(stickerFields.get(24), 0);
  const decodedAudio = proto.Message.AudioMessage.decode(stickerFields.get(26) as Uint8Array);
  assert.equal(decodedAudio.mimetype, 'audio/ogg; codecs=opus');
  assert.equal(decodedAudio.seconds, 3);
  // Baileys still reads the sticker part (it skips the new fields).
  assert.equal(proto.Message.StickerMessage.decode(stickerBytes).url, sticker.url);
});

test('the patched encoder moves only registered stickers', () => {
  installSoundStickers();
  const plain = fields(proto.Message.encode({ stickerMessage: { ...sticker, fileSha256: Buffer.from('other') } }).finish());
  assert.ok(plain.has(26));
  assert.ok(!plain.has(134));

  attachAudio(webp, audio);
  const message = { stickerMessage: sticker, messageContextInfo: { messageSecret: Buffer.from('s') } };
  const top = fields(proto.Message.encode(message).finish());
  assert.ok(!top.has(26), 'plain stickerMessage is dropped');
  assert.ok(top.has(134));
  assert.ok(top.has(35), 'other fields stay');

  // Nested encodes (copies sent to our other devices) get the same treatment.
  const device = proto.Message.encode({ deviceSentMessage: { destinationJid: 'x@s.whatsapp.net', message } }).finish();
  const nested = fields(fields(fields(device).get(31) as Uint8Array).get(2) as Uint8Array);
  assert.ok(nested.has(134));
});
