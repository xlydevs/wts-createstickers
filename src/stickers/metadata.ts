import webpmux from 'node-webpmux';

export interface StickerMeta {
  packName: string;
  packAuthor: string;
  emojis?: string[];
}

const PACK_ID = 'io.github.xlydevs.wts-createstickers';
/** EXIF tag WhatsApp reads the sticker-pack JSON from. */
const WHATSAPP_TAG = 0x5741;
const HEADER_SIZE = 22; // TIFF header (8) + entry count (2) + one IFD entry (12)

/**
 * Build the EXIF block WhatsApp uses to show a sticker's pack name and author:
 * a little-endian TIFF with a single IFD entry pointing at a JSON payload.
 */
export function buildStickerExif(meta: StickerMeta): Buffer {
  const json = Buffer.from(
    JSON.stringify({
      'sticker-pack-id': PACK_ID,
      'sticker-pack-name': meta.packName,
      'sticker-pack-publisher': meta.packAuthor,
      emojis: meta.emojis ?? ['🙂'],
    }),
    'utf8',
  );
  const header = Buffer.alloc(HEADER_SIZE);
  header.write('II', 0, 'latin1'); // little-endian byte order
  header.writeUInt16LE(42, 2); // TIFF magic
  header.writeUInt32LE(8, 4); // first IFD right after the header
  header.writeUInt16LE(1, 8); // one entry
  header.writeUInt16LE(WHATSAPP_TAG, 10);
  header.writeUInt16LE(7, 12); // type UNDEFINED (raw bytes)
  header.writeUInt32LE(json.length, 14);
  header.writeUInt32LE(HEADER_SIZE, 18); // payload offset
  return Buffer.concat([header, json]);
}

export async function withStickerMeta(webp: Buffer, meta: StickerMeta): Promise<Buffer> {
  const image = new webpmux.Image();
  await image.load(webp);
  image.exif = buildStickerExif(meta);
  return image.save(null);
}
