import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';

/**
 * Server-only configuration.
 * API keys and secrets are read exclusively from process.env on the server
 * and are NEVER prefixed with VITE_ or shipped in the frontend bundle.
 */
export const config = {
  port: Number(process.env.PORT || 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  allowedOrigin: process.env.ALLOWED_ORIGIN || 'http://localhost:5173',
  dbPath: process.env.DB_PATH || path.join(__dirname, 'data', 'stackpilot.sqlite'),
  // Force Secure cookies in production; opt-in via env in local HTTP dev
  cookieSecure: isProd || process.env.COOKIE_SECURE === 'true',
  sessionTtlSec: Number(process.env.SESSION_TTL_SEC || 60 * 60 * 24 * 7), // 7 days
  // Server-only API keys (never sent to client)
  upstreamApiKey: process.env.UPSTREAM_API_KEY || '',
  // Fail-closed helper to avoid leaking whether a key is set improperly
  hasUpstreamKey: () => Boolean(process.env.UPSTREAM_API_KEY && process.env.UPSTREAM_API_KEY.trim().length > 0),
  sessionPepper: process.env.SESSION_PEPPER || crypto.randomBytes(32).toString('hex'),
};
