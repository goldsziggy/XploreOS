import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  SystemTelemetrySchema,
  ThermalProfileSchema,
  ThermalTelemetrySchema,
  type DeviceControlsState,
  type SystemTelemetry,
  type TailscaleStatus,
  type ThermalProfile,
  type ThermalTelemetry,
} from '@xploreos/shared';

const execFileAsync = promisify(execFile);

export const THERMAL_CONFIG_PATH =
  process.env.XPLOREOS_THERMAL_CONFIG_PATH || '/etc/xploreos/thermal.json';

const DEFAULT_HWMON_ROOT = '/sys/class/hwmon';
const DEFAULT_APPLESMC_PLATFORM_ROOT = '/sys/devices/platform/applesmc.768';
const DEFAULT_THERMAL_ROOT = '/sys/class/thermal';
const DEFAULT_VGASWITCHEROO_PATH = '/sys/kernel/debug/vgaswitcheroo/switch';

const SNAPSHOT_TTL_MS = 5_000;
const STORAGE_TTL_MS = 30_000;
const BOOTC_TTL_MS = 60_000;
const NFT_TTL_MS = 30_000;

export interface LinuxHwmonSensorOptions {
  hwmonRoot?: string;
  platformRoot?: string;
  thermalRoot?: string;
  vgaSwitcherooPath?: string;
}

export interface LinuxHwmonSensorsResult {
  fanRpm: number | null;
  fanRpms: number[];
  fanMinRpm: number | null;
  fanMaxRpm: number | null;
  cpuTempC: number | null;
  fanControlActive: boolean;
  dgpuPoweredOff: boolean;
}

export interface SystemTelemetryServiceOptions extends LinuxHwmonSensorOptions {
  thermalConfigPath?: string;
  isLinux?: boolean;
}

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
  return cpus[0]?.model?.trim() || 'Intel Core i5';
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

export function parseVgaSwitcherooDgpuOff(raw: string | null): boolean {
  if (!raw) return true;
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const disLines = lines.filter((line) => /:DIS:/i.test(line));
  if (disLines.length === 0) return true;
  return disLines.every((line) => /:(?:Off|DynOff)\b/i.test(line));
}

function parseTempCelsius(milli: number | null): number | null {
  if (milli === null) return null;
  const deg = milli > 200 ? milli / 1000 : milli;
  return deg >= 10 && deg <= 115 ? deg : null;
}

function extractSortedFanIndices(entries: string[]): number[] {
  const indices = new Set<number>();
  for (const file of entries) {
    const match = /^fan(\d+)_input$/.exec(file);
    if (match) indices.add(Number(match[1]));
  }
  return [...indices].sort((a, b) => a - b);
}

