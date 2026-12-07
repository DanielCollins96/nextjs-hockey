// Worker entry for Cloudflare (wrangler.jsonc "main"). It wraps the worker OpenNext
// builds and caches rendered pages at the edge.
//
// Cloudflare doesn't cache what a Worker returns, whatever its Cache-Control says,
// so without this every page view renders again and reads the read models. Here a
// response is cached when the page opted in through lib/http-cache.js
// (`public, s-maxage=N, stale-while-revalidate=M`), the same rule Vercel's CDN
// applies:
//   - younger than s-maxage: served from the cache (x-edge-cache: HIT)
//   - older, but within stale-while-revalidate: served from the cache while a
//     fresh copy renders in the background (STALE)
//   - anything else renders as before (MISS, or BYPASS when not cacheable)
//
// The cache lives in each Cloudflare data center, is free, and only works on the
// custom domains (the Cache API does nothing on *.workers.dev).
//
// Kill switch: set the EDGE_PAGE_CACHE variable to "off" on the worker.

import openNextWorker from "../.open-next/worker.js";

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "../.open-next/worker.js";

const STORED_AT = "x-edge-stored-at";
// The page's own Cache-Control, kept on the stored copy and given back to the
// browser. The stored copy's Cache-Control only tells the Cache API how long to
// keep it.
const PAGE_CACHE_CONTROL = "x-edge-page-cache-control";
const STATUS = "x-edge-cache";

function directives(cacheControl) {
  const out = {};
  for (const part of String(cacheControl || "").toLowerCase().split(",")) {
    const [name, value] = part.trim().split("=");
    if (name) out[name] = value === undefined ? true : value;
  }
  return out;
}

// How long a response may be served from the cache, or null when it must not be.
function cacheLifetime(response) {
  if (response.status !== 200 || response.headers.has("set-cookie")) return null;
  const cc = directives(response.headers.get("cache-control"));
  if (!cc.public || cc.private || cc["no-store"]) return null;
  const fresh = Number(cc["s-maxage"]);
  if (!Number.isFinite(fresh) || fresh <= 0) return null;
  const stale = Number(cc["stale-while-revalidate"]);
  return { fresh, stale: Number.isFinite(stale) && stale > 0 ? stale : 0 };
}

function cookieValue(request, name) {
  const match = String(request.headers.get("cookie") || "").match(
    new RegExp(`(?:^|;\\s*)${name}=([^;]+)`)
  );
  return match ? match[1] : "";
}

function isCacheableRequest(request, url) {
  if (request.method !== "GET") return false;
  if (request.headers.has("authorization")) return false;
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/monitoring") return false;
  return true;
}

function cacheKey(request, url, env) {
  const key = new URL(url);
  // A new deploy gets new cache entries, so cached HTML never points at the
  // previous build's JS chunks.
  key.searchParams.set("__edge_v", env.CF_VERSION_METADATA?.id || "dev");
  // /games without ?date picks "today" from the viewer's time zone cookie
  // (pages/games/index.js), so the zone is part of the key there.
  if (url.pathname.includes("/games")) {
    key.searchParams.set("__edge_tz", cookieValue(request, "hocke_tz"));
  }
  return new Request(key.toString(), { method: "GET" });
}

function withStatus(response, status) {
  const out = new Response(response.body, response);
  const pageCacheControl = out.headers.get(PAGE_CACHE_CONTROL);
  if (pageCacheControl) out.headers.set("cache-control", pageCacheControl);
  out.headers.delete(PAGE_CACHE_CONTROL);
  out.headers.delete(STORED_AT);
  out.headers.set(STATUS, status);
  return out;
}

async function store(cache, key, response) {
  const lifetime = cacheLifetime(response);
  if (!lifetime) return;
  const copy = new Response(response.body, response);
  copy.headers.set(PAGE_CACHE_CONTROL, response.headers.get("cache-control"));
  copy.headers.set("cache-control", `public, max-age=${lifetime.fresh + lifetime.stale}`);
  copy.headers.set(STORED_AT, String(Date.now()));
  copy.headers.delete("vary");
  await cache.put(key, copy);
}

async function render(request, env, ctx, cache, key) {
  const response = await openNextWorker.fetch(request, env, ctx);
  if (!cacheLifetime(response)) return withStatus(response, "BYPASS");
  ctx.waitUntil(store(cache, key, response.clone()).catch(() => {}));
  return withStatus(response, "MISS");
}

const worker = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (env.EDGE_PAGE_CACHE === "off" || !isCacheableRequest(request, url)) {
      return openNextWorker.fetch(request, env, ctx);
    }

    const cache = caches.default;
    const key = cacheKey(request, url, env);
    const cached = await cache.match(key);
    if (!cached) return render(request, env, ctx, cache, key);

    const pageCached = new Response(null, {
      status: 200,
      headers: { "cache-control": cached.headers.get(PAGE_CACHE_CONTROL) || "" },
    });
    const lifetime = cacheLifetime(pageCached) || { fresh: 0, stale: 0 };
    const ageSeconds = (Date.now() - Number(cached.headers.get(STORED_AT) || 0)) / 1000;
    if (ageSeconds < lifetime.fresh) return withStatus(cached, "HIT");

    // Past s-maxage but the stored copy is still here, so it is within
    // stale-while-revalidate: serve it and refresh in the background.
    ctx.waitUntil(
      openNextWorker
        .fetch(new Request(request.url, { headers: request.headers }), env, ctx)
        .then((response) => store(cache, key, response))
        .catch(() => {})
    );
    return withStatus(cached, "STALE");
  },
};

export default worker;
