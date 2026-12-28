import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  GrokbotSessionStatusSchema,
  type GrokbotDiscoveredBot,
  type GrokbotSessionStatus,
  type ShellWsEvent,
} from '@xploreos/shared';
import type { GrokBotCliProbeResult } from '../grokbot-cli-adapter.js';
import {
  runGrokbotAutofix,
  runGrokbotResetSession,
  runGrokbotRestartApp,
  type GrokbotRecoveryContext,
} from './autofix.js';
import {
  defaultExecRunner,
  defaultProcessSpawner,
  ensureProfileDirPermissions,
  querySystemdServiceState,
  terminateChildProcess,
  waitForBackgroundClientStopped,
  writeRuntimeMarker,
} from './service-lifecycle.js';
import { listDiscoveredBotsBestEffort, probeFreshGrokbotStatus } from './status-probe.js';
import {
  DEFAULT_GROKBOT_AUTH_TIMEOUT_MS,
  DEFAULT_GROKBOT_AUTH_VNC_PORT,
  DEFAULT_GROKBOT_DISCOVERED_BOTS_TTL_MS,
  DEFAULT_GROKBOT_HEALTHY_STATUS_CACHE_TTL_MS,
  DEFAULT_GROKBOT_POLL_INTERVAL_MS,
  DEFAULT_GROKBOT_PROFILE_DIR,
  DEFAULT_GROKBOT_RUNTIME_DIR,
  DEFAULT_GROKBOT_STATUS_CACHE_TTL_MS,
  EXPIRED_ERROR_RE,
  GROKBOT_AUTH_STREAM_WS_PATH,
  type GrokbotBridgeAdapterLike,
  type GrokbotSessionExecRunner,
  type GrokbotSessionProcessSpawner,
  type GrokbotSessionServiceOptions,
  type GrokbotSwayAdapterLike,
  type SpawnedProcessLike,
} from './types.js';
import {
  launchLocalDisplayAuthProcess,
  launchRemoteWayvncProcess,
} from './vnc-auth-bridge.js';

export {
  computeSuggestedFix,
  decryptLinuxSafeStorage,
  encryptLinuxSafeStorageV10,
  inspectLocalProfileFiles,
  normalizeGatewayDescriptorV4ToV3,
  syncGatewayDescriptorFromSecrets,
} from './cli-health.js';
export * from './types.js';

export class GrokbotSessionService {
  readonly profileDir: string;
  readonly runtimeDir: string;
  readonly authVncPort: number;
  readonly authTimeoutMs: number;
  readonly pollIntervalMs: number;

  private readonly statusCacheTtlMs: number;
  private readonly explicitStatusCacheTtlMs?: number;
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
  private readonly fetchImpl?: typeof fetch;
  private readonly autoSyncDescriptor: boolean;

