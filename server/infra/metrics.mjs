/**
 * Sliding-window API latency & error-rate collector (computes real p50 / p95 / p99).
 * Exposes both JSON and Prometheus text exposition formats.
 */
function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

export function createLatencyMetrics({ maxSamples = 1000 } = {}) {
  const allSamples = [];
  const byRoute = new Map();
  let totalRequests = 0;
  let errorRequests = 0;

  function record(route, durationMs, statusCode) {
    totalRequests++;
    if (statusCode >= 500) errorRequests++;

    allSamples.push(durationMs);
    if (allSamples.length > maxSamples) allSamples.shift();

    const list = byRoute.get(route) ?? [];
    list.push(durationMs);
    if (list.length > 250) list.shift();
    byRoute.set(route, list);
  }

  function summarize(samples) {
    if (samples.length === 0) {
      return { count: 0, avgMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };
    }
    const sorted = [...samples].sort((a, b) => a - b);
    const sum = sorted.reduce((a, b) => a + b, 0);
    return {
      count: sorted.length,
      avgMs: Number((sum / sorted.length).toFixed(2)),
      p50Ms: percentile(sorted, 50),
      p95Ms: percentile(sorted, 95),
      p99Ms: percentile(sorted, 99),
      maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
    };
  }

  function snapshot() {
    const routes = {};
    for (const [r, samples] of byRoute.entries()) {
      routes[r] = summarize(samples);
    }
    return {
      totalRequests,
      errorRequests,
      errorRate: totalRequests === 0 ? 0 : Number((errorRequests / totalRequests).toFixed(4)),
      global: summarize(allSamples),
      routes,
    };
  }

  function toPrometheus() {
    const s = snapshot();
    return [
      '# HELP stackpilot_http_requests_total Total HTTP requests handled',
      '# TYPE stackpilot_http_requests_total counter',
      `stackpilot_http_requests_total ${s.totalRequests}`,
      '# HELP stackpilot_http_errors_total Total 5xx HTTP responses',
      '# TYPE stackpilot_http_errors_total counter',
      `stackpilot_http_errors_total ${s.errorRequests}`,
      '# HELP stackpilot_http_request_duration_ms HTTP latency percentiles (ms)',
      '# TYPE stackpilot_http_request_duration_ms gauge',
      `stackpilot_http_request_duration_ms{quantile="0.5"} ${s.global.p50Ms}`,
      `stackpilot_http_request_duration_ms{quantile="0.95"} ${s.global.p95Ms}`,
      `stackpilot_http_request_duration_ms{quantile="0.99"} ${s.global.p99Ms}`,
    ].join('\n') + '\n';
  }

  return { record, snapshot, toPrometheus };
}
