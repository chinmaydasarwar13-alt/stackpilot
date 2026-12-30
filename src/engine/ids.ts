import { AwsRegion, SIMULATED_ACCOUNT_ID } from '../types/cloud';

function randomHex(length: number): string {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function genId(prefix: string, hexLength = 17): string {
  return `${prefix}-${randomHex(hexLength)}`;
}

export function genShortId(prefix: string): string {
  return `${prefix}-${randomHex(8)}`;
}

export function genUuid(): string {
  return `${randomHex(8)}-${randomHex(4)}-4${randomHex(3)}-a${randomHex(3)}-${randomHex(12)}`;
}

export function genArn(service: string, region: AwsRegion | '', resource: string): string {
  return `arn:aws:${service}:${region}:${SIMULATED_ACCOUNT_ID}:${resource}`;
}

export function genPrivateIp(subnetCidr: string, existingIps: string[] = []): string {
  const base = subnetCidr.split('/')[0].split('.').map(Number);
  if (base.length !== 4 || base.some(Number.isNaN)) {
    return `10.0.1.${10 + Math.floor(Math.random() * 200)}`;
  }
  const used = new Set(existingIps);
  for (let i = 10; i < 250; i++) {
    const candidate = `${base[0]}.${base[1]}.${base[2]}.${i}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base[0]}.${base[1]}.${base[2]}.${Math.floor(Math.random() * 200) + 10}`;
}

export function genPublicIp(): string {
  return `${54}.${Math.floor(Math.random() * 200) + 10}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
}

export function genEtag(): string {
  return `"${randomHex(32)}"`;
}

export function genFingerprint(): string {
  const parts: string[] = [];
  for (let i = 0; i < 20; i++) parts.push(randomHex(2));
  return parts.join(':');
}

export function genAccessKeyId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let out = 'AKIA';
  for (let i = 0; i < 16; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}
