import type { DeskFileEntry, DeskFolder } from '@xploreos/shared';
import { AGENT_HTTP, agentFetch } from './core';

export const FALLBACK_DESK_FILES: DeskFileEntry[] = [
  {
    name: 'THE_SECRET_TREEHOUSE.DOC',
    folder: 'My Stories',
    subpath: '',
    isDirectory: false,
    extension: '.DOC',
    sizeBytes: 248,
    updatedAt: new Date().toISOString(),
    previewText:
      'THE SECRET TREEHOUSE\n\nMy dad and I are building a secret treehouse in the big oak tree at the edge of the forest. We hauled up three thick wood boards, a bucket of nails, and a rope ladder.\n\nWe made a lookout window facing the stream where birds drink. Soon we will add a flag and a secret code so only friends can come inside.',
  },
  {
    name: 'TREEHOUSE.PNG',
    folder: 'My Art',
    subpath: '',
    isDirectory: false,
    extension: '.PNG',
    sizeBytes: 12400,
    updatedAt: new Date().toISOString(),
    previewImageUrl: '/assets/card-lunchbox-lab.jpg',
  },
  {
    name: 'BADGER.PNG',
    folder: 'My Art',
    subpath: '',
    isDirectory: false,
    extension: '.PNG',
    sizeBytes: 14200,
    updatedAt: new Date().toISOString(),
    previewImageUrl: '/assets/card-spell-o-matic.jpg',
  },
  {
    name: 'SUNNY_POND.PNG',
    folder: 'My Art',
    subpath: '',
    isDirectory: false,
    extension: '.PNG',
    sizeBytes: 11800,
    updatedAt: new Date().toISOString(),
    previewImageUrl: '/assets/card-bug-bot-clock.jpg',
  },
];


export async function fetchDeskFiles(
  folder?: DeskFolder,
  subpath?: string
): Promise<{ files: DeskFileEntry[]; offline: boolean }> {
  try {
    const params = new URLSearchParams();
    if (folder && folder !== 'Desktop') params.set('folder', folder);
    if (subpath && subpath.trim()) params.set('subpath', subpath.trim());
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files${qs}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rawFiles: DeskFileEntry[] = Array.isArray(data) ? data : (data.files ?? []);
    const files = rawFiles.map((f) => ({
      ...f,
      subpath: f.subpath ?? '',
      isDirectory: Boolean(f.isDirectory || f.extension === 'DIR'),
    }));
    return { files, offline: false };
  } catch {
    const fallback =
      folder && folder !== 'Desktop'
        ? FALLBACK_DESK_FILES.filter((f) => f.folder === folder && (f.subpath ?? '') === (subpath ?? ''))
        : FALLBACK_DESK_FILES;
    return { files: fallback, offline: true };
  }
}

export async function fetchDeskDocContent(
  folder: DeskFolder,
  name: string,
  fallbackText?: string,
  subpath?: string
): Promise<string> {
  try {
    const cleanSub = (subpath ?? '').replace(/^\/+|\/+$/g, '');
    const subSegment = cleanSub
      ? `${cleanSub.split('/').map((s) => encodeURIComponent(s)).join('/')}/`
      : '';
    const res = await agentFetch(
      `${AGENT_HTTP}/desk-media/${encodeURIComponent(folder)}/${subSegment}${encodeURIComponent(name)}`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch {
    return fallbackText ?? '';
  }
}

export async function createDeskFolder(
  folder: DeskFolder,
  name: string,
  subpath?: string
): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/folder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, ...(subpath ? { subpath } : {}), name }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not create folder' };
    }
    return { ok: true };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function renameDeskEntry(
  folder: DeskFolder,
  oldName: string,
  newName: string,
  subpath?: string
): Promise<{ ok: boolean; name?: string; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, ...(subpath ? { subpath } : {}), oldName, newName }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not rename item' };
    }
    return { ok: true, name: typeof json.name === 'string' ? json.name : newName };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function duplicateDeskEntry(
  folder: DeskFolder,
  name: string,
  subpath?: string
): Promise<{ ok: boolean; name?: string; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/duplicate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, ...(subpath ? { subpath } : {}), name }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not duplicate item' };
    }
    return { ok: true, name: typeof json.name === 'string' ? json.name : undefined };
  } catch {
    return { ok: false, offline: true };
  }
}

