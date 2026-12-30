import type { Request, Response, NextFunction } from 'express';
import { redis } from '../redis.js';

/**
 * Distributed Redis-backed rate limiter (safe across horizontally scaled API replicas).
 * Uses Redis 7 `PEXPIRE ... NX` so subsequent requests never endlessly extend the active window.
 * Fails open only if Redis is temporarily unreachable.
 */
export function redisRateLimit({
  prefix = 'rl:api',
  windowMs = 60_000,
  max = 100,
}: {
  prefix?: string;
  windowMs?: number;
  max?: number;
} = {}) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const windowBucket = Math.floor(Date.now() / windowMs);
    const key = `${prefix}:${ip}:${windowBucket}`;

    try {
      const results = await redis.multi().incr(key).pexpire(key, windowMs, 'NX').exec();
      const count = Number(results?.[0]?.[1] ?? 1);
      const remaining = Math.max(0, max - count);

      res.setHeader('X-RateLimit-Limit', String(max));
      res.setHeader('X-RateLimit-Remaining', String(remaining));

      if (count > max) {
        const retryAfterSec = Math.max(1, Math.ceil((windowMs - (Date.now() % windowMs)) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        res.status(429).json({ error: 'Too many requests. Please slow down.' });
        return;
      }
    } catch {
      // Do not break API availability if Redis experiences a transient blip
    }

    next();
  };
}
