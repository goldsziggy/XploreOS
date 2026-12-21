import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  GrokbotSessionStatusSchema,
  type GrokbotAppSessionCheck,
  type GrokbotConfig,
  type GrokbotDiscoveredBot,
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

interface ClientMetaInfo {
  appInstalled: boolean;
  appVersion: string | null;
  kind: 'native' | 'chromium-fallback' | 'none';
  binPath: string | null;
}

const EXPIRED_ERROR_RE =
  /expired|unauthoriz|unusable|revoked|401|invalid[\s_-]?token|incomplete[\s_-]?credentials|missing_safe_storage|account_changed/i;

const DEFAULT_CURSOR_API_BASE = 'https://api2.cursor.sh';
const SAFE_STORAGE_SALT = 'saltysalt';
const LINUX_BASIC_TEXT_PASSWORD = 'peanuts';
const SAFE_STORAGE_IV = Buffer.alloc(16, 32);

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

function deriveLinuxSafeStorageKey(password: string): Buffer {
  return crypto.pbkdf2Sync(password, SAFE_STORAGE_SALT, 1, 16, 'sha1');
}

export function encryptLinuxSafeStorageV10(plaintext: string): string {
  const key = deriveLinuxSafeStorageKey(LINUX_BASIC_TEXT_PASSWORD);
  const cipher = crypto.createCipheriv('aes-128-cbc', key, SAFE_STORAGE_IV);
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from('v10', 'latin1'), body]).toString('base64');
}

export function decryptLinuxSafeStorage(encryptedBase64: string): string {
  if (typeof encryptedBase64 !== 'string' || !encryptedBase64) {
    throw new Error('Encrypted Safe Storage payload is empty');
  }
  const encrypted = Buffer.from(encryptedBase64, 'base64');
  if (encrypted.length <= 3) {
    throw new Error('Encrypted Safe Storage payload is truncated');
  }
  const prefix = encrypted.subarray(0, 3).toString('latin1');
  let password: string;
  if (prefix === 'v10') {
    password = LINUX_BASIC_TEXT_PASSWORD;
  } else if (prefix === 'v11') {
    password = execFileSync(
      'secret-tool',
      [
        'lookup',
        'xdg:schema',
        'chrome_libsecret_os_crypt_password_v2',
        'application',
        'Grok Bot',
      ],
      { encoding: 'utf8', timeout: 3_000, stdio: ['ignore', 'pipe', 'ignore'] }
    ).trimEnd();
  } else {
    throw new Error(`Unsupported Grok Bot Safe Storage prefix: ${prefix}`);
  }
  const key = deriveLinuxSafeStorageKey(password);
  const decipher = crypto.createDecipheriv('aes-128-cbc', key, SAFE_STORAGE_IV);
  return Buffer.concat([decipher.update(encrypted.subarray(3)), decipher.final()]).toString('utf8');
}

function writeJsonAtomic0600(filePath: string, payload: unknown): void {
  const dir = path.dirname(filePath);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
  try {
    chmodSync(tmpPath, 0o600);
  } catch {
    // Non-POSIX filesystems (e.g. Windows dev)
  }
  renameSync(tmpPath, filePath);
  try {
    chmodSync(filePath, 0o600);
  } catch {
    // Non-POSIX filesystems
  }
}

interface ParsedSandSecrets {
  usersCount: number;
  activeAccountKey: string | null;
  activeAccount: Record<string, unknown> | null;
}

function readParsedSandSecrets(grokBotDir: string): ParsedSandSecrets {
  const stored = readJsonFileSafe<Record<string, unknown>>(path.join(grokBotDir, 'sand-secrets.json'));
  if (!stored || typeof stored !== 'object') {
    return { usersCount: 0, activeAccountKey: null, activeAccount: null };
  }
  if (stored.version != null && stored.version !== 1) {
    return { usersCount: 0, activeAccountKey: null, activeAccount: null };
  }
  let accountsRoot: Record<string, unknown> | null = null;
  const rawAccounts = stored['cursor-accounts'];
  if (typeof rawAccounts === 'string') {
    try {
      const parsed = JSON.parse(rawAccounts);
      if (parsed && typeof parsed === 'object') {
        accountsRoot = parsed as Record<string, unknown>;
      }
    } catch {
      accountsRoot = null;
    }
  } else if (rawAccounts && typeof rawAccounts === 'object') {
    accountsRoot = rawAccounts as Record<string, unknown>;
  }

  const accountsMap =
    accountsRoot?.accounts &&
    typeof accountsRoot.accounts === 'object' &&
    !Array.isArray(accountsRoot.accounts)
      ? (accountsRoot.accounts as Record<string, Record<string, unknown>>)
      : {};
  const keys = Object.keys(accountsMap);
  const activeKey =
    typeof accountsRoot?.active === 'string' &&
    Object.prototype.hasOwnProperty.call(accountsMap, accountsRoot.active)
      ? accountsRoot.active
      : null;

  return {
    usersCount: keys.length,
    activeAccountKey: activeKey,
    activeAccount: activeKey ? accountsMap[activeKey] ?? null : null,
  };
}

