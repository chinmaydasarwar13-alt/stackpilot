import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createStackPilotServer } from '../../server/index.mjs';
import { runDatabaseBackup, verifyBackupChecksum } from '../../server/infra/backup.mjs';
import { withTimeout, RequestTimeoutError } from '../../server/infra/timeouts.mjs';
import { createLogger } from '../../server/infra/logger.mjs';
import { rollbackToLatestBackup } from '../../scripts/rollback.mjs';

describe('HTTP Integration Tests & Observability (#26–#32)', () => {
  let baseUrl = '';
  let serverObj;
  let tmpDir = '';
  let dbPath = '';

  const quietLogger = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'stackpilot-int-'));
    dbPath = path.join(tmpDir, 'test.sqlite');
    serverObj = createStackPilotServer({
      dbPath,
      cookieSecure: false,
      authRateLimit: 20,
      apiRateLimit: 200,
      logger: quietLogger,
    });
    await new Promise((resolve) => {
      serverObj.server.listen(0, '127.0.0.1', () => {
        const addr = serverObj.server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise((resolve) => serverObj.server.close(() => resolve()));
    serverObj.db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('#28 propagates W3C traceparent headers and returns stateless instanceId', async () => {
    const incomingTrace = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { traceparent: incomingTrace },
    });
    expect(res.status).toBe(200);
    const tp = res.headers.get('traceparent') ?? '';
    expect(tp.startsWith('00-4bf92f3577b34da6a3ce929d0e0e4736-')).toBe(true);
    const body = await res.json();
    expect(body.stateless).toBe(true);
    expect(body.instanceId).toBeTruthy();
  });

  it('#30 runs full auth -> RBAC -> idempotency -> async job lifecycle over HTTP', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'int@stackpilot.dev', name: 'Int User', password: 'StrongPassword123!' }),
    });
    expect(reg.status).toBe(201);
    const setCookie = reg.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    const cookieHeader = setCookie.split(';')[0];

    const me = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookieHeader } });
    expect(me.status).toBe(200);
    expect((await me.json()).user.role).toBe('learner');

    const audit = await fetch(`${baseUrl}/api/admin/audit`, { headers: { Cookie: cookieHeader } });
    expect(audit.status).toBe(403);

    const payload = JSON.stringify({ name: 'vpc-lab', region: 'us-east-1' });
    const e1 = await fetch(`${baseUrl}/api/environments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader, 'Idempotency-Key': 'k-int-1' },
      body: payload,
    });
    expect(e1.status).toBe(201);
    const b1 = await e1.json();

    const e2 = await fetch(`${baseUrl}/api/environments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader, 'Idempotency-Key': 'k-int-1' },
      body: payload,
    });
    expect(e2.status).toBe(201);
    expect(e2.headers.get('x-idempotency-replayed')).toBe('true');
    expect(await e2.json()).toEqual(b1);

    const eConflict = await fetch(`${baseUrl}/api/environments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader, 'Idempotency-Key': 'k-int-1' },
      body: JSON.stringify({ name: 'mutated' }),
    });
    expect(eConflict.status).toBe(409);

    const jobRes = await fetch(`${baseUrl}/api/jobs/architecture-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'e1' }] }),
    });
    expect(jobRes.status).toBe(202);
    const { job } = await jobRes.json();
    await new Promise((r) => setTimeout(r, 80));
    const poll = await fetch(`${baseUrl}/api/jobs/${job.id}`, { headers: { Cookie: cookieHeader } });
    expect(poll.status).toBe(200);
    const polled = await poll.json();
    expect(polled.job.status).toBe('completed');
    expect(polled.job.result.nodeCount).toBe(2);
  });

  it('#32 exposes real p50/p95/p99 latency metrics in JSON and Prometheus formats', async () => {
    const jsonRes = await fetch(`${baseUrl}/api/metrics`);
    expect(jsonRes.status).toBe(200);
    const m = await jsonRes.json();
    expect(m.global.count).toBeGreaterThan(0);
    expect(typeof m.global.p95Ms).toBe('number');

    const promRes = await fetch(`${baseUrl}/api/metrics?format=prometheus`);
    expect(promRes.status).toBe(200);
    const text = await promRes.text();
    expect(text).toContain('stackpilot_http_request_duration_ms{quantile="0.95"}');
  });

  it('#27 structured logger redacts sensitive secret fields', () => {
    const log = createLogger({ level: 'error' });
    const entry = log.error('auth_fail', { password: 'secret', apiKey: 'abc', safeField: 'ok' });
    expect(entry.password).toBe('[REDACTED]');
    expect(entry.apiKey).toBe('[REDACTED]');
    expect(entry.safeField).toBe('ok');
  });

  it('#29 enforces explicit API deadlines via withTimeout', async () => {
    await expect(
      withTimeout(new Promise((r) => setTimeout(() => r('late'), 200)), 25, 'slow-upstream')
    ).rejects.toBeInstanceOf(RequestTimeoutError);
  });

  it('#26 & #31 creates SHA-256 verified hot SQLite backup and rolls back cleanly', () => {
    const backup = runDatabaseBackup({ dbPath, keepLast: 3 });
    expect(fs.existsSync(backup.destPath)).toBe(true);
    expect(verifyBackupChecksum(backup.destPath)).toBe(true);

    const rolled = rollbackToLatestBackup({ dbPath });
    expect(rolled.verified).toBe(true);
    expect(rolled.restoredFrom).toBe(backup.destPath);
  });
});
