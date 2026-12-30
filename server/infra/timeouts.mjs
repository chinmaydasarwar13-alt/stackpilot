export class RequestTimeoutError extends Error {
  constructor(label, timeoutMs) {
    super(`Operation "${label}" timed out after ${timeoutMs}ms.`);
    this.name = 'RequestTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

/**
 * Enforces an explicit deadline on async upstream/API operations.
 */
export function withTimeout(promise, timeoutMs, label = 'api-call') {
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new RequestTimeoutError(label, timeoutMs)), timeoutMs);
    timer.unref?.();
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}
