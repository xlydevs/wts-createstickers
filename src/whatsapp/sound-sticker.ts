import { createHash } from 'node:crypto';
import { proto } from 'baileys';
import protobuf from 'protobufjs/minimal.js';
import { TtlCache } from '../cache.ts';

/*
 * Sound stickers are new in WhatsApp (late 2026) and Baileys' protobufs don't
 * know them yet. On the wire they look like:
 *
 *   Message.134 audioStickerMessage (FutureProofMessage)
 *     └ 1 message: Message
 *         └ 26 stickerMessage: StickerMessage { …usual fields…, 24 premium = 0, 26 audioMessage }
 *
 * We send a normal sticker through Baileys (so it still tags the stanza as a
 * sticker), and when that message is serialized we move the sticker into the
 * wrapper above with its audio attached.
 */

const FIELD_STICKER = 26;
const FIELD_AUDIO_STICKER = 134;
const FIELD_PREMIUM = 24;
const FIELD_AUDIO = 26;
const LENGTH_DELIMITED = 2;
const VARINT = 0;

const tag = (field: number, wireType: number) => (field << 3) | wireType;

/** Audio waiting to be attached, keyed by the sticker file's SHA-256. */
const pending = new TtlCache<proto.Message.IAudioMessage>(60 * 60_000, 500);

const keyFor = (sha: Uint8Array | null | undefined) =>
  sha && sha.length > 0 ? Buffer.from(sha).toString('base64') : null;

/** Attach this audio to the sticker with exactly these bytes, when it is sent. */
export function attachAudio(sticker: Buffer, audio: proto.Message.IAudioMessage): void {
  pending.set(createHash('sha256').update(sticker).digest('base64'), audio);
}

export function encodeAudioSticker(
  sticker: proto.Message.IStickerMessage,
  audio: proto.Message.IAudioMessage,
): Uint8Array {
  const inner = proto.Message.StickerMessage.encode(sticker);
  inner.uint32(tag(FIELD_PREMIUM, VARINT)).int32(0);
  inner.uint32(tag(FIELD_AUDIO, LENGTH_DELIMITED)).bytes(proto.Message.AudioMessage.encode(audio).finish());
  const message = protobuf.Writer.create()
    .uint32(tag(FIELD_STICKER, LENGTH_DELIMITED))
    .bytes(inner.finish())
    .finish();
  // FutureProofMessage { 1: message }
  return protobuf.Writer.create().uint32(tag(1, LENGTH_DELIMITED)).bytes(message).finish();
}

let installed = false;

/** Patch Baileys' Message encoder once so registered stickers carry their audio. */
export function installSoundStickers(): void {
  if (installed) return;
  installed = true;
  const Message = proto.Message;
  const encode = Message.encode.bind(Message);

  Message.encode = (message: proto.IMessage, writer?: protobuf.Writer): protobuf.Writer => {
    const sticker = message.stickerMessage;
    const key = keyFor(sticker?.fileSha256);
    const audio = key ? pending.get(key) : undefined;
    if (!sticker || !audio) return encode(message, writer);

    const out = encode({ ...message, stickerMessage: null }, writer);
    return out.uint32(tag(FIELD_AUDIO_STICKER, LENGTH_DELIMITED)).bytes(encodeAudioSticker(sticker, audio));
  };
}
