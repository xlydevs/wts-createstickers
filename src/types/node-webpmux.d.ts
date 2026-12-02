declare module 'node-webpmux' {
  class Image {
    exif: Buffer | null | undefined;
    readonly width: number | undefined;
    readonly height: number | undefined;
    readonly hasAnim: boolean;
    readonly hasAlpha: boolean;
    readonly frames: unknown[] | undefined;
    load(source: string | Buffer): Promise<void>;
    save(path: null): Promise<Buffer>;
    save(path: string): Promise<void>;
  }
  const webpmux: { Image: typeof Image };
  export default webpmux;
}
