import { APPLIANCE_CAPABILITIES, type RuntimeCapabilities } from '../capabilities.js';
import type { DeskFileEntry, DeskFolder } from '../domains/system.js';
import type { ShellWsEvent } from '../domains/ws-events.js';
import type {
  TransportChannel,
  TransportRequestOptions,
  TransportSubscribeOptions,
  TransportVfs,
  XploreTransport,
} from './types.js';

export interface HttpWsTransportOptions {
  baseUrl?: string;
  wsUrl?: string;
  capabilities?: RuntimeCapabilities;
  fetchImpl?: typeof fetch;
}

function resolveDefaultOrigins(): { baseUrl: string; wsUrl: string } {
  if (typeof window !== 'undefined' && window.location) {
    const { protocol, hostname, port, origin, host } = window.location;
    const isTauri =
      protocol === 'tauri:' ||
      hostname === 'tauri.localhost' ||
      hostname.endsWith('.tauri.localhost');
    if (!isTauri) {
      const isHttp = protocol === 'http:' || protocol === 'https:';
      const isLocalHost = hostname === '127.0.0.1' || hostname === 'localhost';
      const isViteDev = port === '5173' || port === '1420';
      if (isHttp && (!isLocalHost || !isViteDev)) {
        const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
        return { baseUrl: origin, wsUrl: `${wsProto}//${host}/ws` };
      }
    }
  }
  return { baseUrl: 'http://127.0.0.1:4000', wsUrl: 'ws://127.0.0.1:4000/ws' };
}

function resolveFullUrl(baseUrl: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl) || pathOrUrl.startsWith('blob:') || pathOrUrl.startsWith('data:')) {
    return pathOrUrl;
  }
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return normalizedBase ? `${normalizedBase}${normalizedPath}` : normalizedPath;
}

function encodeUint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    let chunkStr = '';
    for (let j = 0; j < slice.length; j += 1) {
      chunkStr += String.fromCharCode(slice[j]);
    }
    binary += chunkStr;
  }
  return btoa(binary);
}

export function isLongRunningEndpoint(url: string): boolean {
  return /\/(worksheets\/(generate|ingest)|worksheets\/[^/?]+\/(refine|generate-followup|clone)|education-center\/practice|mcp\/|curriculum\/|grokbot\/|apps\/[^/?]+\/pull-latest|emubrowser\/(catalog|install))/i.test(
    url
  );
}