export async function readLinuxHwmonSensors(
  options: LinuxHwmonSensorOptions = {}
): Promise<LinuxHwmonSensorsResult> {
  const hwmonRoot = options.hwmonRoot ?? DEFAULT_HWMON_ROOT;
  const platformRoot = options.platformRoot ?? DEFAULT_APPLESMC_PLATFORM_ROOT;
  const thermalRoot = options.thermalRoot ?? DEFAULT_THERMAL_ROOT;
  const vgaSwitcherooPath = options.vgaSwitcherooPath ?? DEFAULT_VGASWITCHEROO_PATH;

  const [hwmonDirsRaw, vgaSwitchRaw] = await Promise.all([
    readDirSafe(hwmonRoot),
    readTextAsync(vgaSwitcherooPath),
  ]);
  const hwmonDirs = [...hwmonDirsRaw].sort();

  const coretempTemps: number[] = [];
  const fallbackCpuTemps: number[] = [];
  const genericFallbackTemps: number[] = [];

  const applesmcFanRpms: number[] = [];
  let applesmcMinRpm: number | null = null;
  let applesmcMaxRpm: number | null = null;
  let fanControlActive = false;

  const genericFanRpms: number[] = [];
  let genericMinRpm: number | null = null;
  let genericMaxRpm: number | null = null;

  const dirSnapshots = await Promise.all(
    hwmonDirs.map(async (dirName) => {
      const dir = path.join(hwmonRoot, dirName);
      const [sensorNameRaw, entries] = await Promise.all([
        readTextAsync(path.join(dir, 'name')),
        readDirSafe(dir),
      ]);
      return {
        dir,
        sensorName: (sensorNameRaw ?? '').toLowerCase(),
        entries,
      };
    })
  );

  for (const { dir, sensorName, entries } of dirSnapshots) {
    // 1. CPU Temperatures: strictly prioritize coretemp; NEVER read broken -128 C applesmc or battery sensors
    if (sensorName === 'coretemp') {
      const tempMatches = entries
        .map((file) => /^temp(\d+)_input$/.exec(file))
        .filter((m): m is RegExpExecArray => m !== null)
        .sort((a, b) => Number(a[1]) - Number(b[1]));

      const tempReadings = await Promise.all(
        tempMatches.map(async (m) => {
          const idx = m[1];
          const [rawVal, labelRaw] = await Promise.all([
            readNumAsync(path.join(dir, m[0])),
            readTextAsync(path.join(dir, `temp${idx}_label`)),
          ]);
          const label = (labelRaw ?? '').trim();
          if (label && !/^(?:package|core|physical)\b/i.test(label)) {
            return null;
          }
          return parseTempCelsius(rawVal);
        })
      );

      for (const deg of tempReadings) {
        if (deg !== null) coretempTemps.push(deg);
      }
    } else if (sensorName !== 'applesmc' && !sensorName.startsWith('bat')) {
      const tempFiles = entries.filter((file) => /^temp\d+_input$/.test(file));
      const tempVals = await Promise.all(tempFiles.map((file) => readNumAsync(path.join(dir, file))));
      const targetList =
        sensorName === 'k10temp' || sensorName === 'zenpower' || sensorName === 'acpitz'
          ? fallbackCpuTemps
          : genericFallbackTemps;
      for (const rawVal of tempVals) {
        const deg = parseTempCelsius(rawVal);
        if (deg !== null) targetList.push(deg);
      }
    }

    // 2. Fans: read ALL applesmc fan channels directly from sysfs (zero CLI spawns)
    const fanIndices = extractSortedFanIndices(entries);
    if (fanIndices.length > 0) {
      const fanReadings = await Promise.all(
        fanIndices.map(async (idx) => {
          const [rpm, minRpm, maxRpm, pwmEnable, fanManual] = await Promise.all([
            readNumAsync(path.join(dir, `fan${idx}_input`)),
            readNumAsync(path.join(dir, `fan${idx}_min`)),
            readNumAsync(path.join(dir, `fan${idx}_max`)),
            readNumAsync(path.join(dir, `pwm${idx}_enable`)),
            readNumAsync(path.join(dir, `fan${idx}_manual`)),
          ]);
          return { rpm, minRpm, maxRpm, pwmEnable, fanManual };
        })
      );

      for (const reading of fanReadings) {
        const validRpm =
          reading.rpm !== null && reading.rpm >= 0 && reading.rpm <= 15000
            ? Math.round(reading.rpm)
            : null;
        const validMin =
          reading.minRpm !== null && reading.minRpm >= 0 && reading.minRpm <= 15000
            ? Math.round(reading.minRpm)
            : null;
        const validMax =
          reading.maxRpm !== null && reading.maxRpm >= 0 && reading.maxRpm <= 15000
            ? Math.round(reading.maxRpm)
            : null;

        if (sensorName === 'applesmc') {
          if (validRpm !== null) applesmcFanRpms.push(validRpm);
          if (validMin !== null) {
            applesmcMinRpm = applesmcMinRpm === null ? validMin : Math.min(applesmcMinRpm, validMin);
          }
          if (validMax !== null) {
            applesmcMaxRpm = applesmcMaxRpm === null ? validMax : Math.max(applesmcMaxRpm, validMax);
          }
          if (reading.pwmEnable === 1 || reading.fanManual === 1) {
            fanControlActive = true;
          }
        } else {
          if (validRpm !== null) genericFanRpms.push(validRpm);
          if (validMin !== null) {
            genericMinRpm = genericMinRpm === null ? validMin : Math.min(genericMinRpm, validMin);
          }
          if (validMax !== null) {
            genericMaxRpm = genericMaxRpm === null ? validMax : Math.max(genericMaxRpm, validMax);
          }
        }
      }
    }
  }

  // Fallback / supplement from legacy platform interface (/sys/devices/platform/applesmc.768)
  if (applesmcFanRpms.length === 0 || !fanControlActive) {
    const platformEntries = await readDirSafe(platformRoot);
    const platformIndices = extractSortedFanIndices(platformEntries);
    if (platformIndices.length > 0) {
      const platformReadings = await Promise.all(
        platformIndices.map(async (idx) => {
          const [rpm, minRpm, maxRpm, pwmEnable, fanManual] = await Promise.all([
            readNumAsync(path.join(platformRoot, `fan${idx}_input`)),
            readNumAsync(path.join(platformRoot, `fan${idx}_min`)),
            readNumAsync(path.join(platformRoot, `fan${idx}_max`)),
            readNumAsync(path.join(platformRoot, `pwm${idx}_enable`)),
            readNumAsync(path.join(platformRoot, `fan${idx}_manual`)),
          ]);
          return { rpm, minRpm, maxRpm, pwmEnable, fanManual };
        })
      );

      const needPlatformRpms = applesmcFanRpms.length === 0;
      for (const reading of platformReadings) {
        if (reading.pwmEnable === 1 || reading.fanManual === 1) {
          fanControlActive = true;
        }
        if (!needPlatformRpms) continue;
        if (reading.rpm !== null && reading.rpm >= 0 && reading.rpm <= 15000) {
          applesmcFanRpms.push(Math.round(reading.rpm));
        }
        if (reading.minRpm !== null && reading.minRpm >= 0 && reading.minRpm <= 15000) {
          const v = Math.round(reading.minRpm);
          applesmcMinRpm = applesmcMinRpm === null ? v : Math.min(applesmcMinRpm, v);
        }
        if (reading.maxRpm !== null && reading.maxRpm >= 0 && reading.maxRpm <= 15000) {
          const v = Math.round(reading.maxRpm);
          applesmcMaxRpm = applesmcMaxRpm === null ? v : Math.max(applesmcMaxRpm, v);
        }
      }
    }
  }

  let cpuTempC: number | null =
    coretempTemps.length > 0
      ? round1(Math.max(...coretempTemps))
      : fallbackCpuTemps.length > 0
        ? round1(Math.max(...fallbackCpuTemps))
        : genericFallbackTemps.length > 0
          ? round1(Math.max(...genericFallbackTemps))
          : null;

  if (cpuTempC === null) {
    const zones = (await readDirSafe(thermalRoot))
      .filter((z) => z.startsWith('thermal_zone'))
      .sort();
    let fallbackZoneTemp: number | null = null;
    for (const zone of zones) {
      const [zoneType, milli] = await Promise.all([
        readTextAsync(path.join(thermalRoot, zone, 'type')),
        readNumAsync(path.join(thermalRoot, zone, 'temp')),
      ]);
      const deg = parseTempCelsius(milli);
      if (deg === null) continue;
      if ((zoneType ?? '').toLowerCase() === 'x86_pkg_temp') {
        cpuTempC = round1(deg);
        break;
      }
      if (fallbackZoneTemp === null) {
        fallbackZoneTemp = round1(deg);
      }
    }
    if (cpuTempC === null) cpuTempC = fallbackZoneTemp;
  }

  const fanRpms = applesmcFanRpms.length > 0 ? applesmcFanRpms : genericFanRpms;
  const fanMinRpm = applesmcFanRpms.length > 0 ? applesmcMinRpm : genericMinRpm;
  const fanMaxRpm = applesmcFanRpms.length > 0 ? applesmcMaxRpm : genericMaxRpm;
  const fanRpm = fanRpms.length > 0 ? Math.max(...fanRpms) : null;

  return {
    fanRpm,
    fanRpms,
    fanMinRpm,
    fanMaxRpm,
    cpuTempC,
    fanControlActive,
    dgpuPoweredOff: parseVgaSwitcherooDgpuOff(vgaSwitchRaw),
  };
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

      // Linux BAT0 exposes either energy_full* or charge_full*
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
  private readonly thermalConfigPathOverride?: string;
  private readonly hwmonOptions: LinuxHwmonSensorOptions;
  private inMemoryThermalProfile: ThermalProfile = 'balanced';
  private cachedStaticIdentity: {
    osVersion: string;
    hardwareModel: string;
    cpuModel: string;
  } | null = null;
  private prevCpuSample: CpuTickSample | null = null;
  private cachedBootc: { value: string | null; checkedAtMs: number } | null = null;
  private cachedNft: { active: boolean; verified: boolean; checkedAtMs: number } | null = null;
  private cachedStorage: { value: { usedGb: number; totalGb: number }; checkedAtMs: number } | null = null;
  private cachedThermal: { value: ThermalTelemetry; collectedAtMs: number } | null = null;
  private cachedSnapshot: { value: SystemTelemetry; collectedAtMs: number } | null = null;
  private inflightCollect: Promise<SystemTelemetry> | null = null;
  private snapshotGeneration = 0;

  constructor(options: SystemTelemetryServiceOptions = {}) {
    this.isLinux =
      options.isLinux ?? (process.platform === 'linux' && process.env.XPLOREOS_TELEMETRY_MOCK !== '1');
    this.thermalConfigPathOverride = options.thermalConfigPath;
    this.hwmonOptions = {
      hwmonRoot: options.hwmonRoot,
      platformRoot: options.platformRoot,
      thermalRoot: options.thermalRoot,
      vgaSwitcherooPath: options.vgaSwitcherooPath,
    };
  }

  private resolveThermalConfigPath(): string {
    return (
      this.thermalConfigPathOverride ??
      process.env.XPLOREOS_THERMAL_CONFIG_PATH ??
      THERMAL_CONFIG_PATH
    );
  }

  async readThermalProfile(): Promise<ThermalProfile> {
    const raw = await readTextAsync(this.resolveThermalConfigPath());
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { profile?: unknown };
        const res = ThermalProfileSchema.safeParse(parsed?.profile);
        if (res.success) {
          this.inMemoryThermalProfile = res.data;
          return res.data;
        }
      } catch {
        // Invalid JSON falls back to in-memory/default profile
      }
    }
    return this.inMemoryThermalProfile;
  }

  private buildMockThermal(thermalProfile: ThermalProfile): ThermalTelemetry {
    return ThermalTelemetrySchema.parse({
      cpuTempC: 45.5,
      fanRpms: [1300],
      fanMinRpm: 1299,
      fanMaxRpm: 6199,
      thermalProfile,
      fanControlActive: true,
      dgpuPoweredOff: true,
    });
  }

  async getThermalTelemetry(options?: { bypassCache?: boolean }): Promise<ThermalTelemetry> {
    const now = Date.now();
    if (
      !options?.bypassCache &&
      this.cachedThermal &&
      now - this.cachedThermal.collectedAtMs < SNAPSHOT_TTL_MS
    ) {
      return this.cachedThermal.value;
    }

    const thermalProfile = await this.readThermalProfile();
    const thermal = this.isLinux
      ? await readLinuxHwmonSensors(this.hwmonOptions).then((hwmon) =>
          ThermalTelemetrySchema.parse({
            cpuTempC: hwmon.cpuTempC,
            fanRpms: hwmon.fanRpms,
            fanMinRpm: hwmon.fanMinRpm,
            fanMaxRpm: hwmon.fanMaxRpm,
            thermalProfile,
            fanControlActive: hwmon.fanControlActive,
            dgpuPoweredOff: hwmon.dgpuPoweredOff,
          })
        )
      : this.buildMockThermal(thermalProfile);

    this.cachedThermal = { value: thermal, collectedAtMs: Date.now() };
    return thermal;
  }

  async setThermalProfile(profile: ThermalProfile): Promise<ThermalTelemetry> {
    const validated = ThermalProfileSchema.parse(profile);
    this.inMemoryThermalProfile = validated;

    const configPath = this.resolveThermalConfigPath();
    const hasExplicitPath = Boolean(
      this.thermalConfigPathOverride || process.env.XPLOREOS_THERMAL_CONFIG_PATH
    );

    if (this.isLinux || hasExplicitPath) {
      try {
        await fs.mkdir(path.dirname(configPath), { recursive: true });
        await fs.writeFile(
          configPath,
          `${JSON.stringify({ profile: validated, updatedAt: new Date().toISOString() }, null, 2)}\n`,
          'utf8'
        );
      } catch {
        // Best-effort config write when running unprivileged in dev/mock
      }
    }

    // Signal running fan daemon only on Linux mutation (never on idle reads)
    if (this.isLinux) {
      try {
        await execFileAsync('pkill', ['-HUP', '-f', 'xploreos-fand.py'], { timeout: 1500 });
      } catch {
        try {
          await execFileAsync('systemctl', ['reload', 'xploreos-fand.service'], { timeout: 2000 });
        } catch {
          // Fan daemon may not be running yet; it also watches config mtime
        }
      }
    }

    this.snapshotGeneration += 1;
    this.cachedSnapshot = null;
    this.inflightCollect = null;
    this.cachedThermal = null;
    return this.getThermalTelemetry({ bypassCache: true });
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
        hardwareModel: 'XploreOS Device (Dev)',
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
      // Prefer zero-fork Node fs.statfs('/var') on Fedora Atomic / ostree before falling back to df
      for (const mountPoint of ['/var', '/']) {
        try {
          const st = await fs.statfs(mountPoint);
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
          // Try df fallback
        }
      }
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
    const gen = this.snapshotGeneration;
    const run = this.collectFresh(deps)
      .then((snapshot) => {
        if (this.snapshotGeneration === gen) {
          this.cachedSnapshot = { value: snapshot, collectedAtMs: Date.now() };
        }
        return snapshot;
      })
      .finally(() => {
        if (this.inflightCollect === run) {
          this.inflightCollect = null;
        }
      });
    this.inflightCollect = run;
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
      thermalProfile,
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
      this.isLinux
        ? readLinuxHwmonSensors(this.hwmonOptions)
        : Promise.resolve<LinuxHwmonSensorsResult>({
            fanRpm: 1300,
            fanRpms: [1300],
            fanMinRpm: 1299,
            fanMaxRpm: 6199,
            cpuTempC: 45.5,
            fanControlActive: true,
            dgpuPoweredOff: true,
          }),
      this.readThermalProfile(),
      this.isLinux ? readLinuxBatteryDetails() : Promise.resolve(null),
      this.readStorageGb(),
      this.readBootcImage(),
      this.checkNftablesAirgap(),
      geometryPromise.catch(() => ({ width: 2560, height: 1600, scale: 2 })),
      workspacePromise.catch(() => 1),
      tailscalePromise.catch(() => null),
    ]);

    const thermal = ThermalTelemetrySchema.parse({
      cpuTempC: hwmon.cpuTempC,
      fanRpms: hwmon.fanRpms,
      fanMinRpm: hwmon.fanMinRpm,
      fanMaxRpm: hwmon.fanMaxRpm,
      thermalProfile,
      fanControlActive: hwmon.fanControlActive,
      dgpuPoweredOff: hwmon.dgpuPoweredOff,
    });
    this.cachedThermal = { value: thermal, collectedAtMs: Date.now() };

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
      thermal,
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