export function inspectLocalProfileFiles(profileDir: string): LocalGrokbotProfileInspection {
  const grokBotDir = path.join(profileDir, 'Grok Bot');
  const profileSynced = existsSync(profileDir) && existsSync(grokBotDir);

  const desktopStatusPath = path.join(grokBotDir, 'desktop-status.json');
  const desktopStatusPresent = existsSync(desktopStatusPath);
  const desktopStatus = readJsonFileSafe<Record<string, unknown>>(desktopStatusPath);
  const signedInDetected = desktopStatus?.signedIn === true;
  const desktopAppVersion =
    typeof desktopStatus?.appVersion === 'string' && desktopStatus.appVersion.trim()
      ? desktopStatus.appVersion.trim()
      : null;

  const secrets = readParsedSandSecrets(grokBotDir);
  const encToken = secrets.activeAccount?.['cursor-access-token'];
  const hasAccessToken = typeof encToken === 'string' && encToken.trim().length > 0;

  const descriptorPath = path.join(grokBotDir, 'gateway-descriptor.json');
  const descriptorPresent = existsSync(descriptorPath);
  const descriptor = readJsonFileSafe<Record<string, unknown>>(descriptorPath);
  const descriptorVersion =
    typeof descriptor?.version === 'number' && Number.isFinite(descriptor.version)
      ? descriptor.version
      : null;
  let descriptorEntriesCount = 0;
  if (
    descriptor?.entries &&
    typeof descriptor.entries === 'object' &&
    !Array.isArray(descriptor.entries)
  ) {
    descriptorEntriesCount = Object.keys(descriptor.entries as Record<string, unknown>).length;
  } else if (typeof descriptor?.encrypted === 'string' && descriptor.encrypted.length > 0) {
    descriptorEntriesCount = 1;
  }

  return {
    profileDir,
    grokBotDir,
    profileSynced,
    desktopStatusPresent,
    signedInDetected,
    desktopAppVersion,
    discoveredUsersCount: secrets.usersCount,
    activeAccountKey: secrets.activeAccountKey,
    hasAccessToken,
    descriptorPresent,
    descriptorVersion,
    descriptorEntriesCount,
  };
}

export function normalizeGatewayDescriptorV4ToV3(profileDir: string): boolean {
  const grokBotDir = path.join(profileDir, 'Grok Bot');
  const descriptorPath = path.join(grokBotDir, 'gateway-descriptor.json');
  const wrapped = readJsonFileSafe<Record<string, unknown>>(descriptorPath);
  if (!wrapped || wrapped.version !== 4) return false;

  const rawEntries = wrapped.entries;
  if (!rawEntries || typeof rawEntries !== 'object' || Array.isArray(rawEntries)) return false;

  const candidates = Object.entries(rawEntries as Record<string, unknown>).filter(
    (pair): pair is [string, { savedAtMs?: unknown; encrypted: string }] => {
      const val = pair[1];
      return Boolean(
        val &&
          typeof val === 'object' &&
          typeof (val as Record<string, unknown>).encrypted === 'string' &&
          ((val as Record<string, unknown>).encrypted as string).length > 0
      );
    }
  );
  if (candidates.length === 0) return false;

  const secrets = readParsedSandSecrets(grokBotDir);
  const preferredKey = secrets.activeAccountKey;
  candidates.sort((a, b) => {
    if (preferredKey) {
      if (a[0] === preferredKey && b[0] !== preferredKey) return -1;
      if (b[0] === preferredKey && a[0] !== preferredKey) return 1;
    }
    return (Number(b[1].savedAtMs) || 0) - (Number(a[1].savedAtMs) || 0);
  });

  for (const [entryKey, entryVal] of candidates) {
    try {
      const clear = decryptLinuxSafeStorage(entryVal.encrypted);
      const parsed = JSON.parse(clear) as Record<string, unknown>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof parsed.baseUrl === 'string' &&
        parsed.baseUrl.trim().length > 0 &&
        typeof parsed.token === 'string' &&
        parsed.token.trim().length > 0
      ) {
        const normalized = {
          version: 3,
          entries: {
            [entryKey]: {
              savedAtMs:
                typeof entryVal.savedAtMs === 'number' && Number.isFinite(entryVal.savedAtMs)
                  ? entryVal.savedAtMs
                  : Date.now(),
              encrypted: entryVal.encrypted,
            },
          },
        };
        writeJsonAtomic0600(descriptorPath, normalized);
        return true;
      }
    } catch {
      // Try next entry
    }
  }

  return false;
}

