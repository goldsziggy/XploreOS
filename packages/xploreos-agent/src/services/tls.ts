import { execFile } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { DeviceTlsInfo } from '@xploreos/shared';

const execFileAsync = promisify(execFile);

export interface TlsMaterial {
  key: Buffer;
  cert: Buffer;
  keyPath: string;
  certPath: string;
  created: boolean;
}

export async function loadOrCreateTls(dir: string): Promise<TlsMaterial> {
  const keyPath = process.env.XPLOREOS_TLS_KEY || path.join(dir, 'xploreos-admin.key');
  const certPath = process.env.XPLOREOS_TLS_CERT || path.join(dir, 'xploreos-admin.crt');
  if (existsSync(keyPath) && existsSync(certPath)) {
    const [key, cert] = await Promise.all([fs.readFile(keyPath), fs.readFile(certPath)]);
    return { key, cert, keyPath, certPath, created: false };
  }

  await fs.mkdir(path.dirname(keyPath), { recursive: true });
  await fs.mkdir(path.dirname(certPath), { recursive: true });
  await execFileAsync('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-sha256',
    '-days',
    '825',
    '-nodes',
    '-keyout',
    keyPath,
    '-out',
    certPath,
    '-subj',
    '/CN=xploreos.local',
    '-addext',
    'subjectAltName=DNS:xploreos.local,DNS:localhost,IP:127.0.0.1',
  ]);
  await fs.chmod(keyPath, 0o600);
  const [key, cert] = await Promise.all([fs.readFile(keyPath), fs.readFile(certPath)]);
  return { key, cert, keyPath, certPath, created: true };
}

export function describeCertificate(cert: Buffer | string): DeviceTlsInfo {
  const parsed = new X509Certificate(cert);
  return {
    fingerprintSha256: parsed.fingerprint256,
    subject: parsed.subject,
    notAfter: parsed.validTo,
  };
}

export async function loadOrCreateSessionSecret(filePath: string): Promise<string> {
  if (existsSync(filePath)) {
    const existing = (await fs.readFile(filePath, 'utf8')).trim();
    if (existing.length >= 32) return existing;
  }
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const secret = (await import('node:crypto')).randomBytes(32).toString('hex');
  await fs.writeFile(filePath, secret, { mode: 0o600 });
  return secret;
}
