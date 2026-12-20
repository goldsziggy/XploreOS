import crypto from 'node:crypto';

export const DEFAULT_PARENT_PIN = '1234';
export const SESSION_COOKIE = 'xploreos_parent';

export function validateNewParentPin(
  pin: unknown
): { ok: true; pin: string } | { ok: false; error: string } {
  if (typeof pin !== 'string') {
    return { ok: false, error: 'PIN must be a 4 to 8 digit string' };
  }
  const clean = pin.trim();
  if (!/^\d{4,8}$/.test(clean)) {
    return { ok: false, error: 'PIN must be 4 to 8 numeric digits' };
  }
  if (clean === DEFAULT_PARENT_PIN) {
    return { ok: false, error: 'Choose a Parent PIN other than 1234' };
  }
  return { ok: true, pin: clean };
}

export function createSessionToken(secret: string, ttlMs: number, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ exp: now + ttlMs, v: 1 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string, secret: string, now = Date.now()): boolean {
  if (!token || !secret) return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: unknown };
    return typeof body.exp === 'number' && body.exp > now;
  } catch {
    return false;
  }
}

export function readBearerToken(authorization: string | undefined): string | null {
  if (!authorization) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  return match?.[1]?.trim() || null;
}

export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [rawKey, ...rest] = part.trim().split('=');
    if (rawKey === name) return decodeURIComponent(rest.join('=') || '');
  }
  return null;
}

export interface CorsDecision {
  allow: boolean;
  reason: 'no-origin' | 'same-host' | 'allow-list' | 'blocked';
}

/**
 * Browser calls are allowed only when the Origin host matches this request's Host
 * (the dashboard is served by this process) or the origin is on the explicit list.
 * A missing Origin is a non-browser client on the LAN and still needs a session token.
 */
export function evaluateAdminCors(input: {
  origin: string | undefined;
  hostHeader: string | undefined;
  allowedOrigins: string[];
}): CorsDecision {
  const origin = input.origin?.trim();
  if (!origin) return { allow: true, reason: 'no-origin' };
  if (input.allowedOrigins.includes(origin)) return { allow: true, reason: 'allow-list' };
  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return { allow: false, reason: 'blocked' };
  }
  const host = (input.hostHeader ?? '').trim().toLowerCase();
  if (host && originHost === host) return { allow: true, reason: 'same-host' };
  return { allow: false, reason: 'blocked' };
}

const DEFAULT_KID_ORIGINS = [
  'http://127.0.0.1:4000',
  'http://localhost:4000',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'tauri://localhost',
  'https://tauri.localhost',
  'http://tauri.localhost',
];

export function evaluateKidCors(origin: string | undefined, extraOrigins: string[] = []): boolean {
  if (!origin || origin === 'null') return true;
  const allowed = new Set([...DEFAULT_KID_ORIGINS, ...extraOrigins]);
  return allowed.has(origin);
}

export function createPinAttemptGuard(maxFailures = 8, lockMs = 60_000) {
  let failures = 0;
  let lockedUntil = 0;
  return {
    check(now = Date.now()): { ok: true } | { ok: false; retryAfterMs: number } {
      if (now < lockedUntil) return { ok: false, retryAfterMs: lockedUntil - now };
      return { ok: true };
    },
    fail(now = Date.now()): void {
      failures += 1;
      if (failures >= maxFailures) {
        lockedUntil = now + lockMs;
        failures = 0;
      }
    },
    succeed(): void {
      failures = 0;
      lockedUntil = 0;
    },
    reset(): void {
      failures = 0;
      lockedUntil = 0;
    },
    isLocked(now = Date.now()): boolean {
      return now < lockedUntil;
    },
  };
}

export function isPublicAdminPath(urlPath: string, method: string): boolean {
  const path = urlPath.split('?')[0] ?? urlPath;
  if (path === '/api/admin/health' && method === 'GET') return true;
  if (path === '/api/admin/auth/status' && method === 'GET') return true;
  if ((path === '/api/admin/tls/cert.pem' || path === '/api/admin/tls/cert.crt') && method === 'GET') return true;
  if (path === '/api/admin/session' && method === 'POST') return true;
  if (path === '/api/admin/pin/first-run' && method === 'POST') return true;
  return false;
}

export function adminPathNeedsAuth(urlPath: string, method: string): boolean {
  const path = urlPath.split('?')[0] ?? urlPath;
  if (isPublicAdminPath(path, method)) return false;
  if (path === '/mcp' || path.startsWith('/mcp/')) return true;
  if (path.startsWith('/api/')) return true;
  return false;
}
