import {
  getContentType,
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

export interface MessageParts {
  text: string;
  media: MediaRef | null;
  isSticker: boolean;
}

export interface ParsedMessage extends MessageParts {
  /** The message this one replies to, if any. */
  quoted: MessageParts | null;
}

type ContextCarrier = { contextInfo?: proto.IContextInfo | null };

function partsOf(content: proto.IMessage | null | undefined): MessageParts {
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

function contextOf(message: proto.IMessage | undefined): proto.IContextInfo | null {
  if (!message) return null;
  const type = getContentType(message);
  if (!type) return null;
  const inner = message[type] as ContextCarrier | string | null | undefined;
  return typeof inner === 'object' && inner ? (inner.contextInfo ?? null) : null;
}

export function parseMessage(content: proto.IMessage | null | undefined): ParsedMessage {
  const own = partsOf(content);
  const quotedContent = contextOf(normalizeMessageContent(content))?.quotedMessage;
  return { ...own, quoted: quotedContent ? partsOf(quotedContent) : null };
}

export type Command =
  | { name: 'sticker'; fit: 'contain' | 'crop'; rest: string }
  | { name: 'help' }
  | { name: 'id' };

/** Read a `!command` at the start of a message. */
export function parseCommand(text: string): Command | null {
  const match = text.match(/^[!/.](\S+)\s*([\s\S]*)$/);
  if (!match) return null;
  const name = match[1]!.toLowerCase();
  const rest = match[2]!.trim();
  if (name === 's' || name === 'sticker' || name === 'stiker') {
    const crop = /^(crop|recorte|recortar|cuadrado)\b/i.test(rest);
    return { name: 'sticker', fit: crop ? 'crop' : 'contain', rest };
  }
  if (name === 'ayuda' || name === 'help') return { name: 'help' };
  if (name === 'id') return { name: 'id' };
  return null;
}
