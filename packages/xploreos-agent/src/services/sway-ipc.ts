import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { AppManifest, UnifiedWindowEntry } from '@xploreos/shared';

const DEFAULT_BAR_ID = 'xploreos-native-bar';
const DEFAULT_RUNNER_DIR = '/usr/libexec/xploreos';
const IPC_REQUEST_TIMEOUT_MS = 2000;
const IPC_EVENT_DEBOUNCE_MS = 60;
const IPC_RECONNECT_BACKOFF_MS = 5000;
const SESSION_ENV_CACHE_TTL_MS = 30_000;
const SESSION_ENV_MISSING_TTL_MS = 3_000;
const PROFILE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

const SWAY_IPC_MAGIC = Buffer.from('i3-ipc', 'ascii');
const SWAY_IPC_HEADER_BYTES = 14;

export const SWAY_IPC_TYPE = {
  RUN_COMMAND: 0,
  GET_WORKSPACES: 1,
  SUBSCRIBE: 2,
  GET_OUTPUTS: 3,
  GET_TREE: 4,
} as const;

export const SWAY_IPC_EVENT_BIT = 0x80000000;

export const SWAY_IPC_EVENT = {
  WORKSPACE: 0x80000000,
  WINDOW: 0x80000003,
  SHUTDOWN: 0x80000006,
} as const;

/**
 * Encode an i3/Sway binary IPC frame:
 * 6-byte ASCII magic ("i3-ipc") + UInt32LE payload byte length + UInt32LE message type + UTF-8 payload.
 */
export function encodeSwayIpcMessage(type: number, payload = ''): Buffer {
  const payloadBuf = Buffer.from(payload, 'utf8');
  const frame = Buffer.allocUnsafe(SWAY_IPC_HEADER_BYTES + payloadBuf.length);
  SWAY_IPC_MAGIC.copy(frame, 0);
  frame.writeUInt32LE(payloadBuf.length >>> 0, 6);
  frame.writeUInt32LE(type >>> 0, 10);
  if (payloadBuf.length > 0) {
    payloadBuf.copy(frame, SWAY_IPC_HEADER_BYTES);
  }
  return frame;
}

/**
 * Decode zero or more complete i3/Sway binary IPC frames from a byte stream buffer,
 * returning parsed frames and any unconsumed trailing bytes for the next chunk.
 */
export function decodeSwayIpcFrames(buf: Buffer): {
  frames: Array<{ type: number; payload: string }>;
  remainder: Buffer;
} {
  const frames: Array<{ type: number; payload: string }> = [];
  let offset = 0;

  while (offset < buf.length) {
    const magicIdx = buf.indexOf(SWAY_IPC_MAGIC, offset);
    if (magicIdx === -1) {
      const keepStart = Math.max(offset, buf.length - (SWAY_IPC_MAGIC.length - 1));
      return { frames, remainder: Buffer.from(buf.subarray(keepStart)) };
    }
    offset = magicIdx;
    if (buf.length - offset < SWAY_IPC_HEADER_BYTES) {
      return { frames, remainder: Buffer.from(buf.subarray(offset)) };
    }
    const payloadLen = buf.readUInt32LE(offset + 6);
    const msgType = buf.readUInt32LE(offset + 10);
    const totalLen = SWAY_IPC_HEADER_BYTES + payloadLen;
    if (buf.length - offset < totalLen) {
      return { frames, remainder: Buffer.from(buf.subarray(offset)) };
    }
    const payload = buf
      .subarray(offset + SWAY_IPC_HEADER_BYTES, offset + totalLen)
      .toString('utf8');
    frames.push({ type: msgType, payload });
    offset += totalLen;
  }

  return { frames, remainder: Buffer.alloc(0) };
}

/**
 * Perform a single binary Sway IPC request directly over the UNIX domain socket
 * with zero child-process forks.
 */
export function sendSwayIpcRequest(
  sockPath: string,
  type: number,
  payload = '',
  timeoutMs = IPC_REQUEST_TIMEOUT_MS
): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    const expectedType = type >>> 0;
    let settled = false;
    let rxBuf: Buffer = Buffer.alloc(0);

    const finish = (result: string | null, sock?: net.Socket) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (sock) {
        try {
          sock.removeAllListeners();
          sock.destroy();
        } catch {
          // Ignore teardown errors
        }
      }
      resolve(result);
    };

    let sock: net.Socket;
    try {
      sock = net.createConnection(sockPath);
    } catch {
      resolve(null);
      return;
    }

    const timer = setTimeout(() => finish(null, sock), timeoutMs);
    timer.unref?.();

    sock.on('connect', () => {
      try {
        sock.write(encodeSwayIpcMessage(expectedType, payload));
      } catch {
        finish(null, sock);
      }
    });

    sock.on('data', (chunk: Buffer) => {
      rxBuf = rxBuf.length > 0 ? Buffer.concat([rxBuf, chunk]) : chunk;
      const { frames, remainder } = decodeSwayIpcFrames(rxBuf);
      rxBuf = remainder;
      for (const frame of frames) {
        if (frame.type === expectedType) {
          finish(frame.payload, sock);
          return;
        }
      }
    });

    sock.on('error', () => finish(null, sock));
    sock.on('close', () => finish(null, sock));
  });
}

