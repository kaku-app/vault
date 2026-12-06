import { handleAccount, handleLikes } from './likes.js';
import { readJSON } from './request.js';
import { refreshContributions, serveContributions } from './contributions.js';

/**
 * Normalize path and decode URI for consistent matching (especially for CJK)
 */
function normalizePath(p) {
  try {
    const url = new URL(p, "http://localhost");
    let pathname = decodeURI(url.pathname);
    pathname = pathname.replace(/\/+/g, '/');
    if (pathname !== '/' && !pathname.endsWith('/')) {
      pathname += '/';
    }
    return pathname;
  } catch {
    let pathname = decodeURI(p.split('?')[0].split('#')[0]);
    pathname = pathname.replace(/\/+/g, '/');
    if (!pathname.startsWith('/')) pathname = '/' + pathname;
    if (pathname !== '/' && !pathname.endsWith('/')) {
      pathname += '/';
    }
    return pathname;
  }
}

let cachedRoutes = null;
let routesCacheTime = 0;

/**
 * Dynamic whitelist using routes.json from ASSETS binding
 */
async function isWhitelisted(env, request, p) {
  if (p === '/') return true;
  if (p === '/notes/') return true;
  if (p === '/archive/') return true;
  if (p === '/graph/') return true;
  if (p === '/about/') return true;
  if (p === '/en_US/') return true;
  if (p === '/en_US/notes/') return true;
  if (p === '/en_US/archive/') return true;
  if (p === '/en_US/graph/') return true;
  if (p === '/en_US/about/') return true;

  if (Date.now() - routesCacheTime > 60000 || !cachedRoutes) {
    try {
      const url = new URL(request.url);
      const res = await env.ASSETS.fetch(new URL('/routes.json', url.origin));
      if (res.ok) {
        cachedRoutes = await res.json();
        routesCacheTime = Date.now();
      }
    } catch {
      // fallback
    }
  }

  if (cachedRoutes && cachedRoutes.length > 0) {
    if (cachedRoutes.includes(p)) return true;
    
    // tags fallback
    if (p.startsWith('/tags/') || p.startsWith('/en_US/tags/')) return true;
    
    return false;
  }

  // Fallback if routes.json fails
  if (p.startsWith('/notes/') && p.length > '/notes/'.length) return true;
  if (p.startsWith('/en_US/notes/') && p.length > '/en_US/notes/'.length) return true;
  if (p.startsWith('/tags/') && p.length > '/tags/'.length) return true;
  if (p.startsWith('/en_US/tags/') && p.length > '/en_US/tags/'.length) return true;
  if (p.startsWith('/en_US/') && p.length > '/en_US/'.length) return true;
  
  return false;
}

