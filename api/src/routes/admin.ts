import { Router } from 'express';
import { z } from 'zod';
import { Role } from '@prisma/client';
import { prisma } from '../db.js';
import { recordAudit } from '../audit.js';
import { AuthedRequest, requirePermission } from '../middleware/auth.js';
import { redisCache } from '../middleware/cache.js';

const router = Router();

const RoleUpdateSchema = z.object({
  role: z.nativeEnum(Role),
});

/**
 * GET /api/admin/audit — RBAC (`audit:read`) + Redis cache + offset pagination + single-query user join.
 */
router.get('/audit', requirePermission('audit:read'), redisCache(15), async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 25), 100);

  const [total, items] = await prisma.$transaction([
    prisma.auditEvent.count(),
    prisma.auditEvent.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        action: true,
        status: true,
        ip: true,
        detail: true,
        createdAt: true,
        user: { select: { id: true, email: true, name: true, role: true } },
      },
    }),
  ]);

  res.json({
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});

/**
 * GET /api/admin/users — RBAC (`users:manage`), never returns passwordHash.
 */
router.get('/users', requirePermission('users:manage'), async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 25), 100);

  const [total, items] = await prisma.$transaction([
    prisma.user.count(),
    prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        _count: { select: { environments: true, labProgress: true } },
      },
    }),
  ]);

  res.json({
    items,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});

/**
 * PATCH /api/admin/users/:id/role — RBAC (`users:manage`), prevents self-demotion lock-out.
 */
router.patch('/users/:id/role', requirePermission('users:manage'), async (req: AuthedRequest, res) => {
  const targetId = String(req.params.id);
  const parsed = RoleUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid role required (VIEWER, LEARNER, INSTRUCTOR, ADMIN).' });
    return;
  }
  if (targetId === req.user!.id && parsed.data.role !== 'ADMIN') {
    res.status(400).json({ error: 'Admins cannot demote themselves.' });
    return;
  }
  const user = await prisma.user.update({
    where: { id: targetId },
    data: { role: parsed.data.role },
    select: { id: true, email: true, name: true, role: true },
  });
  await recordAudit({
    userId: req.user!.id,
    action: 'admin:role_change',
    status: 'SUCCESS',
    ip: req.ip,
    detail: `${targetId} -> ${parsed.data.role}`,
  });
  res.json({ user });
});

export default router;
