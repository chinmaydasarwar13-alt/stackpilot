import crypto from 'node:crypto';

/**
 * Lightweight W3C Trace Context (OpenTelemetry-compatible) tracer.
 * Parses/propagates `traceparent` headers and exports OTLP/HTTP JSON spans when
 * OTEL_EXPORTER_OTLP_ENDPOINT is configured.
 */
export function parseTraceparent(header) {
  if (!header || typeof header !== 'string') return null;
  const match = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i.exec(header.trim());
  if (!match) return null;
  return { traceId: match[1].toLowerCase(), parentSpanId: match[2].toLowerCase(), flags: match[3] };
}

export function formatTraceparent(traceId, spanId, flags = '01') {
  return `00-${traceId}-${spanId}-${flags}`;
}

export function createTracer({ serviceName = 'stackpilot-api', exporterUrl = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '' } = {}) {
  const recentSpans = [];

  function startSpan(name, { parentHeader = null, attributes = {} } = {}) {
    const parent = parseTraceparent(parentHeader);
    const traceId = parent?.traceId || crypto.randomBytes(16).toString('hex');
    const spanId = crypto.randomBytes(8).toString('hex');
    const parentSpanId = parent?.parentSpanId || undefined;
    const startNs = BigInt(Date.now()) * 1_000_000n;
    const startPerf = performance.now();
    let ended = false;
    let statusCode = 'OK';
    const spanAttrs = { ...attributes };

    return {
      traceId,
      spanId,
      parentSpanId,
      traceparent: formatTraceparent(traceId, spanId),
      setAttribute(k, v) {
        spanAttrs[k] = v;
      },
      recordException(err) {
        statusCode = 'ERROR';
        spanAttrs['exception.message'] = err instanceof Error ? err.message : String(err);
      },
      end(extraAttrs = {}) {
        if (ended) return null;
        ended = true;
        const durationMs = Math.max(0, performance.now() - startPerf);
        const endNs = startNs + BigInt(Math.round(durationMs * 1_000_000));
        const span = {
          traceId,
          spanId,
          parentSpanId,
          name,
          serviceName,
          startTimeUnixNano: startNs.toString(),
          endTimeUnixNano: endNs.toString(),
          durationMs: Number(durationMs.toFixed(2)),
          status: statusCode,
          attributes: { ...spanAttrs, ...extraAttrs },
        };
        recentSpans.push(span);
        if (recentSpans.length > 200) recentSpans.shift();

        if (exporterUrl) {
          fetch(`${exporterUrl.replace(/\/+$/, '')}/v1/traces`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              resourceSpans: [
                {
                  resource: { attributes: [{ key: 'service.name', value: { stringValue: serviceName } }] },
                  scopeSpans: [{ scope: { name: 'stackpilot-tracer' }, spans: [span] }],
                },
              ],
            }),
          }).catch(() => {});
        }
        return span;
      },
    };
  }

  return { startSpan, getRecentSpans: () => [...recentSpans] };
}
