import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { LINUX_BASIC_TEXT_PASSWORD, SAFE_STORAGE_IV, SAFE_STORAGE_SALT } from './types.js';

export interface SandSecretsAuth {
  accessToken: string;
  refreshToken?: string;
  teamId?: string;
  appVersion?: string;
  accountKey?: string;
}

const SAND_SECRETS_CACHE_TTL_MS = 15_000;
const KEYRING_CACHE_TTL_MS = 120_000;
const KEYRING_TIMEOUT_MS = 800;

// Derive the v10 'peanuts'/'saltysalt' AES-128 key once at module load (0 PBKDF2 per request)
const V10_SAFE_STORAGE_KEY = crypto.pbkdf2Sync(LINUX_BASIC_TEXT_PASSWORD, SAFE_STORAGE_SALT, 1, 16, 'sha1');

let keyringCache: { key: Buffer | null; cachedAtMs: number; errorMsg?: string } | null = null;
let keyringRefreshInFlight: Promise<Buffer | null> | null = null;

interface CachedSandSecretsEntry {
  value: SandSecretsAuth | null;
  mtimeMs: number;
  statusMtimeMs: number;
  cachedAtMs: number;
}

const sandSecretsCache = new Map<string, CachedSandSecretsEntry>();

export function refreshV11KeyringKeyAsync(): Promise<Buffer | null> {
  if (process.platform !== 'linux') return Promise.resolve(null);
  if (keyringRefreshInFlight) return keyringRefreshInFlight;

  keyringRefreshInFlight = new Promise<Buffer | null>((resolve) => {
    execFile(
      'secret-tool',
      ['lookup', 'xdg:schema', 'chrome_libsecret_os_crypt_password_v2', 'application', 'Grok Bot'],
      { encoding: 'utf8', timeout: KEYRING_TIMEOUT_MS },
      (err, stdout) => {
        const now = Date.now();
        keyringRefreshInFlight = null;
        if (err) {
          keyringCache = { key: null, cachedAtMs: now, errorMsg: err.message || 'secret-tool lookup failed' };
          resolve(null);
          return;
        }
        const password = String(stdout ?? '').trimEnd();
        if (!password) {
          keyringCache = {
            key: null,
            cachedAtMs: now,
            errorMsg: 'Linux keyring returned empty Grok Bot Safe Storage secret',
          };
          resolve(null);
          return;
        }
        const key = crypto.pbkdf2Sync(password, SAFE_STORAGE_SALT, 1, 16, 'sha1');
        keyringCache = { key, cachedAtMs: now };
        resolve(key);
      }
    );
  });
  return keyringRefreshInFlight;
}

function resolveV11KeyringKey(): Buffer {
  const now = Date.now();
  const isFresh = Boolean(keyringCache && now - keyringCache.cachedAtMs < KEYRING_CACHE_TTL_MS);
  if (!isFresh) {
    // Non-blocking background refresh so hot HTTP routes never freeze the Node event loop
    void refreshV11KeyringKeyAsync();
  }
  if (keyringCache?.key) {
    return keyringCache.key;
  }
  throw new Error(keyringCache?.errorMsg ?? 'Linux keyring secret refresh pending');
}

export function encryptLinuxSafeStorageV10(plaintext: string): string {
  const cipher = crypto.createCipheriv('aes-128-cbc', V10_SAFE_STORAGE_KEY, SAFE_STORAGE_IV);
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from('v10', 'latin1'), body]).toString('base64');
}

export function decryptLinuxSafeStorage(encryptedBase64: string): string {
  if (typeof encryptedBase64 !== 'string' || !encryptedBase64) {
    throw new Error('Encrypted Safe Storage payload is empty');
  }
  const encrypted = Buffer.from(encryptedBase64, 'base64');
  if (encrypted.length <= 3) throw new Error('Encrypted Safe Storage payload is truncated');
  const prefix = encrypted.subarray(0, 3).toString('latin1');
  let key: Buffer;
  if (prefix === 'v10') {
    key = V10_SAFE_STORAGE_KEY;
  } else if (prefix === 'v11' && process.platform === 'linux') {
    key = resolveV11KeyringKey();
  } else {
    throw new Error(`Unsupported Grok Bot Safe Storage prefix: ${prefix}`);
  }
  const decipher = crypto.createDecipheriv('aes-128-cbc', key, SAFE_STORAGE_IV);
  return Buffer.concat([decipher.update(encrypted.subarray(3)), decipher.final()]).toString('utf8');
}

