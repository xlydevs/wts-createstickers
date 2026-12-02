import {
  normalizeMessageContent,
  type DownloadableMessage,
  type MediaType,
  type proto,
} from 'baileys';
import { extForMime, mediaKindForExt, type Media } from '../media.ts';

/** Media attached to a WhatsApp message, not downloaded yet. */
export interface MediaRef {
  kind: Media['kind'];
  ext: string;
  type: MediaType;
  source: DownloadableMessage;
}

export interface ParsedMessage {
  text: string;
  media: MediaRef | null;
  isSticker: boolean;
}

export function parseMessage(content: proto.IMessage | null | undefined): ParsedMessage {
  const message = normalizeMessageContent(content);
  if (!message) return { text: '', media: null, isSticker: false };

  const text = (
    message.conversation ??
    message.extendedTextMessage?.text ??
    message.imageMessage?.caption ??
    message.videoMessage?.caption ??
    message.documentMessage?.caption ??
    message.documentWithCaptionMessage?.message?.documentMessage?.caption ??
    ''
  ).trim();

  return { text, media: mediaOf(message), isSticker: Boolean(message.stickerMessage) };
}

function mediaOf(message: proto.IMessage): MediaRef | null {
  if (message.imageMessage) {
    const ext = extForMime(message.imageMessage.mimetype) ?? 'jpg';
    return { kind: mediaKindForExt(ext), ext, type: 'image', source: message.imageMessage };
  }
  if (message.videoMessage) {
    const ext = extForMime(message.videoMessage.mimetype) ?? 'mp4';
    return { kind: 'video', ext, type: 'video', source: message.videoMessage };
  }
  const doc = message.documentMessage ?? message.documentWithCaptionMessage?.message?.documentMessage;
  if (doc) {
    const mime = doc.mimetype ?? '';
    if (!/^(image|video)\//.test(mime)) return null;
    const ext = extForMime(mime) ?? (mime.startsWith('video/') ? 'mp4' : 'png');
    return { kind: mediaKindForExt(ext), ext, type: 'document', source: doc };
  }
  return null;
}

export type Command = 'help' | 'id';

/** Read `!ayuda` / `!help` / `!id`. Everything else is just a message. */
export function parseCommand(text: string): Command | null {
  const match = text.trim().match(/^[!/.](\S+)$/);
  const name = match?.[1]?.toLowerCase();
  if (name === 'ayuda' || name === 'help') return 'help';
  if (name === 'id') return 'id';
  return null;
}

/** "crop" or "cuadrado" in the caption fills the square instead of keeping the shape. */
export function wantsCrop(text: string): boolean {
  return /(^|\s)(crop|cuadrado|recorte|recortar)(\s|$)/i.test(text);
}
