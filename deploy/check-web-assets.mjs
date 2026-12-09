// Run with Node inside the candidate image after Nginx has started.
import assert from 'node:assert/strict';

const origin = process.env.SMOKE_WEB_ORIGIN || 'http://127.0.0.1:8080';
const get = (path) => fetch(new URL(path, origin), { signal: AbortSignal.timeout(5000), redirect: 'error' });

const index = await get('/');
assert.equal(index.status, 200);
assert.match(index.headers.get('content-type') || '', /text\/html/);
const html = await index.text();
const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="(\/assets\/[^"]+\.js)"/g)].map((match) => match[1]);
assert.ok(scripts.length > 0, 'entry must reference a built JavaScript file');

for (const path of scripts) {
  const chunk = await get(path);
  assert.equal(chunk.status, 200);
  assert.match(chunk.headers.get('content-type') || '', /javascript/);
  assert.match(chunk.headers.get('cache-control') || '', /\bimmutable\b/);
  assert.equal(chunk.headers.get('x-content-type-options'), 'nosniff');
  assert.ok((await chunk.arrayBuffer()).byteLength > 0);
}

for (const path of ['/icon-192.png', '/fonts/Geist-Regular.woff2', '/lunar/moonrise.webp', '/manifest.webmanifest', '/env.js', '/index.html']) {
  const asset = await get(path);
  assert.equal(asset.status, 200, path);
  assert.match(asset.headers.get('cache-control') || '', /\bno-cache\b/, path);
  assert.doesNotMatch(asset.headers.get('cache-control') || '', /immutable/, path);
  assert.equal(asset.headers.get('x-content-type-options'), 'nosniff', path);
  assert.ok((await asset.arrayBuffer()).byteLength > 0, path);
}

const missing = await get('/assets/not-built-00000000.js');
assert.equal(missing.status, 404);
assert.doesNotMatch(missing.headers.get('cache-control') || '', /immutable/);
console.log('Nginx served the real web bundle with revalidating public assets and immutable hashed chunks.');