export default {
  async scheduled(_controller, env) {
    await refreshContributions(env);
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Land visitors on the English edition; the root tree stays reachable at its own paths.
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return Response.redirect(new URL('/en_US/', request.url).toString(), 302);
    }

    if (url.pathname === '/api/github-contributions') return serveContributions(request, env, url);
    if (url.pathname === '/api/account') return handleAccount(request);
    if (url.pathname === '/api/likes') return handleLikes(request, env);

    // GET /api/stats
    if (url.pathname === '/api/stats') {
      if (request.method !== 'GET') {
        return new Response("Method Not Allowed", { status: 405 });
      }
      
      const rawPath = url.searchParams.get("path");
      if (!rawPath) {
        return new Response("Bad Request", { status: 400 });
      }

      const normalizedPath = normalizePath(rawPath);
      if (!await isWhitelisted(env, request, normalizedPath)) {
        return new Response("Forbidden", { status: 403 });
      }

      try {
        const getPage = env.DB.prepare(`SELECT views FROM page_stats WHERE path = ?`).bind(normalizedPath);
        const getSite = env.DB.prepare(`SELECT value FROM site_stats WHERE key = 'total_views'`);
        const [page, site] = await env.DB.batch([getPage, getSite]);

        return new Response(JSON.stringify({
          path: normalizedPath,
          pageViews: page.results[0]?.views ?? 0,
          totalViews: site.results[0]?.value ?? 0
        }), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=60"
          }
        });
      } catch (err) {
        console.error("stats api error", err);
        return new Response("Internal Server Error", { status: 500 });
      }
    }

    // POST /api/hit
    if (url.pathname === '/api/hit') {
      if (request.method !== 'POST') {
        return new Response("Method Not Allowed", { status: 405 });
      }

      try {
        let body;
        try {
          body = await readJSON(request);
        } catch {
          return new Response("Bad Request", { status: 400 });
        }
        if (typeof body?.path !== 'string' || !body.path) {
          return new Response("Bad Request", { status: 400 });
        }

        const normalizedPath = normalizePath(body.path);
        if (!await isWhitelisted(env, request, normalizedPath)) {
          return new Response("Forbidden", { status: 403 });
        }

        // Basic origin check
        const origin = request.headers.get("origin");
        if (origin && origin !== url.origin) {
          return new Response("Forbidden Origin", { status: 403 });
        }

        // Bot check
        const ua = (request.headers.get("user-agent") || "").toLowerCase();
        if (ua.includes("bot") || ua.includes("crawler") || ua.includes("spider") || ua.includes("headless")) {
          return new Response("OK", { status: 200 }); // fake success for bots
        }

        const updatePage = env.DB.prepare(
          `INSERT INTO page_stats (path, views, updated_at) VALUES (?, 1, CURRENT_TIMESTAMP)
           ON CONFLICT(path) DO UPDATE SET views = views + 1, updated_at = CURRENT_TIMESTAMP`
        ).bind(normalizedPath);

        const updateSite = env.DB.prepare(
          `UPDATE site_stats SET value = value + 1, updated_at = CURRENT_TIMESTAMP WHERE key = 'total_views'`
        );

        const getPage = env.DB.prepare(`SELECT views FROM page_stats WHERE path = ?`).bind(normalizedPath);
        const getSite = env.DB.prepare(`SELECT value FROM site_stats WHERE key = 'total_views'`);

        const [, , page, site] = await env.DB.batch([updatePage, updateSite, getPage, getSite]);

        return new Response(JSON.stringify({
          path: normalizedPath,
          pageViews: page.results[0]?.views ?? 0,
          totalViews: site.results[0]?.value ?? 0
        }), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store"
          }
        });

      } catch (err) {
        console.error("hit api error", err);
        return new Response("Internal Server Error", { status: 500 });
      }
    }
    
    // GET /api/presence
    if (url.pathname === '/api/presence') {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected Upgrade: websocket", { status: 426 });
      }
      
      const rawPath = url.searchParams.get("path") || "/";
      const normalizedPath = normalizePath(rawPath);

      // Bot check
      const ua = (request.headers.get("user-agent") || "").toLowerCase();
      if (ua.includes("bot") || ua.includes("crawler") || ua.includes("spider") || ua.includes("headless")) {
        return new Response("OK", { status: 200 }); 
      }

      // Basic origin check
      const origin = request.headers.get("origin");
      if (origin) {
        if (origin !== url.origin) {
          return new Response("Forbidden Origin", { status: 403 });
        }
      }
      
      const id = env.SITE_PRESENCE.idFromName("global");
      const obj = env.SITE_PRESENCE.get(id);

      return obj.fetch(new Request(request.url, {
        headers: { Upgrade: "websocket", "X-Initial-Path": normalizedPath }
      }));
    }

    return env.ASSETS.fetch(request);
  }
};

export class SitePresence {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected Upgrade: websocket", { status: 426 });
    }

    const currentPath = normalizePath(request.headers.get("X-Initial-Path") || "/");

    const webSocketPair = new WebSocketPair();
    const [client, server] = Object.values(webSocketPair);

    this.state.acceptWebSocket(server);
    server.serializeAttachment({ currentPath });

    this.scheduleBroadcast();

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  getPresenceStats() {
    let siteViewers = 0;
    const pageViewers = {};
    for (const ws of this.state.getWebSockets()) {
      const attachment = ws.deserializeAttachment();
      if (!attachment) continue;
      const { currentPath } = attachment;
      siteViewers++;
      pageViewers[currentPath] = (pageViewers[currentPath] ?? 0) + 1;
    }
    return { siteViewers, pageViewers };
  }

  broadcastUpdate() {
    const stats = this.getPresenceStats();
    const siteViewers = stats.siteViewers;
    const messageCache = new Map();

    for (const ws of this.state.getWebSockets()) {
      const attachment = ws.deserializeAttachment();
      if (!attachment) continue;
      
      const currentPath = attachment.currentPath;
      let msg = messageCache.get(currentPath);
      
      if (!msg) {
        msg = JSON.stringify({
          type: "presence",
          path: currentPath,
          pageViewers: stats.pageViewers[currentPath] || 0,
          siteViewers: siteViewers
        });
        messageCache.set(currentPath, msg);
      }
      
      try {
        ws.send(msg);
      } catch (e) {
        // ignore send error
      }
    }
  }

  scheduleBroadcast() {
    if (!this.broadcastPending) {
      this.broadcastPending = true;
      // Use setTimeout for debouncing slightly
      setTimeout(() => {
        this.broadcastPending = false;
        this.broadcastUpdate();
      }, 50);
    }
  }

  webSocketMessage(ws, message) {
    try {
      const data = JSON.parse(message);
      if (data.type === "navigate" && data.path) {
        let newPath = normalizePath(data.path);
        const attachment = ws.deserializeAttachment();
        if (attachment) {
          attachment.currentPath = newPath;
          ws.serializeAttachment(attachment);
          this.scheduleBroadcast();
        }
      }
    } catch (e) {
      // ignore parsing errors
    }
  }

  webSocketClose(ws, code, reason, wasClean) {
    this.scheduleBroadcast();
  }

  webSocketError(ws, error) {
    this.scheduleBroadcast();
  }
}
