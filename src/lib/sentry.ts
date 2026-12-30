/**
 * Lightweight zero-dependency browser Sentry error reporter.
 * No-op unless VITE_SENTRY_DSN is set at build time.
 */
const SENTRY_DSN =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SENTRY_DSN) || '';

function parseDsn(dsn: string): { endpoint: string; key: string } | null {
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

export function captureBrowserError(err: unknown, context: Record<string, unknown> = {}) {
  if (!SENTRY_DSN) return;
  const parsed = parseDsn(SENTRY_DSN);
  if (!parsed) return;

  const message = err instanceof Error ? err.message : String(err);
  const type = err instanceof Error ? err.name : 'Error';
  const eventId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(16)}0000000000000000`.slice(0, 32);

  const header = JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() });
  const itemHeader = JSON.stringify({ type: 'event', content_type: 'application/json' });
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Math.floor(Date.now() / 1000),
    platform: 'javascript',
    level: 'error',
    environment: import.meta.env?.MODE || 'production',
    exception: { values: [{ type, value: message }] },
    request: { url: typeof window !== 'undefined' ? window.location.origin + window.location.pathname : '' },
    extra: context,
  });

  fetch(parsed.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.key}, sentry_client=stackpilot-web/1.0`,
    },
    body: `${header}\n${itemHeader}\n${payload}\n`,
    keepalive: true,
  }).catch(() => {});
}

export function initBrowserSentry() {
  if (!SENTRY_DSN || typeof window === 'undefined') return;
  window.addEventListener('error', (event) => {
    captureBrowserError(event.error ?? event.message, { source: 'window.onerror' });
  });
  window.addEventListener('unhandledrejection', (event) => {
    captureBrowserError(event.reason, { source: 'unhandledrejection' });
  });
}
