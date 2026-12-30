# StackPilot — Zero-Cost Production Deployment Guide (₹0/month)

All services below use **always-free plans** with no required billing upgrades or credit card charges.

## 1. Free-Tier Architecture & Verified Quotas

| Layer | Provider (Plan) | Verified Free Quota | Notes |
|---|---|---|---|
| **Frontend** | Cloudflare Pages (Free) | Unlimited static bandwidth, 500 builds/mo, 25 MiB max file | SPA fallback via `public/_redirects`, security headers via `public/_headers` |
| **Backend API** | Render Web Service (Free) | 512 MB RAM, spins down after 15 min idle (cold start on wake) | Docker runtime pinned to `node:24-slim` (native `crypto.argon2Sync >= 24.7.0`), blueprint in `render.yaml` |
| **PostgreSQL** | Neon (Free) | 1 GB storage, 100 CU-hours/mo, 5 GB egress, auto-scale to zero | Run `prisma migrate deploy` using unpooled URL; use pooled URL for runtime |
| **Redis** | Upstash Redis (Free) | 1 DB, 250 MB, 500,000 commands/mo, 10 GB/mo bandwidth | TLS (`rediss://`) enabled in `api/src/redis.ts`; `/api/health` & `/api/metrics` exempt from rate-limiter commands |
| **CI/CD** | GitHub Actions (Free) | Included allowance for public repos / 2,000 min/mo private | `.github/workflows/ci-deploy.yml` (typecheck, Vitest, live PG/Redis tests, Trivy, Checkov, deploy) |
| **Errors** | Sentry (Developer) | 5,000 errors/mo, 1 seat, 30-day lookback, hard-capped (no overage) | Zero-dep envelope sender in `api/src/telemetry.ts` & `src/lib/sentry.ts` |
| **Metrics/Logs** | Grafana Cloud (Free) | 10k series, 50 GB logs, 50 GB traces, 500 k6 VU-hrs, 14-day retention | Prometheus scrape `/api/metrics?format=prometheus`, dashboard in `monitoring/grafana-dashboard.json` |

## 2. Environment Variables (Set in Provider Dashboards — NEVER Commit)

### Render (`stackpilot-api`)
- `NODE_ENV=production`
- `PORT=10000`
- `COOKIE_SECURE=true`
- `COOKIE_SAMESITE=none` (required for cross-origin `*.pages.dev` ↔ `*.onrender.com` `HttpOnly` cookies, protected by strict Origin/Referer CSRF middleware)
- `ALLOWED_ORIGIN=https://<your-project>.pages.dev`
- `DATABASE_URL=<neon-postgresql-connection-string>`
- `REDIS_URL=<upstash-rediss-connection-string>`
- `SENTRY_DSN=<optional-sentry-dsn>`
- `METRICS_TOKEN=<optional-random-bearer-token>`

### Cloudflare Pages (`stackpilot`)
- Build command: `npm run build`
- Build output directory: `dist`
- `VITE_API_BASE_URL=https://<your-service>.onrender.com`
- `VITE_SENTRY_DSN=<optional-sentry-browser-dsn>`

### GitHub Repository Secrets & Variables (for Automated Deploy)
- Secrets: `DATABASE_URL`, `RENDER_DEPLOY_HOOK`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
- Variables: `CLOUDFLARE_PAGES_PROJECT=stackpilot`, `PROD_API_HEALTH_URL=https://<your-service>.onrender.com/api/health`

## 3. Backup, Restore Verification & Rollback

### Local Docker Backup + Isolated Restore Verification
```bash
node scripts/pg-backup.mjs
```
Creates a timestamped `.sql` dump + `.sha256` checksum in `backups/` (gitignored), restores it into an isolated temporary DB (`stackpilot_restore_verify`), verifies every table's row count matches the live DB identically, and drops only the temporary verification DB.

### Remote Neon Backup
```bash
DATABASE_URL="<neon-direct-url>" node scripts/pg-backup.mjs --remote
```

### Rollback Procedure
- **Frontend (Cloudflare Pages):** Roll back to any prior deployment directly from Cloudflare Pages → Deployments → Rollback (instant, zero downtime).
- **Backend (Render Free):** Deployments → select last healthy commit SHA → Rollback (or revert on `main` and push; CI re-verifies before deploying).
- **Database:** Restore latest SHA-256 verified dump into a **new Neon branch** first, verify row counts & `/api/health`, then swap `DATABASE_URL`. Never run destructive resets against production data.

## 4. Security Controls Active
- Argon2id password hashing (`m=65536, t=3, p=1`, native `node:crypto` on Node 24+).
- `__Host-` `HttpOnly` session cookies, SHA-256 token hashing in PostgreSQL, session rotation on login.
- Origin/Referer/Sec-Fetch-Site CSRF defense middleware (`api/src/middleware/csrf.ts`).
- Strict CORS allowlist (wildcard `*` rejected when `NODE_ENV=production`).
- RBAC (`VIEWER`, `LEARNER`, `INSTRUCTOR`, `ADMIN`) + owner-scoped resource queries.
- Distributed Redis-backed rate limiting (`PEXPIRE ... NX`), idempotency keys, Helmet, `64kb` JSON limit, structured logs with `X-Request-Id`.
- Automated weekly Dependabot + CI `npm audit`, Trivy, and Checkov scans.