  private activeAuthMode: GrokbotSessionStatus['activeAuthMode'] = 'none';
  private lastAuthError: string | null = null;
  private cachedStatus: GrokbotSessionStatus | null = null;
  private cachedDiscoveredBots: {
    bots: GrokbotDiscoveredBot[];
    activeBotId: string | null;
    cachedAtMs: number;
  } | null = null;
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
      options.profileDir ?? process.env.XPLOREOS_GROKBOT_PROFILE_DIR ?? DEFAULT_GROKBOT_PROFILE_DIR;
    this.runtimeDir =
      options.runtimeDir ?? process.env.XPLOREOS_GROKBOT_RUNTIME_DIR ?? DEFAULT_GROKBOT_RUNTIME_DIR;
    this.authVncPort = options.authVncPort ?? DEFAULT_GROKBOT_AUTH_VNC_PORT;
    this.authTimeoutMs = options.authTimeoutMs ?? DEFAULT_GROKBOT_AUTH_TIMEOUT_MS;
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_GROKBOT_POLL_INTERVAL_MS;
    this.explicitStatusCacheTtlMs = options.statusCacheTtlMs;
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
    this.fetchImpl = options.fetchImpl;
    this.autoSyncDescriptor = options.autoSyncDescriptor ?? false;
  }

  getVncTarget(): { host: string; port: number } | null {
    return this.activeAuthMode === 'remote_stream' ? { host: '127.0.0.1', port: this.authVncPort } : null;
  }

  getActiveAuthMode(): GrokbotSessionStatus['activeAuthMode'] { return this.activeAuthMode; }

  private async queryServiceState(): Promise<GrokbotSessionStatus['serviceState']> {
    return this.platform !== 'linux' ? this.mockServiceState : querySystemdServiceState(this.execRunner, this.serviceName);
  }

  private broadcast(status: GrokbotSessionStatus): void {
    this.broadcastShellEvent?.({ type: 'GROKBOT_SESSION_UPDATED', session: status });
  }

  async getStatus(options?: {
    forceProbe?: boolean;
    probeOverride?: GrokBotCliProbeResult;
  }): Promise<GrokbotSessionStatus> {
    const now = Date.now();
    const bridgeLastError = this.grokbotBridge.getPublicConfig().lastError;
    const bridgeAuthExpired = Boolean(bridgeLastError && EXPIRED_ERROR_RE.test(bridgeLastError));
    const effectiveTtlMs =
      this.explicitStatusCacheTtlMs ??
      (this.cachedStatus?.cliHealthy && this.cachedStatus.authState === 'authenticated'
        ? DEFAULT_GROKBOT_HEALTHY_STATUS_CACHE_TTL_MS
        : this.statusCacheTtlMs);
    if (
      !options?.forceProbe &&
      !options?.probeOverride &&
      this.activeAuthMode === 'none' &&
      this.cachedStatus &&
      !(bridgeAuthExpired && this.cachedStatus.authState === 'authenticated') &&
      now - this.lastCheckedAtMs < effectiveTtlMs
    ) {
      return { ...this.cachedStatus };
    }
    if (!options?.forceProbe && !options?.probeOverride && this.inflightProbe) {
      return this.inflightProbe;
    }
    if (options?.forceProbe) {
      this.cachedDiscoveredBots = null;
    }
    const run = this.probeFreshStatus(options?.probeOverride);
    if (!options?.forceProbe && !options?.probeOverride) {
      this.inflightProbe = run.finally(() => {
        if (this.inflightProbe === run) this.inflightProbe = null;
      });
    }
    return run;
  }

  private async resolveCachedDiscoveredBots(
    fallbackAllowedAgentId: string | null,
    bypassCache = false
  ): Promise<import('./status-probe.js').DiscoveredBotsResult> {
    const now = Date.now();
    if (
      !bypassCache &&
      this.cachedDiscoveredBots &&
      this.cachedDiscoveredBots.bots.length > 0 &&
      now - this.cachedDiscoveredBots.cachedAtMs < DEFAULT_GROKBOT_DISCOVERED_BOTS_TTL_MS
    ) {
      return {
        bots: this.cachedDiscoveredBots.bots,
        activeBotId: this.cachedDiscoveredBots.activeBotId ?? fallbackAllowedAgentId,
      };
    }
    const fresh = await listDiscoveredBotsBestEffort(this.grokbotBridge, fallbackAllowedAgentId);
    if (!fresh.authError && !fresh.timedOut && fresh.bots.length > 0) {
      this.cachedDiscoveredBots = {
        bots: fresh.bots,
        activeBotId: fresh.activeBotId,
        cachedAtMs: Date.now(),
      };
    } else if (fresh.authError) {
      this.cachedDiscoveredBots = null;
    }
    return fresh;
  }

  private async probeFreshStatus(
    probeOverride?: GrokBotCliProbeResult,
    skipPermissionCheck = false
  ): Promise<GrokbotSessionStatus> {
    const status = await probeFreshGrokbotStatus(
      {
        platform: this.platform,
        profileDir: this.profileDir,
        runtimeDir: this.runtimeDir,
        autoSyncDescriptor: this.autoSyncDescriptor,
        fetchImpl: this.fetchImpl,
        binaryExists: this.binaryExists,
        grokbotBridge: this.grokbotBridge,
        recordLog: this.recordLog,
        queryServiceState: () => this.queryServiceState(),
        getActiveAuthMode: () => this.activeAuthMode,
        getLastAuthError: () => this.lastAuthError,
        clearLastAuthError: () => {
          this.lastAuthError = null;
        },
        resolveDiscoveredBots: (fallbackId, bypassCache) =>
          this.resolveCachedDiscoveredBots(fallbackId, bypassCache),
      },
      probeOverride,
      skipPermissionCheck
    );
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

  async stopBackgroundService(): Promise<GrokbotSessionStatus['serviceState']> {
    if (this.platform !== 'linux') {
      this.mockServiceState = 'stopped';
      return 'stopped';
    }
    await this.execRunner('systemctl', ['stop', this.serviceName], { timeoutMs: 8_000 }).catch(() => null);
    return this.queryServiceState();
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

  async startAuth(mode: 'remote_stream' | 'local_display'): Promise<GrokbotSessionStatus> {
    if (this.activeAuthMode !== 'none') {
      await this.stopAuth({ silent: true, keepServiceRunning: true });
    }

    this.lastAuthError = null;
    this.cachedStatus = null;
    this.cachedDiscoveredBots = null;
    this.lastCheckedAtMs = 0;
    await ensureProfileDirPermissions(this.profileDir, this.platform);

    if (mode === 'remote_stream') {
      await writeRuntimeMarker(this.runtimeDir, 'auth-active', true, this.platform);
      await this.ensureServiceRunning();
      if (this.platform === 'linux' && this.waitForSocketsMs > 0) {
        await new Promise((r) => setTimeout(r, 250));
      }

      if (this.platform === 'linux') {
        const child = await launchRemoteWayvncProcess({
          runtimeDir: this.runtimeDir,
          authVncPort: this.authVncPort,
          platform: this.platform,
          waitForSocketsMs: this.waitForSocketsMs,
          binaryExists: this.binaryExists,
          spawnProcess: this.spawnProcess,
          onError: (msg) => {
            this.lastAuthError = msg;
          },
          onExit: (exitedChild, code) => {
            if (this.wayvncProcess === exitedChild) {
              this.wayvncProcess = null;
              if (this.activeAuthMode === 'remote_stream' && code !== 0 && code !== null) {
                this.lastAuthError = `Auth display stream exited unexpectedly (code ${code})`;
              }
            }
          },
        });
        this.wayvncProcess = child;
      }

      this.activeAuthMode = 'remote_stream';
      this.recordLog?.(
        'grokbot-session',
        'info',
        `Started Grokbot remote auth stream on 127.0.0.1:${this.authVncPort} (WS ${GROKBOT_AUTH_STREAM_WS_PATH})`
      );
    } else {
      await writeRuntimeMarker(this.runtimeDir, 'local-auth-active', true, this.platform);
      await this.ensureServiceRunning();
      await waitForBackgroundClientStopped(this.runtimeDir, this.platform, this.waitForSocketsMs, 1_500);
      await this.swayIpc?.focusWorkspace?.(9).catch(() => false);
      await this.swayIpc?.setNativeBarVisible?.(true).catch(() => false);

      if (this.platform === 'linux') {
        const child = launchLocalDisplayAuthProcess({
          profileDir: this.profileDir,
          runtimeDir: this.runtimeDir,
          runnerScriptPath: this.runnerScriptPath,
          swayIpc: this.swayIpc,
          spawnProcess: this.spawnProcess,
          onExit: (exitedChild) => {
            if (this.localAuthProcess === exitedChild) {
              this.localAuthProcess = null;
              if (this.activeAuthMode === 'local_display') void this.stopAuth();
            }
          },
        });
        if (child) this.localAuthProcess = child;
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
    keepServiceRunning?: boolean;
    stopService?: boolean;
  }): Promise<GrokbotSessionStatus> {
    this.clearAuthTimers();
    const prevMode = this.activeAuthMode;
    this.activeAuthMode = 'none';

    const vncProc = this.wayvncProcess;
    this.wayvncProcess = null;
    terminateChildProcess(vncProc, this.platform);

    const localProc = this.localAuthProcess;
    this.localAuthProcess = null;
    terminateChildProcess(localProc, this.platform);

    if (this.platform === 'linux' && (prevMode === 'local_display' || options?.forceLocalCleanup)) {
      await this.execRunner('pkill', ['-TERM', '-f', 'xploreos-grokbot-auth'], { timeoutMs: 2_500 }).catch(() => null);
      await this.execRunner('pkill', ['-TERM', '-f', `user-data-dir=${this.profileDir}/chromium`], { timeoutMs: 2_500 }).catch(() => null);
    }

    await writeRuntimeMarker(this.runtimeDir, 'auth-active', false, this.platform);
    await writeRuntimeMarker(this.runtimeDir, 'local-auth-active', false, this.platform);

    let nextServiceState: GrokbotSessionStatus['serviceState'] | undefined;
    if ((prevMode !== 'none' || options?.stopService) && !options?.keepServiceRunning) {
      nextServiceState = await this.stopBackgroundService();
    }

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
        ...(nextServiceState ? { serviceState: nextServiceState } : {}),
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
        ...(nextServiceState ? { serviceState: nextServiceState } : {}),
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

    if (!options?.silent) this.broadcast(status);
    return { ...status };
  }

  private recoveryCtx(): GrokbotRecoveryContext {
    return {
      platform: this.platform,
      profileDir: this.profileDir,
      serviceName: this.serviceName,
      fetchImpl: this.fetchImpl,
      grokbotBridge: this.grokbotBridge,
      execRunner: this.execRunner,
      recordLog: this.recordLog,
      stopAuthSilent: async () => {
        await this.stopAuth({ silent: true, keepServiceRunning: true });
      },
      queryServiceState: () => this.queryServiceState(),
      probeFreshStatus: () => this.probeFreshStatus(),
      broadcast: (status) => this.broadcast(status),
      clearCacheAndError: () => {
        this.cachedStatus = null;
        this.cachedDiscoveredBots = null;
        this.lastCheckedAtMs = 0;
        this.lastAuthError = null;
      },
      setLastAuthError: (err) => {
        this.lastAuthError = err;
      },
      refreshWaitMs: this.waitForSocketsMs > 0 ? 18_000 : 0,
      setMockServiceRunning: () => {
        this.mockServiceState = 'running';
      },
    };
  }

  async restartApp(): Promise<GrokbotSessionStatus> { return runGrokbotRestartApp(this.recoveryCtx()); }
  async resetSession(): Promise<GrokbotSessionStatus> { return runGrokbotResetSession(this.recoveryCtx()); }
  async autofix(): Promise<{ status: GrokbotSessionStatus; actionsTaken: string[]; fixed: boolean }> {
    return runGrokbotAutofix(this.recoveryCtx());
  }

  dispose(): void {
    this.clearAuthTimers();
    this.activeAuthMode = 'none';
    terminateChildProcess(this.wayvncProcess, this.platform);
    this.wayvncProcess = null;
    terminateChildProcess(this.localAuthProcess, this.platform);
    this.localAuthProcess = null;
  }
}
