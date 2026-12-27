import {
  WEB_DEMO_CAPABILITIES,
  type DeskFileEntry,
  type DeskFolder,
  type ShellWsEvent,
  type TransportChannel,
  type TransportRequestOptions,
  type TransportSubscribeOptions,
  type TransportVfs,
  type XploreTransport,
} from '@xploreos/shared';
import { broadcastWsEvent, subscribeDemoBus } from './demo-bus.ts';
import {
  base64ToUint8,
  loadDemoState,
  makeVfsKey,
  resetDemoDb,
  uint8ToBase64,
  vfsDelete,
  vfsGet,
  vfsListByProfile,
  vfsPut,
} from './demo-db.ts';
import { createAndPersistDemoSeed } from './demo-seed.ts';
import type { DemoStoreState } from './demo-types.ts';
import { handleAdminCompassRoute } from './handlers/admin-compass.ts';
import { handleAdminCoreRoute } from './handlers/admin-core.ts';
import { handleAdminCurriculumAndWorksheetsRoute } from './handlers/admin-curriculum-worksheets.ts';
import { handleGlyphkinUpdateRoute } from './handlers/admin-glyphkin.ts';
import { handleClassroomAndVoiceRoute } from './handlers/classroom.ts';
import { DEMO_APPS_CATALOG } from './demo-seed-apps.ts';
import { handleKidCompassRoute } from './handlers/kid-compass.ts';
import { handleKidCoreRoute } from './handlers/kid-core.ts';
import { handleKidDeskAndWorksheetRoute } from './handlers/kid-desk-worksheets.ts';
import { errorResponse, jsonResponse } from './sandbox-helpers.ts';

let seedPromise: Promise<DemoStoreState> | null = null;

export async function ensureDemoState(): Promise<DemoStoreState> {
  const existing = await loadDemoState();
  if (existing && existing.version === 2) {
    // Backfill newly bundled flagship starter games (e.g., Glyphkin) into pre-existing browser caches
    if (!existing.apps.some((a) => a.slug === 'glyphkin')) {
      const seedGlyphkin = DEMO_APPS_CATALOG.find((a) => a.slug === 'glyphkin');
      if (seedGlyphkin) {
        existing.apps.push({ ...seedGlyphkin });
        for (const p of existing.profiles) {
          if (!p.allowedAppSlugs.includes('glyphkin')) p.allowedAppSlugs.push('glyphkin');
        }
      }
    }
    if (!existing.aiConfig.enabledSkillModules.includes('09-homeschool-classroom-teacher')) {
      existing.aiConfig.enabledSkillModules.push('09-homeschool-classroom-teacher');
    }
    return existing;
  }
  if (!seedPromise) {
    seedPromise = createAndPersistDemoSeed().finally(() => {
      seedPromise = null;
    });
  }
  return seedPromise;
}

export async function resetAndReseedDemo(): Promise<DemoStoreState> {
  await resetDemoDb();
  seedPromise = null;
  return createAndPersistDemoSeed();
}

