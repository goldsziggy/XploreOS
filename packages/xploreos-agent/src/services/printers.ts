/**
 * XploreOS — CUPS Driverless Printer & Print Queue Service.
 *
 * Security Invariants:
 * - Strictly uses `execFile` (NEVER shell interpolation).
 * - Validates printer names against `/^[A-Za-z0-9._-]+$/` (and rejects leading `-`).
 * - Clamps copies to `1..5` and always cleans up temporary PDF files.
 * - On non-Linux hosts (or `mode: 'mock'`), runs deterministic in-memory simulation
 *   with real `pdf-lib` PDF generation so Windows/CI unit tests pass cleanly.
 */
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  PrintersStatusSchema,
  type DiscoveredPrinter,
  type PrinterInfo,
  type PrinterState,
  type PrintersStatus,
} from '@xploreos/shared';

export const SAFE_PRINTER_NAME_RE = /^[A-Za-z0-9._-]+$/;
const SAFE_PRINTER_URI_RE = /^(?:ipps|ipp|dnssd|usb|http|https|socket|lpd):\/\/[^\s\x00-\x1f]+$/i;

const DRIVER_PACKAGES = [
  'cups-filters-driverless',
  'gutenprint-cups',
  'hplip',
  'printer-driver-brlaser',
  'ipp-usb',
] as const;

const PROTOCOL_PRIORITY: Record<DiscoveredPrinter['protocol'], number> = {
  ipps: 0,
  ipp: 1,
  dnssd: 2,
  usb: 3,
  other: 4,
};

const LPSTAT_CACHE_TTL_MS = 20_000;
let processCachedLinuxDrivers: string[] | null = null;

export function invalidatePrinterDriverCache(): void {
  processCachedLinuxDrivers = null;
}

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type ExecCommandFn = (
  file: string,
  args: string[],
  timeoutMs?: number
) => Promise<CommandResult>;

function defaultExecCommand(
  file: string,
  args: string[],
  timeoutMs = 10_000
): Promise<CommandResult> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
      const out = typeof stdout === 'string' ? stdout : String(stdout ?? '');
      const errStr = typeof stderr === 'string' ? stderr : String(stderr ?? '');
      if (!err) {
        resolve({ exitCode: 0, stdout: out, stderr: errStr });
        return;
      }
      const code =
        typeof (err as { code?: unknown }).code === 'number'
          ? Number((err as { code: number }).code)
          : 1;
      resolve({
        exitCode: code,
        stdout: out,
        stderr: errStr || err.message || 'Command failed',
      });
    });
  });
}

/**
 * Strictly validates a CUPS destination name before passing it to `lpadmin` or `lp`.
 */
export function isValidPrinterName(name: unknown): name is string {
  if (typeof name !== 'string') return false;
  if (name.length < 1 || name.length > 64) return false;
  if (name.startsWith('-')) return false;
  return SAFE_PRINTER_NAME_RE.test(name);
}

/**
 * Turns a human-readable printer label into a CUPS-safe destination name.
 * Example: "Canon TS9500 series" -> "Canon_TS9500_series"
 */
export function sanitizePrinterName(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 64);
  if (cleaned && isValidPrinterName(cleaned)) {
    return cleaned;
  }
  return 'XploreOS_Printer';
}

function safeDecodeUriComponent(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw.replace(/%20/g, ' ');
  }
}

/**
 * Parses a CUPS device URI into a structured `DiscoveredPrinter`.
 * Example:
 *   `ipps://Canon%20TS9500%20series._ipps._tcp.local/`
 *   -> `{ uri, suggestedName: "Canon_TS9500_series", label: "Canon TS9500 series", protocol: "ipps" }`
 */
