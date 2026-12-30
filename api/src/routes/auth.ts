import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { recordAudit } from '../audit.js';
import {
  AuthedRequest,
  hashPassword,
  hashToken,
  requireAuth,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyPassword,
} from '../middleware/auth.js';
import { redisRateLimit } from '../middleware/rateLimit.js';

const router = Router();
const authLimiter = redisRateLimit({ prefix: 'rl:auth', windowMs: 15 * 60_000, max: 15 });

const RegisterSchema = z.object({
  email: z.string().trim().email().max(254),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(8).max(128),
});

const LoginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

router.post('/register', authLimiter, async (req, res) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (exists) {
    res.status(409).json({ error: 'Account already exists.' });
    return;
  }

  const user = await prisma.user.create({
    data: {
      email,
      name: parsed.data.name,
      passwordHash: hashPassword(parsed.data.password),
      role: 'LEARNER',
    },
    select: { id: true, email: true, name: true, role: true, createdAt: true },
  });

  const token = crypto.randomBytes(32).toString('base64url');
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId: user.id,
      expiresAt: new Date(Date.now() + config.SESSION_TTL_SEC * 1000),
    },
  });
  setSessionCookie(res, token);
  await recordAudit({ userId: user.id, action: 'auth:register', status: 'SUCCESS', ip: req.ip });
  res.status(201).json({ user });
});

router.post('/login', authLimiter, async (req: AuthedRequest, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    await recordAudit({ action: 'auth:login', status: 'DENIED', ip: req.ip, detail: 'Invalid credentials' });
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  // Rotate any previous session token sent by the client
  if (req.sessionTokenHash) {
    await prisma.session.deleteMany({ where: { tokenHash: req.sessionTokenHash } });
  }

  const token = crypto.randomBytes(32).toString('base64url');
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId: user.id,
      expiresAt: new Date(Date.now() + config.SESSION_TTL_SEC * 1000),
    },
  });
  setSessionCookie(res, token);
  await recordAudit({ userId: user.id, action: 'auth:login', status: 'SUCCESS', ip: req.ip });
  res.json({
    user: { id: user.id, email: user.email, name: user.name, role: user.role, createdAt: user.createdAt },
  });
});

router.post('/logout', async (req: AuthedRequest, res) => {
  const raw = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof raw === 'string' && raw) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(raw) } });
  }
  res.clearCookie(SESSION_COOKIE_NAME, {
    path: '/',
    httpOnly: true,
    sameSite: config.cookieSameSite,
    secure: config.cookieSecure,
  });
  await recordAudit({ userId: req.user?.id ?? null, action: 'auth:logout', status: 'SUCCESS', ip: req.ip });
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

export default router;
