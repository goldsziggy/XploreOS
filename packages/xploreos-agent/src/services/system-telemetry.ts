import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  SystemTelemetrySchema,
  type DeviceControlsState,
  type SystemTelemetry,
  type TailscaleStatus,
} from '@xploreos/shared';

const execFileAsync = promisify(execFile);

const SNAPSHOT_TTL_MS = 5_000;
const STORAGE_TTL_MS = 30_000;
const BOOTC_TTL_MS = 60_000;
const NFT_TTL_MS = 30_000;

export interface CpuTickSample {
  idle: number;
  total: number;
}

export interface SystemTelemetryDeps {
  getDeviceControls?: () => DeviceControlsState;
  getSwayOutputGeometry?: () => Promise<{ width: number; height: number; scale: number }>;
  getActiveWorkspace?: () => Promise<number> | number;
  getTailscaleStatus?: () => Promise<TailscaleStatus | null> | TailscaleStatus | null;
  systemControls?: { getState: () => DeviceControlsState };
  swayIpc?: {
    getPrimaryOutputGeometry: () => Promise<{ width: number; height: number; scale: number }>;
    getActiveWorkspace: () => Promise<number>;
  };
  tailscale?: {
    getStatus: () => Promise<TailscaleStatus | null> | TailscaleStatus | null;
  };
}

async function readTextAsync(filePath: string): Promise<string | null> {
  try {
    return (await fs.readFile(filePath, 'utf8')).trim();
  } catch {
    return null;
  }
}

async function readNumAsync(filePath: string): Promise<number | null> {
  const raw = await readTextAsync(filePath);
  if (raw === null || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

async function readDirSafe(dirPath: string): Promise<string[]> {
  try {
    return await fs.readdir(dirPath);
  } catch {
    return [];
  }
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

/**
 * Parse aggregate CPU tick counts from Linux `/proc/stat`.
 * Line 0 format: `cpu  user nice system idle iowait irq softirq steal guest guest_nice`
 */
export function parseProcStatCpuTicks(raw: string): CpuTickSample | null {
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('cpu ')) continue;
    const parts = trimmed.split(/\s+/).slice(1).map(Number);
    if (parts.length < 4 || parts.slice(0, 4).some((n) => !Number.isFinite(n))) {
      return null;
    }
    const idle = parts[3] + (Number.isFinite(parts[4]) ? parts[4] : 0);
    let total = 0;
    for (const val of parts) {
      if (Number.isFinite(val) && val >= 0) total += val;
    }
    if (total <= 0) return null;
    return { idle, total };
  }
  return null;
}

/**
 * Compute aggregate busy CPU percentage across all cores between two `/proc/stat` samples.
 */
export function computeCpuDeltaPercent(
  prev: CpuTickSample,
  next: CpuTickSample
): number | null {
  const deltaTotal = next.total - prev.total;
  if (!Number.isFinite(deltaTotal) || deltaTotal <= 0) return null;
  const deltaIdle = Math.max(0, next.idle - prev.idle);
  const busyPct = ((deltaTotal - deltaIdle) / deltaTotal) * 100;
  return round1(clamp(busyPct, 0, 100));
}

function detectLanIp(): string | null {
  const ifaces = os.networkInterfaces();
  let fallback: string | null = null;
  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries || name === 'tailscale0') continue;
    for (const info of entries) {
      const isV4 = info.family === 'IPv4' || (info.family as unknown) === 4;
      if (!isV4 || info.internal || !info.address) continue;
      if (!info.address.startsWith('169.254.')) return info.address;
      if (!fallback) fallback = info.address;
    }
  }
  return fallback;
}

