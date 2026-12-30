/**
 * Three-state Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN -> CLOSED)
 * Protects upstream dependencies from cascading failures and lets callers fail fast with 503.
 */
export class CircuitOpenError extends Error {
  constructor(name, retryAfterMs) {
    super(`Circuit breaker "${name}" is OPEN; failing fast.`);
    this.name = 'CircuitOpenError';
    this.retryAfterMs = retryAfterMs;
  }
}

export function createCircuitBreaker({
  name = 'upstream',
  failureThreshold = 3,
  resetTimeoutMs = 30_000,
  halfOpenSuccessThreshold = 1,
} = {}) {
  let state = 'CLOSED';
  let failureCount = 0;
  let halfOpenSuccesses = 0;
  let openedAt = 0;

  function snapshot() {
    const remainingMs =
      state === 'OPEN' ? Math.max(0, resetTimeoutMs - (Date.now() - openedAt)) : 0;
    return { name, state, failureCount, halfOpenSuccesses, retryAfterMs: remainingMs };
  }

  async function execute(fn) {
    if (state === 'OPEN') {
      const elapsed = Date.now() - openedAt;
      if (elapsed >= resetTimeoutMs) {
        state = 'HALF_OPEN';
        halfOpenSuccesses = 0;
      } else {
        throw new CircuitOpenError(name, resetTimeoutMs - elapsed);
      }
    }

    try {
      const result = await fn();
      if (state === 'HALF_OPEN') {
        halfOpenSuccesses += 1;
        if (halfOpenSuccesses >= halfOpenSuccessThreshold) {
          state = 'CLOSED';
          failureCount = 0;
          halfOpenSuccesses = 0;
        }
      } else {
        failureCount = 0;
      }
      return result;
    } catch (err) {
      failureCount += 1;
      if (state === 'HALF_OPEN' || failureCount >= failureThreshold) {
        state = 'OPEN';
        openedAt = Date.now();
        halfOpenSuccesses = 0;
      }
      throw err;
    }
  }

  function reset() {
    state = 'CLOSED';
    failureCount = 0;
    halfOpenSuccesses = 0;
    openedAt = 0;
  }

  return { execute, snapshot, reset };
}
