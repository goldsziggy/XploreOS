import { execFile } from 'node:child_process';
import { X509Certificate, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { DeviceTlsInfo } from '@xploreos/shared';

const execFileAsync = promisify(execFile);

const BASE_SANS = ['DNS:xploreos.local', 'DNS:localhost', 'IP:127.0.0.1'] as const;

export interface TlsMaterial {
  key: Buffer;
  cert: Buffer;
  keyPath: string;
  certPath: string;
  created: boolean;
}

export interface RegenerateTlsOptions {
  lanIp?: string | null;
  tailscaleIp?: string | null;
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
    return `IP:${value}`;
  }
  // Strict hostname characters so openssl -addext cannot be injected
  if (!/^[a-zA-Z0-9*.-]{1,253}$/.test(value)) return null;
  return `DNS:${value.toLowerCase()}`;
}

function buildSanList(options?: RegenerateTlsOptions): string[] {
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
  push(options?.tailscaleIp);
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
      '-days',
      '825',
      '-nodes',
      '-keyout',
      tmpKeyPath,
      '-out',
      tmpCertPath,
      '-subj',
      '/CN=xploreos.local',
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