export interface SwayOutputGeometry {
  width: number;
  height: number;
  scale: number;
}

export interface KidSwaySessionEnv {
  uid: number;
  gid: number;
  runtimeDir: string;
  swaySock: string | null;
  waylandDisplay: string | null;
  x11Display?: string | null;
}

export interface SwayIpcOptions {
  kidPort?: number;
  runnerDir?: string;
  barId?: string;
  pollIntervalMs?: number;
}

interface TrackedExternalApp {
  slug: string;
  title: string;
  pid: number;
  iconUrl?: string;
  expectedAppIdPattern?: RegExp;
  launchedAtMs: number;
}

interface SwayTreeNode {
  id?: number;
  type?: string;
  name?: string | null;
  num?: number;
  pid?: number;
  app_id?: string | null;
  focused?: boolean;
  window_properties?: {
    class?: string;
    instance?: string;
    title?: string;
  };
  nodes?: SwayTreeNode[];
  floating_nodes?: SwayTreeNode[];
}

interface SwayWorkspaceNode {
  num?: number;
  name?: string;
  focused?: boolean;
  visible?: boolean;
}

interface SwayOutputNode {
  name?: string;
  active?: boolean;
  focused?: boolean;
  scale?: number;
  current_mode?: {
    width?: number;
    height?: number;
  };
  rect?: {
    width?: number;
    height?: number;
  };
}

function slugifySafe(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'external-app';
}

function newestMatchingEntry(dir: string, predicate: (name: string) => boolean): string | null {
  try {
    const names = readdirSync(dir).filter(predicate);
    if (names.length === 0) return null;
    let bestName: string | null = null;
    let bestMtime = -1;
    for (const name of names) {
      const full = path.join(dir, name);
      try {
        const st = statSync(full);
        if (st.mtimeMs >= bestMtime) {
          bestMtime = st.mtimeMs;
          bestName = full;
        }
      } catch {
        // Ignore racing socket deletion
      }
    }
    return bestName;
  } catch {
    return null;
  }
}

function isShellSurface(appId: string, title: string, workspace: number): boolean {
  const lowerApp = appId.toLowerCase();
  if (lowerApp === 'xploreos-shell') return true;
  if (/^chrome-127\.0\.0\.1.*__-default$/i.test(lowerApp)) return true;
  if (workspace === 1 && !lowerApp && title.trim() === 'XploreOS') return true;
  return false;
}

function readProcessAncestry(pid: number): Set<number> {
  const chain = new Set<number>();
  if (process.platform !== 'linux' || pid <= 1) return chain;
  let current = pid;
  for (let depth = 0; depth < 8 && current > 1; depth += 1) {
    chain.add(current);
    try {
      const stat = readFileSync(`/proc/${current}/stat`, 'utf8');
      const rparen = stat.lastIndexOf(')');
      if (rparen === -1) break;
      const fields = stat.slice(rparen + 2).trim().split(/\s+/);
      const ppid = Number(fields[1]);
      if (!Number.isInteger(ppid) || ppid <= 1 || chain.has(ppid)) break;
      current = ppid;
    } catch {
      break;
    }
  }
  return chain;
}

export class SwayIpcService {
  private readonly kidPort: number;
  private readonly runnerDir: string;
  private readonly barId: string;
  private readonly forceMock: boolean;

  private cachedKidIds: { uid: number; gid: number } | null | undefined = undefined;
  private cachedSessionEnv: { env: KidSwaySessionEnv | null; cachedAtMs: number } | null = null;
  private trackedBySlug = new Map<string, TrackedExternalApp>();
  private frozenSlugs = new Set<string>();
  private mockWindows = new Map<string, UnifiedWindowEntry>();
  private mockPidSeq = 91000;

  private cachedWindows: UnifiedWindowEntry[] = [];
  private cachedActiveWorkspace = 1;
  private lastBarVisible: boolean | null = null;
  private lastEmitSignature = '';

  private subscriberActive = false;
  private subscriberSocket: net.Socket | null = null;
  private subscriberRxBuf: Buffer = Buffer.alloc(0);
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private syncInFlight = false;
  private syncPending = false;
  private onChangeCallback: ((windows: UnifiedWindowEntry[], activeWorkspace: number) => void) | null = null;

  constructor(options: SwayIpcOptions = {}) {
    this.kidPort = options.kidPort ?? Number(process.env.XPLOREOS_KID_PORT ?? 4000);
    this.runnerDir =
      options.runnerDir ??
      (process.platform === 'linux' && existsSync('/usr/local/libexec/xploreos/retro-runner.sh')
        ? '/usr/local/libexec/xploreos'
        : DEFAULT_RUNNER_DIR);
    this.barId = options.barId ?? DEFAULT_BAR_ID;
    this.forceMock = process.env.XPLOREOS_SWAY_MOCK === '1' || process.platform !== 'linux';
  }

