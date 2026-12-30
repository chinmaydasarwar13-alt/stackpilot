import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { AuthedRequest, requireAuth } from '../middleware/auth.js';

const router = Router();

const UpsertLabSchema = z.object({
  labId: z.string().trim().min(1).max(80),
  score: z.number().int().min(0).max(100).default(100),
});

router.get('/progress', requireAuth, async (req: AuthedRequest, res) => {
  const items = await prisma.labProgress.findMany({
    where: { userId: req.user!.id },
    orderBy: { completedAt: 'desc' },
  });
  res.json({ items });
});

router.post('/progress', requireAuth, async (req: AuthedRequest, res) => {
  const parsed = UpsertLabSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid payload.' });
    return;
  }
  const progress = await prisma.labProgress.upsert({
    where: { userId_labId: { userId: req.user!.id, labId: parsed.data.labId } },
    update: { score: parsed.data.score, completedAt: new Date() },
    create: { userId: req.user!.id, labId: parsed.data.labId, score: parsed.data.score },
  });
  res.status(201).json({ progress });
});

export default router;
