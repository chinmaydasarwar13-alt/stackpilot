import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { Server } from 'node:http';
import { createApp } from '../src/index.ts';
import { prisma } from '../src/db.ts';
import { redis, invalidateByPrefix } from '../src/redis.ts';
import { verifyPassword } from '../src/middleware/auth.ts';

const RUN_ID = crypto.randomBytes(6).toString('hex');
const LEARNER_EMAIL = `qa-learner-${RUN_ID}@stackpilot.test`;
const ADMIN_EMAIL = `qa-admin-${RUN_ID}@stackpilot.test`;
const STRONG_PW = `QaPass!${RUN_ID}99`;

let server: Server;
let baseUrl = '';
let learnerCookie = '';
let learnerId = '';
let adminCookie = '';
let adminId = '';
let createdEnvId = '';
let createdEnv2Id = '';
let createdResourceId = '';

before(async () => {
  await redis.connect().catch(() => {});
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  // Clean up ONLY the synthetic records created by this test run
  const ids = [learnerId, adminId].filter(Boolean);
  if (ids.length > 0) {
    await prisma.auditEvent.deleteMany({ where: { userId: { in: ids } } });
    await prisma.idempotencyKey.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    for (const id of ids) {
      await invalidateByPrefix(`envs:${id}:`);
    }
  }
  // Remove any audit rows written by invalid-credentials test
  await prisma.auditEvent.deleteMany({ where: { detail: 'Invalid credentials', ip: '127.0.0.1' } });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
  redis.disconnect();
});

