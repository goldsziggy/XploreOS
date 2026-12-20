import { execFile } from 'node:child_process';
import { X509Certificate, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import os from 'node:os';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { DeviceTlsInfo } from '@xploreos/shared';

const execFileAsync = promisify(execFile);

export const BASE_SANS = [
  'DNS:localhost',
  'DNS:xploreos',
  'DNS:xploreos.local',
  'IP:127.0.0.1',
  'IP:::1',
] as const;

export interface LocalNetworkSanIps {
  lanIps: string[];
  tailscaleIpv4: string | null;
  tailscaleIpv6: string | null;
  allIps: string[];
}

export function collectLocalNetworkSanIps(): LocalNetworkSanIps {
  const lanIps: string[] = [];
  let tailscaleIpv4: string | null = null;
  let tailscaleIpv6: string | null = null;
  const seen = new Set<string>();

  const nets = os.networkInterfaces();
  for (const [ifaceName, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    const isTailscaleIface = /^tailscale\d*$/i.test(ifaceName);
    for (const info of addrs) {
      if (!info || info.internal) continue;
      const addr = info.address.split('%')[0]?.trim() ?? '';
      if (!addr) continue;
      const lower = addr.toLowerCase();
      // Skip link-local addresses (APIPA 169.254.x.x and IPv6 fe80::)
      if (lower.startsWith('169.254.') || lower.startsWith('fe80:')) continue;

      const isTsV4 = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/.test(addr);
      const isTsV6 = lower.startsWith('fd7a:115c:a1e0:');

      if (isTailscaleIface || isTsV4 || isTsV6) {
        if (isIP(addr) === 4 && !tailscaleIpv4) tailscaleIpv4 = addr;
        else if (isIP(addr) === 6 && !tailscaleIpv6) tailscaleIpv6 = lower;
      } else if (isIP(addr)) {
        if (!seen.has(lower)) {
          seen.add(lower);
          lanIps.push(isIP(addr) === 6 ? lower : addr);
        }
      }
    }
  }

  const allIps = [...lanIps];
  if (tailscaleIpv4 && !seen.has(tailscaleIpv4)) allIps.push(tailscaleIpv4);
  if (tailscaleIpv6 && !seen.has(tailscaleIpv6)) allIps.push(tailscaleIpv6);
  return { lanIps, tailscaleIpv4, tailscaleIpv6, allIps };
}

export interface TlsMaterial {
  key: Buffer;
  cert: Buffer;
  keyPath: string;
  certPath: string;
  created: boolean;
}

export interface RegenerateTlsOptions {
  lanIp?: string | null;
  lanIps?: string[];
  tailscaleIp?: string | null;
  tailscaleIpv6?: string | null;
  tailscaleDns?: string | null;
  extraSans?: string[];
}

function resolveOpensslBinary(): string {
  if (process.platform !== 'win32') return 'openssl';

  const pathDirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    const candidate = path.join(dir, 'openssl.exe');
    if (existsSync(candidate)) return candidate;
  }

  const gitCandidates = [
    'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
    'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe',
    'C:\\Program Files (x86)\\Git\\usr\\bin\\openssl.exe',
  ];
  for (const candidate of gitCandidates) {
    if (existsSync(candidate)) return candidate;
  }

  return 'openssl';
}

export function canonicalizeIp(rawIp: string): string {
  const trimmed = rawIp.trim().split('%')[0] ?? '';
  const family = isIP(trimmed);
  if (family === 4) return trimmed;
  if (family !== 6) return trimmed.toLowerCase();

  // Expand IPv6 into 8 16-bit numeric groups (handles :: shorthand and OpenSSL zero-expanded output)
  const lower = trimmed.toLowerCase();
  const parts = lower.split('::');
  if (parts.length > 2) return lower;
  const left = parts[0] ? parts[0].split(':').filter(Boolean) : [];
  const right = parts[1] ? parts[1].split(':').filter(Boolean) : [];
  const missing = parts.length === 2 ? 8 - (left.length + right.length) : 0;
  if (missing < 0 || left.length + right.length + missing !== 8) return lower;
  const groups = [
    ...left.map((g) => parseInt(g, 16)),
    ...Array<number>(missing).fill(0),
    ...right.map((g) => parseInt(g, 16)),
  ];
  if (groups.some((n) => !Number.isFinite(n) || n < 0 || n > 0xffff)) return lower;

  // Compress longest run of >= 2 zero groups per RFC 5952
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;
  for (let i = 0; i < 8; i += 1) {
    if (groups[i] === 0) {
      if (curStart === -1) curStart = i;
      curLen += 1;
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }
  const hex = groups.map((g) => g.toString(16));
  if (bestLen >= 2) {
    const before = hex.slice(0, bestStart).join(':');
    const after = hex.slice(bestStart + bestLen).join(':');
    return `${before}::${after}`;
  }
  return hex.join(':');
}

function normalizeSanEntry(raw: string): string | null {
  const trimmed = raw.trim().replace(/\.$/, '');
  if (!trimmed) return null;

  let prefix: 'DNS' | 'IP';
  let value: string;

  if (/^IP Address:/i.test(trimmed)) {
    prefix = 'IP';
    value = trimmed.slice('IP Address:'.length).trim();
  } else if (/^IP:/i.test(trimmed)) {
    prefix = 'IP';
    value = trimmed.slice('IP:'.length).trim();
  } else if (/^DNS:/i.test(trimmed)) {
    prefix = 'DNS';
    value = trimmed.slice('DNS:'.length).trim().replace(/\.$/, '');
  } else if (isIP(trimmed)) {
    prefix = 'IP';
    value = trimmed;
  } else {
    prefix = 'DNS';
    value = trimmed;
  }

  if (!value) return null;
  if (prefix === 'IP') {
    if (!isIP(value)) return null;
    return `IP:${canonicalizeIp(value)}`;
  }
  // Strict hostname characters so openssl -addext cannot be injected
  if (!/^[a-zA-Z0-9*.-]{1,253}$/.test(value)) return null;
  return `DNS:${value.toLowerCase()}`;
}

export function buildSanList(options?: RegenerateTlsOptions): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const push = (raw?: string | null) => {
    if (!raw) return;
    const normalized = normalizeSanEntry(raw);
    if (!normalized) return;
    const key = normalized.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(normalized);
  };

  for (const base of BASE_SANS) push(base);
  push(options?.lanIp);
  for (const ip of options?.lanIps ?? []) push(ip);
  push(options?.tailscaleIp);
  push(options?.tailscaleIpv6);
  push(options?.tailscaleDns);
  for (const extra of options?.extraSans ?? []) push(extra);

  return result;
}

export function extractCertificateSans(cert: Buffer | string): string[] {
  const parsed = new X509Certificate(cert);
  const rawSan = parsed.subjectAltName ?? '';
  if (!rawSan.trim()) return [];

  const seen = new Set<string>();
  const sans: string[] = [];
  for (const part of rawSan.split(',')) {
    const normalized = normalizeSanEntry(part);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    sans.push(normalized);
  }
  return sans;
}

export function certMatchesSans(cert: Buffer | string, requiredSans: string[]): boolean {
  const required = requiredSans
    .map((entry) => normalizeSanEntry(entry))
    .filter((entry): entry is string => Boolean(entry));
  if (required.length === 0) return true;

  const actual = new Set(extractCertificateSans(cert).map((entry) => entry.toLowerCase()));
  return required.every((entry) => actual.has(entry.toLowerCase()));
}

export function certIsIosCompliant(cert: Buffer | string): boolean {
  try {
    const parsed = new X509Certificate(cert);
    const notBeforeMs = Date.parse(parsed.validFrom);
    const notAfterMs = Date.parse(parsed.validTo);
    if (!Number.isFinite(notBeforeMs) || !Number.isFinite(notAfterMs)) return false;
    const validityDays = (notAfterMs - notBeforeMs) / (24 * 60 * 60 * 1000);
    // Apple HT211025: iOS 13+ hard-rejects TLS server certs valid for > 398 days
    if (validityDays > 397) return false;
    // Apple HT210176: iOS 13+ requires ExtendedKeyUsage id-kp-serverAuth (1.3.6.1.5.5.7.3.1)
    const eku = parsed.keyUsage ?? [];
    const hasServerAuth = eku.includes('1.3.6.1.5.5.7.3.1');
    return hasServerAuth;
  } catch {
    return false;
  }
}

async function generateCertificateFiles(
  keyPath: string,
  certPath: string,
  sans: string[]
): Promise<{ key: Buffer; cert: Buffer }> {
  await fs.mkdir(path.dirname(keyPath), { recursive: true });
  await fs.mkdir(path.dirname(certPath), { recursive: true });

  const suffix = `.tmp-${process.pid}-${randomBytes(6).toString('hex')}`;
  const tmpKeyPath = `${keyPath}${suffix}`;
  const tmpCertPath = `${certPath}${suffix}`;
  const opensslBin = resolveOpensslBinary();

  try {
    await execFileAsync(opensslBin, [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-sha256',
      // Apple iOS/macOS HT211025 hard max is 398 days — use 365 days
      '-days',
      '365',
      '-nodes',
      '-keyout',
      tmpKeyPath,
      '-out',
      tmpCertPath,
      '-subj',
      '/CN=xploreos.local',
      '-addext',
      'basicConstraints=critical,CA:TRUE,pathlen:0',
      '-addext',
      'keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign',
      // Apple iOS HT210176 mandates ExtendedKeyUsage serverAuth
      '-addext',
      'extendedKeyUsage=serverAuth',
      '-addext',
      `subjectAltName=${sans.join(',')}`,
    ]);
    await fs.chmod(tmpKeyPath, 0o600).catch(() => {});
    await fs.rename(tmpKeyPath, keyPath);
    await fs.rename(tmpCertPath, certPath);
    await fs.chmod(keyPath, 0o600).catch(() => {});
  } catch (err) {
    await fs.unlink(tmpKeyPath).catch(() => {});
    await fs.unlink(tmpCertPath).catch(() => {});
    throw err;
  }

  const [key, cert] = await Promise.all([fs.readFile(keyPath), fs.readFile(certPath)]);
  return { key, cert };
}

export async function loadOrCreateTls(dir: string, extraSans?: string[]): Promise<TlsMaterial> {
  const keyPath = process.env.XPLOREOS_TLS_KEY || path.join(dir, 'xploreos-admin.key');
  const certPath = process.env.XPLOREOS_TLS_CERT || path.join(dir, 'xploreos-admin.crt');
  if (existsSync(keyPath) && existsSync(certPath)) {
    const [key, cert] = await Promise.all([fs.readFile(keyPath), fs.readFile(certPath)]);
    return { key, cert, keyPath, certPath, created: false };
  }

  const sans = buildSanList({ extraSans });
  const { key, cert } = await generateCertificateFiles(keyPath, certPath, sans);
  return { key, cert, keyPath, certPath, created: true };
}

export async function regenerateTls(
  dir: string,
  options?: RegenerateTlsOptions
): Promise<TlsMaterial> {
  const keyPath = process.env.XPLOREOS_TLS_KEY || path.join(dir, 'xploreos-admin.key');
  const certPath = process.env.XPLOREOS_TLS_CERT || path.join(dir, 'xploreos-admin.crt');
  const sans = buildSanList(options);
  const { key, cert } = await generateCertificateFiles(keyPath, certPath, sans);
  return { key, cert, keyPath, certPath, created: true };
}

export function describeCertificate(cert: Buffer | string): DeviceTlsInfo {
  const parsed = new X509Certificate(cert);
  return {
    fingerprintSha256: parsed.fingerprint256,
    subject: parsed.subject,
    notAfter: parsed.validTo,
    sans: extractCertificateSans(cert),
  };
}

export async function loadOrCreateSessionSecret(filePath: string): Promise<string> {
  if (existsSync(filePath)) {
    const existing = (await fs.readFile(filePath, 'utf8')).trim();
    if (existing.length >= 32) return existing;
  }
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const secret = randomBytes(32).toString('hex');
  await fs.writeFile(filePath, secret, { mode: 0o600 });
  return secret;
}
