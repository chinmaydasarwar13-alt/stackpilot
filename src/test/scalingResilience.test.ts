import { describe, it, expect } from 'vitest';
// @ts-expect-error ESM server modules are plain JS (.mjs)
import { createJobQueue } from '../../server/infra/jobQueue.mjs';
// @ts-expect-error ESM server modules are plain JS (.mjs)
import { CircuitOpenError, createCircuitBreaker } from '../../server/infra/circuitBreaker.mjs';
// @ts-expect-error ESM server modules are plain JS (.mjs)
import { createIdempotencyStore } from '../../server/infra/idempotency.mjs';
// @ts-expect-error ESM server modules are plain JS (.mjs)
import { openDatabase } from '../../server/db.mjs';

describe('Scaling & Resilience Infrastructure (#20–#25)', () => {
  it('#21 executes heavy jobs asynchronously with retries and dead-letter handling', async () => {
    const q = createJobQueue({ concurrency: 2, maxRetries: 1, baseBackoffMs: 10 });
    q.register('report', async (p: { n: number }) => ({ doubled: p.n * 2 }));
    let failCount = 0;
    q.register('flaky', async () => {
      failCount++;
      if (failCount === 1) throw new Error('transient');
      return { recovered: true };
    });
    q.register('always-fail', async () => {
      throw new Error('permanent');
    });

    const j1 = q.enqueue('report', { n: 21 });
    const j2 = q.enqueue('flaky', {});
    const j3 = q.enqueue('always-fail', {});
    expect(j1.status).toBe('queued'); // non-blocking enqueue

    await new Promise((r) => setTimeout(r, 120));
    expect(q.get(j1.id).status).toBe('completed');
    expect(q.get(j1.id).result).toEqual({ doubled: 42 });
    expect(q.get(j2.id).status).toBe('completed');
    expect(q.get(j2.id).result).toEqual({ recovered: true });
    expect(q.get(j3.id).status).toBe('dead-letter');
  });

  it('#24 trips Circuit Breaker to OPEN, fails fast, transitions HALF_OPEN -> CLOSED', async () => {
    const cb = createCircuitBreaker({ name: 'test', failureThreshold: 2, resetTimeoutMs: 40 });
    const failing = async () => {
      throw new Error('boom');
    };

    await expect(cb.execute(failing)).rejects.toThrow('boom');
    await expect(cb.execute(failing)).rejects.toThrow('boom');
    expect(cb.snapshot().state).toBe('OPEN');

    // Fails fast while OPEN without calling upstream
    await expect(cb.execute(async () => 'ok')).rejects.toBeInstanceOf(CircuitOpenError);

    // After cooldown -> HALF_OPEN -> CLOSED on success
    await new Promise((r) => setTimeout(r, 55));
    const val = await cb.execute(async () => 'recovered');
    expect(val).toBe('recovered');
    expect(cb.snapshot().state).toBe('CLOSED');
  });

  it('#25 replays cached response for matching Idempotency-Key and rejects mismatched payload (409)', () => {
    const wrapper = openDatabase(':memory:');
    try {
      const store = createIdempotencyStore(wrapper.db);
      const payload = { name: 'prod-env', region: 'us-east-1' };

      expect(store.lookup('idem-1', 'usr_1', '/api/environments', payload).hit).toBe(false);
      store.save('idem-1', 'usr_1', '/api/environments', payload, 201, { id: 'env_1' });

      const replay = store.lookup('idem-1', 'usr_1', '/api/environments', payload);
      expect(replay.hit).toBe(true);
      expect(replay.conflict).toBe(false);
      expect(replay.statusCode).toBe(201);
      expect(replay.body).toEqual({ id: 'env_1' });

      const conflict = store.lookup('idem-1', 'usr_1', '/api/environments', { name: 'different' });
      expect(conflict.hit).toBe(true);
      expect(conflict.conflict).toBe(true);
    } finally {
      wrapper.close();
    }
  });
});
