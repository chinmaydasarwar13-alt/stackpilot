import type { Request, Response, NextFunction } from 'express';
import { config } from '../config.js';
import { recordAudit } from '../audit.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractOrigin(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).origin.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/**
 * Origin/Referer/Fetch-Metadata CSRF protection for cookie-authenticated API endpoints.
 * - Rejects cross-origin state-changing requests whose Origin or Referer is not in ALLOWED_ORIGIN.
 * - Rejects requests marked `Sec-Fetch-Site: cross-site` unless the Origin is explicitly trusted.
 * - Allows non-browser CLI/integration requests without Origin/Referer when not flagged cross-site.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (!STATE_CHANGING_METHODS.has(req.method)) return next();

  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');
  const fetchSite = (req.get('sec-fetch-site') || '').toLowerCase();

  if (originHeader) {
    const normalized = originHeader.trim().replace(/\/+$/, '');
    if (!config.allowedOrigins.includes(normalized)) {
      void recordAudit({
        action: 'security:csrf_blocked',
        status: 'FORBIDDEN',
        ip: req.ip,
        detail: `Untrusted Origin: ${normalized}`,
      });
      res.status(403).json({ error: 'CSRF check failed: untrusted request origin.' });
      return;
    }
    return next();
  }

  if (refererHeader) {
    const refOrigin = extractOrigin(refererHeader);
    if (!refOrigin || !config.allowedOrigins.includes(refOrigin)) {
      void recordAudit({
        action: 'security:csrf_blocked',
        status: 'FORBIDDEN',
        ip: req.ip,
        detail: `Untrusted Referer origin`,
      });
      res.status(403).json({ error: 'CSRF check failed: untrusted referer.' });
      return;
    }
    return next();
  }

  if (fetchSite === 'cross-site') {
    res.status(403).json({ error: 'CSRF check failed: cross-site browser request blocked.' });
    return;
  }

  next();
}