export function parseDiscoveredPrinterUri(rawUri: string): DiscoveredPrinter | null {
  const uri = String(rawUri ?? '').trim();
  if (!uri || !uri.includes('://')) return null;

  const schemeMatch = /^([a-zA-Z0-9+.-]+):\/\/(.+)$/.exec(uri);
  if (!schemeMatch) return null;

  const scheme = schemeMatch[1].toLowerCase();
  const rest = schemeMatch[2];
  if (!rest || rest === '/' || rest.startsWith('?')) return null;

  const protocol: DiscoveredPrinter['protocol'] =
    scheme === 'ipps' || scheme === 'ipp' || scheme === 'dnssd' || scheme === 'usb'
      ? scheme
      : 'other';

  let label = '';
  if (protocol === 'usb') {
    const withoutQuery = rest.split('?')[0] ?? rest;
    const parts = withoutQuery
      .split('/')
      .map((p) => safeDecodeUriComponent(p).trim())
      .filter(Boolean);
    label = parts.join(' ').replace(/\s+/g, ' ').trim();
  } else {
    const authority = (rest.split('/')[0] ?? '').split('?')[0] ?? '';
    const decodedAuth = safeDecodeUriComponent(authority);
    label = decodedAuth
      .replace(/\._(?:ipps|ipp|pdl-datastream|printer|http|https)\._tcp(?:\.local)?\.?$/i, '')
      .replace(/\.local\.?$/i, '')
      .replace(/:\d+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  if (!label) {
    label = `${protocol.toUpperCase()} Printer`;
  }

  return {
    uri,
    suggestedName: sanitizePrinterName(label),
    label,
    protocol,
  };
}

/**
 * Parses `lpinfo -v` output into discovered IPP/IPPS/DNS-SD/USB printers.
 */
export function parseLpinfoOutput(stdout: string): DiscoveredPrinter[] {
  const seen = new Set<string>();
  const discovered: DiscoveredPrinter[] = [];

  for (const rawLine of String(stdout ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    // Format: "<device-class> <device-uri>" (e.g. "network ipps://..." or "direct usb://...")
    const spaceIdx = line.indexOf(' ');
    if (spaceIdx <= 0) continue;
    const devClass = line.slice(0, spaceIdx).trim().toLowerCase();
    const uri = line.slice(spaceIdx + 1).trim();

    if (devClass !== 'network' && devClass !== 'direct') continue;
    if (!/^(?:ipps|ipp|dnssd|usb):\/\//i.test(uri)) continue;
    if (seen.has(uri)) continue;

    const parsed = parseDiscoveredPrinterUri(uri);
    if (!parsed) continue;
    seen.add(uri);
    discovered.push(parsed);
  }

  discovered.sort((a, b) => PROTOCOL_PRIORITY[a.protocol] - PROTOCOL_PRIORITY[b.protocol]);
  return discovered;
}

/**
 * Parses combined `lpstat -p -d -v` output into configured printers & default destination.
 */
export function parseLpstatOutput(stdout: string): {
  printers: PrinterInfo[];
  defaultPrinter: string | null;
} {
  const byName = new Map<string, PrinterInfo>();
  let defaultPrinter: string | null = null;

  const ensurePrinter = (name: string): PrinterInfo => {
    let existing = byName.get(name);
    if (!existing) {
      existing = {
        name,
        description: name.replace(/_/g, ' '),
        uri: '',
        isDefault: false,
        state: 'unknown',
        accepting: true,
      };
      byName.set(name, existing);
    }
    return existing;
  };

  let currentPrinter: PrinterInfo | null = null;

  for (const rawLine of String(stdout ?? '').split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const defaultMatch = /^system default destination:\s*(\S+)/i.exec(trimmed);
    if (defaultMatch) {
      defaultPrinter = defaultMatch[1];
      currentPrinter = null;
      continue;
    }

    const deviceMatch = /^device for\s+(\S+?):\s*(.+)$/i.exec(trimmed);
    if (deviceMatch) {
      const p = ensurePrinter(deviceMatch[1]);
      p.uri = deviceMatch[2].trim();
      currentPrinter = p;
      continue;
    }

    const printerMatch = /^printer\s+(\S+)\s+(.+)$/i.exec(trimmed);
    if (printerMatch) {
      const p = ensurePrinter(printerMatch[1]);
      const rest = printerMatch[2].toLowerCase();
      let state: PrinterState = 'unknown';
      if (rest.includes('now printing') || rest.includes('is printing')) {
        state = 'printing';
      } else if (rest.includes('is idle')) {
        state = 'idle';
      } else if (rest.includes('disabled')) {
        state = 'stopped';
      }
      p.state = state;
      if (rest.includes('disabled') || rest.includes('not accepting') || rest.includes('rejecting')) {
        p.accepting = false;
      } else if (rest.includes('enabled')) {
        p.accepting = true;
      }
      currentPrinter = p;
      continue;
    }

    if (currentPrinter && /^Description:\s*(.+)$/i.test(trimmed)) {
      const desc = /^Description:\s*(.+)$/i.exec(trimmed)?.[1]?.trim();
      if (desc) currentPrinter.description = desc;
    }
  }

  const printers = [...byName.values()].map((p) => ({
    ...p,
    isDefault: defaultPrinter !== null && p.name === defaultPrinter,
  }));

  return { printers, defaultPrinter };
}

/**
 * Extracts a CUPS job ID from `lp` stdout, e.g. `request id is Canon_TS9500_series-17 (1 file(s))`.
 */
export function parseLpJobId(stdout: string): string | undefined {
  const m = /request id is\s+(\S+)/i.exec(String(stdout ?? ''));
  return m?.[1];
}

function sanitizeJobTitle(raw: string): string {
  const cleaned = String(raw ?? '')
    .replace(/[\x00-\x1f\x7f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || 'XploreOS Document';
}

/**
 * Compiles a crisp 1-page US Letter PDF test page using `pdf-lib`.
 */
export async function buildTestPagePdf(opts: {
  printerName?: string | null;
  hostname?: string;
  timestamp?: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]); // US Letter (8.5 x 11 in)
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);

  const printerLabel = opts.printerName || 'Default System Printer';
  const hostLabel = opts.hostname || os.hostname() || 'xploreos';
  const timestamp = opts.timestamp || new Date().toISOString();

  // Header band
  page.drawRectangle({
    x: 48,
    y: 668,
    width: 516,
    height: 76,
    color: rgb(0.11, 0.25, 0.48),
  });

  page.drawText('XploreOS Printer Ready', {
    x: 68,
    y: 712,
    size: 22,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  page.drawText('Driverless IPP Everywhere Test Page', {
    x: 68,
    y: 686,
    size: 13,
    font: fontRegular,
    color: rgb(0.84, 0.91, 1),
  });

  // Info card
  page.drawRectangle({
    x: 48,
    y: 516,
    width: 516,
    height: 126,
    borderColor: rgb(0.75, 0.8, 0.88),
    borderWidth: 1.5,
    color: rgb(0.97, 0.98, 1),
  });

  const rows: Array<[string, string]> = [
    ['Printer Queue:', printerLabel],
    ['XploreOS Host:', hostLabel],
    ['Timestamp:', timestamp],
    ['Driver Mode:', 'CUPS Driverless IPP Everywhere (AirPrint Compatible)'],
  ];

  let y = 612;
  for (const [label, value] of rows) {
    page.drawText(label, {
      x: 68,
      y,
      size: 11,
      font: fontBold,
      color: rgb(0.2, 0.25, 0.33),
    });
    page.drawText(value.slice(0, 64), {
      x: 178,
      y,
      size: 11,
      font: fontRegular,
      color: rgb(0.1, 0.14, 0.2),
    });
    y -= 24;
  }

  // Color & grayscale test swatches
  page.drawText('Print Alignment & Color Verification', {
    x: 48,
    y: 472,
    size: 13,
    font: fontBold,
    color: rgb(0.14, 0.18, 0.25),
  });

  const swatches = [
    rgb(0.12, 0.45, 0.85),
    rgb(0.16, 0.65, 0.42),
    rgb(0.95, 0.65, 0.12),
    rgb(0.85, 0.26, 0.26),
    rgb(0.45, 0.32, 0.78),
    rgb(0.15, 0.15, 0.15),
  ];
  swatches.forEach((color, idx) => {
    page.drawRectangle({
      x: 48 + idx * 86,
      y: 416,
      width: 74,
      height: 36,
      color,
    });
  });

  // Footer
  page.drawLine({
    start: { x: 48, y: 84 },
    end: { x: 564, y: 84 },
    thickness: 1,
    color: rgb(0.8, 0.84, 0.9),
  });
  page.drawText('If you can read this page clearly, your XploreOS printer is ready for worksheets and stories.', {
    x: 48,
    y: 62,
    size: 10,
    font: fontRegular,
    color: rgb(0.35, 0.4, 0.48),
  });

  return doc.save();
}

export interface PrinterServiceOptions {
  mode?: 'linux' | 'mock';
  execCommand?: ExecCommandFn;
  recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  hostname?: string;
  initialMockPrinters?: PrinterInfo[];
  initialMockDiscovered?: DiscoveredPrinter[];
}

export class PrinterService {
  private readonly mode: 'linux' | 'mock';
  private readonly exec: ExecCommandFn;
  private readonly hasCustomExec: boolean;
  private readonly recordLog?: (source: string, level: 'info' | 'warn' | 'error', message: string) => void;
  private readonly hostname: string;

  // Linux caches to avoid repeated rpm/lpstat/lpinfo subprocess bursts
  private cachedDrivers: string[] | null = null;
  private cachedLpstat: {
    cupsActive: boolean;
    printers: PrinterInfo[];
    defaultPrinter: string | null;
    cachedAtMs: number;
  } | null = null;
  private lastDiscoveredPrinters: DiscoveredPrinter[] = [];

  // Mock state for non-Linux / test environments
  private mockCupsActive = true;
  private mockPrinters: PrinterInfo[];
  private mockDiscovered: DiscoveredPrinter[];
  private mockDefaultPrinter: string | null;
  private mockJobSeq = 0;

  constructor(opts: PrinterServiceOptions = {}) {
    const envMode = process.env.XPLOREOS_PRINTERS_MODE?.trim().toLowerCase();
    this.mode =
      opts.mode ??
      (envMode === 'mock' ? 'mock' : process.platform === 'linux' ? 'linux' : 'mock');
    this.hasCustomExec = Boolean(opts.execCommand);
    this.exec = opts.execCommand ?? defaultExecCommand;
    this.recordLog = opts.recordLog;
    this.hostname = opts.hostname ?? os.hostname();

    const defaultMockDiscovered: DiscoveredPrinter[] = [
      {
        uri: 'ipps://Canon%20TS9500%20series._ipps._tcp.local/',
        suggestedName: 'Canon_TS9500_series',
        label: 'Canon TS9500 series',
        protocol: 'ipps',
      },
    ];
    const defaultMockPrinters: PrinterInfo[] = [
      {
        name: 'Canon_TS9500_series',
        description: 'Canon TS9500 series (Driverless IPP Everywhere)',
        uri: 'ipps://Canon%20TS9500%20series._ipps._tcp.local/',
        isDefault: true,
        state: 'idle',
        accepting: true,
      },
    ];

    this.mockDiscovered = opts.initialMockDiscovered ?? defaultMockDiscovered;
    this.mockPrinters = opts.initialMockPrinters ?? defaultMockPrinters;
    this.mockDefaultPrinter =
      this.mockPrinters.find((p) => p.isDefault)?.name ?? this.mockPrinters[0]?.name ?? null;
  }

  getMode(): 'linux' | 'mock' {
    return this.mode;
  }

  invalidateDriverCache(): void {
    this.cachedDrivers = null;
    if (!this.hasCustomExec) {
      processCachedLinuxDrivers = null;
    }
  }

  invalidateStatusCache(): void {
    this.cachedLpstat = null;
  }

  private async detectLinuxDrivers(): Promise<string[]> {
    if (!this.hasCustomExec && processCachedLinuxDrivers !== null) {
      return [...processCachedLinuxDrivers];
    }
    if (this.cachedDrivers !== null) {
      return [...this.cachedDrivers];
    }

    const ready = new Set<string>();
    const rpmRes = await this.exec('rpm', ['-q', ...DRIVER_PACKAGES], 5000);
    for (const line of rpmRes.stdout.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.includes('is not installed')) continue;
      for (const pkg of DRIVER_PACKAGES) {
        if (trimmed === pkg || trimmed.startsWith(`${pkg}-`)) {
          ready.add(pkg);
        }
      }
    }

    // Binary fallbacks for ostree / non-RPM environments
    const binaryChecks: Array<[string, string[]]> = [
      ['cups-filters-driverless', ['/usr/lib/cups/driver/driverless', '/usr/bin/driverless']],
      ['ipp-usb', ['/usr/sbin/ipp-usb', '/usr/bin/ipp-usb']],
      ['hplip', ['/usr/bin/hp-setup', '/usr/lib/cups/backend/hp']],
      ['gutenprint-cups', ['/usr/sbin/cups-genppd.5.3', '/usr/lib/cups/driver/gutenprint.5.3']],
      ['printer-driver-brlaser', ['/usr/lib/cups/filter/rastertobrlaser']],
    ];
    for (const [label, paths] of binaryChecks) {
      if (ready.has(label)) continue;
      if (paths.some((p) => existsSync(p))) {
        ready.add(label);
      }
    }

    const list = [...ready];
    this.cachedDrivers = list;
    if (!this.hasCustomExec) {
      processCachedLinuxDrivers = list;
    }
    return [...list];
  }

  async getStatus(opts?: { discover?: boolean; force?: boolean }): Promise<PrintersStatus> {
    const checkedAt = new Date().toISOString();

    if (this.mode === 'mock') {
      const printers = this.mockPrinters.map((p) => ({
        ...p,
        isDefault: this.mockDefaultPrinter !== null && p.name === this.mockDefaultPrinter,
      }));
      return PrintersStatusSchema.parse({
        cupsActive: this.mockCupsActive,
        defaultPrinter: this.mockDefaultPrinter,
        printers,
        discovered: this.mockDiscovered,
        driversReady: [...DRIVER_PACKAGES],
        mode: 'mock',
        checkedAt,
      });
    }

    const now = Date.now();
    const useCachedLpstat =
      !opts?.force &&
      this.cachedLpstat !== null &&
      now - this.cachedLpstat.cachedAtMs < LPSTAT_CACHE_TTL_MS;

    const [lpstatSnapshot, lpinfoRes, driversReady] = await Promise.all([
      useCachedLpstat && this.cachedLpstat
        ? Promise.resolve(this.cachedLpstat)
        : Promise.all([
            this.exec('systemctl', ['is-active', 'cups'], 4000),
            this.exec('lpstat', ['-p', '-d', '-v'], 5000),
          ]).then(([cupsRes, lpstatRes]) => {
            const cupsActive = cupsRes.exitCode === 0 && cupsRes.stdout.trim() === 'active';
            const parsed = parseLpstatOutput(lpstatRes.stdout);
            const snap = {
              cupsActive,
              printers: parsed.printers,
              defaultPrinter: parsed.defaultPrinter,
              cachedAtMs: Date.now(),
            };
            this.cachedLpstat = snap;
            return snap;
          }),
      opts?.discover === true ? this.exec('lpinfo', ['-v'], 8000) : Promise.resolve(null),
      this.detectLinuxDrivers(),
    ]);

    if (lpinfoRes) {
      this.lastDiscoveredPrinters = parseLpinfoOutput(lpinfoRes.stdout);
    }

    return PrintersStatusSchema.parse({
      cupsActive: lpstatSnapshot.cupsActive,
      defaultPrinter: lpstatSnapshot.defaultPrinter,
      printers: lpstatSnapshot.printers,
      discovered: this.lastDiscoveredPrinters,
      driversReady,
      mode: 'linux',
      checkedAt,
    });
  }

  async autoSetupPrinters(opts?: {
    uri?: string;
    name?: string;
  }): Promise<{ ok: boolean; configured: string[]; status: PrintersStatus; error?: string }> {
    const requestedUri = typeof opts?.uri === 'string' ? opts.uri.trim() : '';
    const requestedName = typeof opts?.name === 'string' ? opts.name.trim() : '';

    if (requestedUri && !SAFE_PRINTER_URI_RE.test(requestedUri)) {
      return {
        ok: false,
        configured: [],
        status: await this.getStatus(),
        error: 'Invalid printer URI format',
      };
    }

    if (requestedName && !isValidPrinterName(requestedName)) {
      return {
        ok: false,
        configured: [],
        status: await this.getStatus(),
        error: 'Invalid printer name (use letters, numbers, dots, underscores, or hyphens)',
      };
    }

    if (this.mode === 'mock') {
      this.mockCupsActive = true;
      const targetUri = requestedUri || this.mockDiscovered[0]?.uri;
      if (!targetUri) {
        return {
          ok: false,
          configured: [],
          status: await this.getStatus(),
          error: 'No network or USB printers discovered',
        };
      }
      const parsed = parseDiscoveredPrinterUri(targetUri);
      const safeName = requestedName || parsed?.suggestedName || 'XploreOS_Printer';
      const label = parsed?.label || safeName.replace(/_/g, ' ');
      const existing = this.mockPrinters.find((p) => p.name === safeName);
      if (existing) {
        existing.uri = targetUri;
        existing.state = 'idle';
        existing.accepting = true;
      } else {
        this.mockPrinters.push({
          name: safeName,
          description: `${label} (Driverless IPP Everywhere)`,
          uri: targetUri,
          isDefault: true,
          state: 'idle',
          accepting: true,
        });
      }
      this.mockDefaultPrinter = safeName;
      this.recordLog?.('printers', 'info', `[mock] Configured driverless printer ${safeName} (${targetUri})`);
      return {
        ok: true,
        configured: [safeName],
        status: await this.getStatus(),
      };
    }

    // Linux path: ensure CUPS service is running
    const cupsCheck = await this.exec('systemctl', ['is-active', 'cups'], 4000);
    if (cupsCheck.exitCode !== 0 || cupsCheck.stdout.trim() !== 'active') {
      const startRes = await this.exec('systemctl', ['enable', '--now', 'cups'], 10_000);
      if (startRes.exitCode !== 0) {
        this.recordLog?.('printers', 'warn', `Could not start cups.service: ${startRes.stderr.trim()}`);
      }
    }

    const currentStatus = await this.getStatus({ discover: !requestedUri, force: true });
    const targetUri =
      requestedUri ||
      currentStatus.discovered.find((d) =>
        ['ipps', 'ipp', 'dnssd', 'usb'].includes(d.protocol)
      )?.uri;

    if (!targetUri) {
      return {
        ok: false,
        configured: [],
        status: currentStatus,
        error: 'No LAN (IPP/IPPS/AirPrint) or USB printers discovered yet. Make sure the printer is powered on and on the same Wi-Fi network.',
      };
    }

    const parsed = parseDiscoveredPrinterUri(targetUri);
    const safeName = requestedName || parsed?.suggestedName || 'XploreOS_Printer';
    if (!isValidPrinterName(safeName)) {
      return {
        ok: false,
        configured: [],
        status: currentStatus,
        error: `Derived printer name "${safeName}" is invalid`,
      };
    }

    const addRes = await this.exec(
      'lpadmin',
      ['-p', safeName, '-E', '-v', targetUri, '-m', 'everywhere'],
      15_000
    );
    if (addRes.exitCode !== 0) {
      this.recordLog?.('printers', 'error', `lpadmin failed for ${safeName}: ${addRes.stderr.trim()}`);
      return {
        ok: false,
        configured: [],
        status: await this.getStatus(),
        error: addRes.stderr.trim() || `Failed to configure printer ${safeName}`,
      };
    }

    await this.exec('cupsenable', [safeName], 5000);
    await this.exec('cupsaccept', [safeName], 5000);
    await this.exec('lpadmin', ['-d', safeName], 5000);
    this.invalidateStatusCache();

    this.recordLog?.('printers', 'info', `Configured CUPS IPP Everywhere printer ${safeName} (${targetUri})`);
    return {
      ok: true,
      configured: [safeName],
      status: await this.getStatus({ force: true }),
    };
  }

  async setDefaultPrinter(
    name: string
  ): Promise<{ ok: boolean; status: PrintersStatus; error?: string }> {
    const trimmed = String(name ?? '').trim();
    if (!isValidPrinterName(trimmed)) {
      return {
        ok: false,
        status: await this.getStatus(),
        error: 'Invalid printer name (must match /^[A-Za-z0-9._-]+$/ and not start with "-")',
      };
    }

    if (this.mode === 'mock') {
      const exists = this.mockPrinters.some((p) => p.name === trimmed);
      if (!exists) {
        return {
          ok: false,
          status: await this.getStatus(),
          error: `Printer "${trimmed}" is not configured`,
        };
      }
      this.mockDefaultPrinter = trimmed;
      this.recordLog?.('printers', 'info', `[mock] Set default printer to ${trimmed}`);
      return { ok: true, status: await this.getStatus() };
    }

    const res = await this.exec('lpadmin', ['-d', trimmed], 5000);
    if (res.exitCode !== 0) {
      return {
        ok: false,
        status: await this.getStatus(),
        error: res.stderr.trim() || `Failed to set default printer "${trimmed}"`,
      };
    }

    this.invalidateStatusCache();
    this.recordLog?.('printers', 'info', `Set default CUPS printer to ${trimmed}`);
    return { ok: true, status: await this.getStatus({ force: true }) };
  }

  async printPdfBuffer(
    pdfBytes: Uint8Array | Buffer,
    opts: { title: string; printer?: string; copies?: number }
  ): Promise<{ ok: boolean; jobId?: string; printer: string | null; error?: string }> {
    if (!pdfBytes || pdfBytes.length === 0) {
      return { ok: false, printer: null, error: 'PDF payload is empty' };
    }

    const printerName = typeof opts.printer === 'string' && opts.printer.trim() ? opts.printer.trim() : undefined;
    if (printerName && !isValidPrinterName(printerName)) {
      return {
        ok: false,
        printer: null,
        error: 'Invalid printer name',
      };
    }

    const copies = Math.max(1, Math.min(5, Math.floor(Number(opts.copies ?? 1) || 1)));
    const safeTitle = sanitizeJobTitle(opts.title);

    if (this.mode === 'mock') {
      const targetPrinter = printerName ?? this.mockDefaultPrinter;
      if (!targetPrinter) {
        return { ok: false, printer: null, error: 'No printer configured' };
      }
      this.mockJobSeq += 1;
      const jobId = `${targetPrinter}-${this.mockJobSeq}`;
      this.recordLog?.(
        'printers',
        'info',
        `[mock] Queued print job ${jobId} ("${safeTitle}", ${copies} cop${copies === 1 ? 'y' : 'ies'}, ${pdfBytes.length} bytes)`
      );
      return { ok: true, jobId, printer: targetPrinter };
    }

    const tmpPath = path.join(os.tmpdir(), `xploreos-print-${crypto.randomUUID()}.pdf`);
    try {
      await fs.writeFile(tmpPath, pdfBytes);
      const args: string[] = ['-t', safeTitle];
      if (printerName) {
        args.push('-d', printerName);
      }
      if (copies > 1) {
        args.push('-n', String(copies));
      }
      args.push(tmpPath);

      const res = await this.exec('lp', args, 15_000);
      if (res.exitCode !== 0) {
        this.recordLog?.('printers', 'error', `lp failed for "${safeTitle}": ${res.stderr.trim()}`);
        return {
          ok: false,
          printer: printerName ?? null,
          error: res.stderr.trim() || 'Failed to submit print job to CUPS',
        };
      }

      const jobId = parseLpJobId(res.stdout);
      const resolvedPrinter =
        printerName ??
        (jobId ? jobId.replace(/-\d+$/, '') : null) ??
        (await this.getStatus()).defaultPrinter;

      this.recordLog?.(
        'printers',
        'info',
        `Submitted CUPS print job ${jobId ?? 'unknown'} to ${resolvedPrinter ?? 'default'} ("${safeTitle}", copies=${copies})`
      );
      return {
        ok: true,
        jobId,
        printer: resolvedPrinter,
      };
    } finally {
      await fs.unlink(tmpPath).catch(() => {});
    }
  }

  async printTestPage(
    printer?: string
  ): Promise<{ ok: boolean; jobId?: string; printer: string | null; pdfBytesLength?: number; error?: string }> {
    const requestedPrinter = typeof printer === 'string' && printer.trim() ? printer.trim() : undefined;
    if (requestedPrinter && !isValidPrinterName(requestedPrinter)) {
      return { ok: false, printer: null, error: 'Invalid printer name' };
    }

    const status = await this.getStatus();
    const targetPrinter = requestedPrinter ?? status.defaultPrinter ?? status.printers[0]?.name ?? null;
    if (!targetPrinter) {
      return {
        ok: false,
        printer: null,
        error: 'No printer configured yet. Run Auto-Setup Printer first.',
      };
    }

    const pdfBytes = await buildTestPagePdf({
      printerName: targetPrinter,
      hostname: this.hostname,
      timestamp: new Date().toISOString(),
    });

    const result = await this.printPdfBuffer(pdfBytes, {
      title: 'XploreOS Printer Ready Test Page',
      printer: targetPrinter,
      copies: 1,
    });
    return {
      ...result,
      pdfBytesLength: pdfBytes.length,
    };
  }
}
