import crypto from 'node:crypto';

/**
 * Shared SQLite-backed Idempotency Key store (parameterized queries).
 * Ensures retried mutating POST requests return the original response instead of creating duplicates.
 * Reusing the same key with a different request payload is rejected with HTTP 409 Conflict.
 */
export function createIdempotencyStore(db, { ttlSec = 60 * 60 * 24 } = {}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS idempotency_keys (
      idem_key TEXT NOT NULL,
      user_id TEXT NOT NULL,
      route TEXT NOT NULL,
      request_hash TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      response_json TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (idem_key, user_id, route)
    );
  `);

  const findStmt = db.prepare(
    `SELECT request_hash, status_code, response_json, expires_at FROM idempotency_keys WHERE idem_key = ? AND user_id = ? AND route = ?`
  );
  const saveStmt = db.prepare(
    `INSERT OR REPLACE INTO idempotency_keys (idem_key, user_id, route, request_hash, status_code, response_json, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const deleteStmt = db.prepare(
    `DELETE FROM idempotency_keys WHERE idem_key = ? AND user_id = ? AND route = ?`
  );

  function hashPayload(payload) {
    return crypto
      .createHash('sha256')
      .update(JSON.stringify(payload ?? {}))
      .digest('hex');
  }

  function lookup(key, userId, route, payload) {
    if (!key || typeof key !== 'string') return { hit: false };
    const cleanKey = key.trim().slice(0, 128);
    if (!cleanKey) return { hit: false };

    const row = findStmt.get(cleanKey, String(userId), String(route));
    if (!row) return { hit: false };

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      deleteStmt.run(cleanKey, String(userId), String(route));
      return { hit: false };
    }

    const reqHash = hashPayload(payload);
    if (row.request_hash !== reqHash) {
      return { hit: true, conflict: true };
    }
    return {
      hit: true,
      conflict: false,
      statusCode: row.status_code,
      body: JSON.parse(row.response_json),
    };
  }

  function save(key, userId, route, payload, statusCode, body) {
    if (!key || typeof key !== 'string') return;
    const cleanKey = key.trim().slice(0, 128);
    if (!cleanKey) return;
    const now = new Date();
    const exp = new Date(now.getTime() + ttlSec * 1000);
    saveStmt.run(
      cleanKey,
      String(userId),
      String(route),
      hashPayload(payload),
      Number(statusCode),
      JSON.stringify(body),
      exp.toISOString(),
      now.toISOString()
    );
  }

  return { lookup, save, hashPayload };
}
