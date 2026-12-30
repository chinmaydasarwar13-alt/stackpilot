/**
 * Sliding-window in-memory rate limiter with standard X-RateLimit-* & Retry-After headers.
 * Suitable for single-node deployments; swap backing store with Redis INCR+EXPIRE for multi-instance scale.
 */
export function createRateLimiter({ windowMs = 60_000, max = 100, name = 'default' } = {}) {
  const buckets = new Map();

  // Periodically prune expired entries to prevent unbounded memory growth
  const pruneTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
  }, Math.max(30_000, windowMs));
  pruneTimer.unref?.();

  return {
    name,
    check(clientKey) {
      const now = Date.now();
      const cutoff = now - windowMs;
      const prev = buckets.get(clientKey) ?? [];
      const active = prev.filter((t) => t > cutoff);

      if (active.length >= max) {
        const retryAfterSec = Math.max(1, Math.ceil((active[0] + windowMs - now) / 1000));
        buckets.set(clientKey, active);
        return {
          allowed: false,
          limit: max,
          remaining: 0,
          retryAfterSec,
          headers: {
            'X-RateLimit-Limit': String(max),
            'X-RateLimit-Remaining': '0',
            'Retry-After': String(retryAfterSec),
          },
        };
      }

      active.push(now);
      buckets.set(clientKey, active);
      const remaining = Math.max(0, max - active.length);
      return {
        allowed: true,
        limit: max,
        remaining,
        retryAfterSec: 0,
        headers: {
          'X-RateLimit-Limit': String(max),
          'X-RateLimit-Remaining': String(remaining),
        },
      };
    },
    reset() {
      buckets.clear();
    },
  };
}
