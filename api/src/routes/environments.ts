import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { getOrSetCache, invalidateByPrefix } from '../redis.js';
import { recordAudit } from '../audit.js';
import { AuthedRequest, requirePermission } from '../middleware/auth.js';

const router = Router();

const ALLOWED_REGIONS = ['us-east-1', 'us-west-2', 'eu-west-1', 'ap-south-1'] as const;

const ResourceInputSchema = z.object({
  service: z.string().trim().min(1).max(40),
  resourceId: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(120),
  status: z.string().trim().min(1).max(40),
});

const ResourcePatchSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    status: z.string().trim().min(1).max(40).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field is required.' });

const CreateEnvSchema = z.object({
  name: z.string().trim().min(1).max(100),
  region: z.enum(ALLOWED_REGIONS).default('us-east-1'),
  stateJson: z.record(z.unknown()).default({}),
  resources: z.array(ResourceInputSchema).max(200).optional(),
});

const UpdateEnvSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    region: z.enum(ALLOWED_REGIONS).optional(),
    stateJson: z.record(z.unknown()).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'At least one field is required.' });

const ListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  page: z.coerce.number().int().min(1).default(1),
  cursor: z.string().trim().min(1).optional(),
});

/**
 * GET /api/environments
 * Redis cache-aside + cursor/offset pagination + zero N+1 eager resource loading.
 */
router.get('/', requirePermission('environments:read'), async (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const parsedQ = ListQuerySchema.safeParse(req.query);
  if (!parsedQ.success) {
    res.status(400).json({ error: parsedQ.error.issues[0]?.message ?? 'Invalid query parameters.' });
    return;
  }
  const { limit, page, cursor } = parsedQ.data;
  const cacheKey = `envs:${userId}:l=${limit}:c=${cursor ?? ''}:p=${page}`;

  try {
    const { data, hit } = await getOrSetCache(cacheKey, 30, async () => {
      const queryBase = {
        where: { userId },
        orderBy: [{ updatedAt: 'desc' as const }, { id: 'desc' as const }],
        select: {
          id: true,
          name: true,
          region: true,
          createdAt: true,
          updatedAt: true,
          _count: { select: { resources: true } },
          resources: {
            take: 10,
            select: { id: true, service: true, resourceId: true, name: true, status: true },
          },
        },
      };

      if (cursor) {
        // Validate cursor belongs to user before querying so invalid cursors return 400 cleanly
        const cursorRow = await prisma.environment.findFirst({
          where: { id: cursor, userId },
          select: { id: true },
        });
        if (!cursorRow) {
          throw new Error('INVALID_CURSOR');
        }
        const rows = await prisma.environment.findMany({
          ...queryBase,
          take: limit + 1,
          skip: 1,
          cursor: { id: cursor },
        });
        const hasMore = rows.length > limit;
        const items = hasMore ? rows.slice(0, limit) : rows;
        return {
          mode: 'cursor',
          items,
          limit,
          hasMore,
          nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
        };
      }

      const [total, items] = await prisma.$transaction([
        prisma.environment.count({ where: { userId } }),
        prisma.environment.findMany({
          ...queryBase,
          take: limit,
          skip: (page - 1) * limit,
        }),
      ]);

      return {
        mode: 'offset',
        items,
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        hasMore: page * limit < total,
        nextCursor: items.length > 0 && page * limit < total ? items[items.length - 1].id : null,
      };
    });

    res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
    res.json(data);
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_CURSOR') {
      res.status(400).json({ error: 'Invalid or unknown cursor.' });
      return;
    }
    throw err;
  }
});

/**
 * POST /api/environments
 * Supports Idempotency-Key + atomic nested resource creation + Redis cache invalidation.
 */
