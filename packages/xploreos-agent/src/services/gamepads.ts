import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { GamepadDevice, GamepadsState } from '@xploreos/shared';

const execFileAsync = promisify(execFile);
const MAC_RE = /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;

const GAMEPAD_NAME_RE =
  /\b(8bitdo|pro\s*2|sn30|sf30|m30|n30|fc30|zero\s*2|ultimate|lite\s*2|micro|pro\s*controller|joy-?con|xbox|dualsense|dualshock|wireless\s*controller|gamepad|controller|joystick|logitech|f310|f710|hori|powera|gulikit|gamesir|flydigi|stadia|nimbus|stratus|retro-?bit)\b/i;

export function isValidBluetoothMac(mac: string): boolean {
  return MAC_RE.test(mac.trim());
}

export function classifyGamepadVendor(
  name: string,
  vendorHex?: string
): { vendor: string; modeHint?: string } {
  const cleanName = name.trim();
  const vid = (vendorHex ?? '').toLowerCase().replace(/^0x/, '');

  if (vid === '2dc8' || /8bitdo|sn30|sf30|m30|pro\s*2|zero\s*2|ultimate/i.test(cleanName)) {
    let modeHint = '8BitDo';
    if (/x-?input|xbox/i.test(cleanName)) modeHint = 'X-Input';
    else if (/switch|pro\s*controller/i.test(cleanName)) modeHint = 'Switch Mode';
    else if (/d-?input|android/i.test(cleanName)) modeHint = 'D-Input';
    else if (/apple|macos|dualshock/i.test(cleanName)) modeHint = 'macOS Mode';
    return { vendor: '8BitDo', modeHint };
  }
  if (vid === '057e' || /pro\s*controller|joy-?con|nintendo/i.test(cleanName)) {
    return { vendor: 'Nintendo / 8BitDo S-Mode', modeHint: 'Switch Mode' };
  }
  if (vid === '045e' || /xbox|x-?input/i.test(cleanName)) {
    return { vendor: 'Xbox / 8BitDo X-Mode', modeHint: 'X-Input' };
  }
  if (vid === '054c' || /dualshock|dualsense|wireless\s*controller|sony/i.test(cleanName)) {
    return { vendor: 'PlayStation / 8BitDo A-Mode', modeHint: 'macOS / PS Mode' };
  }
  if (vid === '046d' || /logitech/i.test(cleanName)) {
    return { vendor: 'Logitech', modeHint: 'USB Gamepad' };
  }
  return { vendor: 'Gamepad' };
}

export function isLikelyGamepadDevice(name: string, icon?: string | null, modalias?: string | null): boolean {
  if (icon && /input-gaming|joystick/i.test(icon)) return true;
  if (modalias && /v(2DC8|045E|057E|054C|046D|0F0D|20D6|28DE|3537)/i.test(modalias)) return true;
  return GAMEPAD_NAME_RE.test(name);
}

export interface ParsedBluetoothDeviceInfo {
  mac: string;
  name: string;
  paired: boolean;
  trusted: boolean;
  connected: boolean;
  icon: string | null;
  modalias: string | null;
  batteryPercent: number | null;
}

export function parseBluetoothctlDevices(stdout: string): Array<{ mac: string; name: string }> {
  const out: Array<{ mac: string; name: string }> = [];
  const seen = new Set<string>();
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = /^Device\s+([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})\s+(.+)$/.exec(line);
    if (!match) continue;
    const mac = match[1].toUpperCase();
    if (seen.has(mac)) continue;
    seen.add(mac);
    out.push({ mac, name: match[2].trim() });
  }
  return out;
}

export function parseBluetoothctlInfo(mac: string, stdout: string): ParsedBluetoothDeviceInfo {
  let name = mac;
  let paired = false;
  let trusted = false;
  let connected = false;
  let icon: string | null = null;
  let modalias: string | null = null;
  let batteryPercent: number | null = null;

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('Alias:')) {
      const val = line.slice('Alias:'.length).trim();
      if (val) name = val;
    } else if (line.startsWith('Name:') && name === mac) {
      const val = line.slice('Name:'.length).trim();
      if (val) name = val;
    } else if (line.startsWith('Paired:')) {
      paired = line.toLowerCase().includes('yes');
    } else if (line.startsWith('Trusted:')) {
      trusted = line.toLowerCase().includes('yes');
    } else if (line.startsWith('Connected:')) {
      connected = line.toLowerCase().includes('yes');
    } else if (line.startsWith('Icon:')) {
      icon = line.slice('Icon:'.length).trim();
    } else if (line.startsWith('Modalias:')) {
      modalias = line.slice('Modalias:'.length).trim();
    } else if (line.startsWith('Battery Percentage:')) {
      const pctMatch = /\((\d{1,3})\)/.exec(line) ?? /(\d{1,3})/.exec(line);
      if (pctMatch) {
        const val = Number(pctMatch[1]);
        if (Number.isFinite(val) && val >= 0 && val <= 100) batteryPercent = val;
      }
    }
  }

  return { mac: mac.toUpperCase(), name, paired, trusted, connected, icon, modalias, batteryPercent };
}

