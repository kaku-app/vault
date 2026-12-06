import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const root = fileURLToPath(new URL('.', import.meta.url));
const harness = `import worker from './index.js';
globalThis.fetch = async (url, init) => {
  // Let workerd validate the request options before simulating either upstream.
  if (new Request(url, init).redirect !== 'manual') throw new Error('Unexpected OAuth redirect mode');
  if (url === 'https://giscus.app/api/oauth/token') {
    const { session } = JSON.parse(init.body);
    if (session === 'offline') return new Response('', { status: 503 });
    if (!/^session-[0-9]+(-other-device)?$/.test(session)) return new Response('', { status: 400 });
    return Response.json({ token: 'oauth-' + session.split('-')[1] });
  }
  if (url !== 'https://api.github.com/user') throw new Error('Unexpected upstream');
  const id = Number(init.headers.Authorization.replace('Bearer oauth-', ''));
  return Response.json({ id, login: 'reader-' + id });
};
export default { fetch(request, env, ctx) {
  return worker.fetch(request, { ...env, ASSETS: { fetch: async () =>
    request.headers.has('X-Fail-Routes') ? new Response('missing', {status: 404}) :
    Response.json(['/', '/en_US/', '/notes/example/', '/memos/随记/', '/en_US/notes/example/', '/notes/parallel/', '/notes/rollback/', '/about/', '/en_US/about/'].filter(path => path !== request.headers.get('X-Omit-Path')))
  } }, ctx);
}};`;
const modules = [{ type: 'ESModule', path: root + 'likes-harness.js', contents: harness }];
for (const file of ['index.js', 'likes.js', 'request.js', 'contributions.js']) modules.push({ type: 'ESModule', path: root + file, contents: await readFile(root + file, 'utf8') });
const options = { modules, compatibilityDate: '2026-08-27', cf: false, logRequests: false, d1Databases: ['DB'] };
const runtime = new Miniflare(convertV4MiniflareOptions ? convertV4MiniflareOptions(options) : options);
after(() => runtime.dispose());
const db = await runtime.getD1Database('DB');
// D1 exec is line-oriented; each complete SQL statement (including a trigger)
// belongs on one line in the migration runner used by this test.
const migration = await readFile(new URL('../migrations/0002_likes.sql', import.meta.url), 'utf8');
const statements = migration.replace(/--[^\n]*/g, '').match(/CREATE TRIGGER[\s\S]*?END;|CREATE TABLE[\s\S]*?;/g);
for (const statement of statements) await db.exec(statement.replace(/\s+/g, ' '));
const base = 'https://example.com';
const get = (paths, session, extra = {}) => runtime.dispatchFetch(`${base}/api/likes?${new URLSearchParams(paths.map(path => ['path', path]))}`, { headers: { ...(session ? { Authorization: 'Bearer ' + session } : {}), ...extra } });
const put = (path, liked, session, extra = {}) => runtime.dispatchFetch(`${base}/api/likes`, { method: 'PUT', headers: { Origin: base, 'Content-Type': 'application/json', ...(session ? { Authorization: 'Bearer ' + session } : {}), ...extra }, body: JSON.stringify({ path, liked }) });
const state = async response => { assert.equal(response.status, 200, await response.clone().text()); return (await response.json()).items[0]; };
const cookieFor = response => response.headers.get('Set-Cookie')?.split(';')[0];

test('verified account likes survive new sessions and reject anonymous or invalid writes', async () => {
  const path = '/notes/example/';
  const first = await get([path]);
  assert.equal(cookieFor(first), undefined);
  assert.match(first.headers.get('Cache-Control'), /no-store/);
  assert.deepEqual(await state(first), { path, count: 0, liked: false });
  for (const [session, status] of [[null, 401], ['forged', 401], ['offline', 503]]) {
    assert.equal((await put(path, true, session, { Cookie: 'unrelated=value' })).status, status);
  }
  const profile = await runtime.dispatchFetch(base + '/api/account', { headers: { Authorization: 'Bearer session-42' } });
  assert.deepEqual(await profile.json(), { id: 42, login: 'reader-42' });
  const created = await put(path, true, 'session-42');
  assert.equal(cookieFor(created), undefined);
  assert.equal((await state(created)).count, 1);
  assert.equal((await state(await put(path, true, 'session-42-other-device'))).count, 1);
  assert.deepEqual(await state(await get([path], 'session-42-other-device')), { path, count: 1, liked: true });
  assert.deepEqual(await state(await get([path])), { path, count: 1, liked: false });
  assert.equal((await state(await put(path, true, 'session-43'))).count, 2);
  assert.equal((await state(await put(path, false, 'session-42'))).count, 1);
  assert.equal((await state(await put(path, false, 'session-42-other-device'))).count, 1);
  assert.equal((await state(await get([path], 'session-43'))).liked, true);
});

