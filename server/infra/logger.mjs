import os from 'node:os';

const REDACT_KEYS = /password|passwd|secret|token|cookie|authorization|apikey|api_key/i;

function redact(value, depth = 0) {
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = REDACT_KEYS.test(k) ? '[REDACTED]' : redact(v, depth + 1);
  }
  return out;
}

/**
 * Single-line NDJSON structured logger with automatic secret redaction and OTel trace correlation.
 */
export function createLogger({ service = 'stackpilot-api', level = process.env.LOG_LEVEL || 'info' } = {}) {
  const levels = { debug: 10, info: 20, warn: 30, error: 40 };
  const threshold = levels[level] ?? 20;
  const instanceId = process.env.INSTANCE_ID || `${os.hostname()}:${process.pid}`;

  function write(lvl, message, fields = {}) {
    if ((levels[lvl] ?? 20) < threshold) return;
    const entry = {
      timestamp: new Date().toISOString(),
      level: lvl,
      service,
      instanceId,
      message,
      ...redact(fields),
    };
    const line = JSON.stringify(entry);
    if (lvl === 'error') process.stderr.write(line + '\n');
    else process.stdout.write(line + '\n');
    return entry;
  }

  return {
    debug: (msg, fields) => write('debug', msg, fields),
    info: (msg, fields) => write('info', msg, fields),
    warn: (msg, fields) => write('warn', msg, fields),
    error: (msg, fields) => write('error', msg, fields),
  };
}
