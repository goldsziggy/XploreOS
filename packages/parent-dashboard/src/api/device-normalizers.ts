import {
  adminUrlFor,
  preferHttpsAdminUrl,
  type DeviceControlsState,
  type DeviceTlsInfo,
} from '@xploreos/shared';
import { clampInt, DEFAULT_DEVICE_CONTROLS, DEFAULT_POLICIES } from './core';

export function normalizeDeviceControls(
  rawInput: unknown,
  fallbackMaxVolume = DEFAULT_POLICIES.maxVolumePercent
): DeviceControlsState {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const maxVolumePercent = clampInt(
    raw.maxVolumePercent ?? raw.max_volume_percent,
    0,
    100,
    fallbackMaxVolume
  );
  const rawVolume = clampInt(
    raw.volumePercent ?? raw.volume_percent,
    0,
    100,
    Math.min(DEFAULT_DEVICE_CONTROLS.volumePercent, maxVolumePercent)
  );
  const wifiEnabled =
    raw.wifiEnabled !== undefined
      ? Boolean(raw.wifiEnabled)
      : raw.wifi_enabled !== undefined
        ? Boolean(raw.wifi_enabled)
        : DEFAULT_DEVICE_CONTROLS.wifiEnabled;
  const wifiConnected =
    raw.wifiConnected !== undefined
      ? Boolean(raw.wifiConnected)
      : raw.wifi_connected !== undefined
        ? Boolean(raw.wifi_connected)
        : DEFAULT_DEVICE_CONTROLS.wifiConnected;
  const rawSsid = raw.wifiSsid ?? raw.wifi_ssid;
  const wifiSsid = typeof rawSsid === 'string' && rawSsid.trim() ? rawSsid.trim() : null;
  const rawLanIp = raw.lanIp ?? raw.lan_ip;
  const lanIp = typeof rawLanIp === 'string' && rawLanIp.trim() ? rawLanIp.trim() : null;
  const rawAdminUrl = raw.adminUrl ?? raw.admin_url;
  const adminUrl = preferHttpsAdminUrl(
    typeof rawAdminUrl === 'string' && rawAdminUrl.trim()
      ? rawAdminUrl.trim()
      : lanIp
        ? adminUrlFor(lanIp)
        : DEFAULT_DEVICE_CONTROLS.adminUrl
  );

  return {
    volumePercent: Math.min(rawVolume, maxVolumePercent),
    muted: Boolean(raw.muted ?? DEFAULT_DEVICE_CONTROLS.muted),
    maxVolumePercent,
    brightnessPercent: clampInt(
      raw.brightnessPercent ?? raw.brightness_percent,
      15,
      100,
      DEFAULT_DEVICE_CONTROLS.brightnessPercent
    ),
    keyboardBacklightPercent: clampInt(
      raw.keyboardBacklightPercent ?? raw.keyboard_backlight_percent,
      0,
      100,
      DEFAULT_DEVICE_CONTROLS.keyboardBacklightPercent
    ),
    wifiEnabled,
    wifiConnected: wifiEnabled && wifiConnected,
    wifiSsid: wifiEnabled ? wifiSsid : null,
    wifiSignal: wifiEnabled
      ? clampInt(raw.wifiSignal ?? raw.wifi_signal, 0, 100, DEFAULT_DEVICE_CONTROLS.wifiSignal)
      : 0,
    batteryPresent:
      raw.batteryPresent !== undefined
        ? Boolean(raw.batteryPresent)
        : raw.battery_present !== undefined
          ? Boolean(raw.battery_present)
          : DEFAULT_DEVICE_CONTROLS.batteryPresent,
    batteryPercent: (() => {
      const rawPct = raw.batteryPercent ?? raw.battery_percent;
      if (rawPct === null) return null;
      if (rawPct === undefined) return DEFAULT_DEVICE_CONTROLS.batteryPercent;
      return clampInt(rawPct, 0, 100, DEFAULT_DEVICE_CONTROLS.batteryPercent ?? 84);
    })(),
    batteryStatus: (() => {
      const rawStat = String(
        raw.batteryStatus ?? raw.battery_status ?? DEFAULT_DEVICE_CONTROLS.batteryStatus
      );
      if (
        rawStat === 'charging' ||
        rawStat === 'discharging' ||
        rawStat === 'full' ||
        rawStat === 'not_charging' ||
        rawStat === 'unknown'
      ) {
        return rawStat;
      }
      return DEFAULT_DEVICE_CONTROLS.batteryStatus;
    })(),
    acConnected:
      raw.acConnected !== undefined
        ? Boolean(raw.acConnected)
        : raw.ac_connected !== undefined
          ? Boolean(raw.ac_connected)
          : DEFAULT_DEVICE_CONTROLS.acConnected,
    batteryTimeRemainingMinutes: (() => {
      const rawMins = raw.batteryTimeRemainingMinutes ?? raw.battery_time_remaining_minutes;
      if (rawMins === null) return null;
      if (rawMins === undefined) return DEFAULT_DEVICE_CONTROLS.batteryTimeRemainingMinutes;
      const num = Number(rawMins);
      return Number.isFinite(num) && num >= 0 ? Math.round(num) : null;
    })(),
    lanIp,
    adminUrl,
    mode: raw.mode === 'linux' ? 'linux' : 'mock',
    pinProtected:
      raw.pinProtected !== undefined
        ? Boolean(raw.pinProtected)
        : raw.pin_protected !== undefined
          ? Boolean(raw.pin_protected)
          : DEFAULT_DEVICE_CONTROLS.pinProtected,
  };
}

export function extractControlsFromResponse(raw: Record<string, unknown>): DeviceControlsState | undefined {
  const candidate =
    raw.controls ??
    raw.deviceControls ??
    raw.device_controls ??
    (raw.volumePercent !== undefined || raw.brightnessPercent !== undefined || raw.wifiEnabled !== undefined
      ? raw
      : undefined);
  return candidate && typeof candidate === 'object' ? normalizeDeviceControls(candidate) : undefined;
}
