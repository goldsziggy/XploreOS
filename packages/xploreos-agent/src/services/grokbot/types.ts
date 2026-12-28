import type {
  GrokbotConfig,
  GrokbotSessionStatus,
  ShellWsEvent,
} from '@xploreos/shared';
import type { GrokBotCliProbeResult } from '../grokbot-cli-adapter.js';
import type { GrokbotConfigUpdateInput } from '../grokbot-bridge.js';

export const DEFAULT_GROKBOT_PROFILE_DIR = '/var/lib/xploreos/grokbot-profile';
export const DEFAULT_GROKBOT_RUNTIME_DIR = '/run/xploreos-grokbot';
export const DEFAULT_GROKBOT_AUTH_VNC_PORT = 5910;
export const DEFAULT_GROKBOT_AUTH_TIMEOUT_MS = 10 * 60_000;
export const DEFAULT_GROKBOT_POLL_INTERVAL_MS = 3_000;
export const DEFAULT_GROKBOT_STATUS_CACHE_TTL_MS = 15_000;
export const DEFAULT_GROKBOT_HEALTHY_STATUS_CACHE_TTL_MS = 60_000;
export const DEFAULT_GROKBOT_DISCOVERED_BOTS_TTL_MS = 5 * 60_000;
export const GROKBOT_AUTH_STREAM_WS_PATH = '/ws/admin/grokbot-auth';

export const EXPIRED_ERROR_RE =
  /expired|unauthoriz|unauthenticat|error_auth_token_expired|unusable|revoked|\b401\b|invalid[\s_-]?token|incomplete[\s_-]?credentials|missing_safe_storage|account_changed/i;

export const DEFAULT_CURSOR_API_BASE = 'https://api2.cursor.sh';
export const SAFE_STORAGE_SALT = 'saltysalt';
export const LINUX_BASIC_TEXT_PASSWORD = 'peanuts';
export const SAFE_STORAGE_IV = Buffer.alloc(16, 32);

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
  listParentAgents?: () => Promise<{
    agents: Array<{
      agentId: string;
      name: string;
      status?: string;
      title?: string;
      description?: string;
      avatarColor?: string;
      avatarShape?: string;
    }>;
    allowedAgentId?: string;
    activeCompanion?: { agentId: string };
  }>;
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
  fetchImpl?: typeof fetch;
  autoSyncDescriptor?: boolean;
}

export interface ClientMetaInfo {
  appInstalled: boolean;
  appVersion: string | null;
  kind: 'native' | 'chromium-fallback' | 'none';
  binPath: string | null;
}

export interface LocalGrokbotProfileInspection {
  profileDir: string;
  grokBotDir: string;
  profileSynced: boolean;
  desktopStatusPresent: boolean;
  signedInDetected: boolean;
  desktopAppVersion: string | null;
  discoveredUsersCount: number;
  activeAccountKey: string | null;
  hasAccessToken: boolean;
  descriptorPresent: boolean;
  descriptorVersion: number | null;
  descriptorEntriesCount: number;
}

export interface SyncGatewayDescriptorOptions {
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  force?: boolean;
  appVersion?: string;
}

export interface SyncGatewayDescriptorResult {
  synced: boolean;
  action: 'unchanged' | 'normalized_v4_to_v3' | 'fetched_sandbox' | 'skipped_no_account' | 'error';
  accountKey: string | null;
  gatewayUrl?: string;
  error?: string;
}

export interface SuggestedFixContext {
  appInstalled: boolean;
  serviceState: GrokbotSessionStatus['serviceState'];
  signedInDetected: boolean;
  profileSynced: boolean;
  cliAvailable: boolean;
  cliHealthy: boolean;
  gatewayAuthPresent: boolean;
  appSessionPresent: boolean;
  appSessionUsable: boolean;
  appSessionCode?: string | null;
  appSessionError?: string | null;
  descriptorVersion?: number | null;
  authState: GrokbotSessionStatus['authState'];
  discoveredUsersCount: number;
}

export interface ParsedSandSecrets {
  usersCount: number;
  activeAccountKey: string | null;
  activeAccount: Record<string, unknown> | null;
}