async function readTrim(filePath: string): Promise<string> {
  try {
    return (await fs.readFile(filePath, 'utf-8')).trim();
  } catch {
    return '';
  }
}

export class GamepadService {
  private readonly mode: 'linux' | 'mock';
  private readonly onStateChange?: (state: GamepadsState) => void;
  private cachedState: GamepadsState;
  private lastFullRefreshMs = 0;
  private scanChild: ChildProcess | null = null;
  private scanTimer: ReturnType<typeof setTimeout> | null = null;
  private mockState: GamepadsState;

  constructor(onStateChange?: (state: GamepadsState) => void) {
    this.mode = process.platform === 'linux' && existsSync('/sys/class/input') ? 'linux' : 'mock';
    this.onStateChange = onStateChange;
    this.mockState = {
      bluetoothAvailable: true,
      bluetoothPowered: true,
      scanning: false,
      connectedCount: 0,
      controllers: [],
      discovered: [],
      lastError: null,
      mode: 'mock',
    };
    this.cachedState = {
      bluetoothAvailable: false,
      bluetoothPowered: false,
      scanning: false,
      connectedCount: 0,
      controllers: [],
      discovered: [],
      lastError: null,
      mode: this.mode,
    };
  }

  getCachedState(): GamepadsState {
    return this.mode === 'mock' ? this.mockState : this.cachedState;
  }

  private emit(state: GamepadsState): void {
    this.cachedState = state;
    this.onStateChange?.(state);
  }

  private async readSysfsJoysticks(): Promise<GamepadDevice[]> {
    const out: GamepadDevice[] = [];
    let entries: string[] = [];
    try {
      entries = await fs.readdir('/sys/class/input');
    } catch {
      return out;
    }

    // Collect Bluetooth/HID battery capacities indexed by normalized MAC
    const batteryByMac = new Map<string, number>();
    try {
      const psEntries = await fs.readdir('/sys/class/power_supply');
      for (const ps of psEntries) {
        if (!/hid-|sony|nintendo|xbox|8bitdo|bt/i.test(ps)) continue;
        const capRaw = await readTrim(path.join('/sys/class/power_supply', ps, 'capacity'));
        const cap = Number(capRaw);
        if (!Number.isFinite(cap) || cap < 0 || cap > 100) continue;
        const macMatch = /([0-9a-f]{2}(?:[:-][0-9a-f]{2}){5})/i.exec(ps);
        if (macMatch) {
          batteryByMac.set(macMatch[1].replace(/-/g, ':').toUpperCase(), cap);
        }
      }
    } catch {
      // ignore missing power_supply
    }

    const jsNodes = entries.filter((name) => /^js\d+$/.test(name)).sort();
    for (const js of jsNodes) {
      const devDir = path.join('/sys/class/input', js, 'device');
      const name = (await readTrim(path.join(devDir, 'name'))) || `Controller (${js})`;
      const bustype = (await readTrim(path.join(devDir, 'id', 'bustype'))).toLowerCase();
      const vendorHex = (await readTrim(path.join(devDir, 'id', 'vendor'))).toLowerCase();
      const uniq = (await readTrim(path.join(devDir, 'uniq'))).toUpperCase();
      const isBt = bustype === '0005';
      const id = isBt && isValidBluetoothMac(uniq) ? uniq : `usb:${js}`;
      const { vendor, modeHint } = classifyGamepadVendor(name, vendorHex);
      out.push({
        id,
        name,
        connection: isBt ? 'bluetooth' : 'usb',
        connected: true,
        paired: isBt,
        trusted: isBt,
        batteryPercent: isBt && isValidBluetoothMac(uniq) ? (batteryByMac.get(uniq) ?? null) : null,
        vendor,
        modeHint,
      });
    }
    return out;
  }

  private async runBluetoothctl(args: string[], timeoutMs = 6000): Promise<{ ok: boolean; stdout: string; stderr: string }> {
    try {
      const { stdout, stderr } = await execFileAsync('bluetoothctl', args, { timeout: timeoutMs });
      return { ok: true, stdout: stdout ?? '', stderr: stderr ?? '' };
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      return { ok: false, stdout: e.stdout ?? '', stderr: e.stderr ?? e.message ?? 'bluetoothctl failed' };
    }
  }

