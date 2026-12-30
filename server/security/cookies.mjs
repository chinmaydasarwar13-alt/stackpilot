import crypto from 'node:crypto';

/**
 * Generates a high-entropy opaque session token.
 * The raw token is sent only in an HttpOnly cookie; only its SHA-256 hash is stored in SQLite.
 */
export function generateSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

/**
 * Returns the cookie name. Uses the strict `__Host-` prefix when Secure cookies are active
 * (requires Secure, Path=/, and no Domain attribute — prevents subdomain cookie tossing).
 */
export function getSessionCookieName(secure = true) {
  return secure ? '__Host-stackpilot_session' : 'stackpilot_session';
}

/**
 * Builds a hardened Set-Cookie header string.
 */
export function buildSessionCookie(token, { secure = true, maxAgeSec = 604800, sameSite = 'Lax' } = {}) {
  const name = getSessionCookieName(secure);
  const attrs = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    `Max-Age=${Math.max(0, Math.floor(maxAgeSec))}`,
  ];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}

export function buildClearSessionCookie({ secure = true, sameSite = 'Lax' } = {}) {
  const name = getSessionCookieName(secure);
  const attrs = [
    `${name}=`,
    'Path=/',
    'HttpOnly',
    `SameSite=${sameSite}`,
    'Max-Age=0',
  ];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}

export function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      map[key] = decodeURIComponent(val);
    } catch {
      map[key] = val;
    }
  }
  return map;
}
