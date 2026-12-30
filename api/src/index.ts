import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { Prisma } from '@prisma/client';
import { config } from './config.js';
import { prisma } from './db.js';
import { redis } from './redis.js';
import { attachSession } from './middleware/auth.js';
import { csrfProtection } from './middleware/csrf.js';
import { redisRateLimit } from './middleware/rateLimit.js';
import {
  captureException,
  getMetricsSnapshot,
  recordMetric,
  renderPrometheusMetrics,
} from './telemetry.js';
import authRoutes from './routes/auth.js';
import envRoutes from './routes/environments.js';
import labRoutes from './routes/labs.js';
import adminRoutes from './routes/admin.js';

export function createApp() {
  const app = express();
  const apiLimiter = redisRateLimit({ prefix: 'rl:api', windowMs: 60_000, max: 120 });

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        const clean = origin.replace(/\/+$/, '');
        if (config.allowedOrigins.includes(clean)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Requested-With', 'traceparent'],
      exposedHeaders: ['X-Cache', 'X-Idempotency-Replayed', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'Retry-After', 'X-Request-Id'],
    })
  );
  app.use(express.json({ limit: '64kb' }));
  app.use(cookieParser());

  // Correlation ID + latency/error metrics + structured JSON access log
  app.use((req, res, next) => {
    const reqId = req.get('x-request-id')?.slice(0, 64) || crypto.randomUUID();
    res.setHeader('X-Request-Id', reqId);
    const start = performance.now();
    res.on('finish', () => {
      const ms = Number((performance.now() - start).toFixed(2));
      const fullPath = req.originalUrl.split('?')[0];
      if (fullPath !== '/api/health' && fullPath !== '/api/metrics') {
        recordMetric(res.statusCode, ms);
        console.log(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: res.statusCode >= 500 ? 'error' : 'info',
            requestId: reqId,
            method: req.method,
            path: fullPath,
            status: res.statusCode,
            durationMs: ms,
          })
        );
      }
    });
    next();
  });

  // Root API discovery endpoint
  app.get('/', (_req, res) => {
    res.json({
      service: 'StackPilot API',
      status: 'running',
      version: '1.0.0',
      endpoints: {
        health: '/api/health',
        metrics: '/api/metrics',
        auth: ['/api/auth/register', '/api/auth/login', '/api/auth/logout', '/api/auth/me'],
        environments: [
          '/api/environments',
          '/api/environments/:id',
          '/api/environments/:id/resources',
        ],
        labs: ['/api/labs/progress'],
        admin: ['/api/admin/audit', '/api/admin/users'],
      },
    });
  });

  // Health & dependency probe (exempt from Redis rate-limit to preserve Upstash free quota)
  app.get('/api/health', async (_req, res) => {
    let postgresOk = false;
    let redisOk = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      postgresOk = true;
    } catch {
      postgresOk = false;
    }
    try {
      redisOk = (await redis.ping()) === 'PONG';
    } catch {
      redisOk = false;
    }
    const snap = getMetricsSnapshot();

    res.status(postgresOk ? 200 : 503).json({
      ok: postgresOk,
      postgres: postgresOk ? 'up' : 'down',
      redis: redisOk ? 'up' : 'down',
      p95Ms: snap.latencyMs.p95,
      errorRatePercent: snap.errorRatePercent,
      uptimeSeconds: snap.uptimeSeconds,
    });
  });

  // Metrics endpoint for Grafana Cloud Free / Prometheus scrape (optional Bearer METRICS_TOKEN)
  app.get('/api/metrics', (req, res) => {
    if (config.metricsToken) {
      const authHeader = req.get('authorization') || '';
      const provided = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (provided !== config.metricsToken) {
        res.status(401).json({ error: 'Unauthorized.' });
        return;
      }
    }
    if (req.query.format === 'prometheus' || (req.get('accept') || '').includes('text/plain')) {
      res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      res.send(renderPrometheusMetrics());
      return;
    }
    res.json(getMetricsSnapshot());
  });

  // Distributed Redis-backed rate limit + CSRF defense on /api routes
  app.use('/api', apiLimiter);
  app.use('/api', csrfProtection);

  // Resolve session cookie -> req.user
  app.use(attachSession);

  // Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/environments', envRoutes);
  app.use('/api/labs', labRoutes);
  app.use('/api/admin', adminRoutes);

  // Clean JSON 404 handler
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  // Central error handler (handles JSON syntax, payload limits, Prisma errors, Sentry capture)
  app.use(
    (
      err: Error & { status?: number; type?: string; code?: string },
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err instanceof SyntaxError && err.status === 400) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      if (err.type === 'entity.too.large' || err.status === 413) {
        res.status(413).json({ error: 'Request payload too large.' });
        return;
      }
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === 'P2002') {
          res.status(409).json({ error: 'Resource already exists.' });
          return;
        }
        if (err.code === 'P2025') {
          res.status(404).json({ error: 'Record not found.' });
          return;
        }
      }
      const reqId = res.getHeader('X-Request-Id');
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          requestId: reqId,
          method: req.method,
          path: req.originalUrl.split('?')[0],
          message: err.message,
        })
      );
      void captureException(err, {
        requestId: reqId,
        method: req.method,
        path: req.originalUrl.split('?')[0],
      });
      res.status(500).json({ error: 'Internal server error.' });
    }
  );

  return app;
}

async function start() {
  try {
    await redis.connect();
  } catch {
    console.warn('[redis] starting in degraded mode (cache/rate-limit will retry automatically)');
  }
  const app = createApp();
  const server = app.listen(config.PORT, '0.0.0.0', () => {
    console.log(`[stackpilot-express-api] listening on http://0.0.0.0:${config.PORT} (env=${config.NODE_ENV})`);
  });
  server.requestTimeout = 15_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[shutdown] received ${signal}, draining active connections...`);
    const forceTimer = setTimeout(() => process.exit(1), 10_000);
    forceTimer.unref();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect().catch(() => {});
    await redis.quit().catch(() => redis.disconnect());
    clearTimeout(forceTimer);
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

const currentFile = fileURLToPath(import.meta.url);
const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (currentFile === invokedFile) {
  start();
}
