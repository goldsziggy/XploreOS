import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import path from 'node:path';
import type { ShellWsEvent, TailscaleStatus } from '@xploreos/shared';
import { canonicalizeIp } from './tls.js';

export interface ExecCommandResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export type TailscaleExecRunner = (
  cmd: string,
  args: string[],
  timeoutMs?: number
) => Promise<ExecCommandResult>;

export interface TailscaleServiceOptions {
  adminPort?: number;
  broadcastShellEvent?: (event: ShellWsEvent) => void;
  getCurrentCertSans?: () => string[];
  platform?: NodeJS.Platform;
  execRunner?: TailscaleExecRunner;
  binaryExists?: (binPath: string) => boolean;
}

export interface ParsedTailscaleStatusJson {
  backendState: string;
  connected: boolean;
  tailnetIp: string | null;
  tailnetIpv6: string | null;
  magicDnsName: string | null;
  magicDnsUrl: string | null;
  loginUrl: string | null;
}

function defaultExecRunner(
  cmd: string,
  args: string[],
  timeoutMs = 10_000
): Promise<ExecCommandResult> {
  return new Promise<ExecCommandResult>((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    let child;
    try {
      child = spawn(cmd, args, {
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
          setTimeout(() => {
            if (child.exitCode === null && !child.killed) {
              try {
                child.kill('SIGKILL');
              } catch {
                // ignore
              }
            }
          }, 300).unref?.();
        } catch {
          // ignore
        }
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < 512 * 1024) stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 512 * 1024) stderr += chunk.toString('utf8');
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

export function extractTailscaleLoginUrl(text: string): string | null {
  const match = /https:\/\/login\.tailscale\.com\/[^\s"'<>)\]]+/i.exec(text);
  return match ? match[0].trim() : null;
}

export function parseTailscaleStatusJson(
  rawJson: string,
  adminPort = 8443
): ParsedTailscaleStatusJson {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  const backendState =
    typeof parsed.BackendState === 'string' && parsed.BackendState.trim()
      ? parsed.BackendState.trim()
      : 'Unknown';

  const selfObj = (parsed.Self ?? {}) as Record<string, unknown>;
  const rawIps = Array.isArray(selfObj.TailscaleIPs)
    ? selfObj.TailscaleIPs.filter((ip): ip is string => typeof ip === 'string')
    : Array.isArray(parsed.TailscaleIPs)
      ? (parsed.TailscaleIPs as unknown[]).filter((ip): ip is string => typeof ip === 'string')
      : [];

  // Prefer Tailscale CGNAT IPv4 (100.x.y.z), then any IPv4
  const tailnetIp =
    rawIps.find((ip) => /^100\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip.trim()))?.trim() ??
    rawIps.find((ip) => isIP(ip.trim()) === 4)?.trim() ??
    null;

  // Prefer Tailscale IPv6 (fd7a:115c:a1e0::/48), then any IPv6
  const tailnetIpv6 =
    rawIps.find((ip) => ip.trim().toLowerCase().startsWith('fd7a:115c:a1e0:'))?.trim().toLowerCase() ??
    rawIps.find((ip) => isIP(ip.trim()) === 6)?.trim().toLowerCase() ??
    null;

  const rawDns = typeof selfObj.DNSName === 'string' ? selfObj.DNSName.trim() : '';
  const magicDnsName = rawDns ? rawDns.replace(/\.+$/, '') : null;
  const magicDnsUrl = magicDnsName ? `https://${magicDnsName}:${adminPort}` : null;

  const rawAuthUrl = typeof parsed.AuthURL === 'string' ? parsed.AuthURL.trim() : '';
  const loginUrl = rawAuthUrl ? extractTailscaleLoginUrl(rawAuthUrl) ?? rawAuthUrl : null;

  const connected = backendState === 'Running' && Boolean(tailnetIp || tailnetIpv6);

  return {
    backendState,
    connected,
    tailnetIp,
    tailnetIpv6,
    magicDnsName,
    magicDnsUrl,
    loginUrl,
  };
}

/**
 * Verifies that `nft list table inet xploreos_wall` actively enforces a drop/reject rule
 * for `kid` (so `kid` cannot initiate outbound traffic across `tailscale0` or LAN/WAN).
 */
let cachedKidUidToken: string | null | undefined = undefined;

function resolveKidUidToken(): string | null {
  if (process.platform !== 'linux') return null;
  if (cachedKidUidToken !== undefined) return cachedKidUidToken;
  try {
    const passwd = readFileSync('/etc/passwd', 'utf8');
    for (const line of passwd.split(/\r?\n/)) {
      const parts = line.split(':');
      if (parts[0] === 'kid' && parts[2] && /^\d+$/.test(parts[2])) {
        cachedKidUidToken = parts[2];
        return cachedKidUidToken;
      }
    }
  } catch {
    // ignore
  }
  cachedKidUidToken = null;
  return null;
}

export function verifyKidAirgapFromNftOutput(nftOutput: string, kidUidOverride?: string | number | null): boolean {
  if (!nftOutput || !nftOutput.trim()) return false;
  const resolvedUid = kidUidOverride != null ? String(kidUidOverride) : resolveKidUidToken();
  const uidAlternation = resolvedUid && /^\d+$/.test(resolvedUid) ? `|${resolvedUid}\\b` : '|1000\\b|1001\\b';
  const uidRegex = new RegExp(`\\b(?:meta\\s+)?skuid\\s+(?:"kid"|'kid'|kid\\b|1000\\b${uidAlternation})`, 'i');
  for (const rawLine of nftOutput.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const matchesKidUid = uidRegex.test(line);
    const hasBlockVerdict = /\b(?:drop|reject)\b/i.test(line);
    if (matchesKidUid && hasBlockVerdict) {
      return true;
    }
  }
  return false;
}

function normalizeSanToken(raw: string): string | null {
  const trimmed = raw.trim().replace(/\.+$/, '');
  if (!trimmed) return null;
  if (/^IP Address:/i.test(trimmed)) {
    return `ip:${canonicalizeIp(trimmed.slice('IP Address:'.length).trim())}`;
  }
  if (/^IP:/i.test(trimmed)) {
    return `ip:${canonicalizeIp(trimmed.slice('IP:'.length).trim())}`;
  }
  if (/^DNS:/i.test(trimmed)) {
    return `dns:${trimmed.slice('DNS:'.length).trim().replace(/\.+$/, '').toLowerCase()}`;
  }
  if (isIP(trimmed)) {
    return `ip:${canonicalizeIp(trimmed)}`;
  }
  return `dns:${trimmed.toLowerCase()}`;
}

export function certSansIncludeTailscale(
  certSans: string[],
  tailnetIp: string | null,
  magicDnsName: string | null,
  tailnetIpv6?: string | null
): boolean {
  const required: string[] = [];
  if (tailnetIp) {
    const tok = normalizeSanToken(tailnetIp);
    if (tok) required.push(tok);
  } else if (tailnetIpv6) {
    const tok = normalizeSanToken(tailnetIpv6);
    if (tok) required.push(tok);
  }
  if (magicDnsName) {
    const tok = normalizeSanToken(magicDnsName);
    if (tok) required.push(tok);
  }
  if (required.length === 0) return false;

  const actual = new Set(
    certSans.map((s) => normalizeSanToken(s)).filter((s): s is string => Boolean(s))
  );
  return required.every((req) => actual.has(req));
}

function scrubAuthKey(text: string, authKey?: string): string {
  if (!authKey || authKey.trim().length < 4) return text;
  return text.split(authKey.trim()).join('[authkey-redacted]');
}

export interface TailscaleGetStatusOptions {
  certSans?: string[];
  force?: boolean;
}

const TAILSCALE_STATUS_TTL_MS = 25_000;

export class TailscaleService {
  private readonly adminPort: number;
  private readonly broadcastShellEvent?: (event: ShellWsEvent) => void;
  private readonly getCurrentCertSans?: () => string[];
  private readonly platform: NodeJS.Platform;
  private readonly execRunner: TailscaleExecRunner;
  private readonly binaryExists: (binPath: string) => boolean;

  private lastLoginUrl: string | null = null;
  private lastError: string | null = null;
  private cachedStatus: { status: TailscaleStatus; fetchedAtMs: number } | null = null;
  private inflightStatus: Promise<TailscaleStatus> | null = null;

  constructor(options: TailscaleServiceOptions = {}) {
    this.adminPort = options.adminPort ?? 8443;
    this.broadcastShellEvent = options.broadcastShellEvent;
    this.getCurrentCertSans = options.getCurrentCertSans;
    this.platform = options.platform ?? process.platform;
    this.execRunner = options.execRunner ?? defaultExecRunner;
    this.binaryExists = options.binaryExists ?? existsSync;
  }

  private resolveTailscaleBin(): string | null {
    const candidates = ['/usr/bin/tailscale', '/usr/local/bin/tailscale', '/sbin/tailscale'];
    for (const c of candidates) {
      if (this.binaryExists(c)) return c;
    }
    const pathDirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
    for (const dir of pathDirs) {
      const candidate = path.join(dir, 'tailscale');
      if (this.binaryExists(candidate)) return candidate;
    }
    return null;
  }

  private resolveEffectiveCertSans(certSans?: string[]): string[] {
    if (Array.isArray(certSans)) return certSans;
    if (this.getCurrentCertSans) return this.getCurrentCertSans();
    return [];
  }

  private isLinuxRuntime(): boolean {
    return this.platform === 'linux';
  }

  private async verifyKidAirgap(): Promise<boolean> {
    if (!this.isLinuxRuntime()) return false;
    const res = await this.execRunner('nft', ['list', 'table', 'inet', 'xploreos_wall'], 4_000);
    if (res.exitCode !== 0) return false;
    return verifyKidAirgapFromNftOutput(res.stdout);
  }

  invalidateCache(): void {
    this.cachedStatus = null;
  }

  private applyCertSans(status: TailscaleStatus, effectiveSans: string[]): TailscaleStatus {
    return {
      ...status,
      certSans: effectiveSans,
      certIncludesTailscale: certSansIncludeTailscale(
        effectiveSans,
        status.tailnetIp,
        status.magicDnsName,
        status.tailnetIpv6 ?? null
      ),
    };
  }

  async getStatus(
    certSansOrOptions?: string[] | TailscaleGetStatusOptions,
    extraOptions?: { force?: boolean }
  ): Promise<TailscaleStatus> {
    let explicitSans: string[] | undefined;
    let force = Boolean(extraOptions?.force);
    if (Array.isArray(certSansOrOptions)) {
      explicitSans = certSansOrOptions;
    } else if (certSansOrOptions && typeof certSansOrOptions === 'object') {
      explicitSans = certSansOrOptions.certSans;
      if (certSansOrOptions.force) force = true;
    }

    const effectiveSans = this.resolveEffectiveCertSans(explicitSans);

    if (!this.isLinuxRuntime()) {
      return {
        installed: false,
        serviceActive: false,
        backendState: 'MockHost',
        connected: false,
        tailnetIp: null,
        magicDnsName: null,
        magicDnsUrl: null,
        loginUrl: null,
        kidAirgapVerified: false,
        certIncludesTailscale: false,
        certSans: effectiveSans,
        lastError: this.lastError,
      };
    }

    const now = Date.now();
    if (
      !force &&
      this.cachedStatus &&
      now - this.cachedStatus.fetchedAtMs < TAILSCALE_STATUS_TTL_MS
    ) {
      return this.applyCertSans(this.cachedStatus.status, effectiveSans);
    }

    if (!force && this.inflightStatus) {
      const shared = await this.inflightStatus;
      return this.applyCertSans(shared, effectiveSans);
    }

    const run = this.fetchLinuxStatus(effectiveSans).then((status) => {
      this.cachedStatus = { status, fetchedAtMs: Date.now() };
      return status;
    });
    this.inflightStatus = run.finally(() => {
      if (this.inflightStatus === run) this.inflightStatus = null;
    });
    const fresh = await run;
    return this.applyCertSans(fresh, effectiveSans);
  }

  private async fetchLinuxStatus(effectiveSans: string[]): Promise<TailscaleStatus> {
    const tailscaleBin = this.resolveTailscaleBin();
    const kidAirgapVerified = await this.verifyKidAirgap();

    if (!tailscaleBin) {
      return {
        installed: false,
        serviceActive: false,
        backendState: 'NotInstalled',
        connected: false,
        tailnetIp: null,
        magicDnsName: null,
        magicDnsUrl: null,
        loginUrl: null,
        kidAirgapVerified,
        certIncludesTailscale: false,
        certSans: effectiveSans,
        lastError: this.lastError,
      };
    }

    const svcRes = await this.execRunner('systemctl', ['is-active', 'tailscaled'], 4_000);
    const serviceActive = svcRes.exitCode === 0 && svcRes.stdout.trim() === 'active';

    if (!serviceActive) {
      return {
        installed: true,
        serviceActive: false,
        backendState: 'Stopped',
        connected: false,
        tailnetIp: null,
        magicDnsName: null,
        magicDnsUrl: null,
        loginUrl: null,
        kidAirgapVerified,
        certIncludesTailscale: false,
        certSans: effectiveSans,
        lastError: this.lastError,
      };
    }

    const statusRes = await this.execRunner(tailscaleBin, ['status', '--json'], 6_000);
    if (statusRes.exitCode !== 0 && !statusRes.stdout.trim().startsWith('{')) {
      const errDetail = statusRes.stderr.trim() || `tailscale status exited with ${statusRes.exitCode}`;
      return {
        installed: true,
        serviceActive: true,
        backendState: 'Error',
        connected: false,
        tailnetIp: null,
        magicDnsName: null,
        magicDnsUrl: null,
        loginUrl: this.lastLoginUrl,
        kidAirgapVerified,
        certIncludesTailscale: false,
        certSans: effectiveSans,
        lastError: errDetail,
      };
    }

    try {
      const parsed = parseTailscaleStatusJson(statusRes.stdout, this.adminPort);
      if (parsed.connected) {
        this.lastLoginUrl = null;
        this.lastError = null;
      } else if (parsed.loginUrl) {
        this.lastLoginUrl = parsed.loginUrl;
      }

      const certIncludesTailscale = certSansIncludeTailscale(
        effectiveSans,
        parsed.tailnetIp,
        parsed.magicDnsName,
        parsed.tailnetIpv6
      );

      return {
        installed: true,
        serviceActive: true,
        backendState: parsed.backendState,
        connected: parsed.connected,
        tailnetIp: parsed.tailnetIp,
        tailnetIpv6: parsed.tailnetIpv6,
        magicDnsName: parsed.magicDnsName,
        magicDnsUrl: parsed.magicDnsUrl,
        loginUrl: parsed.loginUrl ?? (parsed.connected ? null : this.lastLoginUrl),
        kidAirgapVerified,
        certIncludesTailscale,
        certSans: effectiveSans,
        lastError: this.lastError,
      };
    } catch (err) {
      return {
        installed: true,
        serviceActive: true,
        backendState: 'ParseError',
        connected: false,
        tailnetIp: null,
        magicDnsName: null,
        magicDnsUrl: null,
        loginUrl: this.lastLoginUrl,
        kidAirgapVerified,
        certIncludesTailscale: false,
        certSans: effectiveSans,
        lastError: err instanceof Error ? err.message : 'Failed to parse tailscale status JSON',
      };
    }
  }

  async bringUp(options?: { authKey?: string; certSans?: string[] }): Promise<TailscaleStatus> {
    this.invalidateCache();
    if (!this.isLinuxRuntime()) {
      this.lastError = 'Tailscale control requires Linux with tailscaled installed';
      const status = await this.getStatus(options?.certSans, { force: true });
      this.broadcastShellEvent?.({ type: 'TAILSCALE_UPDATED', tailscale: status });
      return status;
    }

    const tailscaleBin = this.resolveTailscaleBin();
    if (!tailscaleBin) {
      this.lastError = 'tailscale binary is not installed on this appliance';
      const status = await this.getStatus(options?.certSans, { force: true });
      this.broadcastShellEvent?.({ type: 'TAILSCALE_UPDATED', tailscale: status });
      return status;
    }

    this.lastError = null;

    // Ensure tailscaled daemon is active first
    const activeCheck = await this.execRunner('systemctl', ['is-active', 'tailscaled'], 4_000);
    if (activeCheck.exitCode !== 0 || activeCheck.stdout.trim() !== 'active') {
      const startRes = await this.execRunner('systemctl', ['start', 'tailscaled'], 8_000);
      if (startRes.exitCode !== 0) {
        this.lastError = startRes.stderr.trim() || 'Failed to start tailscaled service';
        const status = await this.getStatus(options?.certSans, { force: true });
        this.broadcastShellEvent?.({ type: 'TAILSCALE_UPDATED', tailscale: status });
        return status;
      }
    }

    const authKey = options?.authKey?.trim();
    if (authKey) {
      // Never log authKey; scrub from any stderr before storing.
      // Explicitly disable shields-up and avoid advertising 192.168.x.x LAN subnet routes (prevents same-LAN hairpinning).
      const upRes = await this.execRunner(
        tailscaleBin,
        [
          'up',
          `--authkey=${authKey}`,
          '--accept-routes=false',
          '--shields-up=false',
          '--advertise-routes=',
          '--timeout=15s',
        ],
        18_000
      );
      if (upRes.exitCode !== 0) {
        const rawErr = upRes.stderr.trim() || upRes.stdout.trim() || 'tailscale up failed';
        this.lastError = scrubAuthKey(rawErr, authKey);
      } else {
        this.lastLoginUrl = null;
        this.lastError = null;
      }
    } else {
      // Interactive login: bound execution to 4s so we capture the login URL cleanly without hanging
      const upRes = await this.execRunner(
        tailscaleBin,
        [
          'up',
          '--accept-routes=false',
          '--shields-up=false',
          '--advertise-routes=',
          '--timeout=4s',
        ],
        5_000
      );
      const combined = `${upRes.stdout}\n${upRes.stderr}`;
      const discoveredUrl = extractTailscaleLoginUrl(combined);
      if (discoveredUrl) {
        this.lastLoginUrl = discoveredUrl;
      }
      if (upRes.exitCode !== 0 && !discoveredUrl && !upRes.timedOut) {
        this.lastError = upRes.stderr.trim() || upRes.stdout.trim() || null;
      }
    }

    this.invalidateCache();
    const status = await this.getStatus(options?.certSans, { force: true });
    if (!status.connected && !status.loginUrl && this.lastLoginUrl) {
      status.loginUrl = this.lastLoginUrl;
    }
    this.broadcastShellEvent?.({ type: 'TAILSCALE_UPDATED', tailscale: status });
    return status;
  }

  async bringDown(certSans?: string[]): Promise<TailscaleStatus> {
    this.invalidateCache();
    if (!this.isLinuxRuntime()) {
      const status = await this.getStatus(certSans, { force: true });
      this.broadcastShellEvent?.({ type: 'TAILSCALE_UPDATED', tailscale: status });
      return status;
    }

    const tailscaleBin = this.resolveTailscaleBin();
    if (tailscaleBin) {
      const downRes = await this.execRunner(tailscaleBin, ['down'], 10_000);
      if (downRes.exitCode !== 0) {
        this.lastError = downRes.stderr.trim() || 'tailscale down failed';
      } else {
        this.lastLoginUrl = null;
        this.lastError = null;
      }
    }

    this.invalidateCache();
    const status = await this.getStatus(certSans, { force: true });
    this.broadcastShellEvent?.({ type: 'TAILSCALE_UPDATED', tailscale: status });
    return status;
  }
}
