import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

export function newestMatchingEntry(dir: string, predicate: (name: string) => boolean): string | null {
  try {
    const names = readdirSync(dir).filter(predicate);
    if (names.length === 0) return null;
    let bestPath: string | null = null;
    let bestMtime = -1;
    for (const name of names) {
      const full = path.join(dir, name);
      try {
        const st = statSync(full);
        if (st.mtimeMs >= bestMtime) {
          bestMtime = st.mtimeMs;
          bestPath = full;
        }
      } catch {
        // Ignore racing socket deletion
      }
    }
    return bestPath;
  } catch {
    return null;
  }
}

export function findHeadlessSockets(runtimeDir: string): {
  waylandDisplay: string | null;
  swaySock: string | null;
} {
  if (!existsSync(runtimeDir)) {
    return { waylandDisplay: null, swaySock: null };
  }
  const waylandPath = newestMatchingEntry(
    runtimeDir,
    (name) => name.startsWith('wayland-') && !name.endsWith('.lock')
  );
  const swaySock = newestMatchingEntry(
    runtimeDir,
    (name) => name.startsWith('sway-ipc.') && name.endsWith('.sock')
  );
  return {
    waylandDisplay: waylandPath ? path.basename(waylandPath) : null,
    swaySock,
  };
}

export async function waitForHeadlessSockets(
  runtimeDir: string,
  waitForSocketsMs: number
): Promise<{ waylandDisplay: string | null; swaySock: string | null }> {
  const immediate = findHeadlessSockets(runtimeDir);
  if (immediate.waylandDisplay || waitForSocketsMs <= 0) {
    return immediate;
  }
  const deadline = Date.now() + waitForSocketsMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 150));
    const found = findHeadlessSockets(runtimeDir);
    if (found.waylandDisplay) return found;
  }
  return findHeadlessSockets(runtimeDir);
}

export function resolveWayvncBin(binaryExists: (binPath: string) => boolean): string {
  for (const candidate of ['/usr/bin/wayvnc', '/usr/local/bin/wayvnc']) {
    if (binaryExists(candidate)) return candidate;
  }
  return 'wayvnc';
}

export async function waitForLocalPort(
  port: number,
  platform: NodeJS.Platform,
  waitForSocketsMs: number,
  timeoutMs = 2_000
): Promise<void> {
  if (platform !== 'linux' || waitForSocketsMs <= 0) return;
  const net = await import('node:net');
  const deadline = Date.now() + Math.min(timeoutMs, waitForSocketsMs);
  while (Date.now() < deadline) {
    const open = await new Promise<boolean>((resolve) => {
      const sock = net.createConnection({ host: '127.0.0.1', port });
      const finish = (ok: boolean) => {
        sock.removeAllListeners();
        try {
          sock.destroy();
        } catch {
          // ignore
        }
        resolve(ok);
      };
      sock.setTimeout(200, () => finish(false));
      sock.once('connect', () => finish(true));
      sock.once('error', () => finish(false));
    });
    if (open) return;
    await new Promise((r) => setTimeout(r, 120));
  }
}

export async function launchRemoteWayvncProcess(opts: {
  runtimeDir: string;
  authVncPort: number;
  platform: NodeJS.Platform;
  waitForSocketsMs: number;
  binaryExists: (binPath: string) => boolean;
  spawnProcess: import('./types.js').GrokbotSessionProcessSpawner;
  onError: (msg: string) => void;
  onExit: (child: import('./types.js').SpawnedProcessLike, code: number | null) => void;
}): Promise<import('./types.js').SpawnedProcessLike> {
  const sockets = await waitForHeadlessSockets(opts.runtimeDir, opts.waitForSocketsMs);
  const wayvncBin = resolveWayvncBin(opts.binaryExists);
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    HOME: process.env.HOME ?? '/root',
    XDG_RUNTIME_DIR: opts.runtimeDir,
    WAYLAND_DISPLAY: sockets.waylandDisplay ?? 'wayland-1',
    ...(sockets.swaySock ? { SWAYSOCK: sockets.swaySock } : {}),
  };
  const child = opts.spawnProcess(wayvncBin, ['127.0.0.1', String(opts.authVncPort)], {
    env,
    stdio: 'ignore',
  });
  child.on?.('error', (err) => {
    opts.onError(`Remote auth display failed: ${err instanceof Error ? err.message : String(err)}`);
  });
  child.on?.('exit', (code) => {
    opts.onExit(child, typeof code === 'number' ? code : null);
  });
  await waitForLocalPort(opts.authVncPort, opts.platform, opts.waitForSocketsMs, 2_000);
  return child;
}

export function launchLocalDisplayAuthProcess(opts: {
  profileDir: string;
  runtimeDir: string;
  runnerScriptPath: string;
  swayIpc?: import('./types.js').GrokbotSwayAdapterLike;
  spawnProcess: import('./types.js').GrokbotSessionProcessSpawner;
  onExit: (child: import('./types.js').SpawnedProcessLike) => void;
}): import('./types.js').SpawnedProcessLike | null {
  const kidEnv = opts.swayIpc?.resolveKidSessionEnv?.();
  if (!kidEnv?.waylandDisplay) return null;
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
    HOME: process.env.HOME ?? '/root',
    XDG_CONFIG_HOME: opts.profileDir,
    XPLOREOS_GROKBOT_PROFILE_DIR: opts.profileDir,
    XPLOREOS_GROKBOT_RUNTIME_DIR: opts.runtimeDir,
    XDG_RUNTIME_DIR: kidEnv.runtimeDir,
    WAYLAND_DISPLAY: kidEnv.waylandDisplay,
    ...(kidEnv.swaySock ? { SWAYSOCK: kidEnv.swaySock } : {}),
  };
  const child = opts.spawnProcess(opts.runnerScriptPath, ['--local-auth'], {
    env,
    stdio: 'ignore',
    detached: true,
  });
  child.on?.('exit', () => {
    opts.onExit(child);
  });
  return child;
}
