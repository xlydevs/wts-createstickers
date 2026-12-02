import type { CacheStore } from 'baileys';

/** Small in-memory map with expiry and a size cap (oldest entries go first). */
export class TtlCache<T> {
  readonly #items = new Map<string, { value: T; expires: number }>();
  readonly #ttlMs: number;
  readonly #maxSize: number;

  constructor(ttlMs: number, maxSize = 500) {
    this.#ttlMs = ttlMs;
    this.#maxSize = maxSize;
  }

  get(key: string): T | undefined {
    const item = this.#items.get(key);
    if (!item) return undefined;
    if (item.expires < Date.now()) {
      this.#items.delete(key);
      return undefined;
    }
    return item.value;
  }

  set(key: string, value: T): void {
    this.#items.delete(key);
    this.#items.set(key, { value, expires: Date.now() + this.#ttlMs });
    while (this.#items.size > this.#maxSize) {
      const oldest = this.#items.keys().next().value;
      if (oldest === undefined) break;
      this.#items.delete(oldest);
    }
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  delete(key: string): void {
    this.#items.delete(key);
  }

  clear(): void {
    this.#items.clear();
  }

  /** Adapter for Baileys' cache options. */
  asStore(): CacheStore {
    return {
      get: <V>(key: string) => this.get(key) as V | undefined,
      set: <V>(key: string, value: V) => this.set(key, value as unknown as T),
      del: (key: string) => this.delete(key),
      flushAll: () => this.clear(),
    };
  }
}
