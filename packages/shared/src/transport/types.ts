import type { RuntimeCapabilities } from '../capabilities.js';
import type { DeskFileEntry, DeskFolder } from '../domains/system.js';
import type { ShellWsEvent } from '../domains/ws-events.js';

export type TransportChannel = 'kid' | 'admin';

export interface TransportRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: BodyInit | null;
  signal?: AbortSignal;
  profileId?: string | null;
  token?: string | null;
}

export interface TransportVfsReadResult {
  content: string;
  contentType: string;
  bytes?: Uint8Array;
}

export interface TransportVfs {
  listDir(profileId: string, folder: DeskFolder, subpath?: string): Promise<DeskFileEntry[]>;
  readFile(
    profileId: string,
    folder: DeskFolder,
    name: string,
    subpath?: string
  ): Promise<TransportVfsReadResult>;
  writeFile(
    profileId: string,
    folder: DeskFolder,
    name: string,
    data: string | Uint8Array,
    subpath?: string
  ): Promise<DeskFileEntry>;
  moveToTrash(profileId: string, folder: DeskFolder, name: string, subpath?: string): Promise<void>;
  restoreFromTrash(profileId: string, name: string): Promise<void>;
  getBlobUrl(profileId: string, folder: DeskFolder, name: string, subpath?: string): Promise<string>;
}

export interface TransportSubscribeOptions {
  token?: string | null;
  profileId?: string | null;
  onStatusChange?: (connected: boolean) => void;
}

export interface XploreTransport {
  readonly kind: 'http-ws' | 'sandbox-demo';
  readonly capabilities: RuntimeCapabilities;
  readonly baseUrl: string;
  readonly wsUrl: string;
  fetch(pathOrUrl: string, init?: RequestInit): Promise<Response>;
  request<T = unknown>(path: string, opts?: TransportRequestOptions): Promise<T>;
  subscribe(
    channel: TransportChannel,
    listener: (event: ShellWsEvent) => void,
    opts?: TransportSubscribeOptions
  ): () => void;
  resolveMediaUrl(path: string): string;
  vfs: TransportVfs;
}

export interface KidTransportClient {
  readonly transport: XploreTransport;
  getProfileId(): string | null;
  setProfileId(profileId: string | null): void;
  fetch(pathOrUrl: string, init?: RequestInit): Promise<Response>;
  subscribe(listener: (event: ShellWsEvent) => void, onStatusChange?: (connected: boolean) => void): () => void;
}

export interface ParentTransportClient {
  readonly transport: XploreTransport;
  getToken(): string | null;
  setToken(token: string | null): void;
  fetch(pathOrUrl: string, init?: RequestInit): Promise<Response>;
  subscribe(listener: (event: ShellWsEvent) => void, onStatusChange?: (connected: boolean) => void): () => void;
}
