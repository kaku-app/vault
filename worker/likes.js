import { readJSON } from './request.js';

function json(value, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Authorization' } });
}

// Resolve the same encrypted session used by the giscus widget. Only the
// verified numeric GitHub ID participates in the unique (path, identity) key.
async function githubAccount(request) {
  const session = /^Bearer ([^\s]{1,4096})$/.exec(request.headers.get('Authorization') || '')?.[1];
  if (!session) return json({ error: 'Sign in with GitHub' }, 401);
  const options = { redirect: 'manual', signal: AbortSignal.timeout(6000) };
  const exchange = await fetch('https://giscus.app/api/oauth/token', {
    ...options, method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session }),
  });
  if (exchange.status === 400) return json({ error: 'Session expired' }, 401);
  if (!exchange.ok) throw new Error('giscus unavailable');
  const { token } = await exchange.json();
  if (typeof token !== 'string' || !token) throw new Error('Missing GitHub token');
  const user = await fetch('https://api.github.com/user', {
    ...options, headers: { Authorization: 'Bearer ' + token, 'User-Agent': 'Daybook' },
  });
  if (user.status === 401) return json({ error: 'Session expired' }, 401);
  if (!user.ok) throw new Error('GitHub unavailable');
  const { id, login } = await user.json();
  if (!Number.isSafeInteger(id) || id <= 0 || typeof login !== 'string') throw new Error('Invalid GitHub profile');
  return { id, login };
}

export async function handleAccount(request) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  try {
    const account = await githubAccount(request);
    return account instanceof Response ? account : json(account);
  } catch {
    return json({ error: 'GitHub account unavailable' }, 503);
  }
}

function articlePath(raw) {
  if (typeof raw !== 'string' || raw.length > 1024 || !raw.startsWith('/') || raw.startsWith('//')) return null;
  try {
    const path = decodeURI(new URL(raw, 'https://daybook.invalid').pathname).replace(/\/+$/, '') + '/';
    if (path === '/' || path === '/en_US/') return path;
    return /^\/(?:en_US\/)?(?:about|(?:notes|memos)\/.+)\/$/.test(path) ? path : null;
  } catch { return null; }
}

export async function handleLikes(request, env) {
  const url = new URL(request.url);
  if (!['GET', 'PUT'].includes(request.method)) return json({ error: 'Method not allowed' }, 405);
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') return json({ error: 'Forbidden' }, 403);
  let paths;
  let desired;
  if (request.method === 'PUT') {
    if (request.headers.get('Origin') !== url.origin) return json({ error: 'Forbidden' }, 403);
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return json({ error: 'Expected JSON' }, 415);
    let body;
    try { body = await readJSON(request); } catch { return json({ error: 'Invalid body' }, 400); }
    if (!body || typeof body.liked !== 'boolean') return json({ error: 'Expected liked boolean' }, 400);
    paths = [articlePath(body.path)];
    desired = body.liked;
  } else {
    paths = [...new Set(url.searchParams.getAll('path').map(articlePath))];
  }
  if (!paths.length || paths.length > 50 || paths.includes(null)) return json({ error: 'Invalid article paths' }, 400);

  try {
    // Fail closed: only published routes that support likes may receive them.
    const response = await env.ASSETS.fetch(new URL('/routes.json', url.origin));
    if (!response.ok) return json({ error: 'Routes unavailable' }, 503);
    const routes = await response.json();
    if (!Array.isArray(routes)) return json({ error: 'Routes unavailable' }, 503);
    const published = new Set(routes.map(articlePath).filter(Boolean));
    if (paths.some(path => !published.has(path))) return json({ error: 'Unknown article' }, 404);

    const mutating = desired !== undefined;
    let visitor = '';
    if (mutating || request.headers.has('Authorization')) {
      const account = await githubAccount(request);
      if (account instanceof Response) return account;
      visitor = 'github:' + account.id;
    }
    const statements = [];
    if (mutating) {
      statements.push(desired
        ? env.DB.prepare('INSERT INTO likes (path, visitor_hash) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(paths[0], visitor)
        : env.DB.prepare('DELETE FROM likes WHERE path = ? AND visitor_hash = ?').bind(paths[0], visitor));
    }
    for (const path of paths) {
      statements.push(env.DB.prepare(`SELECT ? AS path,
        COALESCE((SELECT count FROM like_counts WHERE path = ?), 0) AS count,
        EXISTS(SELECT 1 FROM likes WHERE path = ? AND visitor_hash = ?) AS liked`).bind(path, path, path, visitor));
    }
    // D1 batch commits the mutation and its count triggers atomically.
    const results = await env.DB.batch(statements);
    const items = results.slice(mutating ? 1 : 0).map(result => {
      const row = result.results[0];
      return { path: row.path, count: row.count, liked: Boolean(row.liked) };
    });
    return json({ items, identity: 'github' });
  } catch (error) {
    console.error('[Likes] Request failed', error);
    return json({ error: 'Likes unavailable' }, 503);
  }
}
