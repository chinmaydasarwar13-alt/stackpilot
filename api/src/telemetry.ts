import crypto from 'node:crypto';
import { config } from './config.js';

interface LatencyState {
  totalRequests: number;
  errorRequests: number;
  clientErrors: number;
  samples: number[];
  byStatus: Map<string, number>;
  startedAt: number;
}

const metrics: LatencyState = {
  totalRequests: 0,
  errorRequests: 0,
  clientErrors: 0,
  samples: [],
  byStatus: new Map(),
  startedAt: Date.now(),
};

export function recordMetric(statusCode: number, durationMs: number) {
  metrics.totalRequests += 1;
  if (statusCode >= 500) metrics.errorRequests += 1;
  else if (statusCode >= 400) metrics.clientErrors += 1;

  const bucket = `${Math.floor(statusCode / 100)}xx`;
  metrics.byStatus.set(bucket, (metrics.byStatus.get(bucket) ?? 0) + 1);

  metrics.samples.push(durationMs);
  if (metrics.samples.length > 1000) metrics.samples.shift();
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

export function getMetricsSnapshot() {
  const sorted = [...metrics.samples].sort((a, b) => a - b);
  return {
    uptimeSeconds: Math.floor((Date.now() - metrics.startedAt) / 1000),
    totalRequests: metrics.totalRequests,
    errorRequests5xx: metrics.errorRequests,
    clientErrors4xx: metrics.clientErrors,
    errorRatePercent:
      metrics.totalRequests === 0
        ? 0
        : Number(((metrics.errorRequests / metrics.totalRequests) * 100).toFixed(2)),
    latencyMs: {
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      p99: percentile(sorted, 99),
    },
    statusBuckets: Object.fromEntries(metrics.byStatus.entries()),
  };
}

export function renderPrometheusMetrics(): string {
  const snap = getMetricsSnapshot();
  const lines = [
    '# HELP stackpilot_uptime_seconds API process uptime in seconds.',
    '# TYPE stackpilot_uptime_seconds gauge',
    `stackpilot_uptime_seconds ${snap.uptimeSeconds}`,
    '# HELP stackpilot_http_requests_total Total HTTP requests processed.',
    '# TYPE stackpilot_http_requests_total counter',
    `stackpilot_http_requests_total ${snap.totalRequests}`,
    '# HELP stackpilot_http_errors_5xx_total Total 5xx server error responses.',
    '# TYPE stackpilot_http_errors_5xx_total counter',
    `stackpilot_http_errors_5xx_total ${snap.errorRequests5xx}`,
    '# HELP stackpilot_http_errors_4xx_total Total 4xx client error responses.',
    '# TYPE stackpilot_http_errors_4xx_total counter',
    `stackpilot_http_errors_4xx_total ${snap.clientErrors4xx}`,
    '# HELP stackpilot_http_request_duration_ms HTTP request latency percentiles in milliseconds.',
    '# TYPE stackpilot_http_request_duration_ms gauge',
    `stackpilot_http_request_duration_ms{quantile="0.5"} ${snap.latencyMs.p50}`,
    `stackpilot_http_request_duration_ms{quantile="0.95"} ${snap.latencyMs.p95}`,
    `stackpilot_http_request_duration_ms{quantile="0.99"} ${snap.latencyMs.p99}`,
  ];
  for (const [cls, count] of Object.entries(snap.statusBuckets)) {
    lines.push(`stackpilot_http_responses_by_class_total{class="${cls}"} ${count}`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Lightweight zero-dependency Sentry Envelope reporter.
 * No-op unless SENTRY_DSN is configured in environment variables.
 */
function parseSentryDsn(dsn: string): { endpoint: string; key: string } | null {
  try {
    const u = new URL(dsn);
    const projectId = u.pathname.replace(/^\/+/, '').split('/').filter(Boolean).pop();
    if (!u.username || !projectId) return null;
    const prefix = u.pathname.replace(new RegExp(`/?${projectId}/?$`), '');
    return {
      endpoint: `${u.protocol}//${u.host}${prefix}/api/${projectId}/envelope/`,
      key: u.username,
    };
  } catch {
    return null;
  }
}

export async function captureException(err: Error, context: Record<string, unknown> = {}): Promise<void> {
  if (!config.sentryDsn) return;
  const parsed = parseSentryDsn(config.sentryDsn);
  if (!parsed) return;

  const eventId = crypto.randomBytes(16).toString('hex');
  const sentAt = new Date().toISOString();
  const header = JSON.stringify({ event_id: eventId, sent_at: sentAt });
  const itemHeader = JSON.stringify({ type: 'event', content_type: 'application/json' });
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: 'node',
    level: 'error',
    environment: config.NODE_ENV,
    server_name: 'stackpilot-api',
    exception: {
      values: [
        {
          type: err.name || 'Error',
          value: err.message,
        },
      ],
    },
    extra: context,
  });

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    await fetch(parsed.endpoint, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.key}, sentry_client=stackpilot-lite/1.0`,
      },
      body: `${header}\n${itemHeader}\n${payload}\n`,
    });
    clearTimeout(timer);
  } catch {
    // Telemetry must never crash or block request handling
  }
}
