import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { openDatabase } from '../db.mjs';
import { config } from '../config.mjs';

/**
 * Creates a consistent, verified hot SQLite backup using `VACUUM INTO` (WAL-safe),
 * writes a SHA-256 checksum manifest, and enforces retention (`keepLast`).
 */
export function runDatabaseBackup({ dbPath = config.dbPath, backupDir = path.join(path.dirname(dbPath), 'backups'), keepLast = 7 } = {}) {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destPath = path.join(backupDir, `stackpilot-${stamp}.sqlite`);
  const escapedDest = destPath.replace(/'/g, "''");

  const wrapper = openDatabase(dbPath);
  try {
    wrapper.db.exec(`VACUUM INTO '${escapedDest}'`);
  } finally {
    wrapper.close();
  }

  const data = fs.readFileSync(destPath);
  const sha256 = crypto.createHash('sha256').update(data).digest('hex');
  const manifest = {
    file: path.basename(destPath),
    bytes: data.length,
    sha256,
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(`${destPath}.sha256.json`, JSON.stringify(manifest, null, 2));

  // Retention pruning
  const files = fs
    .readdirSync(backupDir)
    .filter((f) => f.endsWith('.sqlite'))
    .sort()
    .reverse();
  for (const old of files.slice(keepLast)) {
    fs.unlinkSync(path.join(backupDir, old));
    const meta = path.join(backupDir, `${old}.sha256.json`);
    if (fs.existsSync(meta)) fs.unlinkSync(meta);
  }

  return { destPath, ...manifest };
}

export function verifyBackupChecksum(backupFilePath) {
  const metaPath = `${backupFilePath}.sha256.json`;
  if (!fs.existsSync(backupFilePath) || !fs.existsSync(metaPath)) return false;
  const manifest = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  const actual = crypto.createHash('sha256').update(fs.readFileSync(backupFilePath)).digest('hex');
  return actual === manifest.sha256;
}

const isDirectRun = process.argv[1] && new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href === import.meta.url;
if (isDirectRun) {
  const res = runDatabaseBackup();
  console.log(JSON.stringify({ event: 'backup:completed', ...res }));
}
