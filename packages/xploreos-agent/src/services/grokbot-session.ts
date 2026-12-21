import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  GrokbotSessionStatusSchema,
  type GrokbotConfig,
  type GrokbotSessionStatus,
  type ShellWsEvent,
} from '@xploreos/shared';
import type { GrokBotCliProbeResult } from './grokbot-cli-adapter.js';
import type { GrokbotConfigUpdateInput } from './grokbot-bridge.js';

export const DEFAULT_GROKBOT_PROFILE_DIR = '/var/lib/xploreos/grokbot-profile';
export const DEFAULT_GROKBOT_RUNTIME_DIR = '/run/xploreos-grokbot';
export const DEFAULT_GROKBOT_AUTH_VNC_PORT = 5910;
export const DEFAULT_GROKBOT_AUTH_TIMEOUT_MS = 10 * 60_000;
export const DEFAULT_GROKBOT_POLL_INTERVAL_MS = 3_000;
export const DEFAULT_GROKBOT_STATUS_CACHE_TTL_MS = 15_000;
export const GROKBOT_AUTH_STREAM_WS_PATH = '/ws/admin/grokbot-auth';

export interface GrokbotSessionCommandResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export type GrokbotSessionExecRunner = (
  cmd: string,
  args: string[],
  options?: { timeoutMs?: number; env?: NodeJS.ProcessEnv }
) => Promise<GrokbotSessionCommandResult>;

export interface SpawnedProcessLike {
  pid?: number;
  killed?: boolean;
  exitCode?: number | null;
  kill: (signal?: NodeJS.Signals | number) => boolean;
  on?: (event: string, listener: (...args: unknown[]) => void) => unknown;
}

export type GrokbotSessionProcessSpawner = (
  cmd: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv; stdio?: 'ignore' | ['ignore', 'pipe', 'pipe']; detached?: boolean }
) => SpawnedProcessLike;

export interface GrokbotBridgeAdapterLike {
  probeCli: () => Promise<GrokBotCliProbeResult>;
  getPublicConfig: () => GrokbotConfig;
  updateConfig: (input: GrokbotConfigUpdateInput) => Promise<GrokbotConfig>;
}

export interface GrokbotSwayAdapterLike {
  resolveKidSessionEnv?: () => {
    uid: number;
    gid: number;
    runtimeDir: string;
    swaySock: string | null;
    waylandDisplay: string | null;
  } | null;
  focusWorkspace?: (num: number) => Promise<boolean>;
  setNativeBarVisible?: (visible: boolean) => Promise<boolean>;
  returnHome?: () => Promise<boolean>;
}

export interface GrokbotSessionServiceOptions {
  profileDir?: string;
  runtimeDir?: string;
  authVncPort?: number;
  authTimeoutMs?: number;
  pollIntervalMs?: number;
  statusCacheTtlMs?: number;
  serviceName?: string;
  runnerScriptPath?: string;
  platform?: NodeJS.Platform;
  grokbotBridge: GrokbotBridgeAdapterLike;
  swayIpc?: GrokbotSwayAdapterLike;
  broadcastShellEvent?: (event: ShellWsEvent) => void;
  execRunner?: GrokbotSessionExecRunner;
  spawnProcess?: GrokbotSessionProcessSpawner;
  binaryExists?: (binPath: string) => boolean;
  recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  waitForSocketsMs?: number;
}

interface ClientMetaInfo {
  appInstalled: boolean;
  appVersion: string | null;
  kind: 'native' | 'chromium-fallback' | 'none';
  binPath: string | null;
}

const EXPIRED_ERROR_RE =
  /expired|unauthoriz|unusable|revoked|401|invalid[\s_-]?token|incomplete[\s_-]?credentials|missing_safe_storage|account_changed/i;

function defaultExecRunner(
  cmd: string,
  args: string[],
  options?: { timeoutMs?: number; env?: NodeJS.ProcessEnv }
): Promise<GrokbotSessionCommandResult> {
  const timeoutMs = options?.timeoutMs ?? 8_000;
  return new Promise<GrokbotSessionCommandResult>((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    let child;
    try {
      child = spawn(cmd, args, {
        env: options?.env ?? process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (err) {
      resolve({
        exitCode: 127,
        stdout: '',
        stderr: err instanceof Error ? err.message : String(err),
        timedOut: false,
      });
      return;
    }

    const timer = setTimeout(() => {
      timedOut = true;
      if (child.exitCode === null && !child.killed) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
    }, timeoutMs);
    timer.unref?.();

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < 256 * 1024) stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 256 * 1024) stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ exitCode: 127, stdout, stderr: err.message, timedOut });
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ exitCode: code, stdout, stderr, timedOut });
    });
  });
}

