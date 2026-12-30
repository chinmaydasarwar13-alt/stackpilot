# StackPilot API — Express + PostgreSQL (Prisma) + Redis

Production-grade backend API for **StackPilot** (Cloud Infrastructure Simulation Platform).

## Features Implemented
- **Authentication & Sessions**: Native Node Argon2id (`m=65536, t=3, p=1`), SHA-256 hashed opaque session tokens stored in PostgreSQL, session rotation on login, opportunistic expired-session cleanup, and hardened `HttpOnly` / `SameSite=Lax` / `Secure` (`__Host-` prefix in prod) cookies.
- **RBAC**: Fail-closed role/permission matrix (`VIEWER`, `LEARNER`, `INSTRUCTOR`, `ADMIN`) enforced server-side.
- **Redis Caching & Distributed Rate Limiting**: Cache-aside helper (`getOrSetCache`), non-blocking `SCAN` prefix invalidation on every write, `redisCache` middleware (`X-Cache: HIT/MISS`), and Redis 7 `PEXPIRE ... NX` rate limiting.
- **Server-Side Pagination**: Both cursor (`?cursor=<id>&limit=20`) and offset (`?page=1&limit=20`) pagination backed by composite PostgreSQL indexes.
- **Zero N+1 SQL Queries**: Prisma eager `select`/`include`, `_count` aggregates, and `$transaction` batching.
- **Idempotency**: `Idempotency-Key` header persisted in PostgreSQL (`201` replay with `X-Idempotency-Replayed: true`, `409 Conflict` on mismatched payload).
- **Security & Observability**: Helmet, multi-origin CORS, Zod validation, clean JSON error handling (`400`, `401`, `403`, `404`, `409`, `413`, `429`, `500`), explicit HTTP timeouts, p95 latency tracking, and persistent `audit_events` logging.

## Prerequisites
- Node.js 24+ (uses native `crypto.argon2Sync`)
- Docker Desktop (for PostgreSQL 16 and Redis 7)

## Setup & Local Startup

```powershell
cd C:\Users\DELL\.gemini\antigravity\scratch\cloudlab\api
Copy-Item .env.example .env    # Edit secrets locally; NEVER commit .env
docker compose up -d           # Starts PostgreSQL 16 (5432) + Redis 7 (6379)
npm install
npm run prisma:generate
npm run prisma:deploy          # Applies existing migrations safely (non-destructive)
npm run prisma:seed            # Optional: creates demo admin + starter environment
npm run dev                    # Development server with hot reload on http://localhost:4000
```

## Production Build & Run

```powershell
npm run typecheck
npm run build
npm start
```

## API Endpoints

| Method | Path | Auth / RBAC | Notes |
|---|---|---|---|
| `GET` | `/` | Public | API discovery JSON |
| `GET` | `/api/health` | Public | Probes PostgreSQL + Redis + p95 latency |
| `POST` | `/api/auth/register` | Public (rate-limited) | Creates `LEARNER`, Argon2id hash, sets session cookie |
| `POST` | `/api/auth/login` | Public (rate-limited) | Rotates session cookie, logs audit event |
| `POST` | `/api/auth/logout` | Optional session | Deletes session row & clears cookie |
| `GET` | `/api/auth/me` | Authenticated | Returns active user |
| `GET` | `/api/environments` | `environments:read` | Redis cached (`X-Cache`), cursor & offset pagination |
| `POST` | `/api/environments` | `environments:write` | Supports `Idempotency-Key` + nested `resources` |
| `GET` | `/api/environments/:id` | `environments:read` | Owner-scoped detail with resources |
| `PATCH` | `/api/environments/:id` | `environments:write` | Owner-scoped update + busts Redis cache |
| `DELETE` | `/api/environments/:id` | `environments:write` | Owner-scoped delete (cascades resources) |
| `GET` | `/api/environments/:id/resources` | `environments:read` | Optional `?service=ec2` filter |
| `POST` | `/api/environments/:id/resources` | `environments:write` | Adds resource + busts Redis cache |
| `PATCH` | `/api/environments/:id/resources/:resourceId` | `environments:write` | Updates resource name/status |
| `DELETE` | `/api/environments/:id/resources/:resourceId` | `environments:write` | Deletes resource + busts Redis cache |
| `GET` | `/api/labs/progress` | Authenticated | User's completed labs |
| `POST` | `/api/labs/progress` | Authenticated | Upserts `(userId, labId)` score |
| `GET` | `/api/admin/audit` | `audit:read` | Paginated audit trail (Redis cached, user joined) |
| `GET` | `/api/admin/users` | `users:manage` | Paginated users (never exposes `passwordHash`) |
| `PATCH` | `/api/admin/users/:id/role` | `users:manage` | Updates role (blocks admin self-demotion) |

## Testing

Requires `api-postgres-1` and `api-redis-1` running. Tests create isolated `qa-*@stackpilot.test` users and delete ONLY their own synthetic records in teardown.

```powershell
npm run typecheck
npm run build
npm test
```

## Troubleshooting
- **Port 4000 already in use**: Check with `netstat -ano | findstr :4000` and stop the old PID before restarting.
- **Prisma `DATABASE_URL` not found**: Ensure `api/.env` exists and defines `DATABASE_URL`.
- **Docker containers unhealthy**: Run `docker compose ps` and `docker compose logs postgres redis`.
- **Redis unreachable**: API stays online in degraded mode (cache/rate-limit fail open) and `/api/health` reports `"redis":"down"`.
