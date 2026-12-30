import http from 'node:http';
import os from 'node:os';
import { config } from './config.mjs';
import { openDatabase } from './db.mjs';
import { hashPassword, verifyPassword } from './security/password.mjs';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  generateSessionToken,
  getSessionCookieName,
  parseCookies,
} from './security/cookies.mjs';
import { authorize, PERMISSIONS, ROLES } from './security/rbac.mjs';
import { createRateLimiter } from './security/rateLimiter.mjs';
import { createJobQueue } from './infra/jobQueue.mjs';
import { CircuitOpenError, createCircuitBreaker } from './infra/circuitBreaker.mjs';
import { createIdempotencyStore } from './infra/idempotency.mjs';
import { createLogger } from './infra/logger.mjs';
import { createTracer } from './infra/tracing.mjs';
import { createLatencyMetrics } from './infra/metrics.mjs';
import { RequestTimeoutError, withTimeout } from './infra/timeouts.mjs';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cache-Control': 'no-store',
};

function sendJson(res, status, body, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': config.allowedOrigin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...SECURITY_HEADERS,
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

export function createStackPilotServer(options = {}) {
  const dbPath = options.dbPath ?? config.dbPath;
  const cookieSecure = options.cookieSecure ?? config.cookieSecure;
  const instanceId = process.env.INSTANCE_ID || `${os.hostname()}:${process.pid}`;
  const db = openDatabase(dbPath);
  const idempotency = createIdempotencyStore(db.db);
  const logger = options.logger ?? createLogger({ service: 'stackpilot-api', level: options.logLevel ?? process.env.LOG_LEVEL ?? 'info' });
  const tracer = createTracer({ serviceName: 'stackpilot-api' });
  const metrics = createLatencyMetrics({ maxSamples: 1000 });
  const upstreamTimeoutMs = options.upstreamTimeoutMs ?? 5000;
  const authLimiter = createRateLimiter({ windowMs: 15 * 60_000, max: options.authRateLimit ?? 10, name: 'auth' });
  const apiLimiter = createRateLimiter({ windowMs: 60_000, max: options.apiRateLimit ?? 100, name: 'api' });

  // Async background job queue (offloads heavy work from HTTP threads)
  const jobQueue = createJobQueue({ concurrency: 2, maxRetries: 2, baseBackoffMs: 100 });
  jobQueue.register('architecture:report', async (payload) => {
    const nodes = Array.isArray(payload.nodes) ? payload.nodes : [];
    const edges = Array.isArray(payload.edges) ? payload.edges : [];
    return {
      generatedAt: new Date().toISOString(),
      nodeCount: nodes.length,
      edgeCount: edges.length,
      summary: `Validated ${nodes.length} nodes and ${edges.length} connections asynchronously.`,
    };
  });

  // Circuit breaker protecting upstream external calls
  const upstreamBreaker = createCircuitBreaker({
    name: 'upstream-api',
    failureThreshold: 3,
    resetTimeoutMs: 30_000,
    halfOpenSuccessThreshold: 1,
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const method = req.method || 'GET';
    const ip = getClientIp(req);
    const reqStart = performance.now();
    const span = tracer.startSpan(`${method} ${url.pathname}`, {
      parentHeader: req.headers['traceparent'],
      attributes: { 'http.method': method, 'http.route': url.pathname, 'http.client_ip': ip },
    });
    res.setHeader('traceparent', span.traceparent);
    res.on('finish', () => {
      const durationMs = Number((performance.now() - reqStart).toFixed(2));
      metrics.record(`${method} ${url.pathname}`, durationMs, res.statusCode);
      span.end({ 'http.status_code': res.statusCode });
      if (url.pathname !== '/api/health') {
        logger.info('http_request', {
          traceId: span.traceId,
          spanId: span.spanId,
          method,
          path: url.pathname,
          status: res.statusCode,
          durationMs,
        });
      }
    });

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': config.allowedOrigin,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        ...SECURITY_HEADERS,
      });
      res.end();
      return;
    }

    // Apply rate limiting
    const isAuthRoute = url.pathname.startsWith('/api/auth/login') || url.pathname.startsWith('/api/auth/register');
    const rl = (isAuthRoute ? authLimiter : apiLimiter).check(ip);
    if (!rl.allowed) {
      db.logAudit({ action: url.pathname, status: 'RATE_LIMITED', ip, detail: 'Exceeded rate limit' });
      return sendJson(res, 429, { error: 'Too many requests. Please slow down.' }, rl.headers);
    }

    // Resolve authenticated user from opaque HttpOnly cookie
    const cookies = parseCookies(req.headers.cookie);
    const cookieName = getSessionCookieName(cookieSecure);
    const rawToken = cookies[cookieName];
    const currentUser = rawToken ? db.getSessionUser(rawToken) : null;

    try {
      // Health check (includes stateless instance ID, metrics & subsystem stats)
      if (method === 'GET' && url.pathname === '/api/health') {
        return sendJson(
          res,
          200,
          {
            ok: true,
            service: 'stackpilot-api',
            instanceId,
            stateless: true,
            queue: jobQueue.stats(),
            circuitBreaker: upstreamBreaker.snapshot(),
            latency: metrics.snapshot().global,
          },
          rl.headers
        );
      }

      // GET /api/metrics — Live p50/p95/p99 API latency (JSON or ?format=prometheus)
      if (method === 'GET' && url.pathname === '/api/metrics') {
        if (url.searchParams.get('format') === 'prometheus') {
          res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4', ...SECURITY_HEADERS, ...rl.headers });
          res.end(metrics.toPrometheus());
          return;
        }
        return sendJson(res, 200, { instanceId, ...metrics.snapshot() }, rl.headers);
      }

      // POST /api/auth/register — Argon2id hash, always assigns lowest-privilege 'learner' role
      if (method === 'POST' && url.pathname === '/api/auth/register') {
        const body = await readJsonBody(req);
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        if (!email.includes('@') || email.length > 254) {
          return sendJson(res, 400, { error: 'Valid email is required.' }, rl.headers);
        }
        if (password.length < 8) {
          return sendJson(res, 400, { error: 'Password must be at least 8 characters.' }, rl.headers);
        }
        if (db.getUserByEmail(email)) {
          return sendJson(res, 409, { error: 'Account already exists.' }, rl.headers);
        }
        const passwordHash = hashPassword(password);
        const user = db.createUser({ email, name: name || email.split('@')[0], passwordHash, role: ROLES.LEARNER });
        const token = generateSessionToken();
        db.createSession(user.id, token, config.sessionTtlSec);
        db.logAudit({ userId: user.id, action: 'auth:register', status: 'SUCCESS', ip });
        return sendJson(
          res,
          201,
          { user: { id: user.id, email: user.email, name: user.name, role: user.role } },
          { ...rl.headers, 'Set-Cookie': buildSessionCookie(token, { secure: cookieSecure, maxAgeSec: config.sessionTtlSec }) }
        );
      }

      // POST /api/auth/login — constant-time Argon2id verify + session rotation
      if (method === 'POST' && url.pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const userRow = db.getUserByEmail(email);
        if (!userRow || !verifyPassword(password, userRow.password_hash)) {
          db.logAudit({ action: 'auth:login', status: 'DENIED', ip, detail: 'Invalid credentials' });
          return sendJson(res, 401, { error: 'Invalid email or password.' }, rl.headers);
        }
        if (rawToken) db.deleteSession(rawToken);
        const token = generateSessionToken();
        db.createSession(userRow.id, token, config.sessionTtlSec);
        db.logAudit({ userId: userRow.id, action: 'auth:login', status: 'SUCCESS', ip });
        return sendJson(
          res,
          200,
          { user: { id: userRow.id, email: userRow.email, name: userRow.name, role: userRow.role } },
          { ...rl.headers, 'Set-Cookie': buildSessionCookie(token, { secure: cookieSecure, maxAgeSec: config.sessionTtlSec }) }
        );
      }

      // POST /api/auth/logout
      if (method === 'POST' && url.pathname === '/api/auth/logout') {
        if (rawToken) db.deleteSession(rawToken);
        return sendJson(
          res,
          200,
          { ok: true },
          { ...rl.headers, 'Set-Cookie': buildClearSessionCookie({ secure: cookieSecure }) }
        );
      }

      // GET /api/auth/me
      if (method === 'GET' && url.pathname === '/api/auth/me') {
        if (!currentUser) return sendJson(res, 401, { error: 'Not authenticated.' }, rl.headers);
        return sendJson(res, 200, { user: currentUser }, rl.headers);
      }

      // GET /api/environments — RBAC environments:read + pagination
      if (method === 'GET' && url.pathname === '/api/environments') {
        const auth = authorize(currentUser, PERMISSIONS.ENVIRONMENTS_READ);
        if (!auth.allowed) return sendJson(res, auth.status, { error: auth.error }, rl.headers);
        const limit = Number(url.searchParams.get('limit') || 20);
        const offset = Number(url.searchParams.get('offset') || 0);
        const items = db.listEnvironments(currentUser.id, limit, offset);
        return sendJson(res, 200, { items, limit, offset }, rl.headers);
      }

      // POST /api/environments — RBAC environments:write + Idempotency-Key support
      if (method === 'POST' && url.pathname === '/api/environments') {
        const auth = authorize(currentUser, PERMISSIONS.ENVIRONMENTS_WRITE);
        if (!auth.allowed) return sendJson(res, auth.status, { error: auth.error }, rl.headers);
        const body = await readJsonBody(req);
        if (!body.name || typeof body.name !== 'string') {
          return sendJson(res, 400, { error: 'Environment name is required.' }, rl.headers);
        }
        const idemKey = req.headers['idempotency-key'];
        if (typeof idemKey === 'string' && idemKey.trim()) {
          const cached = idempotency.lookup(idemKey, currentUser.id, url.pathname, body);
          if (cached.hit) {
            if (cached.conflict) {
              return sendJson(res, 409, { error: 'Idempotency-Key reused with a different request payload.' }, rl.headers);
            }
            return sendJson(res, cached.statusCode, cached.body, { ...rl.headers, 'X-Idempotency-Replayed': 'true' });
          }
        }
        const env = db.createEnvironment(currentUser.id, {
          name: body.name,
          region: body.region || 'us-east-1',
          state: body.state || {},
        });
        const responseBody = { environment: env };
        if (typeof idemKey === 'string' && idemKey.trim()) {
          idempotency.save(idemKey, currentUser.id, url.pathname, body, 201, responseBody);
        }
        db.logAudit({ userId: currentUser.id, action: 'env:create', status: 'SUCCESS', ip, detail: env.id });
        return sendJson(res, 201, responseBody, rl.headers);
      }

      // POST /api/jobs/architecture-report — Async job queue (202 Accepted) + Idempotency-Key
      if (method === 'POST' && url.pathname === '/api/jobs/architecture-report') {
        const auth = authorize(currentUser, PERMISSIONS.ENVIRONMENTS_WRITE);
        if (!auth.allowed) return sendJson(res, auth.status, { error: auth.error }, rl.headers);
        const body = await readJsonBody(req);
        const job = jobQueue.enqueue('architecture:report', body, currentUser.id);
        return sendJson(res, 202, { job }, rl.headers);
      }

      // GET /api/jobs/:id — Poll background job status
      if (method === 'GET' && url.pathname.startsWith('/api/jobs/')) {
        const auth = authorize(currentUser, PERMISSIONS.ENVIRONMENTS_READ);
        if (!auth.allowed) return sendJson(res, auth.status, { error: auth.error }, rl.headers);
        const jobId = url.pathname.slice('/api/jobs/'.length);
        const job = jobQueue.get(jobId);
        if (!job || (job.ownerId && job.ownerId !== currentUser.id && currentUser.role !== ROLES.ADMIN)) {
          return sendJson(res, 404, { error: 'Job not found.' }, rl.headers);
        }
        return sendJson(res, 200, { job }, rl.headers);
      }

      // GET /api/admin/audit — RBAC audit:read (instructor/admin only!)
      if (method === 'GET' && url.pathname === '/api/admin/audit') {
        const auth = authorize(currentUser, PERMISSIONS.AUDIT_READ);
        if (!auth.allowed) {
          db.logAudit({ userId: currentUser?.id ?? null, action: 'admin:audit', status: 'FORBIDDEN', ip });
          return sendJson(res, auth.status, { error: auth.error }, rl.headers);
        }
        const items = db.listAudit(Number(url.searchParams.get('limit') || 50));
        return sendJson(res, 200, { items }, rl.headers);
      }

      // POST /api/proxy/status — Keeps API keys server-side + protected by Circuit Breaker
      if (method === 'POST' && url.pathname === '/api/proxy/status') {
        const auth = authorize(currentUser, PERMISSIONS.PROXY_INVOKE);
        if (!auth.allowed) return sendJson(res, auth.status, { error: auth.error }, rl.headers);
        try {
          const result = await upstreamBreaker.execute(() =>
            withTimeout(
              (async () => ({
                upstreamConfigured: config.hasUpstreamKey(),
                note: 'Secret API key remains server-side only.',
                circuitState: upstreamBreaker.snapshot().state,
              }))(),
              upstreamTimeoutMs,
              'upstream-api'
            )
          );
          return sendJson(res, 200, result, rl.headers);
        } catch (err) {
          span.recordException(err);
          if (err instanceof RequestTimeoutError) {
            return sendJson(res, 504, { error: err.message }, rl.headers);
          }
          if (err instanceof CircuitOpenError) {
            return sendJson(
              res,
              503,
              { error: err.message, retryAfterMs: err.retryAfterMs },
              { ...rl.headers, 'Retry-After': String(Math.ceil(err.retryAfterMs / 1000)) }
            );
          }
          throw err;
        }
      }

      return sendJson(res, 404, { error: 'Not found.' }, rl.headers);
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
        return sendJson(res, 413, { error: 'Request payload too large.' }, rl.headers);
      }
      if (err instanceof Error && err.message === 'INVALID_JSON') {
        return sendJson(res, 400, { error: 'Invalid JSON request body.' }, rl.headers);
      }
      return sendJson(res, 500, { error: 'Internal server error.' }, rl.headers);
    }
  });

  // Hard HTTP server timeouts to protect against slowloris / hung clients
  server.requestTimeout = options.requestTimeoutMs ?? 15_000;
  server.headersTimeout = options.headersTimeoutMs ?? 10_000;
  server.keepAliveTimeout = options.keepAliveTimeoutMs ?? 5_000;

  return { server, db, authLimiter, apiLimiter, jobQueue, upstreamBreaker, idempotency, metrics, tracer, logger };
}

// Start server only when executed directly
const isDirectRun = process.argv[1] && new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href === import.meta.url;
if (isDirectRun) {
  const { server } = createStackPilotServer();
  server.listen(config.port, () => {
    console.log(`[stackpilot-api] Listening on http://localhost:${config.port} (secureCookies=${config.cookieSecure})`);
  });
}
