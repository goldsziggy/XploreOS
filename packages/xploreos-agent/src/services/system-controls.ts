import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type Database from 'better-sqlite3';
import {
  DeviceControlsStateSchema,
  adminUrlFor,
  type BatteryStatus,
  type DeviceControlsState,
  type WifiNetwork,
} from '@xploreos/shared';
import { DEFAULT_PARENT_PIN, validateNewParentPin } from './admin-auth.js';

const execFileAsync = promisify(execFile);

const MIN_BRIGHTNESS_PERCENT = 15;
const MAX_BRIGHTNESS_PERCENT = 100;
const SLOW_CLI_TTL_MS = 20_000;
const BATTERY_TTL_AC_FULL_MS = 120_000;
const BATTERY_TTL_NORMAL_MS = 60_000;
const BATTERY_TTL_LOW_DISCHARGING_MS = 15_000;
const POWER_SUPPLY_ENTRIES_TTL_MS = 5 * 60_000;
const LAN_IP_TTL_MS = 30_000;

export function computeBatteryPollTtlMs(state: {
  acConnected: boolean;
  batteryPresent: boolean;
  batteryStatus: BatteryStatus;
  batteryPercent: number | null;
}): number {
  if (state.acConnected && state.batteryStatus === 'full') {
    return BATTERY_TTL_AC_FULL_MS;
  }
  if (
    !state.acConnected &&
    state.batteryPresent &&
    state.batteryPercent !== null &&
    state.batteryPercent <= 25
  ) {
    return BATTERY_TTL_LOW_DISCHARGING_MS;
  }
  return BATTERY_TTL_NORMAL_MS;
}

type AudioBackend = 'wpctl' | 'pactl' | 'amixer' | null;

interface PersistedControlsRow {
  id: number;
  volume_percent: number;
  muted: number;
  brightness_percent: number;
  keyboard_backlight_percent: number;
  wifi_enabled: number;
  wifi_connected: number;
  wifi_ssid: string | null;
  wifi_signal: number;
  updated_at: number;
}

