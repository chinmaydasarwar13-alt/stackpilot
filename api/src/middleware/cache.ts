import type { Request, Response, NextFunction } from 'express';
import { redis } from '../redis.js';

/**
 * Express Redis response cache middleware for safe GET endpoints.
 * Sets `X-Cache: HIT` or `X-Cache: MISS` and canonicalizes query keys.
 */
export function redisCache(ttlSec = 30, keyBuilder?: (req: Request) => string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') return next();
    const userPart = (req as Request & { user?: { id: string } }).user?.id ?? 'anon';
    const sortedQuery = Object.keys(req.query)
      .sort()
      .map((k) => `${k}=${String(req.query[k])}`)
      .join('&');
    const key = keyBuilder
      ? keyBuilder(req)
      : `httpcache:${userPart}:${req.baseUrl}${req.path}${sortedQuery ? `?${sortedQuery}` : ''}`;

    try {
      const hit = await redis.get(key);
      if (hit !== null) {
        res.setHeader('X-Cache', 'HIT');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.send(hit);
        return;
      }
    } catch {
      return next();
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        try {
          const serialized = JSON.stringify(body);
          redis.set(key, serialized, 'EX', ttlSec).catch(() => {});
        } catch {
          // ignore unserializable payload
        }
      }
      if (!res.headersSent) {
        res.setHeader('X-Cache', 'MISS');
      }
      return originalJson(body);
    }) as Response['json'];

    next();
  };
}
