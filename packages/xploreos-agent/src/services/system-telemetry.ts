import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statfsSync } from 'node:fs';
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

function readText(filePath: string): string | null {
  try {
    return readFileSync(filePath, 'utf8').trim();
  } catch {
    return null;
  }
}

function readNum(filePath: string): number | null {
  const raw = readText(filePath);
  if (raw === null || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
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

function readOsReleaseVersion(): string {
  const raw = readText('/etc/os-release');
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

function readLinuxHardwareModel(): string {
  const product = readText('/sys/devices/virtual/dmi/id/product_name');
  if (product) return product;
  const board = readText('/sys/devices/virtual/dmi/id/board_name');
  if (board) return board;
  return 'Linux x86_64';
}

function readCpuModel(): string {
  if (process.platform === 'linux') {
    const raw = readText('/proc/cpuinfo');
    if (raw) {
      const m = /^model name\s*:\s*(.+)$/im.exec(raw);
      if (m?.[1]) return m[1].trim();
    }
  }
  const cpus = os.cpus();
  return cpus[0]?.model?.trim() || 'Intel Core i5 (MacBookPro)';
}

function readCpuLoadPercent(): number {
  const coreCount = Math.max(1, os.cpus().length || 1);
  if (process.platform === 'linux') {
    const raw = readText('/proc/loadavg');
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

function readMemoryMb(): { usedMb: number; totalMb: number } {
  if (process.platform === 'linux') {
    const raw = readText('/proc/meminfo');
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

function readUptimeSeconds(): number {
  if (process.platform === 'linux') {
    const raw = readText('/proc/uptime');
    if (raw) {
      const secs = Number(raw.split(/\s+/)[0]);
      if (Number.isFinite(secs) && secs >= 0) return Math.floor(secs);
    }
  }
  return Math.max(0, Math.floor(os.uptime()));
}

function readLinuxFanRpm(): number | null {
  const hwmonRoot = '/sys/class/hwmon';
  if (!existsSync(hwmonRoot)) return null;
  let maxRpm: number | null = null;
  try {
    for (const dirName of readdirSync(hwmonRoot)) {
      const dir = path.join(hwmonRoot, dirName);
      let entries: string[];
      try {
        entries = readdirSync(dir);
      } catch {
        continue;
      }
      for (const file of entries) {
        if (!/^fan\d+_input$/.test(file)) continue;
        const rpm = readNum(path.join(dir, file));
        if (rpm !== null && rpm >= 0 && rpm <= 15000) {
          const rounded = Math.round(rpm);
          if (maxRpm === null || rounded > maxRpm) {
            maxRpm = rounded;
          }
        }
      }
    }
  } catch {
    return null;
  }
  return maxRpm;
}

function readLinuxCpuTempC(): number | null {
  const hwmonRoot = '/sys/class/hwmon';
  const preferred: number[] = [];
  const fallback: number[] = [];

  if (existsSync(hwmonRoot)) {
    try {
      for (const dirName of readdirSync(hwmonRoot)) {
        const dir = path.join(hwmonRoot, dirName);
        const sensorName = (readText(path.join(dir, 'name')) ?? '').toLowerCase();
        const isPreferred = sensorName === 'coretemp' || sensorName === 'applesmc' || sensorName === 'k10temp';
        let entries: string[];
        try {
          entries = readdirSync(dir);
        } catch {
          continue;
        }
        for (const file of entries) {
          if (!/^temp\d+_input$/.test(file)) continue;
          const milli = readNum(path.join(dir, file));
          if (milli === null) continue;
          const deg = milli > 200 ? milli / 1000 : milli;
          if (deg >= 10 && deg <= 115) {
            if (isPreferred) preferred.push(deg);
            else fallback.push(deg);
          }
        }
      }
    } catch {
      // Fall through to thermal_zone
    }
  }

  if (preferred.length > 0) return round1(preferred[0]);
  if (fallback.length > 0) return round1(fallback[0]);

  const thermalRoot = '/sys/class/thermal';
  if (existsSync(thermalRoot)) {
    try {
      for (const zone of readdirSync(thermalRoot)) {
        if (!zone.startsWith('thermal_zone')) continue;
        const milli = readNum(path.join(thermalRoot, zone, 'temp'));
        if (milli === null) continue;
        const deg = milli > 200 ? milli / 1000 : milli;
        if (deg >= 10 && deg <= 115) return round1(deg);
      }
    } catch {
      // Ignore
    }
  }
  return null;
}

interface LinuxBatteryDetails {
  percent: number | null;
  status: string;
  healthPercent: number | null;
  cycleCount: number | null;
  acConnected: boolean;
}

function readLinuxBatteryDetails(): LinuxBatteryDetails {
  const root = '/sys/class/power_supply';
  const result: LinuxBatteryDetails = {
    percent: null,
    status: 'unknown',
    healthPercent: null,
    cycleCount: null,
    acConnected: false,
  };
  if (!existsSync(root)) return result;

  try {
    let foundMains = false;
    let mainsOnline = false;
    for (const entry of readdirSync(root)) {
      const dir = path.join(root, entry);
      const type = (readText(path.join(dir, 'type')) ?? '').toLowerCase();
      if (type === 'mains') {
        foundMains = true;
        if (readNum(path.join(dir, 'online')) === 1) mainsOnline = true;
        continue;
      }
      if (type === 'battery' && result.percent === null) {
        const cap = readNum(path.join(dir, 'capacity'));
        if (cap !== null) result.percent = Math.round(clamp(cap, 0, 100));

        const status = (readText(path.join(dir, 'status')) ?? 'unknown').toLowerCase().replace(/\s+/g, '_');
        result.status = status || 'unknown';

        // Apple MacBook Pro BAT0 exposes either energy_full* or charge_full*
        const energyFull = readNum(path.join(dir, 'energy_full'));
        const energyDesign = readNum(path.join(dir, 'energy_full_design'));
        const chargeFull = readNum(path.join(dir, 'charge_full'));
        const chargeDesign = readNum(path.join(dir, 'charge_full_design'));
        if (energyFull !== null && energyDesign !== null && energyDesign > 0) {
          result.healthPercent = Math.round(clamp((energyFull / energyDesign) * 100, 0, 100));
        } else if (chargeFull !== null && chargeDesign !== null && chargeDesign > 0) {
          result.healthPercent = Math.round(clamp((chargeFull / chargeDesign) * 100, 0, 100));
        }

        const cycles = readNum(path.join(dir, 'cycle_count'));
        if (cycles !== null && cycles >= 0) {
          result.cycleCount = Math.round(cycles);
        }
      }
    }
    result.acConnected = foundMains
      ? mainsOnline
      : result.status === 'charging' || result.status === 'full';
  } catch {
    // Ignore sysfs read errors
  }

  return result;
}

export class SystemTelemetryService {
  private readonly isLinux: boolean;
  private cachedBootc: { value: string | null; checkedAtMs: number } | null = null;
  private cachedNft: { active: boolean; verified: boolean; checkedAtMs: number } | null = null;
  private cachedStorage: { value: { usedGb: number; totalGb: number }; checkedAtMs: number } | null = null;
  private cachedSnapshot: { value: SystemTelemetry; collectedAtMs: number } | null = null;
  private inflightCollect: Promise<SystemTelemetry> | null = null;

  constructor() {
    this.isLinux = process.platform === 'linux' && process.env.XPLOREOS_TELEMETRY_MOCK !== '1';
  }

  private async readStorageGb(): Promise<{ usedGb: number; totalGb: number }> {
    const now = Date.now();
    if (this.cachedStorage && now - this.cachedStorage.checkedAtMs < 15_000) {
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
      const st = statfsSync(target);
      const totalBytes = Number(st.blocks) * Number(st.bsize);
      const availBytes = Number(st.bavail) * Number(st.bsize);
      if (Number.isFinite(totalBytes) && totalBytes > 0) {
        const usedBytes = Math.max(0, totalBytes - availBytes);
        const gb = 1024 * 1024 * 1024;
        return { usedGb: round1(usedBytes / gb), totalGb: round1(totalBytes / gb) };
      }
    } catch {
      // Fallback for restricted sandbox
    }
    return { usedGb: 42.5, totalGb: 256 };
  }

  private async readBootcImage(): Promise<string | null> {
    if (!this.isLinux) return 'ghcr.io/goldsziggy/xploreos:v0.3-dev';
    const now = Date.now();
    if (this.cachedBootc && now - this.cachedBootc.checkedAtMs < 60_000) {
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
    if (this.cachedNft && now - this.cachedNft.checkedAtMs < 10_000) {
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
    if (!options?.bypassCache && this.cachedSnapshot && now - this.cachedSnapshot.collectedAtMs < 2000) {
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

    const [storage, bootcImage, nft, geometry, activeWorkspace, tailscale] = await Promise.all([
      this.readStorageGb(),
      this.readBootcImage(),
      this.checkNftablesAirgap(),
      geometryPromise.catch(() => ({ width: 2560, height: 1600, scale: 2 })),
      workspacePromise.catch(() => 1),
      tailscalePromise.catch(() => null),
    ]);

    const mem = readMemoryMb();
    const linuxBattery = this.isLinux ? readLinuxBatteryDetails() : null;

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
      osVersion: this.isLinux ? readOsReleaseVersion() : `XploreOS v0.3 (${os.platform()} dev)`,
      bootcImage,
      hardwareModel: this.isLinux ? readLinuxHardwareModel() : 'MacBookPro12,1 (Dev)',
      cpuModel: readCpuModel(),
      cpuLoadPercent: readCpuLoadPercent(),
      memoryUsedMb: mem.usedMb,
      memoryTotalMb: mem.totalMb,
      storageUsedGb: storage.usedGb,
      storageTotalGb: storage.totalGb,
      fanRpm: this.isLinux ? readLinuxFanRpm() : 2150,
      cpuTempC: this.isLinux ? readLinuxCpuTempC() : 46.5,
      uptimeSeconds: readUptimeSeconds(),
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
