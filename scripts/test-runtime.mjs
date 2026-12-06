import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

// Exercise the deployed entry point, generated routes, D1 migrations and real
// Durable Object together. No API handlers or asset responses are mocked.
const root = new URL('../', import.meta.url);
const config = JSON.parse(await readFile(new URL('wrangler.jsonc', root), 'utf8'));
const modules = [];
for (const file of [config.main, 'worker/request.js', 'worker/likes.js', 'worker/contributions.js']) {
  modules.push({ type: 'ESModule', path: fileURLToPath(new URL(file, root)), contents: await readFile(new URL(file, root), 'utf8') });
}
const options = {
  modules, compatibilityDate: config.compatibility_date, cf: false, logRequests: false,
  bindings: config.vars,
  kvNamespaces: config.kv_namespaces.map(binding => binding.binding),
  d1Databases: config.d1_databases.map(binding => binding.binding),
  durableObjects: Object.fromEntries(config.durable_objects.bindings.map(binding =>
    [binding.name, { className: binding.class_name, useSQLite: true }])),
  assets: {
    ...config.assets, directory: fileURLToPath(new URL(config.assets.directory + '/', root)),
    routerConfig: { has_user_worker: true },
  },
};
const runtime = new Miniflare(convertV4MiniflareOptions ? convertV4MiniflareOptions(options) : options);
const origin = 'http://localhost';
const request = (path, body, headers = {}) => runtime.dispatchFetch(origin + path, {
  method: body === undefined ? 'GET' : path === '/api/hit' ? 'POST' : 'PUT',
  headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
async function json(response) {
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}
function nextPresence(socket, path, expectedViewers) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.removeEventListener('message', listener); reject(new Error('Presence broadcast timed out')); }, 5000);
    function listener(event) {
      const data = JSON.parse(event.data);
      if (data.type !== 'presence' || data.path !== path || data.siteViewers !== expectedViewers) return;
      clearTimeout(timer);
      socket.removeEventListener('message', listener);
      resolve(data);
    }
    socket.addEventListener('message', listener);
  });
}

const sockets = new Set();
try {
  const db = await runtime.getD1Database('DB');
  for (const file of (await readdir(new URL('migrations/', root))).filter(file => file.endsWith('.sql')).sort()) {
    const sql = (await readFile(new URL('migrations/' + file, root), 'utf8')).replace(/--[^\n]*/g, '');
    for (const statement of sql.match(/CREATE TRIGGER[\s\S]*?END;|(?:CREATE TABLE|CREATE INDEX|INSERT)[^;]+;/g) || []) {
      await db.exec(statement.replace(/\s+/g, ' '));
    }
    if (file === '0001_init.sql') {
      await db.exec("INSERT INTO page_stats (path, views) VALUES ('/', 947);");
      await db.exec("UPDATE site_stats SET value = 3748 WHERE key = 'total_views';");
    }
  }
  assert.deepEqual(await json(await request('/api/stats?path=/')), { path: '/', pageViews: 947, totalViews: 3748 }, 'Migrations preserve historical statistics');

  const routes = await json(await request('/routes.json'));
  const article = routes.find(path => /^\/notes\/.+\/$/.test(path));
  assert.ok(article, 'Built vault needs a published note for the runtime check');
  for (const path of ['/', '/en_US/', article]) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    const footer = (await response.text()).match(/<footer class="home-footer">([\s\S]*?)<\/footer>/)?.[1] || '';
    assert.match(footer, /data-privacy-open/, 'Build with a Daybook CLI that includes the footer privacy policy');
  }

  for (const path of ['/api/github', '/github-profile.json']) assert.equal((await request(path)).status, 404, path);

  const calendarPath = '/api/github-contributions?user=' + config.vars.GITHUB_USERNAME;
  assert.equal((await request(calendarPath)).status, 503);
  const calendar = { updatedAt: '2026-11-24T00:17:00Z', days: [{ date: '2026-11-23', count: 2, level: 1 }] };
  const kv = await runtime.getKVNamespace('GITHUB_CACHE');
  await kv.put('contributions:v1:' + config.vars.GITHUB_USERNAME.toLowerCase(), JSON.stringify(calendar));
  assert.deepEqual(await json(await request(calendarPath)), calendar);

  const hit = await request('/api/hit', { path: '/' }, { Cookie: 'unrelated=value' });
  assert.equal(hit.headers.get('Set-Cookie'), null);
  assert.deepEqual(await json(hit), { path: '/', pageViews: 948, totalViews: 3749 });
  const articleHit = await request('/api/hit', { path: article });
  assert.equal(articleHit.headers.get('Set-Cookie'), null);
  assert.deepEqual(await json(articleHit), { path: article, pageViews: 1, totalViews: 3750 });

  const likePaths = ['/', '/en_US/', article];
  const likesURL = '/api/likes?' + new URLSearchParams(likePaths.map(path => ['path', path]));
  assert.deepEqual((await json(await request(likesURL))).items, likePaths.map(path => ({ path, count: 0, liked: false })));
  const liked = await request('/api/likes', { path: article, liked: true });
  assert.equal(liked.status, 401);
  assert.equal(liked.headers.get('Set-Cookie'), null);

  const presence = await runtime.dispatchFetch(origin + '/api/presence?path=/', { headers: { Origin: origin, Upgrade: 'websocket' } });
  assert.equal(presence.status, 101);
  const socket = presence.webSocket;
  assert.ok(socket);
  sockets.add(socket);
  const initial = nextPresence(socket, '/', 1);
  socket.accept();
  assert.equal((await initial).pageViewers, 1);
  const bothOnline = nextPresence(socket, '/', 2);
  const secondPresence = await runtime.dispatchFetch(origin + '/api/presence?path=/', { headers: { Origin: origin, Upgrade: 'websocket' } });
  assert.equal(secondPresence.status, 101);
  const second = secondPresence.webSocket;
  assert.ok(second);
  sockets.add(second);
  const secondOnline = nextPresence(second, '/', 2);
  second.accept();
  const initialCounts = await Promise.all([bothOnline, secondOnline]);
  assert.deepEqual(initialCounts.map(counts => counts.pageViewers), [2, 2]);

  const navigated = nextPresence(socket, article, 2);
  const stayed = nextPresence(second, '/', 2);
  socket.send(JSON.stringify({ type: 'navigate', path: article }));
  assert.equal((await navigated).pageViewers, 1);
  assert.equal((await stayed).pageViewers, 1);
  const remaining = nextPresence(socket, article, 1);
  second.close(1000, 'Second reader left');
  sockets.delete(second);
  assert.equal((await remaining).pageViewers, 1);
  console.log('Runtime check passed: assets, cookie-free page views, likes and live presence.');
} finally {
  for (const socket of sockets) socket.close(1000, 'Runtime check complete');
  await runtime.dispose();
}
