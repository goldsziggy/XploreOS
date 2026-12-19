import React, { useEffect, useRef, useState } from 'react';
import type { DeviceControlsState } from '@xploreos/shared';
import {
  Battery,
  BatteryCharging,
  BatteryLow,
  KeyRound,
  Keyboard,
  Lock,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  DEFAULT_DEVICE_CONTROLS,
  setAdminBrightness,
  setAdminVolume,
  toggleAdminWifi,
  updateParentPin,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface DeviceControlsStripProps {
  deviceControls?: DeviceControlsState;
  policyMaxVolumePercent: number;
  connected: boolean;
  onControlsUpdated: (next: DeviceControlsState) => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const DeviceControlsStrip: React.FC<DeviceControlsStripProps> = ({
  deviceControls,
  policyMaxVolumePercent,
  connected,
  onControlsUpdated,
  onRefresh,
  onToast,
}) => {
  const controls: DeviceControlsState = deviceControls ?? {
    ...DEFAULT_DEVICE_CONTROLS,
    maxVolumePercent: policyMaxVolumePercent,
    volumePercent: Math.min(DEFAULT_DEVICE_CONTROLS.volumePercent, policyMaxVolumePercent),
  };

  const maxVolume = Math.max(0, Math.min(100, controls.maxVolumePercent ?? policyMaxVolumePercent));

  // Local draft slider states prevent the 4s polling cycle from snapping thumbs mid-drag
  const [volumeDraft, setVolumeDraft] = useState<number | null>(null);
  const [brightnessDraft, setBrightnessDraft] = useState<number | null>(null);
  const [kbdDraft, setKbdDraft] = useState<number | null>(null);

  const [muteBusy, setMuteBusy] = useState(false);
  const [wifiBusy, setWifiBusy] = useState(false);

  const [pinInput, setPinInput] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  const volumeTimerRef = useRef<number | null>(null);
  const brightnessTimerRef = useRef<number | null>(null);
  const kbdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (volumeTimerRef.current !== null) window.clearTimeout(volumeTimerRef.current);
      if (brightnessTimerRef.current !== null) window.clearTimeout(brightnessTimerRef.current);
      if (kbdTimerRef.current !== null) window.clearTimeout(kbdTimerRef.current);
    };
  }, []);

  const displayVolume = Math.min(maxVolume, volumeDraft ?? controls.volumePercent);
  const displayBrightness = brightnessDraft ?? controls.brightnessPercent;
  const displayKbd = kbdDraft ?? controls.keyboardBacklightPercent;

  const commitVolume = async (nextVol: number) => {
    const clamped = Math.max(0, Math.min(maxVolume, Math.round(nextVol)));
    try {
      const res = await setAdminVolume({ volumePercent: clamped });
      if (res.controls) {
        onControlsUpdated(res.controls);
      } else {
        await onRefresh();
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update volume');
    } finally {
      setVolumeDraft(null);
    }
  };

  const handleVolumeSlide = (nextVal: number) => {
    const clamped = Math.max(0, Math.min(maxVolume, nextVal));
    setVolumeDraft(clamped);
    if (volumeTimerRef.current !== null) window.clearTimeout(volumeTimerRef.current);
    volumeTimerRef.current = window.setTimeout(() => {
      volumeTimerRef.current = null;
      void commitVolume(clamped);
    }, 180);
  };

  const flushVolumeSlide = () => {
    if (volumeTimerRef.current !== null && volumeDraft !== null) {
      window.clearTimeout(volumeTimerRef.current);
      volumeTimerRef.current = null;
      void commitVolume(volumeDraft);
    }
  };

  const handleToggleMute = async () => {
    const nextMuted = !controls.muted;
    setMuteBusy(true);
    try {
      const res = await setAdminVolume({ muted: nextMuted });
      if (res.controls) {
        onControlsUpdated(res.controls);
      } else {
        await onRefresh();
      }
      onToast('info', nextMuted ? 'Device audio muted.' : `Device audio unmuted (${displayVolume}%).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Mute toggle failed');
    } finally {
      setMuteBusy(false);
    }
  };

  const commitBrightness = async (nextBrightness: number) => {
    const clamped = Math.max(15, Math.min(100, Math.round(nextBrightness)));
    try {
      const res = await setAdminBrightness({ brightnessPercent: clamped });
      if (res.controls) {
        onControlsUpdated(res.controls);
      } else {
        await onRefresh();
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update display brightness');
    } finally {
      setBrightnessDraft(null);
    }
  };

  const handleBrightnessSlide = (nextVal: number) => {
    const clamped = Math.max(15, Math.min(100, nextVal));
    setBrightnessDraft(clamped);
    if (brightnessTimerRef.current !== null) window.clearTimeout(brightnessTimerRef.current);
    brightnessTimerRef.current = window.setTimeout(() => {
      brightnessTimerRef.current = null;
      void commitBrightness(clamped);
    }, 180);
  };

  const flushBrightnessSlide = () => {
    if (brightnessTimerRef.current !== null && brightnessDraft !== null) {
      window.clearTimeout(brightnessTimerRef.current);
      brightnessTimerRef.current = null;
      void commitBrightness(brightnessDraft);
    }
  };

  const commitKeyboardBacklight = async (nextKbd: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextKbd)));
    try {
      const res = await setAdminBrightness({ keyboardBacklightPercent: clamped });
      if (res.controls) {
        onControlsUpdated(res.controls);
      } else {
        await onRefresh();
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update keyboard backlight');
    } finally {
      setKbdDraft(null);
    }
  };

  const handleKbdSlide = (nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, nextVal));
    setKbdDraft(clamped);
    if (kbdTimerRef.current !== null) window.clearTimeout(kbdTimerRef.current);
    kbdTimerRef.current = window.setTimeout(() => {
      kbdTimerRef.current = null;
      void commitKeyboardBacklight(clamped);
    }, 180);
  };

  const flushKbdSlide = () => {
    if (kbdTimerRef.current !== null && kbdDraft !== null) {
      window.clearTimeout(kbdTimerRef.current);
      kbdTimerRef.current = null;
      void commitKeyboardBacklight(kbdDraft);
    }
  };

  const handleToggleWifi = async () => {
    const nextEnabled = !controls.wifiEnabled;
    setWifiBusy(true);
    try {
      const res = await toggleAdminWifi(nextEnabled);
      if (res.controls) {
        onControlsUpdated(res.controls);
      } else {
        await onRefresh();
      }
      onToast('info', nextEnabled ? 'Device Wi-Fi radio turned ON.' : 'Device Wi-Fi radio turned OFF.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Wi-Fi toggle failed');
    } finally {
      setWifiBusy(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sanitized = pinInput.trim();
    if (!/^\d{4,8}$/.test(sanitized)) {
      onToast('error', 'Parent PIN must be 4 to 8 digits.');
      return;
    }

    setPinBusy(true);
    try {
      await updateParentPin(sanitized);
      setPinInput('');
      await onRefresh();
      onToast('success', 'On-device Parent Wi-Fi PIN updated successfully.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update Parent PIN');
    } finally {
      setPinBusy(false);
    }
  };

  const pinValid = /^\d{4,8}$/.test(pinInput);
  const wifiStatusClass = !controls.wifiEnabled
    ? 'off'
    : controls.wifiConnected
      ? 'connected'
      : 'disconnected';

  const batteryPct = controls.batteryPercent;
  const batteryPluggedIn =
    controls.acConnected ||
    controls.batteryStatus === 'charging' ||
    controls.batteryStatus === 'full';
  const batteryCritical =
    controls.batteryPresent && !batteryPluggedIn && batteryPct !== null && batteryPct <= 12;
  const batteryLow =
    controls.batteryPresent && !batteryPluggedIn && batteryPct !== null && batteryPct <= 20;
  const batteryToneClass = batteryCritical
    ? 'critical'
    : batteryLow
      ? 'low'
      : batteryPluggedIn
        ? 'charging'
        : 'healthy';
  const batteryEtaText =
    controls.batteryTimeRemainingMinutes && controls.batteryTimeRemainingMinutes > 0
      ? controls.batteryTimeRemainingMinutes >= 60
        ? `~${Math.floor(controls.batteryTimeRemainingMinutes / 60)}h ${controls.batteryTimeRemainingMinutes % 60}m`
        : `~${controls.batteryTimeRemainingMinutes}m`
      : null;
  const batterySummaryLabel = !controls.batteryPresent
    ? 'AC Power'
    : batteryPluggedIn
      ? `${batteryPct ?? 100}% · ${controls.batteryStatus === 'full' ? 'Full' : 'Charging'}${batteryEtaText && controls.batteryStatus === 'charging' ? ` (${batteryEtaText})` : ''}`
      : `${batteryPct ?? 0}% · Battery${batteryEtaText ? ` (${batteryEtaText})` : ''}`;

  return (
    <section
      className="device-controls-strip"
      aria-label="Device Hardware and Quick Controls"
      data-testid="device-controls-strip"
    >
      <div className="device-controls-header">
        <div className="device-controls-heading">
          <SlidersHorizontal size={16} className="device-controls-heading-icon" />
          <h2 className="device-controls-title">DEVICE HARDWARE &amp; QUICK CONTROLS</h2>
        </div>

        <div className="device-controls-badges">
          {(controls.batteryPresent || controls.acConnected) && (
            <span
              className={`device-battery-pill ${batteryToneClass}`}
              data-testid="device-battery-badge"
              title={
                batteryPluggedIn
                  ? 'MagSafe 2 AC power connected'
                  : 'Running on internal MacBook Pro battery'
              }
            >
              {batteryPluggedIn ? (
                <BatteryCharging size={14} />
              ) : batteryLow ? (
                <BatteryLow size={14} />
              ) : (
                <Battery size={14} />
              )}
              {batterySummaryLabel}
            </span>
          )}
          <span
            className={`grokbot-mode-pill ${controls.mode === 'linux' ? 'live' : 'mock'}`}
            title={
              controls.mode === 'linux'
                ? 'Controlling live Linux hardware via wpctl / brightnessctl / sysfs / nmcli'
                : 'Running in Windows/dev hardware mock mode'
            }
          >
            {controls.mode === 'linux' ? 'LINUX HARDWARE' : 'DEV MOCK MODE'}
          </span>
          {controls.adminUrl && (
            <span className="device-lan-pill" title="Parent Control Plane URL">
              {controls.adminUrl}
            </span>
          )}
        </div>
      </div>

      <div className="device-controls-grid">
        {/* 1. Live Volume + Mute */}
        <div className="device-control-tile">
          <div className="device-control-top">
            <span className="device-control-label">
              {controls.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              Volume
            </span>
            <div className="device-control-meta">
              <span className="device-control-value" data-testid="device-volume-value">
                {controls.muted ? 'Muted' : `${displayVolume}%`}
              </span>
              <span className="runner-badge" title="Parent volume ceiling from System Policies">
                Max {maxVolume}%
              </span>
            </div>
          </div>

          <div className="device-slider-row">
            <button
              type="button"
              className={`btn btn-sm ${controls.muted ? 'btn-crimson' : 'btn-cream'}`}
              disabled={!connected || muteBusy}
              onClick={() => void handleToggleMute()}
              aria-pressed={controls.muted}
              data-testid="device-mute-btn"
            >
              {controls.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              {controls.muted ? 'Unmute' : 'Mute'}
            </button>
            <input
              type="range"
              className="range-slider"
              min={0}
              max={Math.max(0, maxVolume)}
              step={1}
              value={displayVolume}
              disabled={!connected || maxVolume === 0}
              aria-label="Live device volume"
              onChange={(e) => handleVolumeSlide(Number(e.target.value))}
              onPointerUp={flushVolumeSlide}
              onKeyUp={flushVolumeSlide}
              onBlur={flushVolumeSlide}
            />
          </div>
        </div>

        {/* 2. Live Display Brightness & Keyboard Glow */}
        <div className="device-control-tile">
          <div className="device-control-top">
            <span className="device-control-label">
              <Sun size={15} />
              Display Brightness
            </span>
            <div className="device-control-meta">
              <span className="device-control-value" data-testid="device-brightness-value">
                {displayBrightness}%
              </span>
              <span className="runner-badge">15%–100%</span>
            </div>
          </div>

          <div className="device-slider-row">
            <input
              type="range"
              className="range-slider"
              min={15}
              max={100}
              step={1}
              value={displayBrightness}
              disabled={!connected}
              aria-label="Live display brightness"
              onChange={(e) => handleBrightnessSlide(Number(e.target.value))}
              onPointerUp={flushBrightnessSlide}
              onKeyUp={flushBrightnessSlide}
              onBlur={flushBrightnessSlide}
            />
          </div>

          <div className="device-kbd-row">
            <span className="device-kbd-label">
              <Keyboard size={13} />
              Keys {displayKbd}%
            </span>
            <input
              type="range"
              className="range-slider"
              min={0}
              max={100}
              step={5}
              value={displayKbd}
              disabled={!connected}
              aria-label="Keyboard backlight brightness"
              onChange={(e) => handleKbdSlide(Number(e.target.value))}
              onPointerUp={flushKbdSlide}
              onKeyUp={flushKbdSlide}
              onBlur={flushKbdSlide}
            />
          </div>
        </div>

        {/* 3. Wi-Fi Status Pill + Radio Toggle */}
        <div className="device-control-tile">
          <div className="device-control-top">
            <span className="device-control-label">
              {controls.wifiEnabled ? <Wifi size={15} /> : <WifiOff size={15} />}
              Wi-Fi Status
            </span>
            <div className="device-wifi-toggle-wrap">
              <span className="device-wifi-toggle-state">
                {controls.wifiEnabled ? 'ON' : 'OFF'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={controls.wifiEnabled}
                aria-label="Toggle device Wi-Fi radio"
                className={`gold-switch ${controls.wifiEnabled ? 'checked' : ''}`}
                disabled={!connected || wifiBusy}
                onClick={() => void handleToggleWifi()}
                data-testid="device-wifi-toggle"
              >
                <span className="gold-switch-thumb" />
              </button>
            </div>
          </div>

          <div className={`device-wifi-pill ${wifiStatusClass}`} data-testid="device-wifi-status">
            {controls.wifiEnabled && controls.wifiConnected && controls.wifiSsid
              ? `📶 Connected: ${controls.wifiSsid} (${controls.wifiSignal}%)`
              : controls.wifiEnabled
                ? '📶 Radio On · Not Connected'
                : '📶 Wi-Fi Radio Off'}
          </div>

          <div className="device-wifi-meta">
            <span className="device-lan-pill">
              LAN IP: {controls.lanIp ?? '127.0.0.1'}
            </span>
          </div>
        </div>

        {/* 4. On-Device Parent Wi-Fi PIN */}
        <form className="device-control-tile" onSubmit={handlePinSubmit}>
          <div className="device-control-top">
            <span className="device-control-label">
              <KeyRound size={15} />
              Parent Wi-Fi PIN
            </span>
            <span className="tier-pill tier-learn">
              <Lock size={11} />
              {controls.pinProtected ? 'Protected' : 'Set PIN'}
            </span>
          </div>

          <div className="device-pin-form">
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4,8}"
              maxLength={8}
              autoComplete="new-password"
              className="field-input device-pin-input"
              placeholder="4–8 digits"
              aria-label="New on-device Parent Wi-Fi PIN (4 to 8 digits)"
              value={pinInput}
              disabled={!connected || pinBusy}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 8))}
              data-testid="parent-pin-input"
            />
            <button
              type="submit"
              className="btn btn-gold btn-sm"
              disabled={!connected || pinBusy || !pinValid}
              data-testid="update-pin-btn"
            >
              {pinBusy ? 'Saving...' : 'Update PIN'}
            </button>
          </div>

          <div className="device-pin-caption">
            Guards on-device Wi-Fi setup · stored PIN is never shown
          </div>
        </form>
      </div>
    </section>
  );
};
