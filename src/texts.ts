import { PROJECT_URL } from './config.ts';

const es = {
  help: [
    '*wts-createstickers*',
    '',
    '• Manda una foto, vídeo o GIF y te lo devuelvo como sticker.',
    '• Pega un enlace de X, TikTok o Instagram y saco los stickers del post.',
    '• Si el vídeo tiene sonido te pregunto si lo quieres con audio.',
    '• Escribe *cuadrado* en el texto para recortar en vez de dejar bordes transparentes.',
    '',
    PROJECT_URL,
  ].join('\n'),
  chatId: (id: string) => `ID de este chat:\n${id}`,
  busy: 'Voy con mucha cola, prueba en un rato.',
  soundQuestion: '¿El sticker con audio?',
  withSound: '🔊 Con audio',
  withoutSound: '🔇 Sin audio',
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
    '• If the video has sound I ask whether you want it in the sticker.',
    '• Write *crop* in the text to fill the square instead of transparent borders.',
    '',
    PROJECT_URL,
  ].join('\n'),
  chatId: (id: string) => `This chat's ID:\n${id}`,
  busy: 'The queue is full, try again in a bit.',
  soundQuestion: 'Sticker with sound?',
  withSound: '🔊 With sound',
  withoutSound: '🔇 Without sound',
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