function statMtimeSafe(filePath: string): number {
  try {
    return statSync(filePath).mtimeMs;
  } catch {
    return -1;
  }
}

export function clearSandSecretsAuthCache(profileDir?: string): void {
  if (!profileDir?.trim()) {
    sandSecretsCache.clear();
    return;
  }
  sandSecretsCache.delete(path.resolve(profileDir.trim(), 'Grok Bot', 'sand-secrets.json'));
}

function tryDecryptField(account: Record<string, unknown>, field: string): string | undefined {
  const raw = account[field];
  if (typeof raw !== 'string' || !raw) return undefined;
  try {
    const dec = decryptLinuxSafeStorage(raw).trim();
    return dec || undefined;
  } catch {
    return undefined;
  }
}

export function readSandSecretsAuth(profileDir?: string): SandSecretsAuth | null {
  if (process.env.XPLOREOS_DISABLE_SAND_SECRETS === '1') return null;
  const dir = profileDir?.trim();
  if (!dir) return null;

  const grokBotDir = path.resolve(dir, 'Grok Bot');
  const secretsPath = path.join(grokBotDir, 'sand-secrets.json');
  const statusPath = path.join(grokBotDir, 'desktop-status.json');
  const now = Date.now();

  const cached = sandSecretsCache.get(secretsPath);
  if (cached && now - cached.cachedAtMs < SAND_SECRETS_CACHE_TTL_MS) {
    return cached.value ? { ...cached.value } : null;
  }

  const mtimeMs = statMtimeSafe(secretsPath);
  const statusMtimeMs = statMtimeSafe(statusPath);
  if (cached && cached.mtimeMs === mtimeMs && cached.statusMtimeMs === statusMtimeMs) {
    cached.cachedAtMs = now;
    return cached.value ? { ...cached.value } : null;
  }
  if (mtimeMs < 0) {
    sandSecretsCache.set(secretsPath, { value: null, mtimeMs: -1, statusMtimeMs, cachedAtMs: now });
    return null;
  }

  let parsedValue: SandSecretsAuth | null = null;
  try {
    const stored = JSON.parse(readFileSync(secretsPath, 'utf8')) as Record<string, unknown>;
    if (stored && typeof stored === 'object' && (stored.version == null || stored.version === 1)) {
      const rawAccs = stored['cursor-accounts'];
      const accountsRoot =
        typeof rawAccs === 'string'
          ? (JSON.parse(rawAccs) as Record<string, unknown>)
          : rawAccs && typeof rawAccs === 'object'
            ? (rawAccs as Record<string, unknown>)
            : null;
      const accountsMap =
        accountsRoot && typeof accountsRoot.accounts === 'object' && accountsRoot.accounts !== null
          ? (accountsRoot.accounts as Record<string, Record<string, unknown>>)
          : {};
      const activeKey =
        typeof accountsRoot?.active === 'string' && Object.prototype.hasOwnProperty.call(accountsMap, accountsRoot.active)
          ? accountsRoot.active
          : Object.keys(accountsMap)[0];

      const activeAccount = activeKey ? accountsMap[activeKey] : undefined;
      const accessToken = activeAccount ? tryDecryptField(activeAccount, 'cursor-access-token') : undefined;
      if (activeKey && activeAccount && accessToken) {
        const refreshToken = tryDecryptField(activeAccount, 'cursor-refresh-token');
        const rawTeam = tryDecryptField(activeAccount, 'cursor-selected-team-id');
        const teamId = rawTeam && /^[1-9][0-9]*$/.test(rawTeam) ? rawTeam : undefined;
        let appVersion: string | undefined;
        if (statusMtimeMs >= 0) {
          try {
            const status = JSON.parse(readFileSync(statusPath, 'utf8')) as Record<string, unknown>;
            if (typeof status.appVersion === 'string' && status.appVersion.trim()) {
              appVersion = status.appVersion.trim();
            }
          } catch {
            // Optional desktop-status.json
          }
        }
        parsedValue = {
          accessToken,
          ...(refreshToken ? { refreshToken } : {}),
          ...(teamId ? { teamId } : {}),
          ...(appVersion ? { appVersion } : {}),
          accountKey: activeKey,
        };
      }
    }
  } catch {
    parsedValue = null;
  }

  sandSecretsCache.set(secretsPath, { value: parsedValue, mtimeMs, statusMtimeMs, cachedAtMs: now });
  return parsedValue ? { ...parsedValue } : null;
}