export interface DeskFileInfo {
  name: string;
  folder: DeskFolder;
  subpath?: string;
  isDirectory?: boolean;
  extension?: string;
  sizeBytes: number;
  createdAt?: string;
  updatedAt?: string;
  childCount?: number;
}

export async function fetchDeskFileInfo(
  folder: DeskFolder,
  name: string,
  subpath?: string
): Promise<DeskFileInfo | null> {
  try {
    const params = new URLSearchParams({ folder, name });
    if (subpath) params.set('subpath', subpath);
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/info?${params.toString()}`);
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, unknown>;
    const info = (json.info && typeof json.info === 'object' ? json.info : json) as DeskFileInfo;
    return info;
  } catch {
    return null;
  }
}

export async function trashDeskFile(
  folder: DeskFolder,
  name: string,
  subpath?: string
): Promise<{ ok: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/trash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, ...(subpath ? { subpath } : {}), name }),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export async function restoreDeskFile(name: string, targetFolder?: DeskFolder): Promise<{ ok: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(targetFolder ? { name, targetFolder } : { name }),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}


export interface StorySaveResult {
  ok: boolean;
  savedName: string;
  authorBonusAwarded: boolean;
  balance?: number;
  reason?: string;
  offline?: boolean;
}

export interface SlideDeckSaveResult {
  ok: boolean;
  savedName: string;
  bonusAwarded: boolean;
  balance?: number;
  offline?: boolean;
}

export async function saveKidDeck(
  folder: 'My Stories' | 'School',
  filename: string,
  deckJson: string
): Promise<SlideDeckSaveResult> {
  const cleanName = filename.trim() || 'MY_SLIDES';
  const normalized = cleanName.toUpperCase().endsWith('.DECK') ? cleanName.toUpperCase() : `${cleanName.toUpperCase()}.DECK`;
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/slides/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, filename: normalized, content: deckJson }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      ok: true,
      savedName: data.savedName ?? normalized,
      bonusAwarded: Boolean(data.bonusAwarded),
      balance: typeof data.balance === 'number' ? data.balance : undefined,
      offline: false,
    };
  } catch {
    return {
      ok: false,
      savedName: normalized,
      bonusAwarded: false,
      offline: true,
    };
  }
}

export interface ArtSaveResult {
  ok: boolean;
  savedName: string;
  folder: 'My Art' | 'My Stories' | 'School';
  previewImageUrl?: string;
  offline?: boolean;
}

export async function saveKidArtPng(
  folder: 'My Art' | 'My Stories' | 'School',
  filename: string,
  dataUrl: string
): Promise<ArtSaveResult> {
  const cleanName = filename.trim() || `SKETCH_${String(Date.now()).slice(-4)}`;
  const normalized = cleanName.toUpperCase().endsWith('.PNG') ? cleanName.toUpperCase() : `${cleanName.toUpperCase()}.PNG`;
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/art/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, filename: normalized, dataUrl }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { savedName?: string; previewImageUrl?: string };
    return {
      ok: true,
      savedName: data.savedName ?? normalized,
      folder,
      previewImageUrl: data.previewImageUrl,
      offline: false,
    };
  } catch {
    return {
      ok: false,
      savedName: normalized,
      folder,
      offline: true,
    };
  }
}

export async function saveKidStory(
  folder: 'My Stories' | 'School',
  filename: string,
  content: string
): Promise<StorySaveResult> {
  const cleanName = filename.trim() || 'MY_STORY';
  const normalized = cleanName.toUpperCase().endsWith('.DOC') ? cleanName.toUpperCase() : `${cleanName.toUpperCase()}.DOC`;
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/story/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, filename: normalized, content }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      ok: true,
      savedName: data.savedName ?? normalized,
      authorBonusAwarded: Boolean(data.authorBonusAwarded),
      balance: typeof data.balance === 'number' ? data.balance : undefined,
      reason: data.reason,
      offline: false,
    };
  } catch {
    return {
      ok: false,
      savedName: normalized,
      authorBonusAwarded: false,
      offline: true,
    };
  }
}
