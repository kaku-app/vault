import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const root = fileURLToPath(new URL('.', import.meta.url));
const modules = [{ type: 'ESModule', path: root + 'stats-harness.js', contents: `
import worker from './index.js';
export default { fetch(request, env, ctx) {
  return worker.fetch(request, { ...env, ASSETS: { fetch: async url =>
    new URL(url).pathname === '/routes.json'
      ? Response.json(['/notes/example/'])
      : new Response(null, { status: 404 })
  } }, ctx);
}};` }];
for (const file of ['index.js', 'request.js', 'likes.js', 'contributions.js']) {
  modules.push({ type: 'ESModule', path: root + file, contents: await readFile(root + file, 'utf8') });
}
const options = { modules, compatibilityDate: '2026-08-27', cf: false, logRequests: false, d1Databases: ['DB'] };
const runtime = new Miniflare(convertV4MiniflareOptions ? convertV4MiniflareOptions(options) : options);
after(() => runtime.dispose());

const db = await runtime.getD1Database('DB');
await db.exec(`
CREATE TABLE page_stats (path TEXT PRIMARY KEY, views INTEGER, updated_at TEXT);
CREATE TABLE site_stats (key TEXT PRIMARY KEY, value INTEGER, updated_at TEXT);
INSERT INTO site_stats (key, value) VALUES ('total_views', 10);
INSERT INTO page_stats (path, views) VALUES ('/notes/example/', 4);
`.trim());

const base = 'https://example.com';
const stats = path => runtime.dispatchFetch(base + '/api/stats?' + new URLSearchParams({ path }));
const hit = (body, headers = {}) => runtime.dispatchFetch(base + '/api/hit', {
  method: 'POST',
  headers: { Origin: base, 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

test('page and site views increment together without a visitor table or cookies', async () => {
  const path = '/notes/example/';
  assert.deepEqual(await (await stats(path)).json(), { path, pageViews: 4, totalViews: 10 });
  const hits = await Promise.all([hit({ path }), hit({ path }, { Cookie: 'unrelated=value' })]);
  const counts = [];
  for (const response of hits) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Set-Cookie'), null);
    const { pageViews, ...value } = await response.json();
    assert.deepEqual(value, { path, totalViews: pageViews + 6 });
    counts.push(pageViews);
  }
  assert.deepEqual(counts.sort(), [5, 6]);
  assert.deepEqual(await (await stats(path)).json(), { path, pageViews: 6, totalViews: 12 });
});

test('invalid requests and crawlers do not increment counts', async () => {
  const path = '/notes/example/';
  const before = await (await stats(path)).json();
  assert.equal((await hit({ path: '' })).status, 400);
  assert.equal((await hit({ path, padding: ' '.repeat(2048) })).status, 400);
  assert.equal((await hit({ path }, { Origin: 'https://other.example' })).status, 403);
  assert.equal((await hit({ path: '/notes/missing/' })).status, 403);
  await hit({ path }, { 'User-Agent': 'Example crawler' });
  assert.deepEqual(await (await stats(path)).json(), before);
});
