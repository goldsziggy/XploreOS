import type { DeskFolder } from '@xploreos/shared';
import type { DemoStoreState, DemoVfsRecord } from './demo-types.ts';

const DB_NAME = 'xploreos-web-demo-v1';
const DB_VERSION = 1;
const STORE_STATE = 'state';
const STORE_VFS = 'vfs';
const STATE_KEY = 'root';

let memoryState: DemoStoreState | null = null;
const memoryVfs = new Map<string, DemoVfsRecord>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_STATE)) {
          db.createObjectStore(STORE_STATE);
        }
        if (!db.objectStoreNames.contains(STORE_VFS)) {
          db.createObjectStore(STORE_VFS, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export function makeVfsKey(
  profileId: string,
  folder: DeskFolder,
  name: string,
  subpath = ''
): string {
  const cleanSub = subpath.replace(/^\/+|\/+$/g, '');
  return `${profileId}::${folder}::${cleanSub}::${name}`;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToUint8(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function loadDemoState(): Promise<DemoStoreState | null> {
  const db = await openDb();
  if (!db) return memoryState ? structuredClone(memoryState) : null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_STATE, 'readonly');
      const req = tx.objectStore(STORE_STATE).get(STATE_KEY);
      req.onsuccess = () => {
        const result = (req.result as DemoStoreState | undefined) ?? null;
        if (result) memoryState = result;
        resolve(result);
      };
      req.onerror = () => resolve(memoryState);
    } catch {
      resolve(memoryState);
    }
  });
}

export async function saveDemoState(state: DemoStoreState): Promise<void> {
  memoryState = structuredClone(state);
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_STATE, 'readwrite');
      tx.objectStore(STORE_STATE).put(state, STATE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function vfsPut(record: DemoVfsRecord): Promise<void> {
  memoryVfs.set(record.key, structuredClone(record));
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_VFS, 'readwrite');
      tx.objectStore(STORE_VFS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function vfsGet(key: string): Promise<DemoVfsRecord | null> {
  const db = await openDb();
  if (!db) {
    const rec = memoryVfs.get(key);
    return rec ? structuredClone(rec) : null;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_VFS, 'readonly');
      const req = tx.objectStore(STORE_VFS).get(key);
      req.onsuccess = () => {
        const rec = (req.result as DemoVfsRecord | undefined) ?? memoryVfs.get(key) ?? null;
        if (rec) memoryVfs.set(key, rec);
        resolve(rec);
      };
      req.onerror = () => resolve(memoryVfs.get(key) ?? null);
    } catch {
      resolve(memoryVfs.get(key) ?? null);
    }
  });
}

export async function vfsDelete(key: string): Promise<void> {
  memoryVfs.delete(key);
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_VFS, 'readwrite');
      tx.objectStore(STORE_VFS).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function vfsListAll(): Promise<DemoVfsRecord[]> {
  const db = await openDb();
  if (!db) return Array.from(memoryVfs.values()).map((r) => structuredClone(r));

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_VFS, 'readonly');
      const req = tx.objectStore(STORE_VFS).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as DemoVfsRecord[]) : [];
        memoryVfs.clear();
        for (const rec of list) memoryVfs.set(rec.key, rec);
        resolve(list);
      };
      req.onerror = () => resolve(Array.from(memoryVfs.values()));
    } catch {
      resolve(Array.from(memoryVfs.values()));
    }
  });
}

export async function vfsListByProfile(
  profileId: string,
  folder?: DeskFolder,
  subpath?: string
): Promise<DemoVfsRecord[]> {
  const all = await vfsListAll();
  const cleanSub = (subpath ?? '').replace(/^\/+|\/+$/g, '');
  return all.filter((rec) => {
    if (rec.profileId !== profileId) return false;
    if (folder && folder !== 'Desktop' && rec.folder !== folder) return false;
    if (subpath !== undefined && rec.subpath !== cleanSub) return false;
    return true;
  });
}

export async function resetDemoDb(): Promise<void> {
  memoryState = null;
  memoryVfs.clear();
  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_STATE, STORE_VFS], 'readwrite');
      tx.objectStore(STORE_STATE).clear();
      tx.objectStore(STORE_VFS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
