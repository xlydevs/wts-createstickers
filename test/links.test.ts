import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { findPreviewImage } from '../src/sources/instagram.ts';
import { findLinks } from '../src/sources/links.ts';

describe('findLinks', () => {
  test('classifies supported sites', () => {
    const links = findLinks(`mira esto https://x.com/user/status/123?s=20 y
      https://vm.tiktok.com/ZMabc/ y https://www.instagram.com/reel/Cxyz_1/?igsh=1
      y https://twitter.com/a/statuses/9`);
    assert.deepEqual(
      links.map((l) => l.source),
      ['x', 'tiktok', 'instagram', 'x'],
    );
  });

  test('profiles and other pages are not treated as posts', () => {
    const links = findLinks('https://x.com/user https://instagram.com/someone https://example.com/page');
    assert.deepEqual(links.map((l) => l.source), ['other', 'other', 'other']);
  });

  test('direct media files', () => {
    const [link] = findLinks('(https://example.com/cat.GIF)');
    assert.equal(link?.source, 'direct');
    assert.equal(link?.url, 'https://example.com/cat.GIF');
  });

  test('strips trailing punctuation and drops duplicates', () => {
    const links = findLinks('https://x.com/a/status/1, https://x.com/a/status/1.');
    assert.equal(links.length, 1);
    assert.equal(links[0]?.url, 'https://x.com/a/status/1');
  });

  test('lookalike domains are not matched', () => {
    assert.equal(findLinks('https://notx.com/a/status/1')[0]?.source, 'other');
    assert.equal(findLinks('https://mobile.twitter.com/a/status/1')[0]?.source, 'x');
  });

  test('no links in plain text', () => {
    assert.deepEqual(findLinks('hola qué tal'), []);
  });
});

describe('findPreviewImage', () => {
  test('reads og:image in either attribute order', () => {
    assert.equal(
      findPreviewImage('<meta property="og:image" content="https://cdn/x.jpg?a=1&amp;b=2" />'),
      'https://cdn/x.jpg?a=1&b=2',
    );
    assert.equal(findPreviewImage('<meta content="https://cdn/y.jpg" property="og:image">'), 'https://cdn/y.jpg');
    assert.equal(findPreviewImage('<html></html>'), null);
  });
});