  getMode(): 'linux' | 'mock' {
    return this.isAvailable() ? 'linux' : 'mock';
  }

  isAvailable(): boolean {
    if (this.forceMock) return false;
    const env = this.resolveKidSessionEnv();
    return Boolean(env?.swaySock);
  }

  getCachedWindows(): UnifiedWindowEntry[] {
    return [...this.cachedWindows];
  }

  getCachedActiveWorkspace(): number {
    return this.cachedActiveWorkspace;
  }

  getTrackedPid(slug: string): number | null {
    return this.trackedBySlug.get(slug)?.pid ?? null;
  }

  markWindowFrozen(slug: string, frozen: boolean): void {
    if (frozen) {
      this.frozenSlugs.add(slug);
    } else {
      this.frozenSlugs.delete(slug);
    }
    const mockWin = this.mockWindows.get(slug);
    if (mockWin) {
      mockWin.frozen = frozen;
      this.syncMockSnapshotAndEmit();
    }
  }

  private resolveKidIds(): { uid: number; gid: number } | null {
    if (this.cachedKidIds !== undefined) return this.cachedKidIds;
    if (process.platform !== 'linux') {
      this.cachedKidIds = null;
      return null;
    }
    try {
      const passwd = readFileSync('/etc/passwd', 'utf8');
      for (const line of passwd.split(/\r?\n/)) {
        const parts = line.split(':');
        if (parts[0] === 'kid' && parts[2] && parts[3]) {
          const uid = Number(parts[2]);
          const gid = Number(parts[3]);
          if (Number.isInteger(uid) && Number.isInteger(gid)) {
            this.cachedKidIds = { uid, gid };
            return this.cachedKidIds;
          }
        }
      }
    } catch {
      // Fallback to `id` binary
    }
    try {
      const uid = Number(execFileSync('id', ['-u', 'kid'], { encoding: 'utf8', timeout: 1500 }).trim());
      const gid = Number(execFileSync('id', ['-g', 'kid'], { encoding: 'utf8', timeout: 1500 }).trim());
      if (Number.isInteger(uid) && Number.isInteger(gid)) {
        this.cachedKidIds = { uid, gid };
        return this.cachedKidIds;
      }
    } catch {
      // No `kid` user present on host
    }
    this.cachedKidIds = null;
    return null;
  }

  invalidateSessionEnvCache(): void {
    this.cachedSessionEnv = null;
  }

  resolveKidSessionEnv(): KidSwaySessionEnv | null {
    if (process.platform !== 'linux') return null;

    const now = Date.now();
    if (this.cachedSessionEnv) {
      const ttl = this.cachedSessionEnv.env?.swaySock
        ? SESSION_ENV_CACHE_TTL_MS
        : SESSION_ENV_MISSING_TTL_MS;
      if (now - this.cachedSessionEnv.cachedAtMs < ttl) {
        return this.cachedSessionEnv.env;
      }
    }

    const kidIds = this.resolveKidIds();
    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;

    if (!isRoot && process.env.SWAYSOCK && existsSync(process.env.SWAYSOCK)) {
      const uid = typeof process.getuid === 'function' ? process.getuid() : kidIds?.uid ?? 1000;
      const gid = typeof process.getgid === 'function' ? process.getgid() : kidIds?.gid ?? 1000;
      const env: KidSwaySessionEnv = {
        uid,
        gid,
        runtimeDir: process.env.XDG_RUNTIME_DIR ?? `/run/user/${uid}`,
        swaySock: process.env.SWAYSOCK,
        waylandDisplay: process.env.WAYLAND_DISPLAY ?? null,
      };
      this.cachedSessionEnv = { env, cachedAtMs: now };
      return env;
    }

    if (!kidIds) {
      this.cachedSessionEnv = { env: null, cachedAtMs: now };
      return null;
    }
    const runtimeDir = `/run/user/${kidIds.uid}`;
    if (!existsSync(runtimeDir)) {
      const env: KidSwaySessionEnv = {
        uid: kidIds.uid,
        gid: kidIds.gid,
        runtimeDir,
        swaySock: null,
        waylandDisplay: null,
      };
      this.cachedSessionEnv = { env, cachedAtMs: now };
      return env;
    }

    const swaySock = newestMatchingEntry(
      runtimeDir,
      (name) => name.startsWith('sway-ipc.') && name.endsWith('.sock')
    );
    const waylandPath = newestMatchingEntry(
      runtimeDir,
      (name) => name.startsWith('wayland-') && !name.endsWith('.lock')
    );

    let x11Display: string | null = null;
    try {
      const x11Dir = '/tmp/.X11-unix';
      if (existsSync(x11Dir)) {
        const names = readdirSync(x11Dir).filter((name) => /^X\d+$/.test(name)).sort();
        for (const name of names) {
          try {
            const st = statSync(path.join(x11Dir, name));
            if (st.uid === kidIds.uid) {
              x11Display = `:${name.slice(1)}`;
              break;
            }
          } catch {
            // Ignore racing socket removal
          }
        }
      }
    } catch {
      // Ignore missing X11 socket dir
    }

    const env: KidSwaySessionEnv = {
      uid: kidIds.uid,
      gid: kidIds.gid,
      runtimeDir,
      swaySock,
      waylandDisplay: waylandPath ? path.basename(waylandPath) : null,
      x11Display,
    };
    this.cachedSessionEnv = { env, cachedAtMs: now };
    return env;
  }

