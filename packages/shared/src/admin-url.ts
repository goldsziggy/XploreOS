/** Parent dashboard origin. The admin server is HTTPS on port 8443. */
export function adminUrlFor(host: string, port = 8443): string {
  const clean = host.trim() || 'xploreos.local';
  return `https://${clean}:${port}`;
}

/** Keep an https admin URL, and upgrade a leftover http://…:8443 address. */
export function preferHttpsAdminUrl(url: string, fallbackHost = 'xploreos.local', port = 8443): string {
  const trimmed = url.trim();
  if (!trimmed) return adminUrlFor(fallbackHost, port);
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' && (parsed.port === String(port) || parsed.port === '')) {
      parsed.protocol = 'https:';
      return parsed.toString().replace(/\/$/, '');
    }
    return trimmed;
  } catch {
    return adminUrlFor(fallbackHost, port);
  }
}

export interface DeviceTlsInfo {
  fingerprintSha256: string;
  subject: string;
  notAfter: string;
  sans?: string[];
}
