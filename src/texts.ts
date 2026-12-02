import { PROJECT_URL } from './config.ts';

const es = {
  help: [
    '*wts-createstickers*',
    '',
    '• Manda una foto, vídeo o GIF y te lo devuelvo como sticker.',
    '• Pega un enlace de X, TikTok o Instagram y saco los stickers del post.',
    '• Responde a un mensaje con *!s* para convertir lo que tenga.',
    '• *!s crop* recorta en cuadrado en vez de dejar bordes transparentes.',
    '• *!s <enlace>* prueba con cualquier otra web.',
    '',
    PROJECT_URL,
  ].join('\n'),
  helpManual: '\n\n(En este chat solo convierto cuando uso *!s*.)',
  chatId: (id: string) => `ID de este chat:\n${id}`,
  nothing: 'Responde a una foto, vídeo o enlace con *!s*, o mándalo con *!s* en el texto.',
  busy: 'Voy con mucha cola, prueba en un rato.',
  failed: (reason: string) => `No pude hacer el sticker: ${reason}`,
  partial: (ok: number, total: number) => `Hice ${ok} de ${total}; el resto falló.`,
  reasons: {
    download: 'no pude descargar ese enlace (puede ser privado o pedir cuenta)',
    tooBig: 'el archivo es demasiado grande',
    timeout: 'tardó demasiado',
    convert: 'no pude convertir ese archivo',
  },
};

const en: typeof es = {
  help: [
    '*wts-createstickers*',
    '',
    '• Send a photo, video or GIF and I send it back as a sticker.',
    '• Paste an X, TikTok or Instagram link and I make stickers from the post.',
    '• Reply to a message with *!s* to convert what it has.',
    '• *!s crop* crops to a square instead of transparent borders.',
    '• *!s <link>* tries any other website.',
    '',
    PROJECT_URL,
  ].join('\n'),
  helpManual: '\n\n(In this chat I only convert with *!s*.)',
  chatId: (id: string) => `This chat's ID:\n${id}`,
  nothing: 'Reply to a photo, video or link with *!s*, or send it with *!s* in the text.',
  busy: 'The queue is full, try again in a bit.',
  failed: (reason: string) => `Couldn't make the sticker: ${reason}`,
  partial: (ok: number, total: number) => `Made ${ok} of ${total}; the rest failed.`,
  reasons: {
    download: "couldn't download that link (it may be private or need an account)",
    tooBig: 'the file is too big',
    timeout: 'it took too long',
    convert: "couldn't convert that file",
  },
};

export type Texts = typeof es;
export const TEXTS: Record<'es' | 'en', Texts> = { es, en };