  private async sendIpc(type: number, payload = ''): Promise<string | null> {
    if (this.forceMock) return null;
    const session = this.resolveKidSessionEnv();
    if (!session?.swaySock) return null;
    const res = await sendSwayIpcRequest(session.swaySock, type, payload, IPC_REQUEST_TIMEOUT_MS);
    if (res === null) {
      this.invalidateSessionEnvCache();
    }
    return res;
  }

  private matchTrackedApp(pid: number, appId: string): TrackedExternalApp | null {
    // 1. Direct PID or process-tree ancestry match
    if (pid > 1) {
      const ancestry = readProcessAncestry(pid);
      for (const app of this.trackedBySlug.values()) {
        if (app.pid > 1 && (app.pid === pid || ancestry.has(app.pid))) {
          return app;
        }
      }
    }
    // 2. Match explicit webapp class/app_id `xploreos-webapp-<slug>`
    const webappMatch = /^xploreos-webapp-([a-z0-9-]+)$/i.exec(appId);
    if (webappMatch) {
      const bySlug = this.trackedBySlug.get(webappMatch[1].toLowerCase());
      if (bySlug) return bySlug;
    }
    // 3. Match expected app_id pattern for known runners
    for (const app of this.trackedBySlug.values()) {
      if (app.expectedAppIdPattern && app.expectedAppIdPattern.test(appId)) {
        return app;
      }
    }
    return null;
  }

  private inferWindowIdentity(
    node: SwayTreeNode,
    workspace: number
  ): { slug: string; title: string; appId?: string; iconUrl?: string } {
    const rawAppId = (node.app_id || node.window_properties?.class || node.window_properties?.instance || '').trim();
    const rawTitle = (node.name || node.window_properties?.title || rawAppId || 'Explorer App').trim();
    const pid = Number(node.pid ?? 0);

    const tracked = this.matchTrackedApp(pid, rawAppId);
    if (tracked) {
      return {
        slug: tracked.slug,
        title: rawTitle || tracked.title,
        appId: rawAppId || undefined,
        iconUrl: tracked.iconUrl,
      };
    }

    const webappMatch = /^xploreos-webapp-([a-z0-9-]+)$/i.exec(rawAppId);
    if (webappMatch) {
      return {
        slug: webappMatch[1].toLowerCase(),
        title: rawTitle,
        appId: rawAppId,
      };
    }

    if (/tuxpaint/i.test(rawAppId) || /tux\s*paint/i.test(rawTitle)) {
      return {
        slug: 'tuxpaint',
        title: rawTitle || 'Tux Paint',
        appId: rawAppId || 'org.tuxpaint.Tuxpaint',
        iconUrl: '/assets/icon-paint.jpg',
      };
    }

    if (/gcompris/i.test(rawAppId) || /gcompris/i.test(rawTitle)) {
      return {
        slug: 'gcompris',
        title: rawTitle || 'GCompris',
        appId: rawAppId || 'org.kde.gcompris',
      };
    }

    if (/gamescope|duckstation/i.test(rawAppId)) {
      return {
        slug: `retro-ws${workspace}`,
        title: rawTitle || 'Retro Game',
        appId: rawAppId,
      };
    }

    return {
      slug: slugifySafe(rawAppId || rawTitle),
      title: rawTitle,
      appId: rawAppId || undefined,
    };
  }

  async listExternalWindows(): Promise<UnifiedWindowEntry[]> {
    if (!this.isAvailable()) {
      const list = [...this.mockWindows.values()];
      this.cachedWindows = list;
      return list;
    }

    const raw = await this.sendIpc(SWAY_IPC_TYPE.GET_TREE);
    if (!raw) return [...this.cachedWindows];

    let tree: SwayTreeNode;
    try {
      tree = JSON.parse(raw) as SwayTreeNode;
    } catch {
      return [...this.cachedWindows];
    }

    const results: UnifiedWindowEntry[] = [];

    const walk = (node: SwayTreeNode, currentWorkspace: number): void => {
      let ws = currentWorkspace;
      if (node.type === 'workspace') {
        if (node.name === '__i3_scratch') return;
        if (typeof node.num === 'number' && node.num > 0) {
          ws = node.num;
        } else if (node.name) {
          const parsed = Number.parseInt(node.name, 10);
          if (Number.isFinite(parsed) && parsed > 0) ws = parsed;
        }
      }

      const childNodes = node.nodes ?? [];
      const floatingNodes = node.floating_nodes ?? [];
      const isLeafWindow =
        (node.type === 'con' || node.type === 'floating_con') &&
        childNodes.length === 0 &&
        (Boolean(node.pid && node.pid > 0) || Boolean(node.app_id) || Boolean(node.window_properties?.class));

      if (isLeafWindow && typeof node.id === 'number') {
        const appId = (node.app_id || node.window_properties?.class || '').trim();
        const title = (node.name || node.window_properties?.title || '').trim();
        if (!isShellSurface(appId, title, ws)) {
          const identity = this.inferWindowIdentity(node, ws);
          results.push({
            id: `sway-${node.id}`,
            source: 'wayland',
            slug: identity.slug,
            title: identity.title,
            appId: identity.appId,
            pid: Math.max(0, Math.trunc(Number(node.pid ?? 0))),
            workspace: ws,
            focused: Boolean(node.focused),
            minimized: false,
            frozen: this.frozenSlugs.has(identity.slug),
            ...(identity.iconUrl ? { iconUrl: identity.iconUrl } : {}),
          });
        }
      }

      for (const child of childNodes) walk(child, ws);
      for (const fl of floatingNodes) walk(fl, ws);
    };

    walk(tree, 1);
    this.cachedWindows = results;
    return results;
  }