function normalizeHeaderRecord(obj: unknown): Record<string, string> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v == null || v === '') continue;
    out[String(k).toLowerCase()] = String(v);
  }
  return out;
}

export async function syncGatewayDescriptorFromSecrets(
  profileDir: string,
  options: SyncGatewayDescriptorOptions = {}
): Promise<SyncGatewayDescriptorResult> {
  const grokBotDir = path.join(profileDir, 'Grok Bot');
  const descriptorPath = path.join(grokBotDir, 'gateway-descriptor.json');
  const local = inspectLocalProfileFiles(profileDir);

  if (!options.force && local.descriptorVersion === 4) {
    if (normalizeGatewayDescriptorV4ToV3(profileDir)) {
      return {
        synced: true,
        action: 'normalized_v4_to_v3',
        accountKey: local.activeAccountKey,
      };
    }
  }

  const secrets = readParsedSandSecrets(grokBotDir);
  const encAccessToken = secrets.activeAccount?.['cursor-access-token'];
  if (!secrets.activeAccountKey || typeof encAccessToken !== 'string' || !encAccessToken) {
    return {
      synced: false,
      action: 'skipped_no_account',
      accountKey: null,
    };
  }

  let accessToken: string;
  let teamId: string | undefined;
  try {
    accessToken = decryptLinuxSafeStorage(encAccessToken).trim();
    const encTeam = secrets.activeAccount?.['cursor-selected-team-id'];
    if (typeof encTeam === 'string' && encTeam) {
      const decTeam = decryptLinuxSafeStorage(encTeam).trim();
      if (/^[1-9][0-9]*$/.test(decTeam) && Number.isSafeInteger(Number(decTeam))) {
        teamId = decTeam;
      }
    }
  } catch (err) {
    return {
      synced: false,
      action: 'error',
      accountKey: secrets.activeAccountKey,
      error: err instanceof Error ? err.message : 'Failed to decrypt sand-secrets.json credentials',
    };
  }

  if (!accessToken) {
    return {
      synced: false,
      action: 'skipped_no_account',
      accountKey: secrets.activeAccountKey,
    };
  }

  const apiBase = (
    options.apiBaseUrl ||
    process.env.CURSOR_API_BASE_URL ||
    DEFAULT_CURSOR_API_BASE
  )
    .trim()
    .replace(/\/+$/, '');
  const endpoint = `${apiBase}/aiserver.v1.GrokBotService/EnsureSandBox`;
  const clientVersion =
    options.appVersion?.trim() ||
    process.env.SAND_CLIENT_VERSION?.trim() ||
    local.desktopAppVersion ||
    '1.14.0';

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    'Connect-Protocol-Version': '1',
    'x-cursor-client-type': 'sand',
    'x-cursor-client-version': clientVersion,
    'x-sand-box-namespace': process.env.SAND_BOX_NAMESPACE?.trim() || 'prod',
  };
  if (teamId) {
    headers['x-cursor-team-id'] = teamId;
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 12_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();

  try {
    const resp = await fetchFn(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify({ wake: true }),
      signal: controller.signal,
    });

    const rawText = await resp.text();
    let body: Record<string, unknown> = {};
    try {
      const parsed = rawText ? JSON.parse(rawText) : {};
      if (parsed && typeof parsed === 'object') {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      body = {};
    }

    if (!resp.ok) {
      const detail =
        typeof body.message === 'string'
          ? body.message
          : typeof body.error === 'string'
            ? body.error
            : resp.statusText;
      return {
        synced: false,
        action: 'error',
        accountKey: secrets.activeAccountKey,
        error: `EnsureSandBox failed (HTTP ${resp.status}): ${String(detail || 'request error').slice(0, 180)}`,
      };
    }

    const gatewayUrl = body.gatewayUrl ?? body.gateway_url;
    const gatewayToken = body.gatewayToken ?? body.gateway_token;
    const gatewayCredential = body.gatewayCredential ?? body.gateway_credential;
    const gatewayPortToken = body.gatewayPortToken ?? body.gateway_port_token;
    const cleanBaseUrl = typeof gatewayUrl === 'string' ? gatewayUrl.trim().replace(/\/+$/, '') : '';
    const cleanGatewayToken = typeof gatewayToken === 'string' ? gatewayToken.trim() : '';
    const cleanCredential = typeof gatewayCredential === 'string' ? gatewayCredential.trim() : '';
    const cleanPortToken = typeof gatewayPortToken === 'string' ? gatewayPortToken.trim() : '';

    const mappedHeaders = normalizeHeaderRecord(body.gatewayHeaders ?? body.gateway_headers);
    const netToken =
      body.anyrunNetworkToken ??
      body.anyrun_network_token ??
      body.networkToken ??
      body.network_token;
    const cleanNetToken = typeof netToken === 'string' ? netToken.trim() : '';

    const gwHeaders: Record<string, string> = { ...mappedHeaders };
    if (cleanPortToken) {
      gwHeaders['x-anyrun-port-token'] = cleanPortToken;
    } else if (cleanNetToken && !gwHeaders['x-anyrun-network-token']) {
      gwHeaders['x-anyrun-network-token'] = cleanNetToken;
    }

    let effectiveToken = cleanGatewayToken;
    if (cleanCredential) {
      if (cleanGatewayToken) {
        gwHeaders['x-sand-gateway-token'] = cleanGatewayToken;
      }
      gwHeaders['x-sand-gateway-credential'] = cleanCredential;
      effectiveToken = cleanCredential;
    }

    if (!cleanBaseUrl || !effectiveToken) {
      return {
        synced: false,
        action: 'error',
        accountKey: secrets.activeAccountKey,
        error: 'EnsureSandBox returned no gatewayUrl/gatewayToken',
      };
    }

    const descriptorPayload = {
      baseUrl: cleanBaseUrl,
      token: effectiveToken,
      ...(Object.keys(gwHeaders).length > 0 ? { headers: gwHeaders } : {}),
    };

    const encrypted = encryptLinuxSafeStorageV10(JSON.stringify(descriptorPayload));
    writeJsonAtomic0600(descriptorPath, {
      version: 3,
      entries: {
        [secrets.activeAccountKey]: {
          savedAtMs: Date.now(),
          encrypted,
        },
      },
    });

    return {
      synced: true,
      action: 'fetched_sandbox',
      accountKey: secrets.activeAccountKey,
      gatewayUrl: cleanBaseUrl,
    };
  } catch (err) {
    return {
      synced: false,
      action: 'error',
      accountKey: secrets.activeAccountKey,
      error: err instanceof Error ? err.message : 'EnsureSandBox network request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function computeSuggestedFix(ctx: SuggestedFixContext): string | null {
  if (!ctx.appInstalled) {
    return 'Install the native Grok Bot Linux desktop client (or Chromium fallback) on this device.';
  }
  if (!ctx.cliAvailable) {
    return 'grok-bot-cli (gbot) is missing. Run Auto-Fix or redeploy XploreOS to install /usr/local/bin/gbot.';
  }
  if (ctx.serviceState !== 'running') {
    return 'Background Grok Bot service is stopped. Click Auto-Fix or Restart App to start xploreos-grokbot-app.service.';
  }
  if (!ctx.profileSynced) {
    return 'Grok Bot profile directory is missing or unsynced. Click Auto-Fix to repair permissions and symlink.';
  }
  if (ctx.cliHealthy && ctx.appSessionUsable) {
    return null;
  }
  if (ctx.descriptorVersion === 4 || ctx.appSessionCode === 'UNSUPPORTED_VERSION') {
    return 'Grok Bot v1.14+ wrote a v4 gateway descriptor that gbot CLI cannot read yet. Click Auto-Fix to normalize it to v3.';
  }
  if ((ctx.signedInDetected || ctx.gatewayAuthPresent || ctx.discoveredUsersCount > 0) && !ctx.appSessionUsable) {
    return 'Grok Bot is signed in, but the gateway session descriptor needs syncing. Click Auto-Fix to refresh gateway-descriptor.json.';
  }
  if (ctx.authState === 'expired') {
    return 'Grok Bot session expired or could not be decrypted. Click Auto-Fix or Sign In Again to refresh credentials.';
  }
  if (ctx.cliHealthy) {
    return null;
  }
  if (ctx.authState === 'needs_login') {
    return 'Sign into Grok Bot using Remote Sign-In or On-Mac Workspace 9 to connect your bots.';
  }
  return ctx.appSessionError || 'Click Auto-Fix to verify and repair the Grok Bot session.';
}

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
  private readonly fetchImpl?: typeof fetch;
  private readonly autoSyncDescriptor: boolean;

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
    this.fetchImpl = options.fetchImpl;
    this.autoSyncDescriptor = options.autoSyncDescriptor ?? false;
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
      if (
        this.platform === 'linux' &&
        typeof process.getuid === 'function' &&
        process.getuid() === 0 &&
        this.profileDir === DEFAULT_GROKBOT_PROFILE_DIR
      ) {
        const rootConfigDir = '/root/.config';
        const rootLinkPath = path.join(rootConfigDir, 'Grok Bot');
        await fs.mkdir(rootConfigDir, { recursive: true, mode: 0o700 });
        await fs.chmod(rootConfigDir, 0o700).catch(() => {});

        let shouldRelink = true;
        try {
          const lst = await fs.lstat(rootLinkPath);
          if (lst.isSymbolicLink()) {
            const target = await fs.readlink(rootLinkPath);
            if (target === grokBotSubDir) {
              shouldRelink = false;
            } else {
              await fs.unlink(rootLinkPath);
            }
          } else if (lst.isDirectory()) {
            const entries = await fs.readdir(rootLinkPath).catch(() => []);
            for (const name of entries) {
              const src = path.join(rootLinkPath, name);
              const dst = path.join(grokBotSubDir, name);
              if (!existsSync(dst)) {
                await fs.cp(src, dst, { recursive: true }).catch(() => {});
              }
            }
            await fs.rm(rootLinkPath, { recursive: true, force: true });
          } else {
            await fs.unlink(rootLinkPath);
          }
        } catch {
          // Link does not exist yet
        }

        if (shouldRelink) {
          await fs.symlink(grokBotSubDir, rootLinkPath).catch(() => {});
        }
        await fs.chmod(rootConfigDir, 0o700).catch(() => {});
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
    signedInDetected: boolean;
    profileSynced: boolean;
    cliHealthy: boolean;
    gatewayAuthPresent: boolean;
    grokBotAppSession: GrokbotAppSessionCheck;
    discoveredUsersCount: number;
    discoveredBots: GrokbotDiscoveredBot[];
    activeBotId: string | null;
    suggestedFix: string | null;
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
      signedInDetected: params.signedInDetected,
      profileSynced: params.profileSynced,
      cliHealthy: params.cliHealthy,
      gatewayAuthPresent: params.gatewayAuthPresent,
      grokBotAppSession: params.grokBotAppSession,
      discoveredUsersCount: params.discoveredUsersCount,
      discoveredBots: params.discoveredBots,
      activeBotId: params.activeBotId,
      activeAuthMode: this.activeAuthMode,
      authStreamWsPath,
      lastCheckedAt: new Date().toISOString(),
      lastAuthError: params.error ?? this.lastAuthError,
      suggestedFix: params.suggestedFix,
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

  private async listDiscoveredBotsBestEffort(
    fallbackAllowedAgentId: string | null
  ): Promise<{ bots: GrokbotDiscoveredBot[]; activeBotId: string | null }> {
    const listFn = this.grokbotBridge.listParentAgents;
    if (!listFn) {
      return {
        bots: [],
        activeBotId: fallbackAllowedAgentId?.trim() || null,
      };
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const timeoutPromise = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 5_000);
        timer.unref?.();
      });
      const res = await Promise.race([
        listFn().catch(() => null),
        timeoutPromise,
      ]);
      if (!res || !Array.isArray(res.agents)) {
        return {
          bots: [],
          activeBotId: fallbackAllowedAgentId?.trim() || null,
        };
      }
      const bots: GrokbotDiscoveredBot[] = res.agents
        .filter((a) => Boolean(a?.agentId?.trim()))
        .map((a) => ({
          id: a.agentId.trim(),
          name: (a.name || a.agentId).trim(),
          status: a.status?.trim() || 'ready',
          ...(a.title?.trim() ? { title: a.title.trim() } : {}),
          ...(a.description?.trim() ? { description: a.description.trim() } : {}),
          ...(a.avatarColor?.trim() ? { avatarColor: a.avatarColor.trim() } : {}),
          ...(a.avatarShape?.trim() ? { avatarShape: a.avatarShape.trim() } : {}),
        }));
      const activeBotId =
        res.activeCompanion?.agentId?.trim() ||
        res.allowedAgentId?.trim() ||
        fallbackAllowedAgentId?.trim() ||
        bots[0]?.id ||
        null;
      return { bots, activeBotId };
    } catch {
      return {
        bots: [],
        activeBotId: fallbackAllowedAgentId?.trim() || null,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async probeFreshStatus(
    probeOverride?: GrokBotCliProbeResult,
    skipPermissionCheck = false
  ): Promise<GrokbotSessionStatus> {
    if (this.platform === 'linux' && !skipPermissionCheck) {
      await this.ensureProfileDirPermissions();
    }

    let local = inspectLocalProfileFiles(this.profileDir);
    if (local.descriptorVersion === 4) {
      if (normalizeGatewayDescriptorV4ToV3(this.profileDir)) {
        this.recordLog?.(
          'grokbot-session',
          'info',
          'Normalized Grok Bot gateway-descriptor.json from version 4 to version 3 for gbot CLI compatibility'
        );
        local = inspectLocalProfileFiles(this.profileDir);
      }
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

    if (
      !probeOverride &&
      (local.signedInDetected || local.hasAccessToken) &&
      probe &&
      probe.gatewayAuthPresent &&
      !probe.appSessionUsable &&
      (this.platform === 'linux' || this.autoSyncDescriptor)
    ) {
      const syncRes = await syncGatewayDescriptorFromSecrets(this.profileDir, {
        fetchImpl: this.fetchImpl,
        timeoutMs: 8_000,
      }).catch(() => null);
      if (syncRes?.synced) {
        this.recordLog?.(
          'grokbot-session',
          'info',
          `Auto-synced Grok Bot gateway-descriptor.json (${syncRes.action})`
        );
        local = inspectLocalProfileFiles(this.profileDir);
        probeErr = null;
        await this.grokbotBridge
          .probeCli()
          .then((res) => {
            probe = res;
          })
          .catch((err) => {
            probeErr = err instanceof Error ? err.message : String(err);
          });
      }
    }

    const cfg = this.grokbotBridge.getPublicConfig();
    const classified = classifyAuthFromProbe(probe, cfg, probeErr);
    const client = this.detectClientInfo(probe?.version ?? null);

    if (classified.authState === 'authenticated' && classified.cliHealthy) {
      this.lastAuthError = null;
    }

    const { bots: discoveredBots, activeBotId } = classified.cliHealthy
      ? await this.listDiscoveredBotsBestEffort(cfg.allowedAgentId || null)
      : { bots: [], activeBotId: null };

    const signedInDetected =
      local.signedInDetected || (!local.desktopStatusPresent && Boolean(probe?.appSessionUsable));
    const gatewayAuthPresent = Boolean(probe?.gatewayAuthPresent);
    const grokBotAppSession: GrokbotAppSessionCheck = {
      present: Boolean(probe?.appSessionPresent ?? local.descriptorPresent),
      usable: Boolean(probe?.appSessionUsable),
      ...(probe?.appSessionCode ? { code: probe.appSessionCode } : {}),
      ...(probe?.appSessionError ? { error: probe.appSessionError } : {}),
    };

    const suggestedFix = computeSuggestedFix({
      appInstalled: client.appInstalled,
      serviceState,
      signedInDetected,
      profileSynced: local.profileSynced,
      cliAvailable: Boolean(probe?.available ?? cfg.cliAvailable),
      cliHealthy: classified.cliHealthy,
      gatewayAuthPresent,
      appSessionPresent: grokBotAppSession.present,
      appSessionUsable: grokBotAppSession.usable,
      appSessionCode: probe?.appSessionCode ?? null,
      appSessionError: probe?.appSessionError ?? null,
      descriptorVersion: local.descriptorVersion,
      authState: classified.authState,
      discoveredUsersCount: local.discoveredUsersCount,
    });

    const status = this.buildStatus({
      client,
      serviceState,
      authState: classified.authState,
      signedInDetected,
      profileSynced: local.profileSynced,
      cliHealthy: classified.cliHealthy,
      gatewayAuthPresent,
      grokBotAppSession,
      discoveredUsersCount: local.discoveredUsersCount,
      discoveredBots,
      activeBotId,
      suggestedFix,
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

  async autofix(): Promise<{
    status: GrokbotSessionStatus;
    actionsTaken: string[];
    fixed: boolean;
  }> {
    const actionsTaken: string[] = [];

    // 1. Ensure strict root-only 0700 profile dirs + /root/.config/Grok Bot symlink
    await this.ensureProfileDirPermissions();
    actionsTaken.push('Verified root-only profile permissions (0700) and config symlink');

    // 2. Inspect local profile files & normalize v4 -> v3 or sync descriptor via EnsureSandBox
    let local = inspectLocalProfileFiles(this.profileDir);
    let attemptedSandboxSync = false;

    if (local.descriptorVersion === 4) {
      if (normalizeGatewayDescriptorV4ToV3(this.profileDir)) {
        actionsTaken.push('Normalized gateway-descriptor.json from v4 to v3');
        local = inspectLocalProfileFiles(this.profileDir);
      }
    }

    if (local.hasAccessToken) {
      attemptedSandboxSync = true;
      const syncRes = await syncGatewayDescriptorFromSecrets(this.profileDir, {
        fetchImpl: this.fetchImpl,
        force: true,
      });
      if (syncRes.synced) {
        actionsTaken.push(
          syncRes.action === 'normalized_v4_to_v3'
            ? 'Normalized gateway-descriptor.json from v4 to v3'
            : 'Synced gateway-descriptor.json from active account via EnsureSandBox (wake)'
        );
        local = inspectLocalProfileFiles(this.profileDir);
      } else if (syncRes.error) {
        actionsTaken.push(`Gateway descriptor sync warning: ${syncRes.error}`);
      }
    }

    // 3. Ensure background Grok Bot service is running (start if stopped/error, restart if unsigned)
    const serviceState = await this.queryServiceState();
    if (serviceState === 'stopped') {
      if (this.platform === 'linux') {
        await this.execRunner('systemctl', ['start', this.serviceName], { timeoutMs: 10_000 });
      } else {
        this.mockServiceState = 'running';
      }
      actionsTaken.push(`Started ${this.serviceName}`);
    } else if (serviceState === 'error' || (!local.signedInDetected && !local.hasAccessToken)) {
      if (this.platform === 'linux') {
        await this.execRunner('systemctl', ['restart', this.serviceName], { timeoutMs: 12_000 });
      } else {
        this.mockServiceState = 'running';
      }
      actionsTaken.push(`Restarted ${this.serviceName}`);
    }

    // 4. Clear cache and probe fresh status
    this.cachedStatus = null;
    this.lastCheckedAtMs = 0;
    this.lastAuthError = null;
    let status = await this.probeFreshStatus();

    // 5. If descriptor existed (v3) but gbot still reports unusable while secrets exist, force one sandbox sync
    if (!status.grokBotAppSession.usable && !attemptedSandboxSync && inspectLocalProfileFiles(this.profileDir).hasAccessToken) {
      const retrySync = await syncGatewayDescriptorFromSecrets(this.profileDir, {
        fetchImpl: this.fetchImpl,
        force: true,
      });
      if (retrySync.synced) {
        actionsTaken.push('Refreshed stale gateway-descriptor.json via EnsureSandBox');
        this.cachedStatus = null;
        this.lastCheckedAtMs = 0;
        status = await this.probeFreshStatus();
      } else if (retrySync.error) {
        actionsTaken.push(`Gateway descriptor refresh warning: ${retrySync.error}`);
      }
    }

    this.broadcast(status);
    this.recordLog?.(
      'grokbot-session',
      'info',
      `Grok Bot auto-fix completed (fixed=${status.cliHealthy && status.grokBotAppSession.usable}): ${actionsTaken.join('; ')}`
    );

    return {
      status,
      actionsTaken,
      fixed: Boolean(status.cliHealthy && status.grokBotAppSession.usable),
    };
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
