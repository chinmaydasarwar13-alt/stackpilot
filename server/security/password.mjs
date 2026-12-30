import crypto from 'node:crypto';

// OWASP-aligned Argon2id parameters (RFC 9106)
export const ARGON2_PARAMS = {
  memory: 65536,    // 64 MiB
  passes: 3,        // 3 iterations
  parallelism: 1,   // 1 lane
  tagLength: 32,    // 256-bit derived key
  saltLength: 16,   // 128-bit random salt
};

/**
 * Hashes a plaintext password using native Node.js Argon2id (zero native addons required).
 * Returns a standard PHC-format string:
 *   $argon2id$v=19$m=65536,t=3,p=1$<salt-b64>$<hash-b64>
 */
export function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  const salt = crypto.randomBytes(ARGON2_PARAMS.saltLength);
  const derived = crypto.argon2Sync('argon2id', {
    message: password,
    nonce: salt,
    parallelism: ARGON2_PARAMS.parallelism,
    tagLength: ARGON2_PARAMS.tagLength,
    memory: ARGON2_PARAMS.memory,
    passes: ARGON2_PARAMS.passes,
  });

  const saltB64 = salt.toString('base64url');
  const hashB64 = derived.toString('base64url');
  return `$argon2id$v=19$m=${ARGON2_PARAMS.memory},t=${ARGON2_PARAMS.passes},p=${ARGON2_PARAMS.parallelism}$${saltB64}$${hashB64}`;
}

/**
 * Verifies a plaintext password against a stored PHC Argon2id hash using constant-time comparison.
 */
export function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[1] !== 'argon2id') return false;

  const paramPairs = Object.fromEntries(parts[3].split(',').map((kv) => kv.split('=')));
  const memory = Number(paramPairs.m);
  const passes = Number(paramPairs.t);
  const parallelism = Number(paramPairs.p);
  if (!Number.isFinite(memory) || !Number.isFinite(passes) || !Number.isFinite(parallelism)) {
    return false;
  }

  const salt = Buffer.from(parts[4], 'base64url');
  const expected = Buffer.from(parts[5], 'base64url');
  const actual = crypto.argon2Sync('argon2id', {
    message: password,
    nonce: salt,
    parallelism,
    tagLength: expected.length,
    memory,
    passes,
  });

  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}
