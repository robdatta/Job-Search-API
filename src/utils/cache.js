const { LRUCache } = require('lru-cache');

const ttlSeconds = parseInt(process.env.CACHE_TTL_SECONDS, 10) || 300;

const cache = new LRUCache({
  max: 500,
  ttl: ttlSeconds * 1000,
});

function keyFor(source, params) {
  const sorted = Object.keys(params || {})
    .sort()
    .map((k) => `${k}=${String(params[k] ?? '').toLowerCase()}`)
    .join('&');
  return `${source}::${sorted}`;
}

async function withCache(source, params, fn) {
  const key = keyFor(source, params);
  const hit = cache.get(key);
  if (hit) return { ...hit, cached: true };
  const value = await fn();
  cache.set(key, value);
  return { ...value, cached: false };
}

function stats() {
  return { size: cache.size, max: cache.max, ttl_seconds: ttlSeconds };
}

function clear() {
  cache.clear();
}

module.exports = { withCache, stats, clear, keyFor };