function defaultProcessSpawner(
  cmd: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv; stdio?: 'ignore' | ['ignore', 'pipe', 'pipe']; detached?: boolean }
): SpawnedProcessLike {
  return spawn(cmd, args, {
    env: options.env ?? process.env,
    stdio: options.stdio ?? 'ignore',
    detached: Boolean(options.detached),
    windowsHide: true,
  });
}

function newestMatchingEntry(dir: string, predicate: (name: string) => boolean): string | null {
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

function readJsonFileSafe<T>(filePath: string): T | null {
  try {
    if (!existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function classifyAuthFromProbe(
  probe: GrokBotCliProbeResult | null,
  cfg: GrokbotConfig,
  probeError: string | null
): {
  cliHealthy: boolean;
  authState: GrokbotSessionStatus['authState'];
  error: string | null;
} {
  if (!probe) {
    const err = probeError || 'Unable to probe grok-bot-cli';
    return {
      cliHealthy: false,
      authState: EXPIRED_ERROR_RE.test(err) ? 'expired' : 'needs_login',
      error: err,
    };
  }

  const sessionError = probe.appSessionError || null;
  const combinedError = sessionError || probe.error || probeError || null;

  const hasUsableSession = Boolean(probe.appSessionUsable || probe.gatewayAuthPresent);
  const hasConfiguredLiveCreds = Boolean(
    cfg.hasCredentials && probe.available && probe.doctorOk && !sessionError && !probe.error
  );

  if (probe.available && (hasUsableSession || hasConfiguredLiveCreds)) {
    return {
      cliHealthy: true,
      authState: 'authenticated',
      error: null,
    };
  }

  if (
    probe.appSessionPresent ||
    (combinedError && EXPIRED_ERROR_RE.test(combinedError))
  ) {
    return {
      cliHealthy: false,
      authState: 'expired',
      error: combinedError || 'Grokbot Thick Client session expired or unreadable',
    };
  }

  return {
    cliHealthy: false,
    authState: 'needs_login',
    error: combinedError,
  };
}

export class GrokbotSessionService {
  readonly profileDir: string;
  readonly runtimeDir: string;
  readonly authVncPort: number;
  readonly authTimeoutMs: number;
  readonly pollIntervalMs: number;

  private readonly statusCacheTtlMs: number;
  private readonly serviceName: string;
  private readonly runnerScriptPath: string;
  private readonly platform: NodeJS.Platform;
  private readonly grokbotBridge: GrokbotBridgeAdapterLike;
  private readonly swayIpc?: GrokbotSwayAdapterLike;
  private readonly broadcastShellEvent?: (event: ShellWsEvent) => void;
  private readonly execRunner: GrokbotSessionExecRunner;
  private readonly spawnProcess: GrokbotSessionProcessSpawner;
  private readonly binaryExists: (binPath: string) => boolean;
  private readonly recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  private readonly waitForSocketsMs: number;

  private activeAuthMode: GrokbotSessionStatus['activeAuthMode'] = 'none';
  private lastAuthError: string | null = null;
  private cachedStatus: GrokbotSessionStatus | null = null;
  private lastCheckedAtMs = 0;
  private inflightProbe: Promise<GrokbotSessionStatus> | null = null;
  private mockServiceState: GrokbotSessionStatus['serviceState'] = 'running';

  private wayvncProcess: SpawnedProcessLike | null = null;
  private localAuthProcess: SpawnedProcessLike | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private timeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private pollInFlight = false;

  constructor(options: GrokbotSessionServiceOptions) {
    this.profileDir =
      options.profileDir ??
      process.env.XPLOREOS_GROKBOT_PROFILE_DIR ??
      DEFAULT_GROKBOT_PROFILE_DIR;
    this.runtimeDir =
      options.runtimeDir ??
      process.env.XPLOREOS_GROKBOT_RUNTIME_DIR ??
      DEFAULT_GROKBOT_RUNTIME_DIR;
    this.authVncPort = options.authVncPort ?? DEFAULT_GROKBOT_AUTH_VNC_PORT;
    this.authTimeoutMs = options.authTimeoutMs ?? DEFAULT_GROKBOT_AUTH_TIMEOUT_MS;
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_GROKBOT_POLL_INTERVAL_MS;
    this.statusCacheTtlMs = options.statusCacheTtlMs ?? DEFAULT_GROKBOT_STATUS_CACHE_TTL_MS;
    this.serviceName = options.serviceName ?? 'xploreos-grokbot-app.service';
    if (options.runnerScriptPath) {
      this.runnerScriptPath = options.runnerScriptPath;
    } else {
      const runnersDir = process.env.XPLOREOS_RUNNERS_DIR?.trim() || '/usr/local/libexec/xploreos';
      const localCandidate = path.join(runnersDir, 'launch-grokbot-client.sh');
      this.runnerScriptPath = (options.binaryExists ?? existsSync)(localCandidate)
        ? localCandidate
        : '/usr/libexec/xploreos/launch-grokbot-client.sh';
    }
    this.platform = options.platform ?? process.platform;
    this.grokbotBridge = options.grokbotBridge;
    this.swayIpc = options.swayIpc;
    this.broadcastShellEvent = options.broadcastShellEvent;
    this.execRunner = options.execRunner ?? defaultExecRunner;
    this.spawnProcess = options.spawnProcess ?? defaultProcessSpawner;
    this.binaryExists = options.binaryExists ?? existsSync;
    this.recordLog = options.recordLog;
    this.waitForSocketsMs = options.waitForSocketsMs ?? 4_000;
  }

  getVncTarget(): { host: string; port: number } | null {
    if (this.activeAuthMode !== 'remote_stream') return null;
    return { host: '127.0.0.1', port: this.authVncPort };
  }

  getActiveAuthMode(): GrokbotSessionStatus['activeAuthMode'] {
    return this.activeAuthMode;
  }

  private async ensureProfileDirPermissions(): Promise<void> {
    const grokBotSubDir = path.join(this.profileDir, 'Grok Bot');
    try {
      await fs.mkdir(this.profileDir, { recursive: true, mode: 0o700 });
      await fs.mkdir(grokBotSubDir, { recursive: true, mode: 0o700 });
      if (this.platform !== 'win32') {
        await fs.chmod(this.profileDir, 0o700).catch(() => {});
        await fs.chmod(grokBotSubDir, 0o700).catch(() => {});
      }
    } catch {
      // Best-effort in unprivileged dev environments
    }
  }

  private detectClientInfo(probeVersion: string | null): ClientMetaInfo {
    const desktopStatus = readJsonFileSafe<{ appVersion?: string }>(
      path.join(this.profileDir, 'Grok Bot', 'desktop-status.json')
    );
    const desktopVersion =
      typeof desktopStatus?.appVersion === 'string' && desktopStatus.appVersion.trim()
        ? desktopStatus.appVersion.trim()
        : null;

    const meta = readJsonFileSafe<{ kind?: string; binPath?: string | null; version?: string | null }>(
      path.join(this.runtimeDir, 'client-meta.json')
    );
    if (meta && (meta.kind === 'native' || meta.kind === 'chromium-fallback')) {
      return {
        appInstalled: true,
        appVersion: desktopVersion ?? (typeof meta.version === 'string' && meta.version.trim() ? meta.version.trim() : null),
        kind: meta.kind,
        binPath: typeof meta.binPath === 'string' ? meta.binPath : null,
      };
    }

    const explicitBin = process.env.XPLOREOS_GROKBOT_BIN?.trim();
    const nativeCandidates = [
      ...(explicitBin ? [explicitBin] : []),
      '/opt/grokbot/grok-bot',
      '/opt/grokbot/GrokBot',
      '/usr/lib/grokbot/grok-bot',
      '/usr/bin/grok-bot',
    ];
    const readVersionBeside = (candidate: string): string | null => {
      for (const verPath of [
        path.join(path.dirname(candidate), 'version'),
        '/opt/grokbot/version',
        '/usr/lib/grokbot/version',
      ]) {
        try {
          if (existsSync(verPath)) {
            const raw = readFileSync(verPath, 'utf8').split(/\r?\n/)[0]?.trim();
            if (raw) return raw;
          }
        } catch {
          // ignore
        }
      }
      return null;
    };
    for (const candidate of nativeCandidates) {
      if (this.binaryExists(candidate)) {
        return {
          appInstalled: true,
          appVersion: desktopVersion ?? readVersionBeside(candidate),
          kind: 'native',
          binPath: candidate,
        };
      }
    }

    // Check for /opt/grokbot/*.AppImage on Linux
    if (this.platform === 'linux') {
      try {
        if (existsSync('/opt/grokbot')) {
          const appImage = readdirSync('/opt/grokbot').find((f) => f.endsWith('.AppImage'));
          if (appImage) {
            return {
              appInstalled: true,
              appVersion: desktopVersion,
              kind: 'native',
              binPath: path.join('/opt/grokbot', appImage),
            };
          }
        }
      } catch {
        // ignore
      }
    }

    const chromiumCandidates = [
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
      '/usr/bin/google-chrome',
    ];
    for (const candidate of chromiumCandidates) {
      if (this.binaryExists(candidate)) {
        return {
          appInstalled: true,
          appVersion: desktopVersion ?? 'chromium-fallback',
          kind: 'chromium-fallback',
          binPath: candidate,
        };
      }
    }

    if (this.platform !== 'linux') {
      return {
        appInstalled: true,
        appVersion: desktopVersion ?? probeVersion ?? 'dev-mock',
        kind: 'chromium-fallback',
        binPath: null,
      };
    }

    return {
      appInstalled: false,
      appVersion: desktopVersion,
      kind: 'none',
      binPath: null,
    };
  }

  private async queryServiceState(): Promise<GrokbotSessionStatus['serviceState']> {
    if (this.platform !== 'linux') {
      return this.mockServiceState;
    }
    const res = await this.execRunner('systemctl', ['is-active', this.serviceName], { timeoutMs: 3_000 });
    const state = res.stdout.trim().toLowerCase();
    if (res.exitCode === 0 || state === 'active') return 'running';
    if (state === 'failed') return 'error';
    return 'stopped';
  }

  private buildStatus(params: {
    client: ClientMetaInfo;
    serviceState: GrokbotSessionStatus['serviceState'];
    authState: GrokbotSessionStatus['authState'];
    cliHealthy: boolean;
    error: string | null;
  }): GrokbotSessionStatus {
    const authStreamWsPath =
      this.activeAuthMode === 'remote_stream' ? GROKBOT_AUTH_STREAM_WS_PATH : null;
    return GrokbotSessionStatusSchema.parse({
      appInstalled: params.client.appInstalled,
      appVersion: params.client.appVersion,
      clientKind: params.client.kind,
      serviceState: params.serviceState,
      authState: params.authState,
      cliHealthy: params.cliHealthy,
      activeAuthMode: this.activeAuthMode,
      authStreamWsPath,
      lastCheckedAt: new Date().toISOString(),
      lastAuthError: params.error ?? this.lastAuthError,
    });
  }

  private broadcast(status: GrokbotSessionStatus): void {
    this.broadcastShellEvent?.({
      type: 'GROKBOT_SESSION_UPDATED',
      session: status,
    });
  }

  async getStatus(options?: {
    forceProbe?: boolean;
    probeOverride?: GrokBotCliProbeResult;
  }): Promise<GrokbotSessionStatus> {
    const now = Date.now();
    if (
      !options?.forceProbe &&
      !options?.probeOverride &&
      this.activeAuthMode === 'none' &&
      this.cachedStatus &&
      now - this.lastCheckedAtMs < this.statusCacheTtlMs
    ) {
      return { ...this.cachedStatus };
    }

    if (!options?.forceProbe && !options?.probeOverride && this.inflightProbe) {
      return this.inflightProbe;
    }

    const run = this.probeFreshStatus(options?.probeOverride);
    if (!options?.forceProbe && !options?.probeOverride) {
      this.inflightProbe = run.finally(() => {
        if (this.inflightProbe === run) this.inflightProbe = null;
      });
    }
    return run;
  }

  private async probeFreshStatus(
    probeOverride?: GrokBotCliProbeResult,
    skipPermissionCheck = false
  ): Promise<GrokbotSessionStatus> {
    if (this.platform === 'linux' && !skipPermissionCheck) {
      await this.ensureProfileDirPermissions();
    }

    let probe: GrokBotCliProbeResult | null = probeOverride ?? null;
    let probeErr: string | null = null;
    const [serviceState] = await Promise.all([
      this.queryServiceState(),
      probe
        ? Promise.resolve()
        : this.grokbotBridge
            .probeCli()
            .then((res) => {
              probe = res;
            })
            .catch((err) => {
              probeErr = err instanceof Error ? err.message : String(err);
            }),
    ]);

    const cfg = this.grokbotBridge.getPublicConfig();
    const classified = classifyAuthFromProbe(probe, cfg, probeErr);
    const client = this.detectClientInfo(probe?.version ?? null);

    if (classified.authState === 'authenticated' && classified.cliHealthy) {
      this.lastAuthError = null;
    }

    const status = this.buildStatus({
      client,
      serviceState,
      authState: classified.authState,
      cliHealthy: classified.cliHealthy,
      error: classified.error,
    });

    this.cachedStatus = status;
    this.lastCheckedAtMs = Date.now();
    return { ...status };
  }

  private async ensureServiceRunning(): Promise<GrokbotSessionStatus['serviceState']> {
    if (this.platform !== 'linux') {
      this.mockServiceState = 'running';
      return 'running';
    }
    const current = await this.queryServiceState();
    if (current === 'running') return 'running';
    await this.execRunner('systemctl', ['start', this.serviceName], { timeoutMs: 8_000 });
    return this.queryServiceState();
  }

  private signalSupervisorWake(): void {
    if (this.platform !== 'linux') return;
    try {
      const pidFile = path.join(this.runtimeDir, 'supervisor.pid');
      if (!existsSync(pidFile)) return;
      const pid = Number(readFileSync(pidFile, 'utf8').trim());
      if (Number.isInteger(pid) && pid > 1) {
        process.kill(pid, 'SIGUSR1');
      }
    } catch {
      // Supervisor may not be running yet or already exited
    }
  }

  private async setAuthActiveMarker(active: boolean): Promise<void> {
    const markerPath = path.join(this.runtimeDir, 'auth-active');
    try {
      if (active) {
        await fs.mkdir(this.runtimeDir, { recursive: true, mode: 0o700 });
        await fs.writeFile(markerPath, `${new Date().toISOString()}\n`, { encoding: 'utf8', mode: 0o600 });
      } else {
        await fs.rm(markerPath, { force: true });
      }
    } catch {
      // Best-effort in dev/non-root setups
    }
    this.signalSupervisorWake();
  }

  private async setLocalAuthActiveMarker(active: boolean): Promise<void> {
    const markerPath = path.join(this.runtimeDir, 'local-auth-active');
    try {
      if (active) {
        await fs.mkdir(this.runtimeDir, { recursive: true, mode: 0o700 });
        await fs.writeFile(markerPath, `${new Date().toISOString()}\n`, { encoding: 'utf8', mode: 0o600 });
      } else {
        await fs.rm(markerPath, { force: true });
      }
    } catch {
      // Best-effort in dev/non-root setups
    }
    this.signalSupervisorWake();
  }

  private async waitForBackgroundClientStopped(timeoutMs = 1_500): Promise<void> {
    if (this.platform !== 'linux' || this.waitForSocketsMs <= 0) return;
    const pidPath = path.join(this.runtimeDir, 'client.pid');
    const deadline = Date.now() + Math.min(timeoutMs, this.waitForSocketsMs);
    while (Date.now() < deadline) {
      if (!existsSync(pidPath)) return;
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  private findHeadlessSockets(): { waylandDisplay: string | null; swaySock: string | null } {
    if (!existsSync(this.runtimeDir)) {
      return { waylandDisplay: null, swaySock: null };
    }
    const waylandPath = newestMatchingEntry(
      this.runtimeDir,
      (name) => name.startsWith('wayland-') && !name.endsWith('.lock')
    );
    const swaySock = newestMatchingEntry(
      this.runtimeDir,
      (name) => name.startsWith('sway-ipc.') && name.endsWith('.sock')
    );
    return {
      waylandDisplay: waylandPath ? path.basename(waylandPath) : null,
      swaySock,
    };
  }

  private async waitForHeadlessSockets(): Promise<{ waylandDisplay: string | null; swaySock: string | null }> {
    const immediate = this.findHeadlessSockets();
    if (immediate.waylandDisplay || this.waitForSocketsMs <= 0) {
      return immediate;
    }
    const deadline = Date.now() + this.waitForSocketsMs;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 150));
      const found = this.findHeadlessSockets();
      if (found.waylandDisplay) return found;
    }
    return this.findHeadlessSockets();
  }

  private resolveWayvncBin(): string {
    for (const candidate of ['/usr/bin/wayvnc', '/usr/local/bin/wayvnc']) {
      if (this.binaryExists(candidate)) return candidate;
    }
    return 'wayvnc';
  }

  private clearAuthTimers(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.timeoutTimer) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
  }

  private terminateChild(proc: SpawnedProcessLike | null): void {
    if (!proc) return;
    if (proc.exitCode === null || proc.exitCode === undefined) {
      if (!proc.killed) {
        if (this.platform !== 'win32' && typeof proc.pid === 'number' && proc.pid > 1) {
          try {
            process.kill(-proc.pid, 'SIGTERM');
            return;
          } catch {
            // Fall through to direct child kill
          }
        }
        try {
          proc.kill('SIGTERM');
        } catch {
          // Already exited
        }
      }
    }
  }

  private startAuthTimers(): void {
    this.clearAuthTimers();

    this.pollTimer = setInterval(() => {
      void this.pollAuthProgress();
    }, this.pollIntervalMs);
    this.pollTimer.unref?.();

    this.timeoutTimer = setTimeout(() => {
      void this.handleAuthTimeout();
    }, this.authTimeoutMs);
    this.timeoutTimer.unref?.();
  }

  private async pollAuthProgress(): Promise<void> {
    if (this.pollInFlight || this.activeAuthMode === 'none') return;
    this.pollInFlight = true;
    try {
      const prevAuth = this.cachedStatus?.authState;
      const prevHealthy = this.cachedStatus?.cliHealthy;
      const status = await this.probeFreshStatus(undefined, true);
      if (this.getActiveAuthMode() === 'none') return;

      if (status.authState === 'authenticated' && status.cliHealthy) {
        this.recordLog?.('grokbot-session', 'info', 'Grokbot Thick Client authenticated; closing auth display cleanly');
        await this.stopAuth({ preserveStatus: status });
        return;
      }

      if (status.authState !== prevAuth || status.cliHealthy !== prevHealthy) {
        this.broadcast(status);
      }
    } finally {
      this.pollInFlight = false;
    }
  }

  private async handleAuthTimeout(): Promise<void> {
    if (this.activeAuthMode === 'none') return;
    this.lastAuthError = 'Sign-in session timed out after 10 minutes';
    this.recordLog?.('grokbot-session', 'warn', this.lastAuthError);
    await this.stopAuth({ keepError: true });
  }

  private async waitForLocalPort(port: number, timeoutMs = 2_000): Promise<void> {
    if (this.platform !== 'linux' || this.waitForSocketsMs <= 0) return;
    const net = await import('node:net');
    const deadline = Date.now() + Math.min(timeoutMs, this.waitForSocketsMs);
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

  async startAuth(mode: 'remote_stream' | 'local_display'): Promise<GrokbotSessionStatus> {
    if (this.activeAuthMode !== 'none') {
      await this.stopAuth({ silent: true });
    }

    this.lastAuthError = null;
    await this.ensureProfileDirPermissions();
    await this.ensureServiceRunning();

    if (mode === 'remote_stream') {
      await this.setAuthActiveMarker(true);
      if (this.platform === 'linux' && this.waitForSocketsMs > 0) {
        // Give the headless Sway supervisor a moment to power on HEADLESS-1 and unhide Grok Bot
        await new Promise((r) => setTimeout(r, 250));
      }

      if (this.platform === 'linux') {
        const sockets = await this.waitForHeadlessSockets();
        const wayvncBin = this.resolveWayvncBin();
        const waylandDisplay = sockets.waylandDisplay ?? 'wayland-1';
        const env: NodeJS.ProcessEnv = {
          PATH: process.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
          HOME: process.env.HOME ?? '/root',
          XDG_RUNTIME_DIR: this.runtimeDir,
          WAYLAND_DISPLAY: waylandDisplay,
          ...(sockets.swaySock ? { SWAYSOCK: sockets.swaySock } : {}),
        };

        // Bind strictly to 127.0.0.1 — NEVER exposed on LAN; reachable ONLY via :8443 authenticated WS proxy!
        const child = this.spawnProcess(
          wayvncBin,
          ['127.0.0.1', String(this.authVncPort)],
          { env, stdio: 'ignore' }
        );
        this.wayvncProcess = child;
        child.on?.('error', (err) => {
          const msg = err instanceof Error ? err.message : String(err);
          this.lastAuthError = `Remote auth display failed: ${msg}`;
        });
        child.on?.('exit', (code) => {
          if (this.wayvncProcess === child) {
            this.wayvncProcess = null;
            if (this.activeAuthMode === 'remote_stream' && code !== 0 && code !== null) {
              this.lastAuthError = `Auth display stream exited unexpectedly (code ${code})`;
            }
          }
        });
        await this.waitForLocalPort(this.authVncPort, 2_000);
      }

      this.activeAuthMode = 'remote_stream';
      this.recordLog?.(
        'grokbot-session',
        'info',
        `Started Grokbot remote auth stream on 127.0.0.1:${this.authVncPort} (WS ${GROKBOT_AUTH_STREAM_WS_PATH})`
      );
    } else {
      // Option B: Local Display Mode on dedicated Parent-locked Sway Workspace 9
      // Keep the top native bar VISIBLE so the parent always has a clickable "Close Login & Return (F12)" button!
      await this.setLocalAuthActiveMarker(true);
      await this.waitForBackgroundClientStopped(1_500);
      await this.swayIpc?.focusWorkspace?.(9).catch(() => false);
      await this.swayIpc?.setNativeBarVisible?.(true).catch(() => false);

      if (this.platform === 'linux') {
        const kidEnv = this.swayIpc?.resolveKidSessionEnv?.();
        if (kidEnv?.waylandDisplay) {
          const env: NodeJS.ProcessEnv = {
            PATH: process.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
            HOME: process.env.HOME ?? '/root',
            XDG_CONFIG_HOME: this.profileDir,
            XPLOREOS_GROKBOT_PROFILE_DIR: this.profileDir,
            XPLOREOS_GROKBOT_RUNTIME_DIR: this.runtimeDir,
            XDG_RUNTIME_DIR: kidEnv.runtimeDir,
            WAYLAND_DISPLAY: kidEnv.waylandDisplay,
            ...(kidEnv.swaySock ? { SWAYSOCK: kidEnv.swaySock } : {}),
          };
          const child = this.spawnProcess(this.runnerScriptPath, ['--local-auth'], {
            env,
            stdio: 'ignore',
            detached: true,
          });
          this.localAuthProcess = child;
          child.on?.('exit', () => {
            if (this.localAuthProcess === child) {
              this.localAuthProcess = null;
              if (this.activeAuthMode === 'local_display') {
                void this.stopAuth();
              }
            }
          });
        }
      }

      this.activeAuthMode = 'local_display';
      this.recordLog?.('grokbot-session', 'info', 'Started Grokbot local display auth on Workspace 9');
    }

    this.startAuthTimers();
    const status = await this.probeFreshStatus();
    this.broadcast(status);
    return status;
  }

  async stopAuth(options?: {
    silent?: boolean;
    keepError?: boolean;
    preserveStatus?: GrokbotSessionStatus;
    forceLocalCleanup?: boolean;
  }): Promise<GrokbotSessionStatus> {
    this.clearAuthTimers();
    const prevMode = this.activeAuthMode;
    this.activeAuthMode = 'none';

    const vncProc = this.wayvncProcess;
    this.wayvncProcess = null;
    this.terminateChild(vncProc);

    const localProc = this.localAuthProcess;
    this.localAuthProcess = null;
    this.terminateChild(localProc);

    if (this.platform === 'linux' && (prevMode === 'local_display' || options?.forceLocalCleanup)) {
      await this.execRunner('pkill', ['-TERM', '-f', 'xploreos-grokbot-auth'], { timeoutMs: 2_500 }).catch(() => null);
      await this.execRunner('pkill', ['-TERM', '-f', `user-data-dir=${this.profileDir}/chromium`], { timeoutMs: 2_500 }).catch(() => null);
    }

    await this.setAuthActiveMarker(false);
    await this.setLocalAuthActiveMarker(false);

    if (prevMode === 'local_display' || options?.forceLocalCleanup) {
      await this.swayIpc?.returnHome?.().catch(() => false);
    }

    if (!options?.keepError && prevMode !== 'none') {
      this.lastAuthError = null;
    }

    let status: GrokbotSessionStatus;
    if (options?.preserveStatus) {
      status = GrokbotSessionStatusSchema.parse({
        ...options.preserveStatus,
        activeAuthMode: 'none',
        authStreamWsPath: null,
        lastCheckedAt: new Date().toISOString(),
        lastAuthError: options.keepError ? this.lastAuthError : options.preserveStatus.lastAuthError,
      });
      this.cachedStatus = status;
      this.lastCheckedAtMs = Date.now();
    } else if (this.cachedStatus) {
      status = GrokbotSessionStatusSchema.parse({
        ...this.cachedStatus,
        activeAuthMode: 'none',
        authStreamWsPath: null,
        lastCheckedAt: new Date().toISOString(),
        lastAuthError: options?.keepError
          ? (this.lastAuthError ?? this.cachedStatus.lastAuthError)
          : prevMode !== 'none'
            ? null
            : this.cachedStatus.lastAuthError,
      });
      this.cachedStatus = status;
      this.lastCheckedAtMs = Date.now();
    } else {
      status = await this.probeFreshStatus();
    }

    if (!options?.silent) {
      this.broadcast(status);
    }
    return { ...status };
  }

  async restartApp(): Promise<GrokbotSessionStatus> {
    await this.stopAuth({ silent: true });
    this.lastAuthError = null;
    this.cachedStatus = null;

    if (this.platform === 'linux') {
      const res = await this.execRunner('systemctl', ['restart', this.serviceName], { timeoutMs: 12_000 });
      if (res.exitCode !== 0 && res.stderr.trim()) {
        this.lastAuthError = `Service restart failed: ${res.stderr.trim().slice(0, 200)}`;
      }
    } else {
      this.mockServiceState = 'running';
    }

    this.recordLog?.('grokbot-session', 'info', 'Restarted xploreos-grokbot-app background service');
    const status = await this.probeFreshStatus();
    this.broadcast(status);
    return status;
  }

  async resetSession(): Promise<GrokbotSessionStatus> {
    await this.stopAuth({ silent: true });
    this.lastAuthError = null;
    this.cachedStatus = null;

    if (this.platform === 'linux') {
      await this.execRunner('systemctl', ['stop', this.serviceName], { timeoutMs: 10_000 });
    }

    // Wipe profile contents completely and recreate with strict root-only 0700 permissions
    try {
      if (existsSync(this.profileDir)) {
        const entries = await fs.readdir(this.profileDir);
        await Promise.all(
          entries.map((entry) =>
            fs.rm(path.join(this.profileDir, entry), { recursive: true, force: true })
          )
        );
      }
    } catch {
      await fs.rm(this.profileDir, { recursive: true, force: true }).catch(() => {});
    }
    await this.ensureProfileDirPermissions();

    await this.grokbotBridge.updateConfig({ clearCredentials: true });

    if (this.platform === 'linux') {
      await this.execRunner('systemctl', ['start', this.serviceName], { timeoutMs: 10_000 });
    } else {
      this.mockServiceState = 'running';
    }

    this.recordLog?.('grokbot-session', 'warn', 'Reset Grokbot Thick Client profile and cleared stored credentials');
    const status = await this.probeFreshStatus();
    this.broadcast(status);
    return status;
  }

  dispose(): void {
    this.clearAuthTimers();
    this.activeAuthMode = 'none';
    this.terminateChild(this.wayvncProcess);
    this.wayvncProcess = null;
    this.terminateChild(this.localAuthProcess);
    this.localAuthProcess = null;
  }
}
