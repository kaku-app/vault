import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const root = fileURLToPath(new URL('.', import.meta.url));
const modules = [{
  type: 'ESModule', path: root + 'contributions-harness.js', contents: `
    import worker from './index.js';
    import { refreshContributions } from './contributions.js';
    export default {
      async fetch(request, env, ctx) {
        const path = new URL(request.url).pathname;
        if (path === '/refresh' || path === '/broken') {
          try {
            await refreshContributions(env, async (url, options) => {
              if (url !== 'https://github.com/users/statindet/contributions' || options.headers['Accept-Language'] !== 'en-US') {
                throw new Error('Unexpected upstream request');
              }
              return new Response(path === '/broken' ? '<h1>Unavailable</h1>' : env.UPSTREAM, {
                headers: { 'Content-Type': 'text/html' },
              });
            });
            return new Response(null, { status: 204 });
          } catch (error) {
            return new Response(error.message, { status: 502 });
          }
        }
        return worker.fetch(request, env, ctx);
      },
    };
  `,
}];
for (const file of ['index.js', 'request.js', 'likes.js', 'contributions.js']) {
  modules.push({ type: 'ESModule', path: root + file, contents: await readFile(root + file, 'utf8') });
}
const options = {
  modules, compatibilityDate: '2026-10-01', cf: false, logRequests: false,
  kvNamespaces: ['GITHUB_CACHE'],
  bindings: {
    GITHUB_USERNAME: 'StatIndet',
    UPSTREAM: `<table>
      <tr><td id="two" data-date="2026-11-24" data-level="3"></td></tr>
      <tr><td id="one" data-date="2026-11-23" data-level="0"></td></tr>
    </table><tool-tip for="two"><strong>1,024</strong> contributions on November 24th.</tool-tip>`,
  },
};
const runtime = new Miniflare(convertV4MiniflareOptions ? convertV4MiniflareOptions(options) : options);
after(() => runtime.dispose());

test('refresh stores only calendar data and retains the last successful snapshot', async () => {
  const api = 'http://localhost/api/github-contributions?user=StatIndet';
  const kv = await runtime.getKVNamespace('GITHUB_CACHE');
  await kv.put('profile:statindet', JSON.stringify({ name: 'Legacy snapshot', contributions: {} }));
  const empty = await runtime.dispatchFetch(api);
  assert.equal(empty.status, 503);
  assert.equal(empty.headers.get('Cache-Control'), 'no-store');
  const refreshed = await runtime.dispatchFetch('http://localhost/refresh');
  assert.equal(refreshed.status, 204, await refreshed.text());

  const response = await runtime.dispatchFetch(api);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300');
  const snapshot = await response.json();
  assert.deepEqual(Object.keys(snapshot).sort(), ['days', 'updatedAt']);
  assert.ok(Number.isFinite(Date.parse(snapshot.updatedAt)));
  assert.deepEqual(snapshot.days, [
    { date: '2026-11-23', count: 0, level: 0 },
    { date: '2026-11-24', count: 1024, level: 3 },
  ]);
  assert.deepEqual((await kv.list()).keys.map(key => key.name), ['contributions:v1:statindet', 'profile:statindet']);
  assert.equal((await runtime.dispatchFetch('http://localhost/broken')).status, 502);
  assert.deepEqual(await (await runtime.dispatchFetch(api)).json(), snapshot);
  assert.equal((await runtime.dispatchFetch(api.replace('StatIndet', 'another-user'))).status, 404);
  assert.equal((await runtime.dispatchFetch(api, { method: 'POST' })).status, 405);
});
