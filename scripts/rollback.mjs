import fs from 'node:fs';
import path from 'node:path';
import { config } from '../server/config.mjs';
import { verifyBackupChecksum } from '../server/infra/backup.mjs';

/**
 * Restores the latest SHA-256 verified SQLite backup when a deployment health check fails.
 */
export function rollbackToLatestBackup({
  dbPath = config.dbPath,
  backupDir = path.join(path.dirname(dbPath), 'backups'),
} = {}) {
  if (!fs.existsSync(backupDir)) {
    throw new Error(`No backup directory found at ${backupDir}`);
  }
  const candidates = fs
    .readdirSync(backupDir)
    .filter((f) => f.endsWith('.sqlite'))
    .sort()
    .reverse();

  for (const file of candidates) {
    const full = path.join(backupDir, file);
    if (verifyBackupChecksum(full)) {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      fs.copyFileSync(full, dbPath);
      return { restoredFrom: full, verified: true };
    }
  }
  throw new Error('No checksum-verified backup found to roll back to.');
}

const isDirectRun = process.argv[1] && new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href === import.meta.url;
if (isDirectRun) {
  const res = rollbackToLatestBackup();
  console.log(JSON.stringify({ event: 'rollback:completed', ...res }));
}
