import { getActiveTransport, type AppManifest } from '@xploreos/shared';

function resolveAgentOrigin(): { http: string; ws: string } {
  if (typeof window !== 'undefined' && window.location) {
    const { protocol, hostname, port, origin, host } = window.location;
    const isTauri =
      protocol === 'tauri:' ||
      hostname === 'tauri.localhost' ||
      hostname.endsWith('.tauri.localhost');
    const isHttp = protocol === 'http:' || protocol === 'https:';
    const isLocalHost = hostname === '127.0.0.1' || hostname === 'localhost';
    const isViteDev = port === '5173' || port === '1420';
    if (!isTauri && isHttp && isLocalHost && !isViteDev) {
      const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
      return { http: origin, ws: `${wsProto}//${host}/ws` };
    }
  }
  return { http: 'http://127.0.0.1:4000', ws: 'ws://127.0.0.1:4000/ws' };
}

const RESOLVED_AGENT = resolveAgentOrigin();
export const AGENT_HTTP = RESOLVED_AGENT.http;
export const AGENT_WS = RESOLVED_AGENT.ws;

let shellProfileId: string | null = null;

export function setShellProfileId(profileId: string | null): void {
  shellProfileId = profileId;
}

export function getShellProfileId(): string | null {
  return shellProfileId;
}

function normalizeTransportInput(input: string): string {
  if (AGENT_HTTP && input.startsWith(AGENT_HTTP)) {
    const rest = input.slice(AGENT_HTTP.length);
    return rest.startsWith('/') ? rest : `/${rest}`;
  }
  return input;
}

export function agentFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (shellProfileId) headers.set('x-xplore-profile', shellProfileId);
  return getActiveTransport().fetch(normalizeTransportInput(input), { ...init, headers });
}

export async function readJson(res: Response): Promise<Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

/**
 * Resolves a backend-served relative path (like /desk-media/..., /media/mail/..., /apps/...)
 * through the active transport, while keeping shell-bundled /assets/... and /games/... local.
 */
export function resolveLoopbackUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  if (url.startsWith('/assets/') || url.startsWith('/games/')) {
    return url;
  }
  const normalized = normalizeTransportInput(url);
  if (normalized.startsWith('/')) {
    return getActiveTransport().resolveMediaUrl(normalized);
  }
  return url;
}

export function resolveAppEntryUrl(app: AppManifest): string | null {
  const raw = app.webapp?.entryUrl;
  if (!raw) return null;
  if (raw.startsWith('/games/')) return raw;
  const normalized = normalizeTransportInput(raw);
  if (normalized.startsWith('/')) {
    return getActiveTransport().resolveMediaUrl(normalized);
  }
  return null;
}
