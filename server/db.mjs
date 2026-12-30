import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { ROLES, isValidRole } from './security/rbac.mjs';
import { hashSessionToken } from './security/cookies.mjs';

/**
 * Parameterized SQLite data layer using Node's built-in `node:sqlite`.
 * Every query strictly uses prepared statements with `?` placeholders — zero string interpolation.
 */
export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode = WAL;`);
  db.exec(`PRAGMA foreign_keys = ON;`);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'learner',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS environments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      region TEXT NOT NULL,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      action TEXT NOT NULL,
      status TEXT NOT NULL,
      ip TEXT,
      detail TEXT,
      created_at TEXT NOT NULL
    );
  `);

  // Prepared statements (strictly parameterized — immune to SQL injection)
  const stmts = {
    insertUser: db.prepare(
      `INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ),
    findUserByEmail: db.prepare(
      `SELECT id, email, name, password_hash, role, created_at FROM users WHERE email = ?`
    ),
    findUserById: db.prepare(
      `SELECT id, email, name, role, created_at FROM users WHERE id = ?`
    ),
    insertSession: db.prepare(
      `INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`
    ),
    findSessionUser: db.prepare(`
      SELECT u.id, u.email, u.name, u.role, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `),
    deleteSession: db.prepare(`DELETE FROM sessions WHERE token_hash = ?`),
    insertEnv: db.prepare(
      `INSERT INTO environments (id, user_id, name, region, state_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)`
    ),
    listEnvsByUser: db.prepare(
      `SELECT id, name, region, updated_at FROM environments WHERE user_id = ? ORDER BY updated_at DESC LIMIT ? OFFSET ?`
    ),
    insertAudit: db.prepare(
      `INSERT INTO audit_events (id, user_id, action, status, ip, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ),
    listAudit: db.prepare(
      `SELECT id, user_id, action, status, ip, detail, created_at FROM audit_events ORDER BY created_at DESC LIMIT ?`
    ),
  };

  return {
    db,
    createUser({ email, name, passwordHash, role = ROLES.LEARNER }) {
      const safeRole = isValidRole(role) ? role : ROLES.LEARNER;
      const id = `usr_${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      stmts.insertUser.run(id, email.trim().toLowerCase(), name.trim(), passwordHash, safeRole, now);
      return { id, email: email.trim().toLowerCase(), name: name.trim(), role: safeRole, createdAt: now };
    },
    getUserByEmail(email) {
      if (typeof email !== 'string') return null;
      return stmts.findUserByEmail.get(email.trim().toLowerCase()) ?? null;
    },
    getUserById(id) {
      return stmts.findUserById.get(String(id)) ?? null;
    },
    createSession(userId, rawToken, ttlSec) {
      const now = new Date();
      const exp = new Date(now.getTime() + ttlSec * 1000);
      stmts.insertSession.run(hashSessionToken(rawToken), userId, exp.toISOString(), now.toISOString());
      return exp.toISOString();
    },
    getSessionUser(rawToken) {
      if (!rawToken || typeof rawToken !== 'string') return null;
      const row = stmts.findSessionUser.get(hashSessionToken(rawToken));
      if (!row) return null;
      if (new Date(row.expires_at).getTime() <= Date.now()) {
        stmts.deleteSession.run(hashSessionToken(rawToken));
        return null;
      }
      return { id: row.id, email: row.email, name: row.name, role: row.role };
    },
    deleteSession(rawToken) {
      if (!rawToken) return;
      stmts.deleteSession.run(hashSessionToken(rawToken));
    },
    createEnvironment(userId, { name, region, state }) {
      const id = `env_${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      stmts.insertEnv.run(id, userId, String(name).slice(0, 100), String(region).slice(0, 32), JSON.stringify(state ?? {}), now);
      return { id, name, region, updatedAt: now };
    },
    listEnvironments(userId, limit = 20, offset = 0) {
      const safeLimit = Math.min(Math.max(1, Number(limit) || 20), 100);
      const safeOffset = Math.max(0, Number(offset) || 0);
      return stmts.listEnvsByUser.all(userId, safeLimit, safeOffset);
    },
    logAudit({ userId = null, action, status, ip = null, detail = '' }) {
      stmts.insertAudit.run(
        `aud_${crypto.randomUUID()}`,
        userId,
        String(action),
        String(status),
        ip ? String(ip) : null,
        String(detail).slice(0, 500),
        new Date().toISOString()
      );
    },
    listAudit(limit = 50) {
      const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 200);
      return stmts.listAudit.all(safeLimit);
    },
    close() {
      db.close();
    },
  };
}
