#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DEFAULT_PROFILE_DIR = '/var/lib/xploreos/grokbot-profile';
const DEFAULT_API_BASE = 'https://api2.cursor.sh';
const SAFE_STORAGE_SALT = 'saltysalt';
const LINUX_BASIC_TEXT_PASSWORD = 'peanuts';
const SAFE_STORAGE_IV = Buffer.alloc(16, 32); // 16 ASCII space bytes (0x20)
const DEFAULT_TIMEOUT_MS = 12_000;

function parseArgs(argv) {
  let quick = false;
  let force = false;
  let json = false;
  let verifyLive = false;
  let profileDir =
    process.env.XPLOREOS_GROKBOT_PROFILE_DIR?.trim() ||
    process.env.XDG_CONFIG_HOME?.trim() ||
    DEFAULT_PROFILE_DIR;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--quick') {
      quick = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--json') {
      json = true;
    } else if (arg === '--verify-live') {
      verifyLive = true;
    } else if (arg === '--profile-dir' && argv[i + 1]) {
      profileDir = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--profile-dir=')) {
      profileDir = arg.slice('--profile-dir='.length);
    }
  }

  return { quick, force, json, verifyLive, profileDir };
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath, payload) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
  try {
    fs.chmodSync(tmpPath, 0o600);
  } catch {
    // Ignore on non-POSIX filesystems
  }
  fs.renameSync(tmpPath, filePath);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    // Ignore on non-POSIX filesystems
  }
}

function deriveLinuxSafeStorageKey(password) {
  return crypto.pbkdf2Sync(password, SAFE_STORAGE_SALT, 1, 16, 'sha1');
}

function encryptLinuxV10(plaintext) {
  const key = deriveLinuxSafeStorageKey(LINUX_BASIC_TEXT_PASSWORD);
  const cipher = crypto.createCipheriv('aes-128-cbc', key, SAFE_STORAGE_IV);
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from('v10', 'latin1'), body]).toString('base64');
}

function readLinuxKeyringPassword() {
  return execFileSync(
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
}

function decryptLinuxSafeStorage(encryptedBase64) {
  if (typeof encryptedBase64 !== 'string' || !encryptedBase64) {
    throw new Error('Encrypted Safe Storage payload is empty');
  }
  const encrypted = Buffer.from(encryptedBase64, 'base64');
  if (encrypted.length <= 3) {
    throw new Error('Encrypted Safe Storage payload is truncated');
  }
  const prefix = encrypted.subarray(0, 3).toString('latin1');
  let password;
  if (prefix === 'v10') {
    password = LINUX_BASIC_TEXT_PASSWORD;
  } else if (prefix === 'v11') {
    password = readLinuxKeyringPassword();
  } else {
    throw new Error(`Unsupported Grok Bot Safe Storage prefix: ${prefix}`);
  }
  const key = deriveLinuxSafeStorageKey(password);
  const decipher = crypto.createDecipheriv('aes-128-cbc', key, SAFE_STORAGE_IV);
  return Buffer.concat([decipher.update(encrypted.subarray(3)), decipher.final()]).toString('utf8');
}

function parseSandSecrets(secretsPath) {
  const stored = readJsonSafe(secretsPath);
  if (!stored || typeof stored !== 'object') {
    return { usersCount: 0, activeKey: null, activeAccount: null };
  }
  if (stored.version != null && stored.version !== 1) {
    return { usersCount: 0, activeKey: null, activeAccount: null };
  }
  let accountsRoot = null;
  if (typeof stored['cursor-accounts'] === 'string') {
    try {
      accountsRoot = JSON.parse(stored['cursor-accounts']);
    } catch {
      accountsRoot = null;
    }
  } else if (stored['cursor-accounts'] && typeof stored['cursor-accounts'] === 'object') {
    accountsRoot = stored['cursor-accounts'];
  }
  const accountsMap =
    accountsRoot && typeof accountsRoot.accounts === 'object' && accountsRoot.accounts !== null
      ? accountsRoot.accounts
      : {};
  const keys = Object.keys(accountsMap);
  const activeKey =
    typeof accountsRoot?.active === 'string' && Object.prototype.hasOwnProperty.call(accountsMap, accountsRoot.active)
      ? accountsRoot.active
      : null;
  return {
    usersCount: keys.length,
    activeKey,
    activeAccount: activeKey ? accountsMap[activeKey] : null,
  };
}

function isQuickCompatibleDescriptor(wrapped) {
  if (!wrapped || typeof wrapped !== 'object') return false;
  const ver = wrapped.version;
  if (ver === 1 || ver == null) {
    return typeof wrapped.encrypted === 'string' && wrapped.encrypted.length > 0;
  }
  if (ver === 2 || ver === 3) {
    if (!wrapped.entries || typeof wrapped.entries !== 'object' || Array.isArray(wrapped.entries)) {
      return false;
    }
    const vals = Object.values(wrapped.entries);
    // grok-bot-cli@0.12.5 requires exactly 1 entry (0 => EMPTY_ENTRIES, >1 => AMBIGUOUS_ENTRIES)
    if (vals.length !== 1) return false;
    const only = vals[0];
    return Boolean(only && typeof only === 'object' && typeof only.encrypted === 'string' && only.encrypted.length > 0);
  }
  return false;
}

function normalizeHeaderMap(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v == null || v === '') continue;
    out[String(k).toLowerCase()] = String(v);
  }
  return out;
}

