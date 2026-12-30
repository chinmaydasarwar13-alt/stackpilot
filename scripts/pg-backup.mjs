// Free PostgreSQL backup + SHA-256 checksum + isolated restore verification.
// Usage (local Docker): node scripts/pg-backup.mjs
// Usage (remote Neon):  DATABASE_URL="postgres://..." node scripts/pg-backup.mjs --remote
//
// SAFETY: NEVER modifies or drops the live `stackpilot` database.
// Restore verification runs inside a temporary database `stackpilot_restore_verify` which is dropped afterward.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const CONTAINER = process.env.PG_CONTAINER || 'api-postgres-1';
const PG_USER = process.env.PG_USER || 'stackpilot';
const PG_DB = process.env.PG_DB || 'stackpilot';
const VERIFY_DB = 'stackpilot_restore_verify';
const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || 'backups');
const KEEP_LAST = Math.max(1, Number(process.env.BACKUP_KEEP_LAST || 7));
const isRemote = process.argv.includes('--remote');

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function pruneOldBackups() {
  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .reverse();
  for (const old of files.slice(KEEP_LAST)) {
    fs.rmSync(path.join(BACKUP_DIR, old), { force: true });
    fs.rmSync(path.join(BACKUP_DIR, `${old}.sha256`), { force: true });
  }
}

function runDockerBackupAndVerify() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dumpPath = path.join(BACKUP_DIR, `stackpilot-${stamp}.sql`);
  const shaPath = `${dumpPath}.sha256`;

  // 1. Dump database (plain SQL, clean portable format)
  const dumpSql = execFileSync(
    'docker',
    ['exec', CONTAINER, 'pg_dump', '-U', PG_USER, '-d', PG_DB, '--no-owner', '--no-acl'],
    { maxBuffer: 50 * 1024 * 1024 }
  );
  fs.writeFileSync(dumpPath, dumpSql);
  const checksum = sha256File(dumpPath);
  fs.writeFileSync(shaPath, `${checksum}  ${path.basename(dumpPath)}\n`);

  // 2. Verify checksum
  const recomputed = sha256File(dumpPath);
  if (recomputed !== checksum) {
    throw new Error('Backup checksum mismatch!');
  }

  // 3. Isolated restore verification in temporary database
  const countQuery =
    "SELECT table_name || '=' || (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name;";

  const sourceCounts = execFileSync(
    'docker',
    ['exec', CONTAINER, 'psql', '-U', PG_USER, '-d', PG_DB, '-Atc', countQuery],
    { encoding: 'utf8' }
  )
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);

  try {
    execFileSync('docker', ['exec', CONTAINER, 'psql', '-U', PG_USER, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', `DROP DATABASE IF EXISTS ${VERIFY_DB};`], { stdio: 'pipe' });
    execFileSync('docker', ['exec', CONTAINER, 'psql', '-U', PG_USER, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', `CREATE DATABASE ${VERIFY_DB};`], { stdio: 'pipe' });
    execFileSync('docker', ['exec', '-i', CONTAINER, 'psql', '-U', PG_USER, '-d', VERIFY_DB, '-v', 'ON_ERROR_STOP=1'], {
      input: dumpSql,
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 50 * 1024 * 1024,
    });
    const restoredCounts = execFileSync(
      'docker',
      ['exec', CONTAINER, 'psql', '-U', PG_USER, '-d', VERIFY_DB, '-Atc', countQuery],
      { encoding: 'utf8' }
    )
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);

    const match = JSON.stringify(sourceCounts) === JSON.stringify(restoredCounts);
    if (!match) {
      throw new Error(`Restore table count mismatch!\nSource:   ${sourceCounts.join(', ')}\nRestored: ${restoredCounts.join(', ')}`);
    }

    console.log(
      JSON.stringify({
        ok: true,
        backupFile: dumpPath,
        bytes: dumpSql.length,
        sha256: checksum,
        verifiedRestore: true,
        tablesVerified: restoredCounts.length,
        counts: restoredCounts,
      }, null, 2)
    );
  } finally {
    execFileSync('docker', ['exec', CONTAINER, 'psql', '-U', PG_USER, '-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${VERIFY_DB};`], { stdio: 'pipe' });
  }

  pruneOldBackups();
}

function runRemoteBackup() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL is required with --remote');
    process.exit(1);
  }
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dumpPath = path.join(BACKUP_DIR, `stackpilot-remote-${stamp}.sql`);
  const dumpSql = execFileSync('pg_dump', [dbUrl, '--no-owner', '--no-acl'], {
    maxBuffer: 50 * 1024 * 1024,
  });
  fs.writeFileSync(dumpPath, dumpSql);
  const checksum = sha256File(dumpPath);
  fs.writeFileSync(`${dumpPath}.sha256`, `${checksum}  ${path.basename(dumpPath)}\n`);
  pruneOldBackups();
  console.log(JSON.stringify({ ok: true, backupFile: dumpPath, bytes: dumpSql.length, sha256: checksum }, null, 2));
}

if (isRemote) runRemoteBackup();
else runDockerBackupAndVerify();