  async refresh(force = false): Promise<GamepadsState> {
    if (this.mode === 'mock') {
      return this.mockState;
    }
    const now = Date.now();
    if (!force && !this.scanChild && now - this.lastFullRefreshMs < 12_000) {
      // Fast zero-subprocess sysfs USB joystick check
      const jsDevices = await this.readSysfsJoysticks();
      const btNonJs = this.cachedState.controllers.filter(
        (c) => c.connection === 'bluetooth' && !jsDevices.some((j) => j.id === c.id)
      );
      const controllers = [...jsDevices, ...btNonJs];
      this.cachedState = {
        ...this.cachedState,
        controllers,
        connectedCount: controllers.filter((c) => c.connected).length,
      };
      return this.cachedState;
    }

    this.lastFullRefreshMs = now;
    const jsDevices = await this.readSysfsJoysticks();
    const showRes = await this.runBluetoothctl(['show'], 3500);
    const bluetoothAvailable = showRes.ok && /Controller\s+[0-9A-Fa-f:]{17}/.test(showRes.stdout);
    const bluetoothPowered = bluetoothAvailable && /Powered:\s*yes/i.test(showRes.stdout);

    const controllers: GamepadDevice[] = [...jsDevices];
    const discovered: GamepadDevice[] = [];
    const byId = new Map<string, GamepadDevice>(controllers.map((c) => [c.id, c]));

    if (bluetoothAvailable && bluetoothPowered) {
      const devRes = await this.runBluetoothctl(['devices'], 3500);
      const allDevs = (devRes.ok ? parseBluetoothctlDevices(devRes.stdout) : []).slice(0, 12);
      const infoResults: Array<ReturnType<typeof parseBluetoothctlInfo>> = [];
      for (let i = 0; i < allDevs.length; i += 3) {
        const chunk = await Promise.all(
          allDevs.slice(i, i + 3).map(async (d) => {
            const r = await this.runBluetoothctl(['info', d.mac], 2500);
            return r.ok ? parseBluetoothctlInfo(d.mac, r.stdout) : { mac: d.mac, name: d.name, paired: false, trusted: false, connected: false, icon: null, modalias: null, batteryPercent: null };
          })
        );
        infoResults.push(...chunk);
      }
      for (const info of infoResults) {

        if (!isLikelyGamepadDevice(info.name, info.icon, info.modalias)) continue;
        const { vendor, modeHint } = classifyGamepadVendor(info.name);
        const existing = byId.get(info.mac);
        if (existing) {
          existing.paired = info.paired;
          existing.trusted = info.trusted;
          existing.connected = existing.connected || info.connected;
          if (info.batteryPercent !== null) existing.batteryPercent = info.batteryPercent;
          continue;
        }
        const entry: GamepadDevice = {
          id: info.mac,
          name: info.name,
          connection: 'bluetooth',
          connected: info.connected,
          paired: info.paired,
          trusted: info.trusted,
          batteryPercent: info.batteryPercent,
          vendor,
          modeHint,
        };
        if (info.paired || info.connected) {
          controllers.push(entry);
          byId.set(entry.id, entry);
        } else {
          discovered.push(entry);
        }
      }
    }

    const next: GamepadsState = {
      bluetoothAvailable,
      bluetoothPowered,
      scanning: Boolean(this.scanChild),
      connectedCount: controllers.filter((c) => c.connected).length,
      controllers,
      discovered,
      lastError: bluetoothAvailable ? null : this.cachedState.lastError,
      mode: 'linux',
    };
    this.emit(next);
    return next;
  }

  async setBluetoothPower(powered: boolean): Promise<GamepadsState> {
    if (this.mode === 'mock') {
      this.mockState = {
        ...this.mockState,
        bluetoothPowered: powered,
        scanning: powered ? this.mockState.scanning : false,
      };
      this.emit(this.mockState);
      return this.mockState;
    }

    if (powered) {
      await execFileAsync('rfkill', ['unblock', 'bluetooth'], { timeout: 2500 }).catch(() => {});
    } else {
      await this.stopScan();
    }
    const res = await this.runBluetoothctl(['power', powered ? 'on' : 'off'], 4000);
    const state = await this.refresh(true);
    if (!res.ok) {
      state.lastError = 'Could not toggle Bluetooth adapter.';
      this.emit(state);
    }
    return state;
  }