export interface SystemControlsOptions {
  sqlite: Database.Database;
  adminPort: number;
  getMaxVolumePercent: () => number;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sha256Buffer(text: string): Buffer {
  return crypto.createHash('sha256').update(text, 'utf8').digest();
}

function findBinaryOnLinux(name: string): boolean {
  if (process.platform !== 'linux') return false;
  const pathDirs = (process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin').split(':');
  const candidates = new Set([
    ...pathDirs.filter(Boolean),
    '/usr/bin',
    '/bin',
    '/usr/local/bin',
    '/usr/sbin',
    '/sbin',
  ]);
  for (const dir of candidates) {
    if (existsSync(path.join(dir, name))) {
      return true;
    }
  }
  return false;
}

interface SysfsBacklightDevice {
  name: string;
  dir: string;
}

function readSysfsText(filePath: string): string | null {
  try {
    return readFileSync(filePath, 'utf8').trim();
  } catch {
    return null;
  }
}

function readSysfsNumber(filePath: string): number | null {
  const raw = readSysfsText(filePath);
  if (raw === null || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function findSysfsDisplayBacklight(): SysfsBacklightDevice | null {
  if (process.platform !== 'linux') return null;
  const root = '/sys/class/backlight';
  if (!existsSync(root)) return null;
  try {
    const entries = readdirSync(root).filter(
      (name) =>
        existsSync(path.join(root, name, 'brightness')) &&
        existsSync(path.join(root, name, 'max_brightness'))
    );
    if (entries.length === 0) return null;
    const preferredOrder = ['intel_backlight', 'gmux_backlight', 'apple_backlight'];
    for (const pref of preferredOrder) {
      if (entries.includes(pref)) {
        return { name: pref, dir: path.join(root, pref) };
      }
    }
    return { name: entries[0], dir: path.join(root, entries[0]) };
  } catch {
    return null;
  }
}

function findSysfsKeyboardBacklight(): SysfsBacklightDevice | null {
  if (process.platform !== 'linux') return null;
  const root = '/sys/class/leds';
  if (!existsSync(root)) return null;
  try {
    const entries = readdirSync(root).filter(
      (name) =>
        /kbd_backlight/i.test(name) &&
        existsSync(path.join(root, name, 'brightness')) &&
        existsSync(path.join(root, name, 'max_brightness'))
    );
    if (entries.length === 0) return null;
    const appleSmc = entries.find((name) => name === 'smc::kbd_backlight');
    const chosen = appleSmc ?? entries[0];
    return { name: chosen, dir: path.join(root, chosen) };
  } catch {
    return null;
  }
}

function readSysfsBrightnessPercent(
  dev: SysfsBacklightDevice | null,
  minPct: number,
  maxPct: number
): number | null {
  if (!dev) return null;
  const cur = readSysfsNumber(path.join(dev.dir, 'brightness'));
  const max = readSysfsNumber(path.join(dev.dir, 'max_brightness'));
  if (cur === null || max === null || max <= 0) return null;
  return clampInt((cur / max) * 100, minPct, maxPct);
}

function writeSysfsBrightnessPercent(dev: SysfsBacklightDevice | null, targetPct: number): boolean {
  if (!dev) return false;
  const max = readSysfsNumber(path.join(dev.dir, 'max_brightness'));
  if (max === null || max <= 0) return false;
  const clampedPct = clampInt(targetPct, 0, 100);
  let rawValue = Math.round((clampedPct / 100) * max);
  if (clampedPct > 0 && rawValue < 1) rawValue = 1;
  if (rawValue > max) rawValue = max;
  try {
    writeFileSync(path.join(dev.dir, 'brightness'), `${rawValue}\n`, 'utf8');
    return true;
  } catch {
    return false;
  }
}

function normalizeBatteryStatus(raw: string | null): BatteryStatus {
  const clean = (raw ?? '').trim().toLowerCase();
  if (clean === 'charging') return 'charging';
  if (clean === 'discharging') return 'discharging';
  if (clean === 'full') return 'full';
  if (clean === 'not charging' || clean === 'not_charging') return 'not_charging';
  return 'unknown';
}

function splitNmcliTerseLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === ':') {
      fields.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  fields.push(current);
  return fields;
}

export class SystemControlsService {
  private readonly sqlite: Database.Database;
  private readonly adminPort: number;
  private readonly getMaxVolumePercent: () => number;

  private readonly audioBackend: AudioBackend;
  private readonly hasPactl: boolean;
  private readonly hasAmixer: boolean;
  private readonly hasRunuser: boolean;
  private readonly hasBrightnessctl: boolean;
  private readonly hasNmcli: boolean;
  private readonly hasKeyd: boolean;
  private readonly displayBacklightDev: SysfsBacklightDevice | null;
  private readonly keyboardBacklightDev: SysfsBacklightDevice | null;
  private readonly hasPowerSupplySysfs: boolean;
  private readonly mode: 'linux' | 'mock';
  private cachedKidRuntimeDir: string | null = null;
  private lastSlowCliRefreshAtMs = 0;
  private slowCliRefreshInFlight: Promise<void> | null = null;
  private lastPowerRefreshAtMs = 0;
  private cachedPowerSupplyEntries: {
    entries: Array<{ name: string; dir: string; type: string }>;
    cachedAtMs: number;
  } | null = null;
  private cachedLanIp: { ip: string; cachedAtMs: number } | null = null;

  private volumePercent = 60;
  private muted = false;
  private brightnessPercent = 80;
  private keyboardBacklightPercent = 50;
  private wifiEnabled = true;
  private wifiConnected = true;
  private wifiSsid: string | null = 'Home-WiFi-5G';
  private wifiSignal = 88;
  private batteryPresent = true;
  private batteryPercent: number | null = 84;
  private batteryStatus: BatteryStatus = 'charging';
  private acConnected = true;
  private batteryTimeRemainingMinutes: number | null = 28;
  private lastMockSsid = 'Home-WiFi-5G';

  private mockNetworks: WifiNetwork[] = [
    { ssid: 'Home-WiFi-5G', signal: 88, security: 'WPA2', active: true },
    { ssid: 'Home-WiFi-Guest', signal: 64, security: 'WPA2', active: false },
    { ssid: 'Clubhouse-Hotspot', signal: 42, security: 'WPA3', active: false },
  ];

  constructor(options: SystemControlsOptions) {
    this.sqlite = options.sqlite;
    this.adminPort = options.adminPort;
    this.getMaxVolumePercent = options.getMaxVolumePercent;

    const forceMock = process.env.XPLOREOS_CONTROLS_MOCK === '1';
    if (!forceMock && process.platform === 'linux') {
      const hasWpctl = findBinaryOnLinux('wpctl');
      this.hasPactl = findBinaryOnLinux('pactl');
      this.hasAmixer = findBinaryOnLinux('amixer');
      this.hasRunuser = findBinaryOnLinux('runuser');
      if (hasWpctl) {
        this.audioBackend = 'wpctl';
      } else if (this.hasPactl) {
        this.audioBackend = 'pactl';
      } else if (this.hasAmixer) {
        this.audioBackend = 'amixer';
      } else {
        this.audioBackend = null;
      }
      this.hasBrightnessctl = findBinaryOnLinux('brightnessctl');
      this.hasNmcli = findBinaryOnLinux('nmcli');
      this.hasKeyd = findBinaryOnLinux('keyd');
      this.displayBacklightDev = findSysfsDisplayBacklight();
      this.keyboardBacklightDev = findSysfsKeyboardBacklight();
      this.hasPowerSupplySysfs = existsSync('/sys/class/power_supply');
      this.mode =
        this.audioBackend !== null ||
        this.hasBrightnessctl ||
        this.hasNmcli ||
        this.displayBacklightDev !== null ||
        this.keyboardBacklightDev !== null ||
        this.hasPowerSupplySysfs
          ? 'linux'
          : 'mock';
    } else {
      this.audioBackend = null;
      this.hasPactl = false;
      this.hasAmixer = false;
      this.hasRunuser = false;
      this.hasBrightnessctl = false;
      this.hasNmcli = false;
      this.hasKeyd = false;
      this.displayBacklightDev = null;
      this.keyboardBacklightDev = null;
      this.hasPowerSupplySysfs = false;
      this.mode = 'mock';
    }

    this.ensureSchemaAndLoad();
  }

  private ensureSchemaAndLoad(): void {
    // Ensure system_policies has parent_pin column (safe upgrade for existing DBs)
    const policyCols = this.sqlite
      .prepare('PRAGMA table_info(system_policies)')
      .all() as Array<{ name: string }>;
    const policyColNames = new Set(policyCols.map((c) => c.name));
    if (!policyColNames.has('parent_pin')) {
      this.sqlite.exec(
        `ALTER TABLE system_policies ADD COLUMN parent_pin TEXT NOT NULL DEFAULT '${DEFAULT_PARENT_PIN}';`
      );
    }
    if (!policyColNames.has('pin_must_change')) {
      this.sqlite.exec(
        `ALTER TABLE system_policies ADD COLUMN pin_must_change INTEGER NOT NULL DEFAULT 1;`
      );
    }

    // Persist hardware controls state cleanly across restarts
    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS device_controls_state (
        id INTEGER PRIMARY KEY DEFAULT 1,
        volume_percent INTEGER NOT NULL DEFAULT 60,
        muted INTEGER NOT NULL DEFAULT 0,
        brightness_percent INTEGER NOT NULL DEFAULT 80,
        keyboard_backlight_percent INTEGER NOT NULL DEFAULT 50,
        wifi_enabled INTEGER NOT NULL DEFAULT 1,
        wifi_connected INTEGER NOT NULL DEFAULT 1,
        wifi_ssid TEXT,
        wifi_signal INTEGER NOT NULL DEFAULT 88,
        updated_at INTEGER NOT NULL
      );
    `);

    const existing = this.sqlite
      .prepare('SELECT * FROM device_controls_state WHERE id = 1')
      .get() as PersistedControlsRow | undefined;

    const maxCap = clampInt(this.getMaxVolumePercent(), 0, 100);

    if (existing) {
      this.volumePercent = clampInt(existing.volume_percent, 0, maxCap);
      this.muted = Boolean(existing.muted);
      this.brightnessPercent = clampInt(
        existing.brightness_percent,
        MIN_BRIGHTNESS_PERCENT,
        MAX_BRIGHTNESS_PERCENT
      );
      this.keyboardBacklightPercent = clampInt(existing.keyboard_backlight_percent, 0, 100);
      this.wifiEnabled = Boolean(existing.wifi_enabled);
      this.wifiConnected = Boolean(existing.wifi_connected);
      this.wifiSsid = existing.wifi_ssid ?? null;
      this.wifiSignal = clampInt(existing.wifi_signal, 0, 100);
      if (this.wifiSsid) {
        this.lastMockSsid = this.wifiSsid;
        this.syncMockActiveSsid(this.wifiConnected ? this.wifiSsid : null);
      } else if (!this.wifiEnabled || !this.wifiConnected) {
        this.syncMockActiveSsid(null);
      }
    } else {
      this.volumePercent = clampInt(60, 0, maxCap);
      this.muted = false;
      this.brightnessPercent = 80;
      this.keyboardBacklightPercent = 50;
      if (this.mode === 'linux') {
        this.wifiEnabled = true;
        this.wifiConnected = false;
        this.wifiSsid = null;
        this.wifiSignal = 0;
      } else {
        this.wifiEnabled = true;
        this.wifiConnected = true;
        this.wifiSsid = 'Home-WiFi-5G';
        this.wifiSignal = 88;
      }
      this.persistState();
    }
  }

  private persistState(): void {
    this.sqlite
      .prepare(
        `
        INSERT INTO device_controls_state (
          id, volume_percent, muted, brightness_percent, keyboard_backlight_percent,
          wifi_enabled, wifi_connected, wifi_ssid, wifi_signal, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          volume_percent = excluded.volume_percent,
          muted = excluded.muted,
          brightness_percent = excluded.brightness_percent,
          keyboard_backlight_percent = excluded.keyboard_backlight_percent,
          wifi_enabled = excluded.wifi_enabled,
          wifi_connected = excluded.wifi_connected,
          wifi_ssid = excluded.wifi_ssid,
          wifi_signal = excluded.wifi_signal,
          updated_at = excluded.updated_at
        `
      )
      .run(
        this.volumePercent,
        this.muted ? 1 : 0,
        this.brightnessPercent,
        this.keyboardBacklightPercent,
        this.wifiEnabled ? 1 : 0,
        this.wifiConnected ? 1 : 0,
        this.wifiSsid,
        this.wifiSignal,
        Math.floor(Date.now() / 1000)
      );
  }

  private syncMockActiveSsid(activeSsid: string | null): void {
    let found = false;
    for (const net of this.mockNetworks) {
      if (activeSsid && net.ssid === activeSsid) {
        net.active = true;
        found = true;
      } else {
        net.active = false;
      }
    }
    if (activeSsid && !found) {
      this.mockNetworks.unshift({
        ssid: activeSsid,
        signal: this.wifiSignal || 78,
        security: 'WPA2',
        active: true,
      });
    }
  }

  async init(): Promise<void> {
    if (this.mode !== 'linux') return;
    // Do not block :4000 cold-boot bind on wpctl/nmcli/runuser probes; persisted SQLite state
    // is already loaded synchronously in constructor, so refresh live hardware in the background.
    void this.refreshFromSystem(true)
      .then(async () => {
        const maxCap = clampInt(this.getMaxVolumePercent(), 0, 100);
        if (this.volumePercent > maxCap) {
          await this.setVolume(maxCap, maxCap);
        }
      })
      .catch(() => {});
  }

  private resolveKidRuntimeDir(): string {
    if (this.cachedKidRuntimeDir) return this.cachedKidRuntimeDir;
    try {
      const passwd = readFileSync('/etc/passwd', 'utf8');
      for (const line of passwd.split(/\r?\n/)) {
        const parts = line.split(':');
        if (parts[0] === 'kid' && parts[2] && /^\d+$/.test(parts[2])) {
          this.cachedKidRuntimeDir = `/run/user/${parts[2]}`;
          return this.cachedKidRuntimeDir;
        }
      }
    } catch {
      // Fallback to default UID 1000
    }
    this.cachedKidRuntimeDir = '/run/user/1000';
    return this.cachedKidRuntimeDir;
  }

  private async runAudioExec(cmd: string, args: string[]): Promise<string> {
    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    const kidRuntimeDir = this.resolveKidRuntimeDir();
    if (isRoot && cmd !== 'amixer' && existsSync(kidRuntimeDir) && this.hasRunuser) {
      try {
        const { stdout } = await execFileAsync(
          'runuser',
          [
            '-u',
            'kid',
            '--',
            'env',
            `XDG_RUNTIME_DIR=${kidRuntimeDir}`,
            `PIPEWIRE_RUNTIME_DIR=${kidRuntimeDir}`,
            `DBUS_SESSION_BUS_ADDRESS=unix:path=${kidRuntimeDir}/bus`,
            cmd,
            ...args,
          ],
          { timeout: 5000 }
        );
        return stdout;
      } catch {
        // Fallback to direct invocation below
      }
    }
    const { stdout } = await execFileAsync(cmd, args, { timeout: 5000 });
    return stdout;
  }

  /**
   * Refresh live hardware controls state. Direct sysfs reads (display backlight,
   * keyboard backlight, battery/AC) run with zero subprocesses; slow CLI queries
   * (`wpctl`/`pactl`, `nmcli`, fallback `brightnessctl`) are cached behind a 20s TTL
   * unless `forceRefresh` is true.
   */
  async refreshFromSystem(forceRefresh = false): Promise<DeviceControlsState> {
    if (this.mode !== 'linux') {
      return this.getState();
    }

    // 1. Direct sysfs reads (zero subprocess spawns)
    const sysfsDisplay = readSysfsBrightnessPercent(
      this.displayBacklightDev,
      MIN_BRIGHTNESS_PERCENT,
      MAX_BRIGHTNESS_PERCENT
    );
    if (sysfsDisplay !== null) {
      this.brightnessPercent = sysfsDisplay;
    }

    const sysfsKbd = readSysfsBrightnessPercent(this.keyboardBacklightDev, 0, 100);
    if (sysfsKbd !== null) {
      this.keyboardBacklightPercent = sysfsKbd;
    }

    this.refreshPowerState(forceRefresh);

    // 2. Slow CLI reads (wpctl/pactl volume, nmcli Wi-Fi, fallback brightnessctl) behind 20s TTL
    const now = Date.now();
    const cacheValid =
      !forceRefresh &&
      this.lastSlowCliRefreshAtMs > 0 &&
      now - this.lastSlowCliRefreshAtMs < SLOW_CLI_TTL_MS;

    if (!cacheValid) {
      await this.refreshLinuxSlowCliState(sysfsDisplay === null, sysfsKbd === null);
    }

    return this.getState();
  }

  private async refreshLinuxAudioState(): Promise<void> {
    if (this.audioBackend === 'wpctl') {
      try {
        const out = await this.runAudioExec('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@']);
        // Format: "Volume: 0.65" or "Volume: 0.65 [MUTED]"
        const match = /Volume:\s*([0-9.]+)/i.exec(out);
        if (match) {
          const pct = Math.round(Number(match[1]) * 100);
          const maxCap = clampInt(this.getMaxVolumePercent(), 0, 100);
          this.volumePercent = clampInt(pct, 0, maxCap);
        }
        this.muted = /\[MUTED\]/i.test(out);
      } catch {
        // Keep persisted fallback
      }
      return;
    }

    if (this.audioBackend === 'pactl') {
      try {
        const [volOut, muteOut] = await Promise.all([
          this.runAudioExec('pactl', ['get-sink-volume', '@DEFAULT_SINK@']),
          this.runAudioExec('pactl', ['get-sink-mute', '@DEFAULT_SINK@']),
        ]);
        const pctMatch = /(\d+)%/.exec(volOut);
        if (pctMatch) {
          const maxCap = clampInt(this.getMaxVolumePercent(), 0, 100);
          this.volumePercent = clampInt(Number(pctMatch[1]), 0, maxCap);
        }
        this.muted = /Mute:\s*yes/i.test(muteOut);
      } catch {
        // Keep persisted fallback
      }
    }
  }

  private async refreshLinuxSlowCliState(
    needDisplayCli: boolean,
    needKbdCli: boolean
  ): Promise<void> {
    if (this.slowCliRefreshInFlight) {
      return this.slowCliRefreshInFlight;
    }

    const run = (async () => {
      const tasks: Promise<void>[] = [
        this.refreshLinuxAudioState(),
        this.refreshLinuxWifiStatus(),
      ];

      if (needDisplayCli && this.hasBrightnessctl) {
        tasks.push(
          (async () => {
            try {
              const displayArgs = this.displayBacklightDev
                ? ['-d', this.displayBacklightDev.name]
                : ['-c', 'backlight'];
              const [{ stdout: cur }, { stdout: max }] = await Promise.all([
                execFileAsync('brightnessctl', [...displayArgs, 'get'], { timeout: 3000 }),
                execFileAsync('brightnessctl', [...displayArgs, 'max'], { timeout: 3000 }),
              ]);
              const maxVal = Number(max.trim());
              const curVal = Number(cur.trim());
              if (maxVal > 0 && Number.isFinite(curVal)) {
                this.brightnessPercent = clampInt(
                  (curVal / maxVal) * 100,
                  MIN_BRIGHTNESS_PERCENT,
                  MAX_BRIGHTNESS_PERCENT
                );
              }
            } catch {
              // Keep persisted fallback
            }
          })()
        );
      }

      if (needKbdCli && this.hasBrightnessctl) {
        tasks.push(
          (async () => {
            try {
              const kbdArgs = this.keyboardBacklightDev
                ? ['-d', this.keyboardBacklightDev.name]
                : ['-c', 'leds', '-d', '*kbd_backlight*'];
              const [{ stdout: cur }, { stdout: max }] = await Promise.all([
                execFileAsync('brightnessctl', [...kbdArgs, 'get'], { timeout: 3000 }),
                execFileAsync('brightnessctl', [...kbdArgs, 'max'], { timeout: 3000 }),
              ]);
              const maxVal = Number(max.trim());
              const curVal = Number(cur.trim());
              if (maxVal > 0 && Number.isFinite(curVal)) {
                this.keyboardBacklightPercent = clampInt((curVal / maxVal) * 100, 0, 100);
              }
            } catch {
              // Keep persisted fallback
            }
          })()
        );
      }

      await Promise.all(tasks);
      this.lastSlowCliRefreshAtMs = Date.now();
      this.persistState();
    })();

    this.slowCliRefreshInFlight = run.finally(() => {
      if (this.slowCliRefreshInFlight === run) {
        this.slowCliRefreshInFlight = null;
      }
    });
    return this.slowCliRefreshInFlight;
  }

  private resolvePowerSupplyEntries(
    root: string,
    now: number
  ): Array<{ name: string; dir: string; type: string }> {
    if (
      this.cachedPowerSupplyEntries &&
      now - this.cachedPowerSupplyEntries.cachedAtMs < POWER_SUPPLY_ENTRIES_TTL_MS
    ) {
      return this.cachedPowerSupplyEntries.entries;
    }
    const entries = readdirSync(root).map((name) => {
      const dir = path.join(root, name);
      const type = (readSysfsText(path.join(dir, 'type')) ?? '').toLowerCase();
      return { name, dir, type };
    });
    this.cachedPowerSupplyEntries = { entries, cachedAtMs: now };
    return entries;
  }

  refreshPowerState(force = false): { changed: boolean; acChanged: boolean } {
    if (this.mode !== 'linux' || !this.hasPowerSupplySysfs) {
      return { changed: false, acChanged: false };
    }

    const now = Date.now();
    const root = '/sys/class/power_supply';

    const prevPresent = this.batteryPresent;
    const prevPercent = this.batteryPercent;
    const prevStatus = this.batteryStatus;
    const prevAc = this.acConnected;
    const prevMinutes = this.batteryTimeRemainingMinutes;

    let foundMains = false;
    let mainsOnline = false;
    let foundBattery = false;
    let batteryPercent: number | null = null;
    let batteryStatus: BatteryStatus = 'unknown';
    let timeRemainingMinutes: number | null = null;

    try {
      const entries = this.resolvePowerSupplyEntries(root, now);
      // Read Mains (ADP1/online) first: 0 ACPI EC interrupts on Apple hardware, giving instant
      // plug/unplug detection while avoiding unnecessary 160+ IRQ BAT0 EC refreshes.
      for (const { dir, type } of entries) {
        if (type === 'mains') {
          foundMains = true;
          const online = readSysfsNumber(path.join(dir, 'online'));
          if (online === 1) mainsOnline = true;
        }
      }

      const acChangedFromMains = foundMains && mainsOnline !== prevAc;
      const batteryTtlMs = computeBatteryPollTtlMs({
        acConnected: prevAc,
        batteryPresent: prevPresent,
        batteryStatus: prevStatus,
        batteryPercent: prevPercent,
      });

      if (
        !force &&
        !acChangedFromMains &&
        this.lastPowerRefreshAtMs > 0 &&
        now - this.lastPowerRefreshAtMs < batteryTtlMs
      ) {
        return { changed: false, acChanged: false };
      }

      for (const { dir, type } of entries) {
        if (type === 'battery' && !foundBattery) {
          const present = readSysfsNumber(path.join(dir, 'present'));
          if (present === 0) continue;

          foundBattery = true;
          batteryStatus = normalizeBatteryStatus(readSysfsText(path.join(dir, 'status')));

          const rawCap = readSysfsNumber(path.join(dir, 'capacity'));
          const needEnergyOrCharge =
            rawCap === null || batteryStatus === 'discharging' || batteryStatus === 'charging';

          const energyNow = needEnergyOrCharge ? readSysfsNumber(path.join(dir, 'energy_now')) : null;
          const energyFull = needEnergyOrCharge ? readSysfsNumber(path.join(dir, 'energy_full')) : null;
          const powerNow = needEnergyOrCharge ? readSysfsNumber(path.join(dir, 'power_now')) : null;
          const useChargeFallback =
            needEnergyOrCharge && (energyNow === null || energyFull === null || energyFull <= 0);
          const chargeNow = useChargeFallback ? readSysfsNumber(path.join(dir, 'charge_now')) : null;
          const chargeFull = useChargeFallback ? readSysfsNumber(path.join(dir, 'charge_full')) : null;
          const currentNow = useChargeFallback ? readSysfsNumber(path.join(dir, 'current_now')) : null;

          if (rawCap !== null) {
            batteryPercent = clampInt(rawCap, 0, 100);
          } else if (energyNow !== null && energyFull !== null && energyFull > 0) {
            batteryPercent = clampInt((energyNow / energyFull) * 100, 0, 100);
          } else if (chargeNow !== null && chargeFull !== null && chargeFull > 0) {
            batteryPercent = clampInt((chargeNow / chargeFull) * 100, 0, 100);
          }

          // Estimate time remaining (Linux BAT0 typically exposes charge_now/charge_full/current_now)
          let nowUnit: number | null = null;
          let fullUnit: number | null = null;
          let rateUnit: number | null = null;
          if (energyNow !== null && energyFull !== null && powerNow !== null && Math.abs(powerNow) > 0) {
            nowUnit = energyNow;
            fullUnit = energyFull;
            rateUnit = Math.abs(powerNow);
          } else if (
            chargeNow !== null &&
            chargeFull !== null &&
            currentNow !== null &&
            Math.abs(currentNow) > 0
          ) {
            nowUnit = chargeNow;
            fullUnit = chargeFull;
            rateUnit = Math.abs(currentNow);
          }

          if (nowUnit !== null && fullUnit !== null && rateUnit !== null && rateUnit > 0) {
            if (batteryStatus === 'discharging') {
              timeRemainingMinutes = clampInt((nowUnit / rateUnit) * 60, 0, 1440);
            } else if (batteryStatus === 'charging' && fullUnit > nowUnit) {
              timeRemainingMinutes = clampInt(((fullUnit - nowUnit) / rateUnit) * 60, 0, 1440);
            }
          }
        }
      }
    } catch {
      this.cachedPowerSupplyEntries = null;
      return { changed: false, acChanged: false };
    }

    this.lastPowerRefreshAtMs = now;

    const acConnected = foundMains
      ? mainsOnline
      : batteryStatus === 'charging' || batteryStatus === 'full' || batteryStatus === 'not_charging';

    if (batteryStatus === 'unknown' && foundBattery) {
      batteryStatus = acConnected
        ? batteryPercent !== null && batteryPercent >= 99
          ? 'full'
          : 'charging'
        : 'discharging';
    }

    this.batteryPresent = foundBattery;
    this.batteryPercent = foundBattery ? batteryPercent : null;
    this.batteryStatus = foundBattery ? batteryStatus : 'unknown';
    this.acConnected = acConnected;
    this.batteryTimeRemainingMinutes = foundBattery ? timeRemainingMinutes : null;

    const acChanged = prevAc !== this.acConnected;
    const changed =
      acChanged ||
      prevPresent !== this.batteryPresent ||
      prevPercent !== this.batteryPercent ||
      prevStatus !== this.batteryStatus ||
      prevMinutes !== this.batteryTimeRemainingMinutes;

    return { changed, acChanged };
  }

  private async refreshLinuxWifiStatus(): Promise<void> {
    if (!this.hasNmcli) return;
    try {
      const { stdout: radioOut } = await execFileAsync('nmcli', ['radio', 'wifi'], {
        timeout: 5000,
      });
      this.wifiEnabled = radioOut.trim().toLowerCase() === 'enabled';
    } catch {
      // Ignore if NetworkManager not running
    }

    if (!this.wifiEnabled) {
      this.wifiConnected = false;
      this.wifiSsid = null;
      this.wifiSignal = 0;
      return;
    }

    try {
      const { stdout } = await execFileAsync(
        'nmcli',
        ['-t', '-f', 'ACTIVE,SSID,SIGNAL', 'dev', 'wifi'],
        { timeout: 6000 }
      );
      let connected = false;
      for (const rawLine of stdout.split(/\r?\n/)) {
        if (!rawLine.trim()) continue;
        const [active, ssid, signalStr] = splitNmcliTerseLine(rawLine);
        if (active?.toLowerCase() === 'yes' && ssid) {
          this.wifiConnected = true;
          this.wifiSsid = ssid;
          this.wifiSignal = clampInt(Number(signalStr ?? 0), 0, 100);
          connected = true;
          break;
        }
      }
      if (!connected) {
        this.wifiConnected = false;
        this.wifiSsid = null;
        this.wifiSignal = 0;
      }
    } catch {
      // Keep last known state
    }
  }

  getLanIp(): string {
    const now = Date.now();
    if (this.cachedLanIp && now - this.cachedLanIp.cachedAtMs < LAN_IP_TTL_MS) {
      return this.cachedLanIp.ip;
    }
    const ifaces = os.networkInterfaces();
    let tailscaleFallback: string | null = null;
    let linkLocalFallback: string | null = null;
    let resolvedIp: string | null = null;
    for (const [name, entries] of Object.entries(ifaces)) {
      if (!entries) continue;
      const isTailscaleIface = name.toLowerCase().startsWith('tailscale');
      for (const info of entries) {
        const isV4 = info.family === 'IPv4' || (info.family as unknown) === 4;
        if (!isV4 || info.internal || !info.address) continue;
        const isCgnat = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(info.address);
        if (info.address.startsWith('169.254.')) {
          if (!linkLocalFallback) linkLocalFallback = info.address;
          continue;
        }
        if (isTailscaleIface || isCgnat) {
          if (!tailscaleFallback) tailscaleFallback = info.address;
          continue;
        }
        resolvedIp = info.address;
        break;
      }
      if (resolvedIp) break;
    }
    const finalIp = resolvedIp ?? tailscaleFallback ?? linkLocalFallback ?? '127.0.0.1';
    this.cachedLanIp = { ip: finalIp, cachedAtMs: now };
    return finalIp;
  }

  getState(maxVolumeOverride?: number): DeviceControlsState {
    const maxVolumePercent = clampInt(
      maxVolumeOverride ?? this.getMaxVolumePercent(),
      0,
      100
    );
    const effectiveVolume = clampInt(this.volumePercent, 0, maxVolumePercent);
    const lanIp = this.getLanIp();
    return DeviceControlsStateSchema.parse({
      volumePercent: effectiveVolume,
      muted: this.muted,
      maxVolumePercent,
      brightnessPercent: clampInt(
        this.brightnessPercent,
        MIN_BRIGHTNESS_PERCENT,
        MAX_BRIGHTNESS_PERCENT
      ),
      keyboardBacklightPercent: clampInt(this.keyboardBacklightPercent, 0, 100),
      wifiEnabled: this.wifiEnabled,
      wifiConnected: this.wifiEnabled && this.wifiConnected,
      wifiSsid: this.wifiEnabled && this.wifiConnected ? this.wifiSsid : null,
      wifiSignal: this.wifiEnabled && this.wifiConnected ? clampInt(this.wifiSignal, 0, 100) : 0,
      batteryPresent: this.batteryPresent,
      batteryPercent: this.batteryPresent ? this.batteryPercent : null,
      batteryStatus: this.batteryPresent ? this.batteryStatus : 'unknown',
      acConnected: this.acConnected,
      batteryTimeRemainingMinutes: this.batteryPresent ? this.batteryTimeRemainingMinutes : null,
      lanIp,
      adminUrl: adminUrlFor(lanIp, this.adminPort),
      mode: this.mode,
      pinProtected: true,
    });
  }

  // =========================================================================
  // Audio Volume & Mute (Strictly Clamped to Parent maxVolumePercent Ceiling)
  // =========================================================================
  async setVolume(percent: number, maxVolumePercent?: number): Promise<DeviceControlsState> {
    const maxCap = clampInt(maxVolumePercent ?? this.getMaxVolumePercent(), 0, 100);
    const target = clampInt(percent, 0, maxCap);
    this.volumePercent = target;

    if (this.mode === 'linux') {
      await this.applyLinuxVolume(target);
    }

    this.persistState();
    return this.getState(maxCap);
  }

  async adjustVolume(delta: number, maxVolumePercent?: number): Promise<DeviceControlsState> {
    const maxCap = clampInt(maxVolumePercent ?? this.getMaxVolumePercent(), 0, 100);
    const step = Math.round(delta);
    // Pressing Volume Up while muted automatically unmutes (matching macOS behavior)
    if (step > 0 && this.muted) {
      this.muted = false;
      if (this.mode === 'linux') {
        await this.applyLinuxMute(false);
      }
    }
    const next = this.volumePercent + step;
    return this.setVolume(next, maxCap);
  }

  async setMuted(muted: boolean, maxVolumePercent?: number): Promise<DeviceControlsState> {
    const maxCap = clampInt(maxVolumePercent ?? this.getMaxVolumePercent(), 0, 100);
    this.muted = Boolean(muted);
    if (this.volumePercent > maxCap) {
      this.volumePercent = maxCap;
    }

    if (this.mode === 'linux') {
      await this.applyLinuxMute(this.muted);
    }

    this.persistState();
    return this.getState(maxCap);
  }

  async toggleMute(maxVolumePercent?: number): Promise<DeviceControlsState> {
    return this.setMuted(!this.muted, maxVolumePercent);
  }

  async enforceMaxVolume(maxVolumePercent: number): Promise<DeviceControlsState> {
    const maxCap = clampInt(maxVolumePercent, 0, 100);
    if (this.volumePercent > maxCap) {
      return this.setVolume(maxCap, maxCap);
    }
    return this.getState(maxCap);
  }

  private async applyLinuxVolume(targetPercent: number): Promise<void> {
    const attempts: Array<{ cmd: string; args: string[] }> = [];
    if (this.audioBackend === 'wpctl') {
      attempts.push({
        cmd: 'wpctl',
        args: ['set-volume', '-l', '1.0', '@DEFAULT_AUDIO_SINK@', `${targetPercent}%`],
      });
    }
    if (this.audioBackend === 'pactl' || this.hasPactl) {
      attempts.push({ cmd: 'pactl', args: ['set-sink-volume', '@DEFAULT_SINK@', `${targetPercent}%`] });
    }
    if (this.audioBackend === 'amixer' || this.hasAmixer) {
      attempts.push({ cmd: 'amixer', args: ['-q', 'sset', 'Master', `${targetPercent}%`] });
    }

    for (const attempt of attempts) {
      try {
        await this.runAudioExec(attempt.cmd, attempt.args);
        return;
      } catch (err) {
        console.warn(
          `[xploreos-controls] ${attempt.cmd} volume failed:`,
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  private async applyLinuxMute(muted: boolean): Promise<void> {
    const attempts: Array<{ cmd: string; args: string[] }> = [];
    if (this.audioBackend === 'wpctl') {
      attempts.push({
        cmd: 'wpctl',
        args: ['set-mute', '@DEFAULT_AUDIO_SINK@', muted ? '1' : '0'],
      });
    }
    if (this.audioBackend === 'pactl' || this.hasPactl) {
      attempts.push({
        cmd: 'pactl',
        args: ['set-sink-mute', '@DEFAULT_SINK@', muted ? '1' : '0'],
      });
    }
    if (this.audioBackend === 'amixer' || this.hasAmixer) {
      attempts.push({
        cmd: 'amixer',
        args: ['-q', 'sset', 'Master', muted ? 'mute' : 'unmute'],
      });
    }

    for (const attempt of attempts) {
      try {
        await this.runAudioExec(attempt.cmd, attempt.args);
        return;
      } catch (err) {
        console.warn(
          `[xploreos-controls] ${attempt.cmd} mute failed:`,
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  // =========================================================================
  // Display Brightness [15, 100] & Keyboard Backlight [0, 100]
  // =========================================================================
  async setBrightness(percent: number): Promise<DeviceControlsState> {
    const target = clampInt(percent, MIN_BRIGHTNESS_PERCENT, MAX_BRIGHTNESS_PERCENT);
    this.brightnessPercent = target;

    if (this.mode === 'linux') {
      // Prefer direct sysfs write (zero subprocesses when running as root) before falling back to brightnessctl
      let applied = writeSysfsBrightnessPercent(this.displayBacklightDev, target);
      if (!applied && this.hasBrightnessctl) {
        try {
          const displayArgs = this.displayBacklightDev
            ? ['-d', this.displayBacklightDev.name]
            : ['-c', 'backlight'];
          await execFileAsync('brightnessctl', [...displayArgs, 'set', `${target}%`], {
            timeout: 4000,
          });
          applied = true;
        } catch (err) {
          console.warn(
            '[xploreos-controls] brightnessctl display set failed:',
            err instanceof Error ? err.message : err
          );
        }
      }
      if (!applied && this.displayBacklightDev) {
        console.warn('[xploreos-controls] display brightness write failed');
      }
    }

    this.persistState();
    return this.getState();
  }

  async adjustBrightness(delta: number): Promise<DeviceControlsState> {
    return this.setBrightness(this.brightnessPercent + Math.round(delta));
  }

  async setKeyboardBacklight(percent: number): Promise<DeviceControlsState> {
    const target = clampInt(percent, 0, 100);
    this.keyboardBacklightPercent = target;

    if (this.mode === 'linux') {
      // Prefer direct sysfs write (zero subprocesses when running as root) before falling back to brightnessctl
      let applied = writeSysfsBrightnessPercent(this.keyboardBacklightDev, target);
      if (!applied && this.hasBrightnessctl) {
        try {
          const kbdArgs = this.keyboardBacklightDev
            ? ['-d', this.keyboardBacklightDev.name]
            : ['-c', 'leds', '-d', '*kbd_backlight*'];
          await execFileAsync('brightnessctl', [...kbdArgs, 'set', `${target}%`], {
            timeout: 4000,
          });
          applied = true;
        } catch (err) {
          console.warn(
            '[xploreos-controls] brightnessctl keyboard backlight set failed:',
            err instanceof Error ? err.message : err
          );
        }
      }
      if (!applied && this.keyboardBacklightDev) {
        console.warn('[xploreos-controls] keyboard backlight write failed');
      }
    }

    this.persistState();
    return this.getState();
  }

  async adjustKeyboardBacklight(delta: number): Promise<DeviceControlsState> {
    return this.setKeyboardBacklight(this.keyboardBacklightPercent + Math.round(delta));
  }

  // =========================================================================
  // Wi-Fi Management (nmcli via execFile args array — zero shell injection)
  // =========================================================================
  async scanWifi(): Promise<WifiNetwork[]> {
    if (this.mode === 'linux' && this.hasNmcli) {
      if (!this.wifiEnabled) {
        return [];
      }
      try {
        const { stdout } = await execFileAsync(
          'nmcli',
          ['-t', '-f', 'SSID,SIGNAL,SECURITY,ACTIVE', 'dev', 'wifi', 'list', '--rescan', 'yes'],
          { timeout: 15_000 }
        );
        const bySsid = new Map<string, WifiNetwork>();
        for (const rawLine of stdout.split(/\r?\n/)) {
          if (!rawLine.trim()) continue;
          const [rawSsid, rawSignal, rawSecurity, rawActive] = splitNmcliTerseLine(rawLine);
          const ssid = (rawSsid ?? '').trim();
          if (!ssid) continue;
          const signal = clampInt(Number(rawSignal ?? 0), 0, 100);
          const security = (rawSecurity ?? '').trim() || 'Open';
          const active = (rawActive ?? '').trim().toLowerCase() === 'yes';

          const prev = bySsid.get(ssid);
          if (!prev) {
            bySsid.set(ssid, { ssid, signal, security, active });
          } else {
            bySsid.set(ssid, {
              ssid,
              signal: Math.max(prev.signal, signal),
              security: prev.signal >= signal ? prev.security : security,
              active: prev.active || active,
            });
          }
        }

        const networks = Array.from(bySsid.values()).sort((a, b) => {
          if (a.active !== b.active) return a.active ? -1 : 1;
          return b.signal - a.signal;
        });

        const activeNet = networks.find((n) => n.active);
        if (activeNet) {
          this.wifiConnected = true;
          this.wifiSsid = activeNet.ssid;
          this.wifiSignal = activeNet.signal;
          this.lastSlowCliRefreshAtMs = Date.now();
          this.persistState();
        }
        return networks;
      } catch (err) {
        console.warn(
          '[xploreos-controls] nmcli wifi scan failed:',
          err instanceof Error ? err.message : err
        );
        return [];
      }
    }

    // Mock mode
    if (!this.wifiEnabled) {
      return [];
    }
    return this.mockNetworks.map((n) => ({ ...n }));
  }

  async connectWifi(
    ssid: string,
    password?: string
  ): Promise<{ ok: boolean; error?: string; controls: DeviceControlsState }> {
    const cleanSsid = String(ssid ?? '').trim();
    if (!cleanSsid || cleanSsid.length > 64 || /[\0\r\n]/.test(cleanSsid)) {
      return { ok: false, error: 'Invalid Wi-Fi network name (SSID)', controls: this.getState() };
    }
    this.cachedLanIp = null;

    if (this.mode === 'linux' && this.hasNmcli) {
      try {
        if (!this.wifiEnabled) {
          await execFileAsync('nmcli', ['radio', 'wifi', 'on'], { timeout: 10_000 });
          this.wifiEnabled = true;
        }
        const args = ['dev', 'wifi', 'connect', cleanSsid];
        if (typeof password === 'string' && password.length > 0) {
          args.push('password', password);
        }
        await execFileAsync('nmcli', args, { timeout: 25_000 });
        await this.refreshLinuxWifiStatus();
        if (!this.wifiSsid) {
          this.wifiConnected = true;
          this.wifiSsid = cleanSsid;
          this.wifiSignal = this.wifiSignal || 75;
        }
        this.lastSlowCliRefreshAtMs = Date.now();
        this.persistState();
        return { ok: true, controls: this.getState() };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to connect to Wi-Fi network';
        return { ok: false, error: message, controls: this.getState() };
      }
    }

    // Mock mode
    this.wifiEnabled = true;
    this.wifiConnected = true;
    this.wifiSsid = cleanSsid;
    this.lastMockSsid = cleanSsid;
    const existing = this.mockNetworks.find((n) => n.ssid === cleanSsid);
    if (existing) {
      this.wifiSignal = existing.signal;
    } else {
      this.wifiSignal = 78;
      this.mockNetworks.unshift({
        ssid: cleanSsid,
        signal: 78,
        security: password ? 'WPA2' : 'Open',
        active: true,
      });
    }
    this.syncMockActiveSsid(cleanSsid);
    this.persistState();
    return { ok: true, controls: this.getState() };
  }

  async toggleWifi(enabled: boolean): Promise<DeviceControlsState> {
    const target = Boolean(enabled);
    this.wifiEnabled = target;
    this.cachedLanIp = null;

    if (this.mode === 'linux' && this.hasNmcli) {
      try {
        await execFileAsync('nmcli', ['radio', 'wifi', target ? 'on' : 'off'], {
          timeout: 10_000,
        });
      } catch (err) {
        console.warn(
          '[xploreos-controls] nmcli radio wifi toggle failed:',
          err instanceof Error ? err.message : err
        );
      }
      if (!target) {
        this.wifiConnected = false;
        this.wifiSsid = null;
        this.wifiSignal = 0;
      } else {
        await this.refreshLinuxWifiStatus();
      }
      this.lastSlowCliRefreshAtMs = Date.now();
      this.persistState();
      return this.getState();
    }

    // Mock mode
    if (!target) {
      this.wifiConnected = false;
      this.wifiSsid = null;
      this.wifiSignal = 0;
      this.syncMockActiveSsid(null);
    } else {
      const reconnectSsid = this.lastMockSsid || 'Home-WiFi-5G';
      const net = this.mockNetworks.find((n) => n.ssid === reconnectSsid) ?? this.mockNetworks[0];
      this.wifiConnected = true;
      this.wifiSsid = net?.ssid ?? 'Home-WiFi-5G';
      this.wifiSignal = net?.signal ?? 88;
      this.syncMockActiveSsid(this.wifiSsid);
    }
    this.persistState();
    return this.getState();
  }

  // =========================================================================
  // Dual-Layer keyd Mac Keyboard Mode (Mac shortcuts vs standard PC mode)
  // =========================================================================
  async applyMacKeyboardMode(enabled: boolean, forceReload = false): Promise<boolean> {
    if (process.platform !== 'linux' || !this.hasKeyd) {
      return false;
    }
    const src = enabled ? '/etc/keyd/mac-mode.conf' : '/etc/keyd/pc-mode.conf';
    const dst = '/etc/keyd/default.conf';
    if (!existsSync(src)) {
      return false;
    }
    try {
      const nextContent = readFileSync(src, 'utf8');
      if (!forceReload && existsSync(dst)) {
        const curContent = readFileSync(dst, 'utf8');
        if (curContent === nextContent) {
          return true;
        }
      }
      writeFileSync(dst, nextContent, 'utf8');
      await execFileAsync('keyd', ['reload'], { timeout: 5_000 });
      return true;
    } catch {
      return false;
    }
  }

  // =========================================================================
  // Parent PIN (Persisted in system_policies.parent_pin, constant-time verify)
  // =========================================================================
  private getStoredPin(): string {
    const row = this.sqlite
      .prepare('SELECT parent_pin FROM system_policies WHERE id = 1')
      .get() as { parent_pin?: string } | undefined;
    const raw = row?.parent_pin?.trim();
    return raw && /^\d{4,8}$/.test(raw) ? raw : DEFAULT_PARENT_PIN;
  }

  mustChangePin(): boolean {
    const row = this.sqlite
      .prepare('SELECT parent_pin, pin_must_change FROM system_policies WHERE id = 1')
      .get() as { parent_pin?: string; pin_must_change?: number } | undefined;
    if (!row) return true;
    if (row.pin_must_change === 0 && row.parent_pin && row.parent_pin !== DEFAULT_PARENT_PIN) return false;
    return !row.parent_pin || row.parent_pin === DEFAULT_PARENT_PIN || row.pin_must_change !== 0;
  }

  verifyPin(pin: unknown): boolean {
    if (this.mustChangePin()) return false;
    if (typeof pin !== 'string') return false;
    const candidate = pin.trim();
    if (!candidate || candidate === DEFAULT_PARENT_PIN) return false;
    const stored = this.getStoredPin();
    if (stored === DEFAULT_PARENT_PIN) return false;
    const a = sha256Buffer(candidate);
    const b = sha256Buffer(stored);
    return crypto.timingSafeEqual(a, b);
  }

  setPin(newPin: unknown): { ok: boolean; error?: string } {
    const validated = validateNewParentPin(newPin);
    if (!validated.ok) return validated;
    const clean = validated.pin;

    const nowSec = Math.floor(Date.now() / 1000);
    const updated = this.sqlite
      .prepare('UPDATE system_policies SET parent_pin = ?, pin_must_change = 0, updated_at = ? WHERE id = 1')
      .run(clean, nowSec);

    if (updated.changes === 0) {
      this.sqlite
        .prepare(
          `INSERT INTO system_policies (id, bedtime_start, bedtime_end, max_volume_percent, daily_screen_limit_minutes, parent_pin, pin_must_change, updated_at)
           VALUES (1, '20:00', '07:00', 75, 90, ?, 0, ?)`
        )
        .run(clean, nowSec);
    }

    return { ok: true };
  }
}
