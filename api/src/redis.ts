import { Redis } from 'ioredis';
import { config } from './config.js';

const usesTls = config.REDIS_URL.startsWith('rediss://');

export const redis = new Redis(config.REDIS_URL, {
  maxRetriesPerRequest: 2,
  lazyConnect: true,
  enableOfflineQueue: false,
  ...(usesTls ? { tls: {} } : {}),
  retryStrategy: (times: number) => {
    // Cap reconnect backoff to conserve Upstash free-tier command quota
    if (times > 10) return null;
    return Math.min(times * 500, 5000);
  },
});

redis.on('error', (err: Error) => {
  console.warn('[redis] connection warning:', err.message);
});

/**
 * Cache-aside helper backed by Redis.
 * Falls back cleanly to running `loader()` if Redis is temporarily unavailable.
 */
export async function getOrSetCache<T>(
  key: string,
  ttlSec: number,
  loader: () => Promise<T>
): Promise<{ data: T; hit: boolean }> {
  try {
    const cached = await redis.get(key);
    if (cached !== null) {
      return { data: JSON.parse(cached) as T, hit: true };
    }
  } catch {
    // Graceful degradation on cache read failure
  }

  const data = await loader();

  try {
    await redis.set(key, JSON.stringify(data), 'EX', ttlSec);
  } catch {
    // Graceful degradation on cache write failure
  }

  return { data, hit: false };
}

/**
 * Invalidates all cached keys matching a prefix using non-blocking SCAN (never KEYS *).
 */
export async function invalidateByPrefix(prefix: string): Promise<number> {
  let cursor = '0';
  let deleted = 0;
  try {
    do {
      const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
      cursor = nextCursor;
      if (keys.length > 0) {
        deleted += await redis.del(...keys);
      }
    } while (cursor !== '0');
  } catch {
    return 0;
  }
  return deleted;
}