describe('StackPilot API — Live Integration Suite (Postgres + Redis)', () => {
  it('GET / returns API discovery info (200 JSON, no 404)', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { service: string; status: string };
    assert.equal(body.service, 'StackPilot API');
    assert.equal(body.status, 'running');
  });

  it('GET /api/health reports postgres=up, redis=up, and numeric p95Ms', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; postgres: string; redis: string; p95Ms: number };
    assert.equal(body.ok, true);
    assert.equal(body.postgres, 'up');
    assert.equal(body.redis, 'up');
    assert.equal(typeof body.p95Ms, 'number');
  });

  it('returns clean JSON 404 for unknown routes and 400 for malformed JSON', async () => {
    const r404 = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(r404.status, 404);
    assert.match(r404.headers.get('content-type') ?? '', /application\/json/);

    const rBadJson = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(rBadJson.status, 400);
    const body = (await rBadJson.json()) as { error: string };
    assert.match(body.error, /Invalid JSON/i);
  });

  it('rejects unauthenticated access to protected endpoints (401)', async () => {
    const r1 = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(r1.status, 401);
    const r2 = await fetch(`${baseUrl}/api/environments`);
    assert.equal(r2.status, 401);
    const r3 = await fetch(`${baseUrl}/api/admin/audit`);
    assert.equal(r3.status, 401);
  });

  it('registers a learner with Argon2id hash, HttpOnly cookie, and blocks weak passwords/duplicates', async () => {
    const weak = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: LEARNER_EMAIL, name: 'QA', password: 'short' }),
    });
    assert.equal(weak.status, 400);

    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: LEARNER_EMAIL, name: 'QA Learner', password: STRONG_PW }),
    });
    assert.equal(reg.status, 201);
    const setCookie = reg.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    learnerCookie = setCookie.split(';')[0];

    const body = (await reg.json()) as { user: { id: string; role: string; passwordHash?: string } };
    learnerId = body.user.id;
    assert.equal(body.user.role, 'LEARNER');
    assert.equal(body.user.passwordHash, undefined); // never leaked

    // Duplicate returns 409
    const dup = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: LEARNER_EMAIL, name: 'Dup', password: STRONG_PW }),
    });
    assert.equal(dup.status, 409);

    // Check malformed Argon2id hash doesn't crash verifyPassword
    assert.equal(verifyPassword('anything', 'malformed-hash'), false);
  });

  it('rejects SQL injection payloads and invalid credentials on login (401)', async () => {
    const sqli = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: "' OR '1'='1", password: 'x' }),
    });
    // Rejected by Zod email validator (400) before even reaching SQL
    assert.equal(sqli.status, 400);

    const wrong = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: LEARNER_EMAIL, password: 'WrongPassword123!' }),
    });
    assert.equal(wrong.status, 401);

    const ok = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: LEARNER_EMAIL, password: STRONG_PW }),
    });
    assert.equal(ok.status, 200);
    // Session rotated on login
    const rotated = (ok.headers.get('set-cookie') ?? '').split(';')[0];
    assert.notEqual(rotated, learnerCookie);
    learnerCookie = rotated;
  });

  it('GET /api/auth/me works with valid session cookie', async () => {
    const me = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: learnerCookie } });
    assert.equal(me.status, 200);
    const body = (await me.json()) as { user: { id: string; email: string } };
    assert.equal(body.user.id, learnerId);
    assert.equal(body.user.email, LEARNER_EMAIL);
  });

  it('enforces RBAC: learner is forbidden from /api/admin/audit and /api/admin/users (403)', async () => {
    const rAudit = await fetch(`${baseUrl}/api/admin/audit`, { headers: { Cookie: learnerCookie } });
    assert.equal(rAudit.status, 403);
    const rUsers = await fetch(`${baseUrl}/api/admin/users`, { headers: { Cookie: learnerCookie } });
    assert.equal(rUsers.status, 403);
  });

  it('handles full Environment CRUD, Idempotency-Key replay/409, Redis HIT/MISS, and pagination', async () => {
    const idemKey = `qa-idem-${RUN_ID}`;
    const payload = JSON.stringify({
      name: 'QA Prod VPC',
      region: 'us-east-1',
      stateJson: { vpcCount: 1 },
      resources: [{ service: 'ec2', resourceId: 'i-qa001', name: 'qa-web', status: 'running' }],
    });

    const c1 = await fetch(`${baseUrl}/api/environments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: learnerCookie, 'Idempotency-Key': idemKey },
      body: payload,
    });
    assert.equal(c1.status, 201);
    const b1 = (await c1.json()) as { environment: { id: string; _count: { resources: number } } };
    createdEnvId = b1.environment.id;
    assert.equal(b1.environment._count.resources, 1);

    // Replay returns cached response
    const c2 = await fetch(`${baseUrl}/api/environments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: learnerCookie, 'Idempotency-Key': idemKey },
      body: payload,
    });
    assert.equal(c2.status, 201);
    assert.equal(c2.headers.get('x-idempotency-replayed'), 'true');
    assert.deepEqual(await c2.json(), b1);

    // Conflict on reused key with different body
    const cConflict = await fetch(`${baseUrl}/api/environments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: learnerCookie, 'Idempotency-Key': idemKey },
      body: JSON.stringify({ name: 'Different Name', region: 'us-east-1' }),
    });
    assert.equal(cConflict.status, 409);

    // Create second environment for pagination test
    const cEnv2 = await fetch(`${baseUrl}/api/environments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: learnerCookie },
      body: JSON.stringify({ name: 'QA Staging VPC', region: 'us-west-2' }),
    });
    assert.equal(cEnv2.status, 201);
    createdEnv2Id = ((await cEnv2.json()) as { environment: { id: string } }).environment.id;

    // First GET = Redis MISS, second GET = Redis HIT
    const list1 = await fetch(`${baseUrl}/api/environments?page=1&limit=1`, { headers: { Cookie: learnerCookie } });
    assert.equal(list1.status, 200);
    assert.equal(list1.headers.get('x-cache'), 'MISS');
    const l1Body = (await list1.json()) as { items: { id: string }[]; nextCursor: string; total: number };
    assert.equal(l1Body.total, 2);
    assert.equal(l1Body.items.length, 1);

    const list2 = await fetch(`${baseUrl}/api/environments?page=1&limit=1`, { headers: { Cookie: learnerCookie } });
    assert.equal(list2.status, 200);
    assert.equal(list2.headers.get('x-cache'), 'HIT');

    // Cursor pagination page 2
    const cursorRes = await fetch(`${baseUrl}/api/environments?cursor=${l1Body.nextCursor}&limit=1`, {
      headers: { Cookie: learnerCookie },
    });
    assert.equal(cursorRes.status, 200);
    const curBody = (await cursorRes.json()) as { mode: string; items: { id: string }[] };
    assert.equal(curBody.mode, 'cursor');
    assert.equal(curBody.items.length, 1);
    assert.notEqual(curBody.items[0].id, l1Body.items[0].id);

    // Invalid cursor returns clean 400 (not 500)
    const badCursor = await fetch(`${baseUrl}/api/environments?cursor=nonexistent-id`, {
      headers: { Cookie: learnerCookie },
    });
    assert.equal(badCursor.status, 400);

    // GET single + PATCH (invalidates cache)
    const single = await fetch(`${baseUrl}/api/environments/${createdEnvId}`, { headers: { Cookie: learnerCookie } });
    assert.equal(single.status, 200);

    const patched = await fetch(`${baseUrl}/api/environments/${createdEnvId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: learnerCookie },
      body: JSON.stringify({ name: 'QA Prod VPC Updated' }),
    });
    assert.equal(patched.status, 200);
    assert.equal(((await patched.json()) as { environment: { name: string } }).environment.name, 'QA Prod VPC Updated');

    // Cache should have been busted by PATCH -> MISS again
    const listAfterPatch = await fetch(`${baseUrl}/api/environments?page=1&limit=1`, { headers: { Cookie: learnerCookie } });
    assert.equal(listAfterPatch.headers.get('x-cache'), 'MISS');
  });

  it('handles full Resource CRUD inside an owned environment', async () => {
    const add = await fetch(`${baseUrl}/api/environments/${createdEnvId}/resources`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: learnerCookie },
      body: JSON.stringify({ service: 's3', resourceId: 'qa-bucket', name: 'qa-bucket', status: 'available' }),
    });
    assert.equal(add.status, 201);
    createdResourceId = ((await add.json()) as { resource: { id: string } }).resource.id;

    const list = await fetch(`${baseUrl}/api/environments/${createdEnvId}/resources?service=s3`, {
      headers: { Cookie: learnerCookie },
    });
    assert.equal(list.status, 200);
    const items = ((await list.json()) as { items: { id: string }[] }).items;
    assert.equal(items.length, 1);

    const patch = await fetch(`${baseUrl}/api/environments/${createdEnvId}/resources/${createdResourceId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: learnerCookie },
      body: JSON.stringify({ status: 'encrypted' }),
    });
    assert.equal(patch.status, 200);

    const del = await fetch(`${baseUrl}/api/environments/${createdEnvId}/resources/${createdResourceId}`, {
      method: 'DELETE',
      headers: { Cookie: learnerCookie },
    });
    assert.equal(del.status, 200);
  });

  it('handles LabProgress upsert and retrieval', async () => {
    const up = await fetch(`${baseUrl}/api/labs/progress`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: learnerCookie },
      body: JSON.stringify({ labId: 'lab-first-ec2', score: 95 }),
    });
    assert.equal(up.status, 201);

    const list = await fetch(`${baseUrl}/api/labs/progress`, { headers: { Cookie: learnerCookie } });
    assert.equal(list.status, 200);
    const items = ((await list.json()) as { items: { labId: string; score: number }[] }).items;
    assert.equal(items[0].labId, 'lab-first-ec2');
    assert.equal(items[0].score, 95);
  });

  it('allows ADMIN to access /api/admin/audit and /api/admin/users and prevents self-demotion', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ADMIN_EMAIL, name: 'QA Admin', password: STRONG_PW }),
    });
    assert.equal(reg.status, 201);
    adminId = ((await reg.json()) as { user: { id: string } }).user.id;
    adminCookie = (reg.headers.get('set-cookie') ?? '').split(';')[0];
    // Promote ONLY this synthetic QA test user directly via Prisma
    await prisma.user.update({ where: { id: adminId }, data: { role: 'ADMIN' } });

    const audit = await fetch(`${baseUrl}/api/admin/audit?page=1&limit=10`, { headers: { Cookie: adminCookie } });
    assert.equal(audit.status, 200);
    const auditBody = (await audit.json()) as { items: { action: string }[]; total: number };
    assert.ok(auditBody.total > 0);

    const users = await fetch(`${baseUrl}/api/admin/users?page=1&limit=10`, { headers: { Cookie: adminCookie } });
    assert.equal(users.status, 200);
    const usersBody = (await users.json()) as { items: { passwordHash?: string }[] };
    assert.equal(usersBody.items[0].passwordHash, undefined);

    const selfDemote = await fetch(`${baseUrl}/api/admin/users/${adminId}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ role: 'LEARNER' }),
    });
    assert.equal(selfDemote.status, 400);
  });

  it('DELETE /api/environments/:id removes owned environment cleanly and prevents cross-user deletion', async () => {
    // Admin cannot delete learner's environment via owner-scoped route
    const crossDel = await fetch(`${baseUrl}/api/environments/${createdEnv2Id}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert.equal(crossDel.status, 404);

    const del1 = await fetch(`${baseUrl}/api/environments/${createdEnvId}`, {
      method: 'DELETE',
      headers: { Cookie: learnerCookie },
    });
    assert.equal(del1.status, 200);

    const del2 = await fetch(`${baseUrl}/api/environments/${createdEnv2Id}`, {
      method: 'DELETE',
      headers: { Cookie: learnerCookie },
    });
    assert.equal(del2.status, 200);
  });

  it('POST /api/auth/logout clears session and revokes /api/auth/me', async () => {
    const out = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: learnerCookie },
    });
    assert.equal(out.status, 200);
    const meAfter = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: learnerCookie } });
    assert.equal(meAfter.status, 401);
  });

  it('blocks untrusted cross-site Origin via CSRF protection (403) and exposes X-Request-Id + /api/metrics', async () => {
    const csrfBlocked = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example.com' },
      body: JSON.stringify({ email: LEARNER_EMAIL, password: STRONG_PW }),
    });
    assert.equal(csrfBlocked.status, 403);
    assert.ok(csrfBlocked.headers.get('x-request-id'));

    const prom = await fetch(`${baseUrl}/api/metrics?format=prometheus`);
    assert.equal(prom.status, 200);
    const text = await prom.text();
    assert.match(text, /stackpilot_http_requests_total/);
    assert.match(text, /stackpilot_http_request_duration_ms\{quantile="0.95"\}/);

    const jsonMetrics = await fetch(`${baseUrl}/api/metrics`);
    assert.equal(jsonMetrics.status, 200);
    const m = (await jsonMetrics.json()) as { totalRequests: number; latencyMs: { p95: number } };
    assert.ok(m.totalRequests > 0);
    assert.equal(typeof m.latencyMs.p95, 'number');

    // Clean up CSRF audit row created by this test
    await prisma.auditEvent.deleteMany({ where: { action: 'security:csrf_blocked', ip: '127.0.0.1' } });
  });
});
