import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CURSOR_API_BASE,
  LINUX_BASIC_TEXT_PASSWORD,
  SAFE_STORAGE_IV,
  SAFE_STORAGE_SALT,
  type LocalGrokbotProfileInspection,
  type ParsedSandSecrets,
  type SyncGatewayDescriptorOptions,
  type SyncGatewayDescriptorResult,
} from './types.js';
export {
  classifyAuthFromProbe,
  computeSuggestedFix,
  detectGrokbotClientInfo,
} from './cli-diagnostics.js';

export function readJsonFileSafe<T>(filePath: string): T | null {
  try {
    if (!existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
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

export function readParsedSandSecrets(grokBotDir: string): ParsedSandSecrets {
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
        writeJsonAtomic0600(descriptorPath, {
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
        });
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
      return { synced: true, action: 'normalized_v4_to_v3', accountKey: local.activeAccountKey };
    }
  }

  const secrets = readParsedSandSecrets(grokBotDir);
  const encAccessToken = secrets.activeAccount?.['cursor-access-token'];
  if (!secrets.activeAccountKey || typeof encAccessToken !== 'string' || !encAccessToken) {
    return { synced: false, action: 'skipped_no_account', accountKey: null };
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
    return { synced: false, action: 'skipped_no_account', accountKey: secrets.activeAccountKey };
  }

  const apiBase = (options.apiBaseUrl || process.env.CURSOR_API_BASE_URL || DEFAULT_CURSOR_API_BASE)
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
  if (teamId) headers['x-cursor-team-id'] = teamId;

  const fetchFn = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12_000);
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
      if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>;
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
      body.anyrunNetworkToken ?? body.anyrun_network_token ?? body.networkToken ?? body.network_token;
    const cleanNetToken = typeof netToken === 'string' ? netToken.trim() : '';

    const gwHeaders: Record<string, string> = { ...mappedHeaders };
    if (cleanPortToken) {
      gwHeaders['x-anyrun-port-token'] = cleanPortToken;
    } else if (cleanNetToken && !gwHeaders['x-anyrun-network-token']) {
      gwHeaders['x-anyrun-network-token'] = cleanNetToken;
    }

    let effectiveToken = cleanGatewayToken;
    if (cleanCredential) {
      if (cleanGatewayToken) gwHeaders['x-sand-gateway-token'] = cleanGatewayToken;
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
      entries: { [secrets.activeAccountKey]: { savedAtMs: Date.now(), encrypted } },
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