router.post('/', requirePermission('environments:write'), async (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const parsed = CreateEnvSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payload.' });
    return;
  }

  const idemKey =
    typeof req.headers['idempotency-key'] === 'string'
      ? req.headers['idempotency-key'].trim().slice(0, 128)
      : '';
  const reqHash = crypto.createHash('sha256').update(JSON.stringify(parsed.data)).digest('hex');

  if (idemKey) {
    const existing = await prisma.idempotencyKey.findUnique({
      where: { key_userId_route: { key: idemKey, userId, route: '/api/environments' } },
    });
    if (existing && existing.expiresAt.getTime() > Date.now()) {
      if (existing.requestHash !== reqHash) {
        res.status(409).json({ error: 'Idempotency-Key reused with a different request payload.' });
        return;
      }
      res.setHeader('X-Idempotency-Replayed', 'true');
      res.status(existing.statusCode).json(existing.responseJson);
      return;
    }
  }

  const environment = await prisma.environment.create({
    data: {
      userId,
      name: parsed.data.name,
      region: parsed.data.region,
      stateJson: parsed.data.stateJson as Prisma.InputJsonValue,
      resources: parsed.data.resources?.length
        ? { createMany: { data: parsed.data.resources } }
        : undefined,
    },
    include: { resources: true, _count: { select: { resources: true } } },
  });

  const body = { environment };
  if (idemKey) {
    await prisma.idempotencyKey.upsert({
      where: { key_userId_route: { key: idemKey, userId, route: '/api/environments' } },
      update: {
        requestHash: reqHash,
        statusCode: 201,
        responseJson: body as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      create: {
        key: idemKey,
        userId,
        route: '/api/environments',
        requestHash: reqHash,
        statusCode: 201,
        responseJson: body as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
  }

  await invalidateByPrefix(`envs:${userId}:`);
  await recordAudit({ userId, action: 'env:create', status: 'SUCCESS', ip: req.ip, detail: environment.id });
  res.status(201).json(body);
});

/**
 * GET /api/environments/:id — Single environment with resources (owner-scoped)
 */
router.get('/:id', requirePermission('environments:read'), async (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  const environment = await prisma.environment.findFirst({
    where: { id, userId },
    include: {
      resources: { orderBy: { createdAt: 'desc' } },
      _count: { select: { resources: true } },
    },
  });
  if (!environment) {
    res.status(404).json({ error: 'Environment not found.' });
    return;
  }
  res.json({ environment });
});

/**
 * PATCH /api/environments/:id — Update environment metadata or stateJson (owner-scoped)
 */
router.patch('/:id', requirePermission('environments:write'), async (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  const parsed = UpdateEnvSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payload.' });
    return;
  }

  const existing = await prisma.environment.findFirst({ where: { id, userId }, select: { id: true } });
  if (!existing) {
    res.status(404).json({ error: 'Environment not found.' });
    return;
  }

  const environment = await prisma.environment.update({
    where: { id },
    data: {
      name: parsed.data.name,
      region: parsed.data.region,
      stateJson: parsed.data.stateJson as Prisma.InputJsonValue | undefined,
    },
    include: { _count: { select: { resources: true } } },
  });

  await invalidateByPrefix(`envs:${userId}:`);
  await recordAudit({ userId, action: 'env:update', status: 'SUCCESS', ip: req.ip, detail: id });
  res.json({ environment });
});

/**
 * DELETE /api/environments/:id — Delete environment & cascade resources (owner-scoped)
 */
router.delete('/:id', requirePermission('environments:write'), async (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  const deleted = await prisma.environment.deleteMany({ where: { id, userId } });
  if (deleted.count === 0) {
    res.status(404).json({ error: 'Environment not found.' });
    return;
  }
  await invalidateByPrefix(`envs:${userId}:`);
  await recordAudit({ userId, action: 'env:delete', status: 'SUCCESS', ip: req.ip, detail: id });
  res.json({ ok: true, id });
});

/**
 * GET /api/environments/:id/resources — List resources inside an owned environment
 */
router.get('/:id/resources', requirePermission('environments:read'), async (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const envId = String(req.params.id);
  const service = typeof req.query.service === 'string' && req.query.service.trim() ? req.query.service.trim() : undefined;

  const env = await prisma.environment.findFirst({ where: { id: envId, userId }, select: { id: true } });
  if (!env) {
    res.status(404).json({ error: 'Environment not found.' });
    return;
  }
  const items = await prisma.resource.findMany({
    where: { environmentId: envId, ...(service ? { service } : {}) },
    orderBy: { createdAt: 'desc' },
  });
  res.json({ items });
});

/**
 * POST /api/environments/:id/resources — Add a resource to an owned environment
 */
router.post('/:id/resources', requirePermission('environments:write'), async (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const envId = String(req.params.id);
  const parsed = ResourceInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid resource payload.' });
    return;
  }
  const env = await prisma.environment.findFirst({ where: { id: envId, userId }, select: { id: true } });
  if (!env) {
    res.status(404).json({ error: 'Environment not found.' });
    return;
  }
  const resource = await prisma.resource.create({
    data: { environmentId: envId, ...parsed.data },
  });
  await invalidateByPrefix(`envs:${userId}:`);
  await recordAudit({ userId, action: 'resource:create', status: 'SUCCESS', ip: req.ip, detail: `${envId}/${resource.id}` });
  res.status(201).json({ resource });
});

/**
 * PATCH /api/environments/:id/resources/:resourceId — Update resource name/status
 */
router.patch('/:id/resources/:resourceId', requirePermission('environments:write'), async (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const envId = String(req.params.id);
  const resourceRowId = String(req.params.resourceId);
  const parsed = ResourcePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid update payload.' });
    return;
  }

  const existing = await prisma.resource.findFirst({
    where: { id: resourceRowId, environmentId: envId, environment: { userId } },
    select: { id: true },
  });
  if (!existing) {
    res.status(404).json({ error: 'Resource not found.' });
    return;
  }
  const resource = await prisma.resource.update({
    where: { id: resourceRowId },
    data: parsed.data,
  });
  await invalidateByPrefix(`envs:${userId}:`);
  res.json({ resource });
});

/**
 * DELETE /api/environments/:id/resources/:resourceId — Remove resource from environment
 */
router.delete('/:id/resources/:resourceId', requirePermission('environments:write'), async (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const envId = String(req.params.id);
  const resourceRowId = String(req.params.resourceId);
  const deleted = await prisma.resource.deleteMany({
    where: { id: resourceRowId, environmentId: envId, environment: { userId } },
  });
  if (deleted.count === 0) {
    res.status(404).json({ error: 'Resource not found.' });
    return;
  }
  await invalidateByPrefix(`envs:${userId}:`);
  await recordAudit({ userId, action: 'resource:delete', status: 'SUCCESS', ip: req.ip, detail: `${envId}/${resourceRowId}` });
  res.json({ ok: true, id: resourceRowId });
});

export default router;