export function createHttpWsTransport(options: HttpWsTransportOptions = {}): XploreTransport {
  const defaults = resolveDefaultOrigins();
  const baseUrl = options.baseUrl ?? defaults.baseUrl;
  const wsUrl = options.wsUrl ?? defaults.wsUrl;
  const capabilities = options.capabilities ?? { ...APPLIANCE_CAPABILITIES };
  const rawFetch = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));

  const transportFetch = (pathOrUrl: string, init?: RequestInit): Promise<Response> => {
    const url = resolveFullUrl(baseUrl, pathOrUrl);
    let signal = init?.signal;
    if (!signal && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      signal = AbortSignal.timeout(isLongRunningEndpoint(url) ? 90_000 : 15_000);
    }
    return rawFetch(url, { ...init, signal });
  };

  const request = async <T = unknown>(path: string, opts: TransportRequestOptions = {}): Promise<T> => {
    const headers = new Headers(opts.headers);
    if (opts.profileId) headers.set('x-xplore-profile', opts.profileId);
    if (opts.token) {
      headers.set('x-admin-token', opts.token);
      if (/^\/api\/(?:kid\/)?parent\b/i.test(path)) {
        headers.set('x-parent-token', opts.token);
      }
      if (!headers.has('authorization')) {
        headers.set('authorization', `Bearer ${opts.token}`);
      }
    }
    const res = await transportFetch(path, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body,
      signal: opts.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
    }
    return (await res.json()) as T;
  };

  const subscribe = (
    channel: TransportChannel,
    listener: (event: ShellWsEvent) => void,
    opts: TransportSubscribeOptions = {}
  ): (() => void) => {
    if (typeof WebSocket === 'undefined') {
      return () => undefined;
    }
    let closed = false;
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleReconnect = () => {
      if (closed || timer) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const baseDelay = Math.min(15_000, 1000 * Math.pow(2, Math.min(retryAttempt, 4)));
      const jitter = Math.round(Math.random() * 400);
      retryAttempt += 1;
      timer = setTimeout(() => {
        timer = null;
        connect();
      }, baseDelay + jitter);
    };

    const connect = () => {
      if (closed) return;
      clearTimer();
      const baseWs = wsUrl.replace(/\/+$/, '');
      const suffix = channel === 'admin' ? '/admin' : '';
      const params = new URLSearchParams();
      if (opts.token) params.set('token', opts.token);
      if (opts.profileId) params.set('profileId', opts.profileId);
      const qs = params.toString();
      const target = `${baseWs}${suffix}${qs ? `?${qs}` : ''}`;

      try {
        ws = new WebSocket(target);
      } catch {
        opts.onStatusChange?.(false);
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        retryAttempt = 0;
        opts.onStatusChange?.(true);
      };
      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(String(msg.data)) as ShellWsEvent;
          if (parsed && typeof parsed === 'object' && 'type' in parsed) {
            listener(parsed);
          }
        } catch {
          // ignore malformed event frames
        }
      };
      ws.onerror = () => ws?.close();
      ws.onclose = () => {
        ws = null;
        opts.onStatusChange?.(false);
        if (!closed) scheduleReconnect();
      };
    };

    const handleResume = () => {
      if (closed || ws) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      retryAttempt = 0;
      connect();
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleResume);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleResume);
    }

    connect();
    return () => {
      closed = true;
      clearTimer();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleResume);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleResume);
      }
      ws?.close();
    };
  };

  const vfs: TransportVfs = {
    async listDir(profileId: string, folder: DeskFolder, subpath = ''): Promise<DeskFileEntry[]> {
      const qs = new URLSearchParams({ folder, ...(subpath ? { subpath } : {}) });
      const data = await request<{ files?: DeskFileEntry[] }>(`/api/files?${qs}`, { profileId });
      return data.files ?? [];
    },
    async readFile(profileId: string, folder: DeskFolder, name: string, subpath = '') {
      const qs = new URLSearchParams({ folder, name, ...(subpath ? { subpath } : {}) });
      const res = await transportFetch(`/api/files/read?${qs}`, {
        headers: { 'x-xplore-profile': profileId },
      });
      if (!res.ok) throw new Error(`Failed to read ${folder}/${name} (${res.status})`);
      const contentType = res.headers.get('content-type') ?? 'application/octet-stream';
      if (contentType.includes('application/json') || contentType.startsWith('text/')) {
        const content = await res.text();
        return { content, contentType };
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      return { content: '', contentType, bytes };
    },
    async writeFile(profileId: string, folder: DeskFolder, name: string, data: string | Uint8Array, subpath = '') {
      const content = typeof data === 'string' ? data : encodeUint8ToBase64(data);
      const res = await request<{ file: DeskFileEntry }>('/api/files/write', {
        method: 'POST',
        profileId,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ folder, name, subpath, content }),
      });
      return res.file;
    },
    async moveToTrash(profileId: string, folder: DeskFolder, name: string, subpath = '') {
      await request('/api/files/trash', {
        method: 'POST',
        profileId,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ folder, name, subpath }),
      });
    },
    async restoreFromTrash(profileId: string, name: string) {
      await request('/api/files/restore', {
        method: 'POST',
        profileId,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name }),
      });
    },
    async getBlobUrl(_profileId: string, folder: DeskFolder, name: string, subpath = '') {
      const qs = new URLSearchParams({ folder, name, ...(subpath ? { subpath } : {}) });
      return resolveFullUrl(baseUrl, `/api/files/download?${qs}`);
    },
  };

  return {
    kind: 'http-ws',
    capabilities,
    baseUrl,
    wsUrl,
    fetch: transportFetch,
    request,
    subscribe,
    resolveMediaUrl: (path: string) => resolveFullUrl(baseUrl, path),
    vfs,
  };
}
