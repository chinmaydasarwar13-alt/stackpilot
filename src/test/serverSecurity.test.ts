import { describe, it, expect } from 'vitest';
// @ts-expect-error ESM server modules are plain JS (.mjs)
import { hashPassword, verifyPassword } from '../../server/security/password.mjs';
// @ts-expect-error ESM server modules are plain JS (.mjs)
import { authorize, hasPermission, PERMISSIONS, ROLES } from '../../server/security/rbac.mjs';
// @ts-expect-error ESM server modules are plain JS (.mjs)
import { createRateLimiter } from '../../server/security/rateLimiter.mjs';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  generateSessionToken,
  hashSessionToken,
  parseCookies,
  // @ts-expect-error ESM server modules are plain JS (.mjs)
} from '../../server/security/cookies.mjs';
// @ts-expect-error ESM server modules are plain JS (.mjs)
import { openDatabase } from '../../server/db.mjs';

describe('Server Security Controls (#14–#19)', () => {
  it('#14 hashes passwords with Argon2id, unique salts, and constant-time verify', () => {
    const h1 = hashPassword('Str0ng!Pass#2026');
    const h2 = hashPassword('Str0ng!Pass#2026');
    expect(h1.startsWith('$argon2id$v=19$m=65536,t=3,p=1$')).toBe(true);
    expect(h1).not.toBe(h2); // random per-password CSPRNG salt
    expect(verifyPassword('Str0ng!Pass#2026', h1)).toBe(true);
    expect(verifyPassword('wrong-password', h1)).toBe(false);
    expect(() => hashPassword('short')).toThrow();
  });

  it('#16 enforces fail-closed RBAC permission matrix', () => {
    expect(hasPermission(ROLES.LEARNER, PERMISSIONS.ENVIRONMENTS_WRITE)).toBe(true);
    expect(hasPermission(ROLES.LEARNER, PERMISSIONS.AUDIT_READ)).toBe(false);
    expect(hasPermission(ROLES.VIEWER, PERMISSIONS.ENVIRONMENTS_WRITE)).toBe(false);
    expect(hasPermission(ROLES.INSTRUCTOR, PERMISSIONS.AUDIT_READ)).toBe(true);
    expect(hasPermission(ROLES.ADMIN, PERMISSIONS.USERS_MANAGE)).toBe(true);
    expect(hasPermission('unknown-role', PERMISSIONS.ENVIRONMENTS_READ)).toBe(false);

    expect(authorize(null, PERMISSIONS.ENVIRONMENTS_READ).status).toBe(401);
    expect(authorize({ role: ROLES.LEARNER }, PERMISSIONS.AUDIT_READ).status).toBe(403);
    expect(authorize({ role: ROLES.ADMIN }, PERMISSIONS.AUDIT_READ).allowed).toBe(true);
  });

  it('#17 blocks SQL injection via strictly parameterized queries', () => {
    const db = openDatabase(':memory:');
    try {
      const pwHash = hashPassword('SecurePassword123!');
      db.createUser({ email: 'alice@stackpilot.dev', name: 'Alice', passwordHash: pwHash, role: ROLES.LEARNER });

      // Classic auth bypass & DROP TABLE payloads must return null and leave table intact
      const bypass = db.getUserByEmail("' OR '1'='1");
      expect(bypass).toBeNull();
      const dropAttempt = db.getUserByEmail("alice@stackpilot.dev'; DROP TABLE users; --");
      expect(dropAttempt).toBeNull();

      // Legitimate row is completely unaffected
      const legit = db.getUserByEmail('alice@stackpilot.dev');
      expect(legit).not.toBeNull();
      expect(legit.email).toBe('alice@stackpilot.dev');
    } finally {
      db.close();
    }
  });

  it('#18 enforces sliding-window rate limits with Retry-After header', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 3 });
    expect(limiter.check('1.2.3.4').allowed).toBe(true);
    expect(limiter.check('1.2.3.4').allowed).toBe(true);
    expect(limiter.check('1.2.3.4').allowed).toBe(true);
    const blocked = limiter.check('1.2.3.4');
    expect(blocked.allowed).toBe(false);
    expect(blocked.headers['Retry-After']).toBeDefined();
    expect(blocked.headers['X-RateLimit-Remaining']).toBe('0');
    // Different IP is unaffected
    expect(limiter.check('5.6.7.8').allowed).toBe(true);
  });

  it('#19 issues hardened HttpOnly, SameSite=Lax, Secure, __Host- cookies and hashes stored tokens', () => {
    const token = generateSessionToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(hashSessionToken(token)).not.toBe(token);

    const cookie = buildSessionCookie(token, { secure: true, maxAgeSec: 3600 });
    expect(cookie).toContain('__Host-stackpilot_session=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).not.toContain('Domain=');

    const parsed = parseCookies(cookie.split(';')[0]);
    expect(parsed['__Host-stackpilot_session']).toBe(token);

    const cleared = buildClearSessionCookie({ secure: true });
    expect(cleared).toContain('Max-Age=0');
  });
});