async function readOsReleaseVersion(): Promise<string> {
  const raw = await readTextAsync('/etc/os-release');
  if (!raw) return `XploreOS v0.3 (${os.platform()} dev)`;
  let prettyName: string | null = null;
  let name: string | null = null;
  let versionId: string | null = null;
  for (const line of raw.split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (!m) continue;
    const key = m[1];
    const val = m[2].replace(/^["']|["']$/g, '');
    if (key === 'PRETTY_NAME') prettyName = val;
    else if (key === 'NAME') name = val;
    else if (key === 'VERSION_ID') versionId = val;
  }
  return prettyName || (name && versionId ? `${name} ${versionId}` : name) || 'Fedora Atomic (XploreOS)';
}

async function readLinuxHardwareModel(): Promise<string> {
  const product = await readTextAsync('/sys/devices/virtual/dmi/id/product_name');
  if (product) return product;
  const board = await readTextAsync('/sys/devices/virtual/dmi/id/board_name');
  if (board) return board;
  return 'Linux x86_64';
}

async function readCpuModel(): Promise<string> {
  if (process.platform === 'linux') {
    const raw = await readTextAsync('/proc/cpuinfo');
    if (raw) {
      const m = /^model name\s*:\s*(.+)$/im.exec(raw);
      if (m?.[1]) return m[1].trim();
    }
  }
  const cpus = os.cpus();
  return cpus[0]?.model?.trim() || 'Intel Core i5 (MacBookPro)';
}

async function readLoadavgFallbackPercent(): Promise<number> {
  const coreCount = Math.max(1, os.cpus().length || 1);
  if (process.platform === 'linux') {
    const raw = await readTextAsync('/proc/loadavg');
    if (raw) {
      const oneMin = Number(raw.split(/\s+/)[0]);
      if (Number.isFinite(oneMin)) {
        return round1(clamp((oneMin / coreCount) * 100, 0, 100));
      }
    }
  }
  const load = os.loadavg()[0];
  if (Number.isFinite(load) && load > 0) {
    return round1(clamp((load / coreCount) * 100, 0, 100));
  }
  // Light deterministic baseline on Windows where os.loadavg() returns [0, 0, 0]
  return 12.4;
}

async function readMemoryMb(): Promise<{ usedMb: number; totalMb: number }> {
  if (process.platform === 'linux') {
    const raw = await readTextAsync('/proc/meminfo');
    if (raw) {
      const totalMatch = /^MemTotal:\s*(\d+)\s*kB/im.exec(raw);
      const availMatch = /^MemAvailable:\s*(\d+)\s*kB/im.exec(raw);
      const freeMatch = /^MemFree:\s*(\d+)\s*kB/im.exec(raw);
      const totalKb = totalMatch ? Number(totalMatch[1]) : 0;
      const availKb = availMatch ? Number(availMatch[1]) : freeMatch ? Number(freeMatch[1]) : 0;
      if (totalKb > 0) {
        const totalMb = Math.round(totalKb / 1024);
        const usedMb = Math.max(0, Math.round((totalKb - availKb) / 1024));
        return { usedMb, totalMb };
      }
    }
  }
  const totalMb = Math.max(1, Math.round(os.totalmem() / (1024 * 1024)));
  const freeMb = Math.max(0, Math.round(os.freemem() / (1024 * 1024)));
  return { usedMb: Math.max(0, totalMb - freeMb), totalMb };
}

async function readUptimeSeconds(): Promise<number> {
  if (process.platform === 'linux') {
    const raw = await readTextAsync('/proc/uptime');
    if (raw) {
      const secs = Number(raw.split(/\s+/)[0]);
      if (Number.isFinite(secs) && secs >= 0) return Math.floor(secs);
    }
  }
  return Math.max(0, Math.floor(os.uptime()));
}

async function readLinuxHwmonSensors(): Promise<{ fanRpm: number | null; cpuTempC: number | null }> {
  const hwmonRoot = '/sys/class/hwmon';
  const hwmonDirs = await readDirSafe(hwmonRoot);

  let maxRpm: number | null = null;
  const preferredTemps: number[] = [];
  const fallbackTemps: number[] = [];

  await Promise.all(
    hwmonDirs.map(async (dirName) => {
      const dir = path.join(hwmonRoot, dirName);
      const [sensorNameRaw, entries] = await Promise.all([
        readTextAsync(path.join(dir, 'name')),
        readDirSafe(dir),
      ]);
      const sensorName = (sensorNameRaw ?? '').toLowerCase();
      const isPreferred =
        sensorName === 'coretemp' || sensorName === 'applesmc' || sensorName === 'k10temp';

      const fanFiles = entries.filter((file) => /^fan\d+_input$/.test(file));
      const tempFiles = entries.filter((file) => /^temp\d+_input$/.test(file));

      const [fanVals, tempVals] = await Promise.all([
        Promise.all(fanFiles.map((file) => readNumAsync(path.join(dir, file)))),
        Promise.all(tempFiles.map((file) => readNumAsync(path.join(dir, file)))),
      ]);

      for (const rpm of fanVals) {
        if (rpm !== null && rpm >= 0 && rpm <= 15000) {
          const rounded = Math.round(rpm);
          if (maxRpm === null || rounded > maxRpm) {
            maxRpm = rounded;
          }
        }
      }

      for (const milli of tempVals) {
        if (milli === null) continue;
        const deg = milli > 200 ? milli / 1000 : milli;
        if (deg >= 10 && deg <= 115) {
          if (isPreferred) preferredTemps.push(deg);
          else fallbackTemps.push(deg);
        }
      }
    })
  );

  let cpuTempC: number | null =
    preferredTemps.length > 0
      ? round1(preferredTemps[0])
      : fallbackTemps.length > 0
        ? round1(fallbackTemps[0])
        : null;

  if (cpuTempC === null) {
    const thermalRoot = '/sys/class/thermal';
    const zones = (await readDirSafe(thermalRoot)).filter((z) => z.startsWith('thermal_zone'));
    for (const zone of zones) {
      const milli = await readNumAsync(path.join(thermalRoot, zone, 'temp'));
      if (milli === null) continue;
      const deg = milli > 200 ? milli / 1000 : milli;
      if (deg >= 10 && deg <= 115) {
        cpuTempC = round1(deg);
        break;
      }
    }
  }

  return { fanRpm: maxRpm, cpuTempC };
}

interface LinuxBatteryDetails {
  percent: number | null;
  status: string;
  healthPercent: number | null;
  cycleCount: number | null;
  acConnected: boolean;
}

async function readLinuxBatteryDetails(): Promise<LinuxBatteryDetails> {
  const root = '/sys/class/power_supply';
  const result: LinuxBatteryDetails = {
    percent: null,
    status: 'unknown',
    healthPercent: null,
    cycleCount: null,
    acConnected: false,
  };
  const entries = await readDirSafe(root);
  if (entries.length === 0) return result;

  let foundMains = false;
  let mainsOnline = false;

  for (const entry of entries) {
    const dir = path.join(root, entry);
    const type = ((await readTextAsync(path.join(dir, 'type'))) ?? '').toLowerCase();
    if (type === 'mains') {
      foundMains = true;
      if ((await readNumAsync(path.join(dir, 'online'))) === 1) mainsOnline = true;
      continue;
    }
    if (type === 'battery' && result.percent === null) {
      const [
        cap,
        statusRaw,
        energyFull,
        energyDesign,
        chargeFull,
        chargeDesign,
        cycles,
      ] = await Promise.all([
        readNumAsync(path.join(dir, 'capacity')),
        readTextAsync(path.join(dir, 'status')),
        readNumAsync(path.join(dir, 'energy_full')),
        readNumAsync(path.join(dir, 'energy_full_design')),
        readNumAsync(path.join(dir, 'charge_full')),
        readNumAsync(path.join(dir, 'charge_full_design')),
        readNumAsync(path.join(dir, 'cycle_count')),
      ]);

      if (cap !== null) result.percent = Math.round(clamp(cap, 0, 100));

      const status = (statusRaw ?? 'unknown').toLowerCase().replace(/\s+/g, '_');
      result.status = status || 'unknown';

      // Apple MacBook Pro BAT0 exposes either energy_full* or charge_full*
      if (energyFull !== null && energyDesign !== null && energyDesign > 0) {
        result.healthPercent = Math.round(clamp((energyFull / energyDesign) * 100, 0, 100));
      } else if (chargeFull !== null && chargeDesign !== null && chargeDesign > 0) {
        result.healthPercent = Math.round(clamp((chargeFull / chargeDesign) * 100, 0, 100));
      }

      if (cycles !== null && cycles >= 0) {
        result.cycleCount = Math.round(cycles);
      }
    }
  }

  result.acConnected = foundMains
    ? mainsOnline
    : result.status === 'charging' || result.status === 'full';

  return result;
}

export class SystemTelemetryService {
  private readonly isLinux: boolean;
  private cachedStaticIdentity: {
    osVersion: string;
    hardwareModel: string;
    cpuModel: string;
  } | null = null;
  private prevCpuSample: CpuTickSample | null = null;
  private cachedBootc: { value: string | null; checkedAtMs: number } | null = null;
  private cachedNft: { active: boolean; verified: boolean; checkedAtMs: number } | null = null;
  private cachedStorage: { value: { usedGb: number; totalGb: number }; checkedAtMs: number } | null = null;
  private cachedSnapshot: { value: SystemTelemetry; collectedAtMs: number } | null = null;
  private inflightCollect: Promise<SystemTelemetry> | null = null;

  constructor() {
    this.isLinux = process.platform === 'linux' && process.env.XPLOREOS_TELEMETRY_MOCK !== '1';
  }

  private async readStaticIdentity(): Promise<{
    osVersion: string;
    hardwareModel: string;
    cpuModel: string;
  }> {
    if (this.cachedStaticIdentity) return this.cachedStaticIdentity;
    if (!this.isLinux) {
      this.cachedStaticIdentity = {
        osVersion: `XploreOS v0.3 (${os.platform()} dev)`,
        hardwareModel: 'MacBookPro12,1 (Dev)',
        cpuModel: await readCpuModel(),
      };
      return this.cachedStaticIdentity;
    }
    const [osVersion, hardwareModel, cpuModel] = await Promise.all([
      readOsReleaseVersion(),
      readLinuxHardwareModel(),
      readCpuModel(),
    ]);
    this.cachedStaticIdentity = { osVersion, hardwareModel, cpuModel };
    return this.cachedStaticIdentity;
  }

  private async readCpuLoadPercent(): Promise<number> {
    if (process.platform === 'linux') {
      const rawStat = await readTextAsync('/proc/stat');
      if (rawStat) {
        const sample = parseProcStatCpuTicks(rawStat);
        if (sample) {
          const prev = this.prevCpuSample;
          this.prevCpuSample = sample;
          if (prev) {
            const deltaPct = computeCpuDeltaPercent(prev, sample);
            if (deltaPct !== null) return deltaPct;
          }
        }
      }
    }
    return readLoadavgFallbackPercent();
  }

  private async readStorageGb(): Promise<{ usedGb: number; totalGb: number }> {
    const now = Date.now();
    if (this.cachedStorage && now - this.cachedStorage.checkedAtMs < STORAGE_TTL_MS) {
      return this.cachedStorage.value;
    }
    if (this.isLinux) {
      // On Fedora Atomic / ostree, `/` is a 0-block composefs overlay while `/var` holds the real SSD
      for (const mountPoint of ['/var', '/']) {
        try {
          const { stdout } = await execFileAsync('df', ['-k', mountPoint], { timeout: 2000 });
          const lines = stdout.trim().split(/\r?\n/);
          if (lines.length >= 2) {
            const cols = lines[lines.length - 1].trim().split(/\s+/);
            // Filesystem 1K-blocks Used Available Use% Mounted
            const totalKb = Number(cols[1]);
            const usedKb = Number(cols[2]);
            if (Number.isFinite(totalKb) && totalKb > 0 && Number.isFinite(usedKb)) {
              const val = {
                usedGb: round1(Math.max(0, usedKb / (1024 * 1024))),
                totalGb: round1(totalKb / (1024 * 1024)),
              };
              this.cachedStorage = { value: val, checkedAtMs: now };
              return val;
            }
          }
        } catch {
          // Try next mount point
        }
      }
    }

    try {
      const target = process.platform === 'win32' ? path.parse(process.cwd()).root || 'C:\\' : '/';
      const st = await fs.statfs(target);
      const totalBytes = Number(st.blocks) * Number(st.bsize);
      const availBytes = Number(st.bavail) * Number(st.bsize);
      if (Number.isFinite(totalBytes) && totalBytes > 0) {
        const usedBytes = Math.max(0, totalBytes - availBytes);
        const gb = 1024 * 1024 * 1024;
        const val = { usedGb: round1(usedBytes / gb), totalGb: round1(totalBytes / gb) };
        this.cachedStorage = { value: val, checkedAtMs: now };
        return val;
      }
    } catch {
      // Fallback for restricted sandbox
    }
    return { usedGb: 42.5, totalGb: 256 };
  }

  private async readBootcImage(): Promise<string | null> {
    if (!this.isLinux) return 'ghcr.io/goldsziggy/xploreos:v0.3-dev';
    const now = Date.now();
    if (this.cachedBootc && now - this.cachedBootc.checkedAtMs < BOOTC_TTL_MS) {
      return this.cachedBootc.value;
    }

    let image: string | null = null;
    try {
      const { stdout } = await execFileAsync('bootc', ['status', '--json'], { timeout: 2500 });
      const parsed = JSON.parse(stdout) as {
        status?: {
          booted?: {
            image?: {
              image?: { image?: string };
            };
          };
        };
      };
      image = parsed?.status?.booted?.image?.image?.image ?? null;
    } catch {
      try {
        const { stdout } = await execFileAsync('bootc', ['status'], { timeout: 2500 });
        const m = /Image:\s*([^\s]+)/i.exec(stdout);
        image = m?.[1] ?? null;
      } catch {
        image = null;
      }
    }

    this.cachedBootc = { value: image, checkedAtMs: now };
    return image;
  }

  private async checkNftablesAirgap(): Promise<{ active: boolean; verified: boolean }> {
    if (!this.isLinux) {
      return { active: true, verified: true };
    }
    const now = Date.now();
    if (this.cachedNft && now - this.cachedNft.checkedAtMs < NFT_TTL_MS) {
      return { active: this.cachedNft.active, verified: this.cachedNft.verified };
    }

    let active = false;
    let verified = false;
    try {
      const { stdout } = await execFileAsync('nft', ['list', 'table', 'inet', 'xploreos_wall'], {
        timeout: 2000,
      });
      active = /table\s+inet\s+xploreos_wall/i.test(stdout);
      const dropsKid = /skuid\s+["']?(?:kid|\d+)["']?[^;\n]*\bdrop\b/i.test(stdout);
      const allowsTailscale = /oifname\s+["']?tailscale0["']?[^;\n]*\baccept\b/i.test(stdout);
      verified = active && dropsKid && !allowsTailscale;
    } catch {
      active = false;
      verified = false;
    }

    this.cachedNft = { active, verified, checkedAtMs: now };
    return { active, verified };
  }

  async collect(deps: SystemTelemetryDeps = {}, options?: { bypassCache?: boolean }): Promise<SystemTelemetry> {
    const now = Date.now();
    if (!options?.bypassCache && this.cachedSnapshot && now - this.cachedSnapshot.collectedAtMs < SNAPSHOT_TTL_MS) {
      return this.cachedSnapshot.value;
    }
    if (!options?.bypassCache && this.inflightCollect) {
      return this.inflightCollect;
    }
    const run = this.collectFresh(deps).then((snapshot) => {
      this.cachedSnapshot = { value: snapshot, collectedAtMs: Date.now() };
      return snapshot;
    });
    this.inflightCollect = run.finally(() => {
      if (this.inflightCollect === run) this.inflightCollect = null;
    });
    return run;
  }

  private async collectFresh(deps: SystemTelemetryDeps = {}): Promise<SystemTelemetry> {
    const deviceControls = deps.getDeviceControls?.() ?? deps.systemControls?.getState();
    const geometryPromise =
      deps.getSwayOutputGeometry?.() ??
      deps.swayIpc?.getPrimaryOutputGeometry() ??
      Promise.resolve({ width: 2560, height: 1600, scale: 2 });
    const workspacePromise = Promise.resolve(
      deps.getActiveWorkspace?.() ?? deps.swayIpc?.getActiveWorkspace() ?? 1
    );
    const tailscalePromise = Promise.resolve(
      deps.getTailscaleStatus?.() ?? deps.tailscale?.getStatus() ?? null
    );

    const [
      identity,
      cpuLoadPercent,
      mem,
      uptimeSeconds,
      hwmon,
      linuxBattery,
      storage,
      bootcImage,
      nft,
      geometry,
      activeWorkspace,
      tailscale,
    ] = await Promise.all([
      this.readStaticIdentity(),
      this.readCpuLoadPercent(),
      readMemoryMb(),
      readUptimeSeconds(),
      this.isLinux ? readLinuxHwmonSensors() : Promise.resolve({ fanRpm: 2150, cpuTempC: 46.5 }),
      this.isLinux ? readLinuxBatteryDetails() : Promise.resolve(null),
      this.readStorageGb(),
      this.readBootcImage(),
      this.checkNftablesAirgap(),
      geometryPromise.catch(() => ({ width: 2560, height: 1600, scale: 2 })),
      workspacePromise.catch(() => 1),
      tailscalePromise.catch(() => null),
    ]);

    const batteryPercent =
      deviceControls?.batteryPercent ??
      (this.isLinux ? linuxBattery?.percent ?? null : 84);
    const batteryStatus =
      deviceControls?.batteryStatus && deviceControls.batteryStatus !== 'unknown'
        ? deviceControls.batteryStatus
        : this.isLinux
          ? linuxBattery?.status ?? 'unknown'
          : 'charging';
    const acConnected =
      deviceControls?.acConnected ?? (this.isLinux ? linuxBattery?.acConnected ?? false : true);
    const batteryHealthPercent = this.isLinux ? linuxBattery?.healthPercent ?? null : 89;
    const batteryCycleCount = this.isLinux ? linuxBattery?.cycleCount ?? null : 248;

    return SystemTelemetrySchema.parse({
      hostname: os.hostname() || 'xploreos.local',
      osVersion: identity.osVersion,
      bootcImage,
      hardwareModel: identity.hardwareModel,
      cpuModel: identity.cpuModel,
      cpuLoadPercent,
      memoryUsedMb: mem.usedMb,
      memoryTotalMb: mem.totalMb,
      storageUsedGb: storage.usedGb,
      storageTotalGb: storage.totalGb,
      fanRpm: hwmon.fanRpm,
      cpuTempC: hwmon.cpuTempC,
      uptimeSeconds,
      displayWidth: Math.max(640, Math.round(geometry.width || 2560)),
      displayHeight: Math.max(480, Math.round(geometry.height || 1600)),
      displayScale: geometry.scale > 0 ? geometry.scale : 2,
      batteryPercent,
      batteryStatus,
      batteryHealthPercent,
      batteryCycleCount,
      acConnected,
      wifiSsid: deviceControls?.wifiSsid ?? null,
      lanIp: deviceControls?.lanIp ?? detectLanIp(),
      tailscaleIp: tailscale?.tailnetIp ?? null,
      tailscaleHostname: tailscale?.magicDnsName ?? null,
      nftablesActive: nft.active,
      kidAirgapVerified: nft.verified,
      activeWorkspace: Math.max(1, Math.trunc(activeWorkspace || 1)),
    });
  }
}
