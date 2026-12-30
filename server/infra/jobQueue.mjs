import crypto from 'node:crypto';

/**
 * Asynchronous background job queue with bounded concurrency, retries with exponential backoff,
 * and dead-letter status tracking. Moves heavy work off the HTTP request/response thread.
 *
 * For multi-host production deployments, replace the in-memory queue backing with Redis/BullMQ or SQS.
 */
export function createJobQueue({ concurrency = 2, maxRetries = 2, baseBackoffMs = 150 } = {}) {
  const jobs = new Map();
  const pending = [];
  const handlers = new Map();
  let active = 0;

  function register(type, handler) {
    handlers.set(type, handler);
  }

  function drain() {
    while (active < concurrency && pending.length > 0) {
      const jobId = pending.shift();
      const job = jobs.get(jobId);
      if (!job || job.status !== 'queued') continue;

      const handler = handlers.get(job.type);
      if (!handler) {
        job.status = 'failed';
        job.error = `No handler registered for job type "${job.type}"`;
        job.updatedAt = new Date().toISOString();
        continue;
      }

      active++;
      job.status = 'processing';
      job.attempts += 1;
      job.updatedAt = new Date().toISOString();

      Promise.resolve()
        .then(() => handler(job.payload, job))
        .then((result) => {
          job.status = 'completed';
          job.result = result;
          job.updatedAt = new Date().toISOString();
        })
        .catch((err) => {
          const message = err instanceof Error ? err.message : String(err);
          if (job.attempts <= maxRetries) {
            job.status = 'queued';
            job.lastError = message;
            job.updatedAt = new Date().toISOString();
            const delay = baseBackoffMs * Math.pow(2, job.attempts - 1);
            const t = setTimeout(() => {
              pending.push(job.id);
              drain();
            }, delay);
            t.unref?.();
          } else {
            job.status = 'dead-letter';
            job.error = message;
            job.updatedAt = new Date().toISOString();
          }
        })
        .finally(() => {
          active--;
          drain();
        });
    }
  }

  function enqueue(type, payload = {}, ownerId = null) {
    const id = `job_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const job = {
      id,
      type,
      ownerId,
      payload,
      status: 'queued',
      attempts: 0,
      result: null,
      error: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };
    jobs.set(id, job);
    pending.push(id);
    // Defer execution so callers receive 202 Accepted without blocking
    setImmediate(drain);
    return { id: job.id, type: job.type, status: job.status, createdAt: job.createdAt };
  }

  function get(id) {
    return jobs.get(id) ?? null;
  }

  function stats() {
    let queued = 0;
    let processing = 0;
    let completed = 0;
    let deadLetter = 0;
    for (const j of jobs.values()) {
      if (j.status === 'queued') queued++;
      else if (j.status === 'processing') processing++;
      else if (j.status === 'completed') completed++;
      else if (j.status === 'dead-letter' || j.status === 'failed') deadLetter++;
    }
    return { queued, processing, completed, deadLetter, concurrency, active };
  }

  return { register, enqueue, get, stats };
}