test('published home and About pages support reading, liking, revisiting and cancelling', async () => {
  for (const path of ['/', '/en_US/', '/about/', '/en_US/about/']) {
    const first = await get([path]);
    assert.equal(cookieFor(first), undefined);
    assert.deepEqual(await state(first), { path, count: 0, liked: false });
    const session = 'session-42';
    const created = await put(path, true, session);
    assert.deepEqual(await state(created), { path, count: 1, liked: true });
    assert.deepEqual(await state(await get([path + '?ui=en_US#top'], session)), { path, count: 1, liked: true });
    assert.deepEqual(await state(await put(path, true, session)), { path, count: 1, liked: true });
    assert.deepEqual(await state(await put(path, false, session)), { path, count: 0, liked: false });
    assert.equal((await get([path], null, { 'X-Omit-Path': path })).status, 404);
    assert.equal((await put(path, true, null, { 'X-Omit-Path': path })).status, 404);
    assert.equal((await get([path], null, { 'X-Fail-Routes': '1' })).status, 503);
  }
  for (const path of ['/about/child/', '/aboutness/', '/archive/']) {
    assert.equal((await put(path, true)).status, 400);
  }
});

test('encoded memo paths and batch reads use the same account identity', async () => {
  const session = 'session-42';
  assert.equal((await state(await put('/memos/%E9%9A%8F%E8%AE%B0/', true, session))).path, '/memos/随记/');
  const response = await get(['/memos/随记/', '/en_US/notes/example/'], session);
  assert.equal(cookieFor(response), undefined);
  const data = await response.json();
  assert.deepEqual(data.items.map(item => item.liked), [true, false]);
});

test('concurrent duplicates and cancellations keep the total consistent', async () => {
  const sessions = Array.from({ length: 8 }, (_, index) => 'session-' + (index + 1));
  await Promise.all(sessions.flatMap(session => [put('/notes/parallel/', true, session), put('/notes/parallel/', true, session)]));
  assert.equal((await state(await get(['/notes/parallel/']))).count, 8);
  await Promise.all(sessions.flatMap(session => [put('/notes/parallel/', false, session), put('/notes/parallel/', false, session)]));
  assert.equal((await state(await get(['/notes/parallel/']))).count, 0);
});

test('rejects unpublished paths, malformed requests and cross-site mutations without writing', async () => {
  assert.equal((await get(['/notes/draft/'])).status, 404);
  for (const path of ['/memos/', '/notes/%ZZ/', '//evil.test/notes/example/']) assert.equal((await get([path])).status, 400);
  assert.equal((await get(['/notes/example/'], null, { 'X-Fail-Routes': '1' })).status, 503);
  assert.equal((await put('/notes/example/', true, null, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await put('/notes/example/', true, null, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await put('/notes/example/', 'true')).status, 400);
  assert.equal((await put('/notes/example/', true, null, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await runtime.dispatchFetch(base + '/api/likes', { method: 'POST' })).status, 405);
  const tooBig = await runtime.dispatchFetch(base + '/api/likes', { method: 'PUT', headers: { Origin: base, 'Content-Type': 'application/json' }, body: ' '.repeat(2050) });
  assert.equal(tooBig.status, 400);
});

test('a failed count trigger rolls back the like record', async () => {
  await db.exec("CREATE TRIGGER fail_count BEFORE INSERT ON like_counts WHEN NEW.path = '/notes/rollback/' BEGIN SELECT RAISE(ABORT, 'test failure'); END;");
  assert.equal((await put('/notes/rollback/', true, 'session-42')).status, 503);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM likes WHERE path = '/notes/rollback/'").first()).n, 0);
});
