import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  ALLOWED_ORIGIN: z.string().default('http://localhost:5173'),
  COOKIE_SECURE: z.string().optional(),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  UPSTREAM_API_KEY: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
  METRICS_TOKEN: z.string().optional(),
  SESSION_TTL_SEC: z.coerce.number().int().positive().default(60 * 60 * 24 * 7),
});

const parsed = EnvSchema.parse(process.env);

const allowedOrigins = parsed.ALLOWED_ORIGIN.split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

if (parsed.NODE_ENV === 'production' && allowedOrigins.includes('*')) {
  throw new Error('ALLOWED_ORIGIN must not contain wildcard "*" when NODE_ENV=production.');
}

// Browsers reject SameSite=None cookies unless Secure=true
const cookieSecure =
  parsed.NODE_ENV === 'production' ||
  parsed.COOKIE_SECURE === 'true' ||
  parsed.COOKIE_SAMESITE === 'none';

export const config = {
  ...parsed,
  allowedOrigins,
  isProd: parsed.NODE_ENV === 'production',
  cookieSecure,
  cookieSameSite: parsed.COOKIE_SAMESITE,
  hasUpstreamKey: Boolean(parsed.UPSTREAM_API_KEY && parsed.UPSTREAM_API_KEY.trim().length > 0),
  sentryDsn: parsed.SENTRY_DSN?.trim() || '',
  metricsToken: parsed.METRICS_TOKEN?.trim() || '',
};
