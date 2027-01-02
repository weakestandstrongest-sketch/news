import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];

test('ページの中の <script> は、番号（SHA-256）で許したものだけ', () => {
  const want = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  const have = csp.match(/'sha256-[^']+'/g);
  assert.deepEqual(have, want, 'index.html の CSP の番号を、want の値に直してください');
});
test('ゆるい書き方がない', () => {
  const s = csp.split('; ').find((x) => x.startsWith('script-src'));
  assert.ok(!/unsafe|https:|\*/.test(s)); assert.match(csp, /default-src 'none'/); assert.match(csp, /connect-src 'self';/);
  assert.ok(!/\son[a-z]+="/.test(html));
});