function extractGatewayDescriptorPayload(body) {
  const gatewayUrl = body?.gatewayUrl ?? body?.gateway_url;
  const gatewayToken = body?.gatewayToken ?? body?.gateway_token;
  const gatewayCredential = body?.gatewayCredential ?? body?.gateway_credential;
  const gatewayPortToken = body?.gatewayPortToken ?? body?.gateway_port_token;
  const netToken =
    body?.anyrunNetworkToken ??
    body?.anyrun_network_token ??
    body?.networkToken ??
    body?.network_token;

  const cleanBaseUrl = typeof gatewayUrl === 'string' ? gatewayUrl.trim().replace(/\/+$/, '') : '';
  const cleanGatewayToken = typeof gatewayToken === 'string' ? gatewayToken.trim() : '';
  const cleanCredential = typeof gatewayCredential === 'string' ? gatewayCredential.trim() : '';
  const cleanPortToken = typeof gatewayPortToken === 'string' ? gatewayPortToken.trim() : '';
  const cleanNetToken = typeof netToken === 'string' ? netToken.trim() : '';

  const mapped = normalizeHeaderMap(body?.gatewayHeaders ?? body?.gateway_headers);
  const gwHeaders = { ...mapped };

  // Mirror Grok Bot v1.14.0 Uxr()/nVt()/YGt() routing & auth headers:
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
    return null;
  }

  return {
    baseUrl: cleanBaseUrl,
    token: effectiveToken,
    ...(Object.keys(gwHeaders).length > 0 ? { headers: gwHeaders } : {}),
  };
}

