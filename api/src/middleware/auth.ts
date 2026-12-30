import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../db.js';
import { config } from '../config.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

export const ROLE_PERMS: Record<Role, Set<string>> = {
  VIEWER: new Set(['environments:read']),
  LEARNER: new Set(['environments:read', 'environments:write']),
  INSTRUCTOR: new Set(['environments:read', 'environments:write', 'audit:read']),
  ADMIN: new Set(['environments:read', 'environments:write', 'audit:read', 'users:manage']),
};

export const SESSION_COOKIE_NAME = config.cookieSecure
  ? '__Host-stackpilot_session'
  : 'stackpilot_session';

const nodeArgon2Sync = (
  crypto as unknown as {
    argon2Sync: (
      alg: 'argon2id',
      opts: { message: string; nonce: Buffer; parallelism: number; tagLength: number; memory: number; passes: number }
    ) => Buffer;
  }
).argon2Sync;

export function hashPassword(password: string): string {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  const salt = crypto.randomBytes(16);
  const hash = nodeArgon2Sync('argon2id', {
    message: password,
    nonce: salt,
    parallelism: 1,
    tagLength: 32,
    memory: 65536,
    passes: 3,
  });
  return `$argon2id$v=19$m=65536,t=3,p=1$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    if (typeof password !== 'string' || typeof stored !== 'string') return false;
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[1] !== 'argon2id') return false;
    const kv = Object.fromEntries(parts[3].split(',').map((p) => p.split('=')));
    const memory = Number(kv.m);
    const passes = Number(kv.t);
    const parallelism = Number(kv.p);
    if (
      !Number.isFinite(memory) || memory <= 0 ||
      !Number.isFinite(passes) || passes <= 0 ||
      !Number.isFinite(parallelism) || parallelism <= 0
    ) {
      return false;
    }
    const salt = Buffer.from(parts[4], 'base64url');
    const expected = Buffer.from(parts[5], 'base64url');
    if (salt.length < 8 || expected.length < 16) return false;
    const actual = nodeArgon2Sync('argon2id', {
      message: password,
      nonce: salt,
      parallelism,
      tagLength: expected.length,
      memory,
      passes,
    });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function setSessionCookie(res: Response, rawToken: string) {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    path: '/',
    maxAge: config.SESSION_TTL_SEC * 1000,
  });
}

export async function attachSession(req: AuthedRequest, _res: Response, next: NextFunction) {
  const raw = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof raw !== 'string' || !raw) return next();

  const tokenHash = hashToken(raw);
  try {
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      select: {
        expiresAt: true,
        user: { select: { id: true, email: true, name: true, role: true } },
      },
    });

    if (!session) return next();

    if (session.expiresAt.getTime() <= Date.now()) {
      // Clean up expired session opportunistically
      prisma.session.deleteMany({ where: { tokenHash } }).catch(() => {});
      return next();
    }

    req.user = session.user;
    req.sessionTokenHash = tokenHash;
  } catch (err) {
    return next(err);
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  next();
}

export function requirePermission(permission: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!ROLE_PERMS[req.user.role]?.has(permission)) {
      res.status(403).json({ error: `Forbidden: role ${req.user.role} lacks ${permission}.` });
      return;
    }
    next();
  };
}
