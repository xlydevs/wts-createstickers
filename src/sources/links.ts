export type Source = 'x' | 'tiktok' | 'instagram' | 'direct' | 'other';

export interface Link {
  source: Source;
  url: string;
}

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;
const TRAILING_PUNCTUATION = /[).,;:!?\]}»”’]+$/;
const MEDIA_EXT = /\.(jpe?g|png|webp|gif|heic|mp4|mov|webm|m4v)$/i;

const HOSTS: Array<[Source, string[]]> = [
  ['x', ['x.com', 'twitter.com', 'fxtwitter.com', 'vxtwitter.com', 'fixupx.com', 'fixvx.com']],
  ['tiktok', ['tiktok.com']],
  ['instagram', ['instagram.com', 'instagr.am', 'ddinstagram.com']],
];

function matchesHost(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function classify(url: URL): Source {
  const host = url.hostname.toLowerCase();
  for (const [source, domains] of HOSTS) {
    if (!domains.some((d) => matchesHost(host, d))) continue;
    if (source === 'x') return /\/status(es)?\/\d+/.test(url.pathname) ? 'x' : 'other';
    if (source === 'instagram') return /^\/(p|reels?|tv)\//.test(url.pathname) ? 'instagram' : 'other';
    return source;
  }
  return MEDIA_EXT.test(url.pathname) ? 'direct' : 'other';
}

/** Every http(s) link in a message, classified by where it points. */
export function findLinks(text: string): Link[] {
  const seen = new Set<string>();
  const links: Link[] = [];
  for (const raw of text.match(URL_PATTERN) ?? []) {
    const cleaned = raw.replace(TRAILING_PUNCTUATION, '');
    let url: URL;
    try {
      url = new URL(cleaned);
    } catch {
      continue;
    }
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    links.push({ source: classify(url), url: url.href });
  }
  return links;
}