async function probeDescriptorRoute(parsed) {
  if (!parsed || typeof parsed.baseUrl !== 'string' || typeof parsed.token !== 'string') {
    return { reachable: false, status: 0 };
  }
  const base = parsed.baseUrl.trim().replace(/\/+$/, '');
  const gwHeaders = normalizeHeaderMap(parsed.headers);
  try {
    const resp = await fetch(`${base}/api/listAgents`, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${parsed.token.trim()}`,
        ...gwHeaders,
      },
      body: '{}',
      signal: AbortSignal.timeout(4_500),
    });
    return { reachable: resp.ok, status: resp.status };
  } catch {
    return { reachable: false, status: 0 };
  }
}

function tryNormalizeDescriptorToV3(descriptorPath, wrapped, preferredAccountKey) {
  if (!wrapped || typeof wrapped !== 'object') return null;
  if (!wrapped.entries || typeof wrapped.entries !== 'object' || Array.isArray(wrapped.entries)) {
    return null;
  }
  const allEntries = Object.entries(wrapped.entries).filter(
    ([, val]) => val && typeof val === 'object' && typeof val.encrypted === 'string' && val.encrypted.length > 0
  );
  if (allEntries.length === 0) return null;

  // Prefer the active account key, then fall back to most recently saved entry
  allEntries.sort((a, b) => {
    if (preferredAccountKey) {
      if (a[0] === preferredAccountKey && b[0] !== preferredAccountKey) return -1;
      if (b[0] === preferredAccountKey && a[0] !== preferredAccountKey) return 1;
    }
    return (Number(b[1]?.savedAtMs) || 0) - (Number(a[1]?.savedAtMs) || 0);
  });

  for (const [entryKey, entryVal] of allEntries) {
    try {
      const clear = decryptLinuxSafeStorage(entryVal.encrypted);
      const parsed = JSON.parse(clear);
      if (
        parsed &&
        typeof parsed === 'object' &&
        typeof parsed.baseUrl === 'string' &&
        parsed.baseUrl.trim() &&
        typeof parsed.token === 'string' &&
        parsed.token.trim()
      ) {
        const normalized = {
          version: 3,
          entries: {
            [entryKey]: {
              savedAtMs: Number(entryVal.savedAtMs) || Date.now(),
              encrypted: entryVal.encrypted,
            },
          },
        };
        writeJsonAtomic(descriptorPath, normalized);
        return {
          accountKey: entryKey,
          baseUrl: parsed.baseUrl.trim().replace(/\/+$/, ''),
        };
      }
    } catch {
      // Try next entry if this one fails decryption/validation
    }
  }
  return null;
}

function emitResult(jsonFlag, summary) {
  if (jsonFlag) {
    process.stdout.write(`${JSON.stringify(summary)}\n`);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const grokBotDir = path.join(opts.profileDir, 'Grok Bot');
  const desktopStatusPath = path.join(grokBotDir, 'desktop-status.json');
  const secretsPath = path.join(grokBotDir, 'sand-secrets.json');
  const descriptorPath = path.join(grokBotDir, 'gateway-descriptor.json');

  const wrapped = readJsonSafe(descriptorPath);

  // Fast path (< 2ms, zero crypto/network I/O) for /usr/local/bin/gbot wrapper
  if (opts.quick && !opts.force && isQuickCompatibleDescriptor(wrapped)) {
    emitResult(opts.json, {
      ok: true,
      action: 'unchanged',
      descriptorVersion: wrapped.version ?? 1,
      profileDir: opts.profileDir,
    });
    return;
  }

  const desktopStatus = readJsonSafe(desktopStatusPath);
  const signedInDetected = desktopStatus?.signedIn === true;
  const appVersion =
    typeof desktopStatus?.appVersion === 'string' && desktopStatus.appVersion.trim()
      ? desktopStatus.appVersion.trim()
      : null;
  const secrets = parseSandSecrets(secretsPath);

  // Step (a): Zero-network downgrade of Thick Client v1.14.0 version 4 -> version 3 (or multi-entry cleanup)
  if (!opts.force && wrapped && (wrapped.version === 4 || (typeof wrapped.version === 'number' && wrapped.version > 3) || ((wrapped.version === 2 || wrapped.version === 3) && Object.keys(wrapped.entries ?? {}).length > 1))) {
    const normalized = tryNormalizeDescriptorToV3(descriptorPath, wrapped, secrets.activeKey);
    if (normalized) {
      let routeLive = opts.quick;
      let routeAuthRejected = false;
      if (!opts.quick) {
        const refreshedWrapped = readJsonSafe(descriptorPath);
        const enc = Object.values(refreshedWrapped?.entries ?? {})[0]?.encrypted;
        try {
          const parsed = JSON.parse(decryptLinuxSafeStorage(enc));
          const probe = await probeDescriptorRoute(parsed);
          routeLive = probe.reachable;
          routeAuthRejected = probe.status === 401 || probe.status === 403;
        } catch {
          routeLive = false;
        }
      }
      if (routeLive || (!opts.verifyLive && !routeAuthRejected && !secrets.activeAccount?.['cursor-access-token'])) {
        emitResult(opts.json, {
          ok: true,
          action: 'normalized_v4_to_v3',
          previousVersion: wrapped.version,
          descriptorVersion: 3,
          signedInDetected,
          discoveredUsersCount: secrets.usersCount,
          accountKey: normalized.accountKey,
          gatewayUrl: normalized.baseUrl,
          profileDir: opts.profileDir,
        });
        return;
      }
    }
  }

  // If already valid v1/v2/v3 and not forced, verify decryption & live pod reachability before skipping refresh
  if (!opts.force && isQuickCompatibleDescriptor(wrapped)) {
    const enc =
      wrapped.version === 2 || wrapped.version === 3
        ? Object.values(wrapped.entries)[0]?.encrypted
        : wrapped.encrypted;
    try {
      const parsed = JSON.parse(decryptLinuxSafeStorage(enc));
      if (parsed?.baseUrl && parsed?.token) {
        const probe = opts.quick ? { reachable: true, status: 200 } : await probeDescriptorRoute(parsed);
        const authRejected = probe.status === 401 || probe.status === 403;
        if (probe.reachable || (!opts.verifyLive && !authRejected && !secrets.activeAccount?.['cursor-access-token'])) {
          if (!opts.quick && probe.reachable) {
            try {
              const now = new Date();
              fs.utimesSync(descriptorPath, now, now);
            } catch {
              // Ignore utimes failure on read-only test fixtures
            }
          }
          emitResult(opts.json, {
            ok: true,
            action: 'unchanged',
            descriptorVersion: wrapped.version ?? 1,
            signedInDetected,
            discoveredUsersCount: secrets.usersCount,
            accountKey: secrets.activeKey,
            gatewayUrl: String(parsed.baseUrl).replace(/\/+$/, ''),
            profileDir: opts.profileDir,
          });
          return;
        }
      }
    } catch {
      // Fall through to EnsureSandBox refresh below
    }
  }

  // Step (b): Refresh gateway-descriptor.json via EnsureSandBox using active sand-secrets.json account
  const encryptedAccessToken = secrets.activeAccount?.['cursor-access-token'];
  if (!secrets.activeKey || typeof encryptedAccessToken !== 'string' || !encryptedAccessToken) {
    emitResult(opts.json, {
      ok: false,
      action: 'skipped_no_account',
      signedInDetected,
      discoveredUsersCount: secrets.usersCount,
      profileDir: opts.profileDir,
      reason: 'No active Grok Bot account with access token found in sand-secrets.json',
    });
    if (opts.verifyLive) process.exitCode = 1;
    return;
  }

  let accessToken;
  let teamId;
  try {
    accessToken = decryptLinuxSafeStorage(encryptedAccessToken).trim();
    const encTeam = secrets.activeAccount?.['cursor-selected-team-id'];
    if (typeof encTeam === 'string' && encTeam) {
      const decTeam = decryptLinuxSafeStorage(encTeam).trim();
      if (/^[1-9][0-9]*$/.test(decTeam) && Number.isSafeInteger(Number(decTeam))) {
        teamId = decTeam;
      }
    }
  } catch (err) {
    emitResult(opts.json, {
      ok: false,
      action: 'error',
      signedInDetected,
      discoveredUsersCount: secrets.usersCount,
      accountKey: secrets.activeKey,
      error: err instanceof Error ? err.message : 'Failed to decrypt sand-secrets.json access token',
    });
    process.exitCode = 1;
    return;
  }

  if (!accessToken) {
    emitResult(opts.json, {
      ok: false,
      action: 'skipped_no_account',
      signedInDetected,
      discoveredUsersCount: secrets.usersCount,
      accountKey: secrets.activeKey,
      reason: 'Decrypted access token is empty',
    });
    if (opts.verifyLive) process.exitCode = 1;
    return;
  }

  const apiBase = (process.env.CURSOR_API_BASE_URL || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  const endpoint = `${apiBase}/aiserver.v1.GrokBotService/EnsureSandBox`;
  const clientVersion = process.env.SAND_CLIENT_VERSION?.trim() || appVersion || '1.14.0';

  const headers = {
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

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify({ wake: true }),
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });

    const rawText = await resp.text();
    let body = {};
    try {
      body = rawText ? JSON.parse(rawText) : {};
    } catch {
      body = {};
    }

    if (!resp.ok) {
      const detail = typeof body.message === 'string' ? body.message : typeof body.error === 'string' ? body.error : resp.statusText;
      emitResult(opts.json, {
        ok: false,
        action: 'error',
        signedInDetected,
        discoveredUsersCount: secrets.usersCount,
        accountKey: secrets.activeKey,
        error: `EnsureSandBox failed (HTTP ${resp.status}): ${String(detail || 'request error').slice(0, 180)}`,
      });
      process.exitCode = 1;
      return;
    }

    const descriptorPayload = extractGatewayDescriptorPayload(body);
    if (!descriptorPayload) {
      emitResult(opts.json, {
        ok: false,
        action: 'error',
        signedInDetected,
        discoveredUsersCount: secrets.usersCount,
        accountKey: secrets.activeKey,
        error: 'EnsureSandBox returned incomplete gatewayUrl/gatewayToken',
      });
      process.exitCode = 1;
      return;
    }

    const cleanBaseUrl = descriptorPayload.baseUrl;
    const headerKeys = Object.keys(descriptorPayload.headers ?? {});

    const encrypted = encryptLinuxV10(JSON.stringify(descriptorPayload));
    const wrappedOut = {
      version: 3,
      entries: {
        [secrets.activeKey]: {
          savedAtMs: Date.now(),
          encrypted,
        },
      },
    };

    writeJsonAtomic(descriptorPath, wrappedOut);

    emitResult(opts.json, {
      ok: true,
      action: 'fetched_sandbox',
      descriptorVersion: 3,
      signedInDetected,
      discoveredUsersCount: secrets.usersCount,
      accountKey: secrets.activeKey,
      gatewayUrl: cleanBaseUrl,
      headerKeys,
      profileDir: opts.profileDir,
    });
  } catch (err) {
    emitResult(opts.json, {
      ok: false,
      action: 'error',
      signedInDetected,
      discoveredUsersCount: secrets.usersCount,
      accountKey: secrets.activeKey,
      error: err instanceof Error ? err.message : 'EnsureSandBox network request failed',
    });
    process.exitCode = 1;
  }
}

await main();
