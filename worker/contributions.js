const loginPattern = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const countPattern = /^([0-9][0-9,]*) contributions? on /;
const dayLength = 86_400_000;

function calendarKey(user) {
  return `contributions:v1:${user}`;
}

export async function refreshContributions(env, fetchCalendar = fetch) {
  const user = env.GITHUB_USERNAME?.toLowerCase() ?? '';
  if (!loginPattern.test(user) || !env.GITHUB_CACHE) throw new Error('Missing GitHub contribution bindings');

  const response = await fetchCalendar(`https://github.com/users/${user}/contributions`, {
    headers: { 'Accept-Language': 'en-US' },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok || !response.body) throw new Error(`GitHub calendar returned HTTP ${response.status}`);

  const cells = new Map();
  const hints = new Map();
  let size = 0;
  const bounded = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > 1024 * 1024) throw new Error('GitHub calendar response exceeds 1 MiB');
      controller.enqueue(chunk);
    },
  }));
  const html = new HTMLRewriter()
    .on('td[data-date][data-level][id]', {
      element(cell) {
        cells.set(cell.getAttribute('id'), {
          date: cell.getAttribute('data-date'),
          level: Number(cell.getAttribute('data-level')),
        });
      },
    })
    .on('tool-tip[for]', {
      element(hint) {
        this.target = hint.getAttribute('for');
        hints.set(this.target, '');
      },
      text(chunk) {
        hints.set(this.target, hints.get(this.target) + chunk.text);
      },
    })
    .transform(new Response(bounded, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  await html.arrayBuffer();

  if (cells.size === 0 || cells.size > 54 * 7) throw new Error('GitHub calendar has an unexpected day count');
  const days = [];
  for (const [id, { date, level }] of cells) {
    const timestamp = Date.parse(date);
    if (!datePattern.test(date) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date ||
        !Number.isInteger(level) || level < 0 || level > 4) {
      throw new Error('Invalid GitHub calendar cell');
    }
    const match = countPattern.exec(hints.get(id)?.trim() ?? '');
    const count = level === 0 ? 0 : Number(match?.[1]?.replaceAll(',', ''));
    if (!Number.isSafeInteger(count) || count < 0) throw new Error(`Missing contribution count for ${date}`);
    days.push({ date, count, level });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 1; i < days.length; i++) {
    if (Date.parse(days[i].date) - Date.parse(days[i - 1].date) !== dayLength) {
      throw new Error('GitHub calendar dates are not consecutive');
    }
  }

  await env.GITHUB_CACHE.put(calendarKey(user), JSON.stringify({ updatedAt: new Date().toISOString(), days }));
}

export async function serveContributions(request, env, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const user = url.searchParams.get('user')?.toLowerCase() ?? '';
  if (!loginPattern.test(user) || user !== env.GITHUB_USERNAME?.toLowerCase()) {
    return new Response(null, { status: 404 });
  }
  const calendar = await env.GITHUB_CACHE?.get(calendarKey(user));
  if (!calendar) return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return new Response(request.method === 'HEAD' ? null : calendar, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