  async getActiveWorkspace(): Promise<number> {
    if (!this.isAvailable()) {
      return this.cachedActiveWorkspace;
    }

    const raw = await this.sendIpc(SWAY_IPC_TYPE.GET_WORKSPACES);
    if (!raw) return this.cachedActiveWorkspace;

    try {
      const workspaces = JSON.parse(raw) as SwayWorkspaceNode[];
      const focused =
        workspaces.find((w) => w.focused) ?? workspaces.find((w) => w.visible);
      if (focused) {
        const num =
          typeof focused.num === 'number' && focused.num > 0
            ? focused.num
            : Number.parseInt(focused.name ?? '1', 10) || 1;
        this.cachedActiveWorkspace = num;
        return num;
      }
    } catch {
      // Keep last known workspace
    }
    return this.cachedActiveWorkspace;
  }

  async getPrimaryOutputGeometry(): Promise<SwayOutputGeometry> {
    const fallback: SwayOutputGeometry = { width: 2560, height: 1600, scale: 2 };
    if (!this.isAvailable()) return fallback;

    const raw = await this.sendIpc(SWAY_IPC_TYPE.GET_OUTPUTS);
    if (!raw) return fallback;

    try {
      const outputs = JSON.parse(raw) as SwayOutputNode[];
      const active = outputs.filter((o) => o.active);
      const chosen = active.find((o) => o.focused) ?? active[0];
      if (!chosen) return fallback;

      const scale =
        typeof chosen.scale === 'number' && chosen.scale > 0 ? chosen.scale : 2;
      const modeW = Number(chosen.current_mode?.width ?? 0);
      const modeH = Number(chosen.current_mode?.height ?? 0);
      if (modeW >= 640 && modeH >= 480) {
        return { width: Math.round(modeW), height: Math.round(modeH), scale };
      }
      const rectW = Number(chosen.rect?.width ?? 0);
      const rectH = Number(chosen.rect?.height ?? 0);
      if (rectW >= 320 && rectH >= 240) {
        return {
          width: Math.round(rectW * scale),
          height: Math.round(rectH * scale),
          scale,
        };
      }
    } catch {
      // Fallback to 13" Retina baseline
    }
    return fallback;
  }

  async setNativeBarVisible(visible: boolean): Promise<boolean> {
    this.lastBarVisible = visible;
    if (!this.isAvailable()) return true;
    const mode = visible ? 'dock' : 'hide';
    const out = await this.sendIpc(SWAY_IPC_TYPE.RUN_COMMAND, `bar ${this.barId} mode ${mode}`);
    return out !== null;
  }

  async focusWorkspace(num: number): Promise<boolean> {
    const target = Math.max(1, Math.min(10, Math.trunc(num)));
    this.cachedActiveWorkspace = target;
    const showBar = target >= 2;

    if (!this.isAvailable()) {
      for (const win of this.mockWindows.values()) {
        win.focused = target >= 2 && win.workspace === target;
      }
      this.syncMockSnapshotAndEmit();
      return true;
    }

    const cmd = `workspace number ${target}; bar ${this.barId} mode ${showBar ? 'dock' : 'hide'}`;
    this.lastBarVisible = showBar;
    const out = await this.sendIpc(SWAY_IPC_TYPE.RUN_COMMAND, cmd);
    return out !== null;
  }

  async focusWindow(opts: { id?: string; slug?: string; workspace?: number }): Promise<boolean> {
    const windows = await this.listExternalWindows();
    const match = windows.find(
      (w) =>
        (opts.id && w.id === opts.id) ||
        (opts.slug && w.slug === opts.slug)
    );

    if (!this.isAvailable()) {
      const targetWs = match?.workspace ?? opts.workspace ?? 2;
      this.cachedActiveWorkspace = targetWs;
      for (const win of this.mockWindows.values()) {
        win.focused = Boolean(match && win.id === match.id);
      }
      this.syncMockSnapshotAndEmit();
      return Boolean(match || opts.workspace);
    }

    const targetWs = match?.workspace ?? opts.workspace ?? 2;
    const conIdMatch = /^sway-(\d+)$/.exec(match?.id ?? opts.id ?? '');
    if (conIdMatch) {
      const conId = conIdMatch[1];
      const showBar = targetWs >= 2;
      this.lastBarVisible = showBar;
      this.cachedActiveWorkspace = targetWs;
      const out = await this.sendIpc(
        SWAY_IPC_TYPE.RUN_COMMAND,
        `[con_id=${conId}] focus; bar ${this.barId} mode ${showBar ? 'dock' : 'hide'}`
      );
      return out !== null;
    }

    if (opts.workspace) {
      return this.focusWorkspace(opts.workspace);
    }
    return false;
  }