function parseUrl(pathOrUrl: string): URL {
  if (/^https?:\/\//i.test(pathOrUrl)) return new URL(pathOrUrl);
  return new URL(pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`, 'https://web-demo.xploreos.local');
}

function inferExtension(name: string): '.DOC' | '.DECK' | '.PNG' | '.PDF' {
  const upper = name.toUpperCase();
  if (upper.endsWith('.PDF')) return '.PDF';
  if (upper.endsWith('.DECK')) return '.DECK';
  if (upper.endsWith('.PNG') || upper.endsWith('.SVG') || upper.endsWith('.JPG')) return '.PNG';
  return '.DOC';
}

export class SandboxDemoTransport implements XploreTransport {
  readonly kind = 'sandbox-demo' as const;
  readonly capabilities = WEB_DEMO_CAPABILITIES;
  readonly baseUrl = '';
  readonly wsUrl = '';
  readonly surface: 'kid' | 'parent' | 'stage';

  constructor(surface: 'kid' | 'parent' | 'stage' = 'kid') {
    this.surface = surface;
  }

  readonly vfs: TransportVfs = {
    async listDir(profileId: string, folder: DeskFolder, subpath?: string): Promise<DeskFileEntry[]> {
      await ensureDemoState();
      const recs = await vfsListByProfile(profileId, folder, subpath);
      return recs.map((r) => ({
        name: r.name,
        folder: r.folder,
        subpath: r.subpath,
        isDirectory: r.isDirectory,
        extension: r.extension,
        sizeBytes: r.sizeBytes,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        previewText: r.textContent?.slice(0, 320),
        previewImageUrl: r.previewImageUrl,
      }));
    },

    async readFile(profileId: string, folder: DeskFolder, name: string, subpath = '') {
      await ensureDemoState();
      const rec = await vfsGet(makeVfsKey(profileId, folder, name, subpath));
      if (!rec) throw new Error(`File not found: ${folder}/${name}`);
      return {
        content: rec.textContent ?? '',
        contentType: rec.mimeType,
        bytes: rec.binaryBase64 ? base64ToUint8(rec.binaryBase64) : undefined,
      };
    },

    async writeFile(
      profileId: string,
      folder: DeskFolder,
      name: string,
      data: string | Uint8Array,
      subpath = ''
    ): Promise<DeskFileEntry> {
      await ensureDemoState();
      const nowIso = new Date().toISOString();
      const isBytes = data instanceof Uint8Array;
      const ext = inferExtension(name);
      const mimeType =
        ext === '.PDF'
          ? 'application/pdf'
          : name.toLowerCase().endsWith('.svg')
            ? 'image/svg+xml'
            : ext === '.PNG'
              ? 'image/png'
              : 'text/plain;charset=utf-8';
      const rec = {
        key: makeVfsKey(profileId, folder, name, subpath),
        profileId,
        folder,
        subpath,
        name,
        isDirectory: false,
        extension: ext,
        mimeType,
        textContent: isBytes ? undefined : data,
        binaryBase64: isBytes ? uint8ToBase64(data) : undefined,
        previewImageUrl:
          !isBytes && name.toLowerCase().endsWith('.svg')
            ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data)}`
            : undefined,
        sizeBytes: isBytes ? data.byteLength : data.length,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await vfsPut(rec);
      broadcastWsEvent({ type: 'FILES_UPDATED', folder });
      return {
        name: rec.name,
        folder: rec.folder,
        subpath: rec.subpath,
        isDirectory: false,
        extension: rec.extension,
        sizeBytes: rec.sizeBytes,
        createdAt: rec.createdAt,
        updatedAt: rec.updatedAt,
        previewImageUrl: rec.previewImageUrl,
      };
    },

    async moveToTrash(profileId: string, folder: DeskFolder, name: string, subpath = ''): Promise<void> {
      const oldKey = makeVfsKey(profileId, folder, name, subpath);
      const rec = await vfsGet(oldKey);
      if (!rec) return;
      await vfsDelete(oldKey);
      rec.trashedFromFolder = folder;
      rec.folder = 'Trash';
      rec.subpath = '';
      rec.key = makeVfsKey(profileId, 'Trash', name, '');
      await vfsPut(rec);
      broadcastWsEvent({ type: 'FILES_UPDATED', folder: 'Trash' });
    },

    async restoreFromTrash(profileId: string, name: string): Promise<void> {
      const oldKey = makeVfsKey(profileId, 'Trash', name, '');
      const rec = await vfsGet(oldKey);
      if (!rec) return;
      const target = rec.trashedFromFolder ?? 'My Stories';
      await vfsDelete(oldKey);
      rec.folder = target;
      rec.key = makeVfsKey(profileId, target, name, '');
      await vfsPut(rec);
      broadcastWsEvent({ type: 'FILES_UPDATED', folder: target });
    },

    async getBlobUrl(profileId: string, folder: DeskFolder, name: string, subpath = ''): Promise<string> {
      const rec = await vfsGet(makeVfsKey(profileId, folder, name, subpath));
      if (!rec) return '';
      if (rec.previewImageUrl) return rec.previewImageUrl;
      if (rec.binaryBase64 && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([new Uint8Array(base64ToUint8(rec.binaryBase64))], { type: rec.mimeType });
        return URL.createObjectURL(blob);
      }
      return '';
    },
  };

  async fetch(pathOrUrl: string, init?: RequestInit): Promise<Response> {
    const url = parseUrl(pathOrUrl);
    const method = (init?.method ?? 'GET').toUpperCase();
    const rawPathname = url.pathname;

    // Hard security block for any terminal endpoint
    if (rawPathname.includes('/terminal')) {
      return errorResponse('Terminal disabled in web-demo-mode', 403);
    }

    const state = await ensureDemoState();
    const headers = new Headers(init?.headers);
    const profileHeader = headers.get('x-xplore-profile');

    // Mirror on-Mac Parent Mode `/api/kid/parent/*` onto `/api/admin/*`
    const pathname = rawPathname.startsWith('/api/kid/parent/')
      ? `/api/admin/${rawPathname.slice('/api/kid/parent/'.length)}`
      : rawPathname;

    // Dispatch to domain route handlers
    if (pathname.startsWith('/api/admin/')) {
      const rCls = await handleClassroomAndVoiceRoute(state, method, pathname, url, init, profileHeader);
      if (rCls) return rCls;
      const r0 = await handleGlyphkinUpdateRoute(state, method, pathname);
      if (r0) return r0;
      const r1 = await handleAdminCoreRoute(state, method, pathname, url, init);
      if (r1) return r1;
      const r2 = await handleAdminCurriculumAndWorksheetsRoute(state, method, pathname, url, init);
      if (r2) return r2;
      const r3 = await handleAdminCompassRoute(state, method, pathname, url, init);
      if (r3) return r3;
      return jsonResponse({ ok: true, demoStub: true, path: pathname });
    }

    if (
      pathname.startsWith('/api/kid/') ||
      pathname.startsWith('/desk-media/') ||
      pathname === '/api/files/download'
    ) {
      const rCls = await handleClassroomAndVoiceRoute(state, method, pathname, url, init, profileHeader);
      if (rCls) return rCls;
      const r0 = await handleGlyphkinUpdateRoute(state, method, pathname);
      if (r0) return r0;
      const r1 = await handleKidCoreRoute(state, method, pathname, url, init, profileHeader);
      if (r1) return r1;
      const r2 = await handleKidDeskAndWorksheetRoute(state, method, pathname, url, init, profileHeader);
      if (r2) return r2;
      const r3 = await handleKidCompassRoute(state, method, pathname, url, init, profileHeader);
      if (r3) return r3;
      return jsonResponse({ ok: true, demoStub: true, path: pathname });
    }

    return errorResponse(`Unhandled sandbox route: ${pathname}`, 404);
  }

  async request<T = unknown>(path: string, opts?: TransportRequestOptions): Promise<T> {
    const headers: Record<string, string> = { ...(opts?.headers ?? {}) };
    if (opts?.profileId) headers['x-xplore-profile'] = opts.profileId;
    if (opts?.token) headers.Authorization = `Bearer ${opts.token}`;
    const res = await this.fetch(path, {
      method: opts?.method ?? 'GET',
      headers,
      body: opts?.body,
      signal: opts?.signal,
    });
    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as T) : ({} as T);
    if (!res.ok) {
      const errMsg =
        parsed && typeof parsed === 'object' && 'error' in parsed
          ? String((parsed as Record<string, unknown>).error)
          : `HTTP ${res.status}`;
      throw new Error(errMsg);
    }
    return parsed;
  }

  subscribe(
    channel: TransportChannel,
    listener: (event: ShellWsEvent) => void,
    opts?: TransportSubscribeOptions
  ): () => void {
    opts?.onStatusChange?.(true);
    return subscribeDemoBus((msg) => {
      if (msg.type !== 'ws_event') return;
      if (msg.channel === 'all' || msg.channel === channel) {
        listener(msg.event);
      }
    });
  }

  resolveMediaUrl(path: string): string {
    return path;
  }
}

/**
 * Installs a lightweight browser fetch interceptor for `/api/*`, `/desk-media/*`,
 * and loopback `http://127.0.0.1:4000/*` URLs so even pdfjs-dist and nested components
 * resolve 100% offline against SandboxDemoTransport with zero backend server.
 */
export function installDemoFetchShim(transport: SandboxDemoTransport): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const isSandboxTarget =
      urlStr.startsWith('/api/') ||
      urlStr.startsWith('/desk-media/') ||
      urlStr.startsWith('http://127.0.0.1:4000/api/') ||
      urlStr.startsWith('http://127.0.0.1:4000/desk-media/') ||
      urlStr.startsWith('http://localhost:4000/api/') ||
      urlStr.startsWith('http://localhost:4000/desk-media/');

    if (isSandboxTarget) {
      return transport.fetch(urlStr, init);
    }
    return nativeFetch(input, init);
  };
}
