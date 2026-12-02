export const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

export interface Download {
  data: Buffer;
  mime: string | null;
}

export interface HttpOptions {
  maxBytes?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

/** GET a URL into memory, giving up past a size or time limit. */
export async function download(url: string, options: HttpOptions = {}): Promise<Download> {
  const maxBytes = options.maxBytes ?? 50 * 1024 * 1024;
  const res = await fetch(url, {
    headers: { 'user-agent': BROWSER_UA, ...options.headers },
    redirect: 'follow',
    signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} downloading ${new URL(url).hostname}`);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > maxBytes) throw new Error('the file is too big');

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('the file is too big');
    chunks.push(Buffer.from(chunk));
  }
  return { data: Buffer.concat(chunks), mime: res.headers.get('content-type') };
}

export async function getText(url: string, options: HttpOptions = {}): Promise<string> {
  const { data } = await download(url, { maxBytes: 5 * 1024 * 1024, ...options });
  return data.toString('utf8');
}