  async returnHome(): Promise<boolean> {
    this.cachedActiveWorkspace = 1;
    if (!this.isAvailable()) {
      for (const win of this.mockWindows.values()) {
        win.focused = false;
      }
      this.syncMockSnapshotAndEmit();
      return true;
    }

    this.lastBarVisible = false;
    const out = await this.sendIpc(
      SWAY_IPC_TYPE.RUN_COMMAND,
      `workspace number 1; bar ${this.barId} mode hide; [app_id="xploreos-shell"] focus`
    );
    return out !== null;
  }

  private resolveRunnerCommand(
    manifest: AppManifest,
    profileId: string
  ): { runnerPath: string; args: string[]; expectedAppIdPattern?: RegExp } {
    if (manifest.runner === 'flatpak') {
      const appId = manifest.flatpak?.appId || manifest.slug;
      const extraArgs = manifest.flatpak?.args ?? [];
      const expectedAppIdPattern =
        /tuxpaint/i.test(appId)
          ? /tuxpaint/i
          : /gcompris/i.test(appId)
            ? /gcompris/i
            : new RegExp(appId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      return {
        runnerPath: path.join(this.runnerDir, 'flatpak-runner.sh'),
        args: [appId, ...extraArgs],
        expectedAppIdPattern,
      };
    }

    if (manifest.runner === 'retro') {
      if (!manifest.retro) {
        throw new Error(`Retro app '${manifest.slug}' is missing retro manifest configuration`);
      }
      const expectedAppIdPattern =
        manifest.retro.engine === 'psx' ? /duckstation/i : /^gamescope$/i;
      return {
        runnerPath: path.join(this.runnerDir, 'retro-runner.sh'),
        args: [
          manifest.retro.engine,
          manifest.slug,
          manifest.retro.mediaPath,
          manifest.retro.launchExe ?? '',
          profileId,
        ],
        expectedAppIdPattern,
      };
    }

    if (manifest.runner === 'webapp') {
      if (!manifest.webapp?.entryUrl) {
        throw new Error(`Webapp '${manifest.slug}' is missing webapp.entryUrl`);
      }
      const rawUrl = manifest.webapp.entryUrl;
      const entryUrl = rawUrl.startsWith('/')
        ? `http://127.0.0.1:${this.kidPort}${rawUrl}`
        : rawUrl;
      return {
        runnerPath: path.join(this.runnerDir, 'webapp-runner.sh'),
        args: [entryUrl, manifest.slug, profileId],
        expectedAppIdPattern: new RegExp(`^xploreos-webapp-${manifest.slug}$`, 'i'),
      };
    }

    throw new Error(`Runner '${manifest.runner}' is not an external Wayland runner`);
  }

  async launchExternalApp(
    manifest: AppManifest,
    profileId = 'child-explorer'
  ): Promise<{ pid: number; window?: UnifiedWindowEntry }> {
    const safeProfile = PROFILE_ID_RE.test(profileId) ? profileId : 'child-explorer';
    const { runnerPath, args, expectedAppIdPattern } = this.resolveRunnerCommand(manifest, safeProfile);

    // If an instance of this slug is already open, focus it cleanly instead of duplicating
    const existingWindows = await this.listExternalWindows();
    const existing = existingWindows.find((w) => w.slug === manifest.slug);
    if (existing) {
      await this.focusWindow({ id: existing.id, workspace: existing.workspace });
      return { pid: existing.pid || this.getTrackedPid(manifest.slug) || 0, window: existing };
    }

    const session = this.resolveKidSessionEnv();
    const canSpawnReal =
      !this.forceMock &&
      Boolean(session?.swaySock) &&
      existsSync(runnerPath);

    if (!canSpawnReal || !session) {
      const pid = this.mockPidSeq++;
      const mockWindow: UnifiedWindowEntry = {
        id: `mock-${manifest.slug}`,
        source: 'wayland',
        slug: manifest.slug,
        title: manifest.title,
        appId: manifest.flatpak?.appId ?? (manifest.runner === 'retro' ? 'gamescope' : `xploreos-webapp-${manifest.slug}`),
        pid,
        workspace: 2,
        focused: true,
        minimized: false,
        frozen: false,
        iconUrl: manifest.iconUrl,
      };
      for (const win of this.mockWindows.values()) {
        win.focused = false;
      }
      this.mockWindows.set(manifest.slug, mockWindow);
      this.trackedBySlug.set(manifest.slug, {
        slug: manifest.slug,
        title: manifest.title,
        pid,
        iconUrl: manifest.iconUrl,
        expectedAppIdPattern,
        launchedAtMs: Date.now(),
      });
      this.cachedActiveWorkspace = 2;
      this.syncMockSnapshotAndEmit();
      return { pid, window: mockWindow };
    }

    // Switch Sway to Workspace 2 and show the SpaceX/xAI top telemetry bar
    await this.focusWorkspace(2);

    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    const spawnEnv: NodeJS.ProcessEnv = {
      HOME: '/var/home/kid',
      USER: 'kid',
      LOGNAME: 'kid',
      PATH: '/usr/local/bin:/usr/bin:/bin',
      XDG_RUNTIME_DIR: session.runtimeDir,
      PIPEWIRE_RUNTIME_DIR: session.runtimeDir,
      DBUS_SESSION_BUS_ADDRESS: `unix:path=${session.runtimeDir}/bus`,
      XDG_SESSION_TYPE: 'wayland',
      XDG_CURRENT_DESKTOP: 'sway',
      GDK_BACKEND: 'wayland',
      QT_QPA_PLATFORM: 'wayland',
      MOZ_ENABLE_WAYLAND: '1',
      XPLOREOS_PROFILE_ID: safeProfile,
      ...(session.swaySock ? { SWAYSOCK: session.swaySock } : {}),
      ...(session.waylandDisplay ? { WAYLAND_DISPLAY: session.waylandDisplay } : {}),
      ...(session.x11Display ? { DISPLAY: session.x11Display } : {}),
    };

    const child = spawn(runnerPath, args, {
      detached: true,
      stdio: 'ignore',
      env: spawnEnv,
      ...(isRoot ? { uid: session.uid, gid: session.gid } : {}),
    });

    const pid = child.pid ?? 0;
    if (pid > 0) {
      this.trackedBySlug.set(manifest.slug, {
        slug: manifest.slug,
        title: manifest.title,
        pid,
        iconUrl: manifest.iconUrl,
        expectedAppIdPattern,
        launchedAtMs: Date.now(),
      });
      child.once('exit', () => {
        const cur = this.trackedBySlug.get(manifest.slug);
        if (cur && cur.pid === pid) {
          this.trackedBySlug.delete(manifest.slug);
          this.frozenSlugs.delete(manifest.slug);
        }
      });
    }
    child.unref();

    // Brief readiness check so fast-starting apps return their Sway window entry immediately
    await new Promise((resolve) => setTimeout(resolve, 250));
    const windows = await this.listExternalWindows();
    const matched = windows.find((w) => w.slug === manifest.slug || (pid > 0 && w.pid === pid));
    return { pid, ...(matched ? { window: matched } : {}) };
  }

  private terminatePid(pid: number): void {
    if (process.platform !== 'linux' || pid <= 1) return;
    // Wake first if frozen by SIGSTOP so SIGTERM is delivered immediately
    try {
      process.kill(-pid, 'SIGCONT');
    } catch {
      try {
        process.kill(pid, 'SIGCONT');
      } catch {
        // Process may already have exited
      }
    }
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        // Process already gone
      }
    }
  }

  async closeExternalApp(opts: { id?: string; pid?: number; slug?: string }): Promise<boolean> {
    const windows = await this.listExternalWindows();
    const matchedWindow = windows.find(
      (w) =>
        (opts.id && w.id === opts.id) ||
        (opts.slug && w.slug === opts.slug) ||
        (opts.pid && opts.pid > 0 && w.pid === opts.pid)
    );

    const slug = opts.slug ?? matchedWindow?.slug;
    const tracked = slug ? this.trackedBySlug.get(slug) : undefined;
    const pid = opts.pid || tracked?.pid || matchedWindow?.pid || 0;

    if (!this.isAvailable()) {
      const removed = slug ? this.mockWindows.delete(slug) : false;
      if (slug) {
        this.trackedBySlug.delete(slug);
        this.frozenSlugs.delete(slug);
      }
      if (this.mockWindows.size === 0) {
        this.cachedActiveWorkspace = 1;
      }
      this.syncMockSnapshotAndEmit();
      return removed || Boolean(matchedWindow);
    }

    let acted = false;
    const conIdMatch = /^sway-(\d+)$/.exec(matchedWindow?.id ?? opts.id ?? '');
    if (conIdMatch) {
      const out = await this.sendIpc(SWAY_IPC_TYPE.RUN_COMMAND, `[con_id=${conIdMatch[1]}] kill`);
      if (out !== null) acted = true;
    }

    if (pid > 1) {
      this.terminatePid(pid);
      acted = true;
    }

    if (slug) {
      this.trackedBySlug.delete(slug);
      this.frozenSlugs.delete(slug);
    }

    // Give Sway a short moment to close the surface, then return home if workspace 2 is empty
    await new Promise((resolve) => setTimeout(resolve, 150));
    const remaining = await this.listExternalWindows();
    if (remaining.length === 0) {
      await this.returnHome();
    }
    return acted;
  }

  private syncMockSnapshotAndEmit(): void {
    const windows = [...this.mockWindows.values()];
    this.cachedWindows = windows;
    this.emitIfChanged(windows, this.cachedActiveWorkspace);
  }

  private emitIfChanged(windows: UnifiedWindowEntry[], activeWorkspace: number): void {
    const signature = JSON.stringify({ activeWorkspace, windows });
    if (signature === this.lastEmitSignature) return;
    this.lastEmitSignature = signature;
    if (this.onChangeCallback) {
      try {
        this.onChangeCallback(windows, activeWorkspace);
      } catch (err) {
        console.warn('[xploreos-sway] onChange listener failed:', err);
      }
    }
  }

  private async syncFromSway(): Promise<void> {
    if (this.syncInFlight) {
      this.syncPending = true;
      return;
    }
    this.syncInFlight = true;
    try {
      const [windows, activeWorkspace] = await Promise.all([
        this.listExternalWindows(),
        this.getActiveWorkspace(),
      ]);
      const shouldShowBar = activeWorkspace >= 2;
      if (this.lastBarVisible !== shouldShowBar) {
        await this.setNativeBarVisible(shouldShowBar);
      }
      this.emitIfChanged(windows, activeWorkspace);
    } finally {
      this.syncInFlight = false;
      if (this.syncPending && this.subscriberActive) {
        this.syncPending = false;
        void this.syncFromSway();
      }
    }
  }

  private scheduleDebouncedSync(): void {
    if (!this.subscriberActive) return;
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
    }
    this.syncDebounceTimer = setTimeout(() => {
      this.syncDebounceTimer = null;
      void this.syncFromSway();
    }, IPC_EVENT_DEBOUNCE_MS);
    this.syncDebounceTimer.unref?.();
  }

  private scheduleReconnect(): void {
    if (!this.subscriberActive || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connectSubscriber();
    }, IPC_RECONNECT_BACKOFF_MS);
    this.reconnectTimer.unref?.();
  }

  private teardownSubscriberSocket(): void {
    const sock = this.subscriberSocket;
    this.subscriberSocket = null;
    this.subscriberRxBuf = Buffer.alloc(0);
    if (sock) {
      try {
        sock.removeAllListeners();
        sock.destroy();
      } catch {
        // Ignore teardown errors
      }
    }
  }

  private connectSubscriber(): void {
    if (!this.subscriberActive || this.subscriberSocket) return;
    const session = this.resolveKidSessionEnv();
    if (!session?.swaySock) {
      this.scheduleReconnect();
      return;
    }

    let sock: net.Socket;
    try {
      sock = net.createConnection(session.swaySock);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.subscriberSocket = sock;
    this.subscriberRxBuf = Buffer.alloc(0);
    sock.unref?.();

    sock.on('connect', () => {
      if (!this.subscriberActive || this.subscriberSocket !== sock) {
        this.teardownSubscriberSocket();
        return;
      }
      try {
        sock.write(
          encodeSwayIpcMessage(
            SWAY_IPC_TYPE.SUBSCRIBE,
            JSON.stringify(['window', 'workspace'])
          )
        );
      } catch {
        this.teardownSubscriberSocket();
        this.scheduleReconnect();
        return;
      }
      // Perform one initial binary sync to populate cache & bar mode
      void this.syncFromSway();
    });

    sock.on('data', (chunk: Buffer) => {
      if (this.subscriberSocket !== sock) return;
      this.subscriberRxBuf =
        this.subscriberRxBuf.length > 0 ? Buffer.concat([this.subscriberRxBuf, chunk]) : chunk;
      const { frames, remainder } = decodeSwayIpcFrames(this.subscriberRxBuf);
      this.subscriberRxBuf = remainder;

      let needsSync = false;
      for (const frame of frames) {
        if (frame.type === SWAY_IPC_EVENT.SHUTDOWN) {
          this.teardownSubscriberSocket();
          this.scheduleReconnect();
          return;
        }
        if (
          frame.type === SWAY_IPC_EVENT.WINDOW ||
          frame.type === SWAY_IPC_EVENT.WORKSPACE
        ) {
          needsSync = true;
        }
      }
      if (needsSync) {
        this.scheduleDebouncedSync();
      }
    });

    sock.on('error', () => {
      this.invalidateSessionEnvCache();
      if (this.subscriberSocket === sock) {
        this.teardownSubscriberSocket();
      }
      this.scheduleReconnect();
    });

    sock.on('close', () => {
      this.invalidateSessionEnvCache();
      if (this.subscriberSocket === sock) {
        this.teardownSubscriberSocket();
      }
      this.scheduleReconnect();
    });
  }

  startPolling(
    onChange: (windows: UnifiedWindowEntry[], activeWorkspace: number) => void
  ): void {
    this.onChangeCallback = onChange;
    if (this.subscriberActive || this.forceMock) return;
    this.subscriberActive = true;
    this.connectSubscriber();
  }

  stopPolling(): void {
    this.subscriberActive = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
      this.syncDebounceTimer = null;
    }
    this.teardownSubscriberSocket();
    this.onChangeCallback = null;
  }
}