  async startScan(durationSec = 18): Promise<GamepadsState> {
    if (this.mode === 'mock') {
      this.mockState = {
        ...this.mockState,
        bluetoothPowered: true,
        scanning: true,
        discovered: [
          {
            id: 'E4:17:D8:AA:BB:CC',
            name: '8BitDo Pro 2',
            connection: 'bluetooth',
            connected: false,
            paired: false,
            trusted: false,
            batteryPercent: null,
            vendor: '8BitDo',
            modeHint: 'X-Input',
          },
        ],
      };
      this.emit(this.mockState);
      return this.mockState;
    }

    await this.stopScan();
    await execFileAsync('rfkill', ['unblock', 'bluetooth'], { timeout: 2500 }).catch(() => {});
    await this.runBluetoothctl(['power', 'on'], 3500);

    const bounded = Math.max(8, Math.min(30, Math.round(durationSec)));
    try {
      const child = spawn('bluetoothctl', ['--timeout', String(bounded), 'scan', 'on'], {
        stdio: 'ignore',
      });
      this.scanChild = child;
      child.once('exit', () => {
        if (this.scanChild === child) {
          this.scanChild = null;
          if (this.scanTimer) {
            clearTimeout(this.scanTimer);
            this.scanTimer = null;
          }
          void this.refresh(true);
        }
      });
      this.scanTimer = setTimeout(() => {
        void this.stopScan();
      }, (bounded + 1) * 1000);
    } catch {
      this.scanChild = null;
    }
    return this.refresh(true);
  }

  async stopScan(): Promise<GamepadsState> {
    if (this.mode === 'mock') {
      this.mockState = { ...this.mockState, scanning: false };
      this.emit(this.mockState);
      return this.mockState;
    }
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
    if (this.scanChild) {
      try {
        this.scanChild.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.scanChild = null;
    }
    await this.runBluetoothctl(['scan', 'off'], 2500);
    return this.refresh(true);
  }

  async pairAndConnect(macRaw: string): Promise<{ ok: boolean; state: GamepadsState; error?: string }> {
    const mac = macRaw.trim().toUpperCase();
    if (!isValidBluetoothMac(mac)) {
      return { ok: false, state: this.getCachedState(), error: 'Invalid Bluetooth address' };
    }

    if (this.mode === 'mock') {
      const found = this.mockState.discovered.find((d) => d.id === mac);
      const nextDev: GamepadDevice = found
        ? { ...found, paired: true, trusted: true, connected: true, batteryPercent: 92 }
        : {
            id: mac,
            name: '8BitDo Controller',
            connection: 'bluetooth',
            connected: true,
            paired: true,
            trusted: true,
            batteryPercent: 92,
            vendor: '8BitDo',
            modeHint: 'X-Input',
          };
      const controllers = [...this.mockState.controllers.filter((c) => c.id !== mac), nextDev];
      this.mockState = {
        ...this.mockState,
        scanning: false,
        controllers,
        discovered: this.mockState.discovered.filter((d) => d.id !== mac),
        connectedCount: controllers.filter((c) => c.connected).length,
        lastError: null,
      };
      this.emit(this.mockState);
      return { ok: true, state: this.mockState };
    }

    await this.stopScan();
    await this.runBluetoothctl(['trust', mac], 5000);
    const pairRes = await this.runBluetoothctl(['pair', mac], 12_000);
    const connRes = await this.runBluetoothctl(['connect', mac], 12_000);
    const state = await this.refresh(true);
    const matched = state.controllers.find((c) => c.id === mac);
    const ok = Boolean(matched?.connected || connRes.ok);
    const error = ok
      ? undefined
      : (connRes.stderr || pairRes.stderr || 'Hold the Pair button on your 8BitDo controller and try again.').trim();
    if (error) {
      state.lastError = error;
      this.emit(state);
    }
    return { ok, state, error };
  }

  async disconnect(macRaw: string): Promise<GamepadsState> {
    const mac = macRaw.trim().toUpperCase();
    if (!isValidBluetoothMac(mac)) return this.getCachedState();
    if (this.mode === 'mock') {
      const controllers = this.mockState.controllers.map((c) => (c.id === mac ? { ...c, connected: false } : c));
      this.mockState = {
        ...this.mockState,
        controllers,
        connectedCount: controllers.filter((c) => c.connected).length,
      };
      this.emit(this.mockState);
      return this.mockState;
    }
    await this.runBluetoothctl(['disconnect', mac], 6000);
    return this.refresh(true);
  }

  async forget(macRaw: string): Promise<GamepadsState> {
    const mac = macRaw.trim().toUpperCase();
    if (!isValidBluetoothMac(mac)) return this.getCachedState();
    if (this.mode === 'mock') {
      const controllers = this.mockState.controllers.filter((c) => c.id !== mac);
      this.mockState = {
        ...this.mockState,
        controllers,
        connectedCount: controllers.filter((c) => c.connected).length,
      };
      this.emit(this.mockState);
      return this.mockState;
    }
    await this.runBluetoothctl(['remove', mac], 6000);
    return this.refresh(true);
  }

  dispose(): void {
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
    if (this.scanChild) {
      try {
        this.scanChild.kill('SIGTERM');
      } catch {
        // ignore
      }
      this.scanChild = null;
    }
  }
}
