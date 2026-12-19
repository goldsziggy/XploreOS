import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DeviceControlsState, WifiNetwork } from '@xploreos/shared';
import {
  connectWifiNetwork,
  FALLBACK_WIFI_NETWORKS,
  scanWifiNetworks,
  toggleWifiRadio,
  updateBrightnessControl,
  updateVolumeControl,
  verifyParentPin,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

export interface ControlCenterProps {
  open: boolean;
  controls: DeviceControlsState;
  warmLightEnabled: boolean;
  initialSection?: 'default' | 'wifi';
  openNonce?: number;
  triggerContainerRef?: React.RefObject<HTMLElement | null>;
  onControlsChange: (next: DeviceControlsState) => void;
  onToggleWarmLight: () => void;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

function formatBatteryEta(minutes: number | null, charging: boolean): string | null {
  if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) return null;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const span = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
  return charging ? `~${span} to full` : `~${span} left`;
}

function sliderFillBackground(value: number, min: number, max: number, fillHex: string): string {
  const span = Math.max(1, max - min);
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  return `linear-gradient(90deg, ${fillHex} 0%, ${fillHex} ${pct}%, #EFE0B8 ${pct}%, #EFE0B8 100%)`;
}

const SignalBars: React.FC<{ signal: number }> = ({ signal }) => {
  const litBars = signal >= 75 ? 4 : signal >= 50 ? 3 : signal >= 25 ? 2 : signal > 0 ? 1 : 0;
  const heights = [5, 8, 11, 14];
  return (
    <span
      className={`xploreos-signal-bars ${litBars <= 2 ? 'weak' : ''}`}
      title={`Signal ${signal}%`}
      aria-label={`Signal ${signal}%`}
    >
      {heights.map((h, i) => (
        <span key={h} className={i < litBars ? 'lit' : undefined} style={{ height: h }} />
      ))}
    </span>
  );
};

export const ControlCenter: React.FC<ControlCenterProps> = ({
  open,
  controls,
  warmLightEnabled,
  initialSection = 'default',
  openNonce = 0,
  triggerContainerRef,
  onControlsChange,
  onToggleWarmLight,
  onClose,
  onNotify,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const wifiSectionRef = useRef<HTMLDivElement | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const controlsRef = useRef<DeviceControlsState>(controls);
  controlsRef.current = controls;

  const volumeDebounceRef = useRef<number | null>(null);
  const brightnessDebounceRef = useRef<number | null>(null);
  const kbdDebounceRef = useRef<number | null>(null);

  // Parent-PIN Wi-Fi Gate State (strictly cleared when locked or popover closes)
  const [showPinPrompt, setShowPinPrompt] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinBusy, setPinBusy] = useState<boolean>(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinShake, setPinShake] = useState<boolean>(false);

  const [parentUnlocked, setParentUnlocked] = useState<boolean>(false);
  const [unlockedPin, setUnlockedPin] = useState<string>('');
  const [networks, setNetworks] = useState<WifiNetwork[]>([]);
  const [scanningWifi, setScanningWifi] = useState<boolean>(false);
  const [togglingWifi, setTogglingWifi] = useState<boolean>(false);
  const [selectedSsid, setSelectedSsid] = useState<string | null>(null);
  const [wifiPassword, setWifiPassword] = useState<string>('');
  const [connectingSsid, setConnectingSsid] = useState<string | null>(null);
  const [wifiFeedback, setWifiFeedback] = useState<{ tone: 'info' | 'ok' | 'err'; text: string } | null>(null);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (volumeDebounceRef.current !== null) window.clearTimeout(volumeDebounceRef.current);
      if (brightnessDebounceRef.current !== null) window.clearTimeout(brightnessDebounceRef.current);
      if (kbdDebounceRef.current !== null) window.clearTimeout(kbdDebounceRef.current);
    };
  }, []);

  // Reset sensitive PIN state when closing; expand PIN setup when opened directly to Wi-Fi
  useEffect(() => {
    if (!open) {
      setShowPinPrompt(false);
      setPinInput('');
      setPinError(null);
      setPinShake(false);
      setParentUnlocked(false);
      setUnlockedPin('');
      setSelectedSsid(null);
      setWifiPassword('');
      setWifiFeedback(null);
      return;
    }

    if (initialSection === 'wifi') {
      setShowPinPrompt(true);
      window.requestAnimationFrame(() => {
        wifiSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        pinInputRef.current?.focus();
      });
    }
  }, [open, initialSection, openNonce]);

  // Close cleanly on outside click or Escape key
  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (triggerContainerRef?.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose, triggerContainerRef]);

  const lockParentWifi = useCallback((notice?: string) => {
    setParentUnlocked(false);
    setUnlockedPin('');
    setPinInput('');
    setSelectedSsid(null);
    setWifiPassword('');
    setWifiFeedback(notice ? { tone: 'err', text: notice } : null);
    if (notice) {
      setShowPinPrompt(true);
    }
  }, []);

  // 🔊 Volume handlers (strictly clamped to Parent maxVolumePercent ceiling)
  const handleToggleMute = useCallback(async () => {
    uiSfx.clickThunk();
    const cur = controlsRef.current;
    const nextMuted = !cur.muted;
    onControlsChange({ ...cur, muted: nextMuted });
    const res = await updateVolumeControl({ muted: nextMuted });
    if (res.ok && res.controls) {
      onControlsChange(res.controls);
    }
  }, [onControlsChange]);

  const handleVolumeSlider = useCallback(
    (rawVal: number) => {
      const cur = controlsRef.current;
      const clamped = Math.max(0, Math.min(cur.maxVolumePercent, Math.round(rawVal)));
      const nextMuted = clamped === 0 ? cur.muted : false;
      onControlsChange({ ...cur, volumePercent: clamped, muted: nextMuted });

      if (volumeDebounceRef.current !== null) window.clearTimeout(volumeDebounceRef.current);
      volumeDebounceRef.current = window.setTimeout(async () => {
        volumeDebounceRef.current = null;
        const res = await updateVolumeControl({ volumePercent: clamped, muted: nextMuted });
        if (res.ok && res.controls) {
          onControlsChange(res.controls);
        }
      }, 75);
    },
    [onControlsChange]
  );

  const handleVolumeStep = useCallback(
    async (delta: number) => {
      uiSfx.clickThunk();
      const cur = controlsRef.current;
      const nextVol = Math.max(0, Math.min(cur.maxVolumePercent, cur.volumePercent + delta));
      const nextMuted = delta > 0 ? false : cur.muted;
      onControlsChange({ ...cur, volumePercent: nextVol, muted: nextMuted });
      const res = await updateVolumeControl({ delta, ...(delta > 0 && cur.muted ? { muted: false } : {}) });
      if (res.ok && res.controls) {
        onControlsChange(res.controls);
      }
    },
    [onControlsChange]
  );

  // ☀️ Display Brightness & Keyboard Backlight handlers (display clamped [15, 100])
  const handleBrightnessSlider = useCallback(
    (rawVal: number) => {
      const cur = controlsRef.current;
      const clamped = Math.max(15, Math.min(100, Math.round(rawVal)));
      onControlsChange({ ...cur, brightnessPercent: clamped });

      if (brightnessDebounceRef.current !== null) window.clearTimeout(brightnessDebounceRef.current);
      brightnessDebounceRef.current = window.setTimeout(async () => {
        brightnessDebounceRef.current = null;
        const res = await updateBrightnessControl({ brightnessPercent: clamped });
        if (res.ok && res.controls) {
          onControlsChange(res.controls);
        }
      }, 75);
    },
    [onControlsChange]
  );

  const handleBrightnessStep = useCallback(
    async (delta: number) => {
      uiSfx.clickThunk();
      const cur = controlsRef.current;
      const nextPct = Math.max(15, Math.min(100, cur.brightnessPercent + delta));
      onControlsChange({ ...cur, brightnessPercent: nextPct });
      const res = await updateBrightnessControl({ delta });
      if (res.ok && res.controls) {
        onControlsChange(res.controls);
      }
    },
    [onControlsChange]
  );

  const handleKeyboardGlowSlider = useCallback(
    (rawVal: number) => {
      const cur = controlsRef.current;
      const clamped = Math.max(0, Math.min(100, Math.round(rawVal)));
      onControlsChange({ ...cur, keyboardBacklightPercent: clamped });

      if (kbdDebounceRef.current !== null) window.clearTimeout(kbdDebounceRef.current);
      kbdDebounceRef.current = window.setTimeout(async () => {
        kbdDebounceRef.current = null;
        const res = await updateBrightnessControl({ keyboardBacklightPercent: clamped });
        if (res.ok && res.controls) {
          onControlsChange(res.controls);
        }
      }, 75);
    },
    [onControlsChange]
  );

  const handleKeyboardGlowStep = useCallback(
    async (delta: number) => {
      uiSfx.clickThunk();
      const cur = controlsRef.current;
      const nextPct = Math.max(0, Math.min(100, cur.keyboardBacklightPercent + delta));
      onControlsChange({ ...cur, keyboardBacklightPercent: nextPct });
      const res = await updateBrightnessControl({ keyboardDelta: delta });
      if (res.ok && res.controls) {
        onControlsChange(res.controls);
      }
    },
    [onControlsChange]
  );

  // 📶 Parent-PIN-Protected Wi-Fi Actions
  const handleScanWifi = useCallback(
    async (pinOverride?: string) => {
      const pinToUse = pinOverride ?? unlockedPin;
      if (!pinToUse) return;
      setScanningWifi(true);
      setWifiFeedback({ tone: 'info', text: 'Scanning nearby Wi-Fi networks...' });
      const res = await scanWifiNetworks(pinToUse);
      setScanningWifi(false);

      if (res.unauthorized) {
        uiSfx.lockedRattle();
        lockParentWifi(res.error ?? 'Parent PIN expired or changed — please unlock again.');
        return;
      }
      if (!res.ok) {
        uiSfx.lockedRattle();
        setWifiFeedback({ tone: 'err', text: res.error ?? 'Unable to scan Wi-Fi right now.' });
        return;
      }

      const activeSsid = controlsRef.current.wifiConnected ? controlsRef.current.wifiSsid : null;
      const merged = res.networks.map((n) => ({
        ...n,
        active: Boolean(n.active || (activeSsid && n.ssid === activeSsid)),
      }));
      setNetworks(merged);
      setWifiFeedback({
        tone: 'ok',
        text: merged.length > 0 ? `Found ${merged.length} Wi-Fi network${merged.length === 1 ? '' : 's'}.` : 'No Wi-Fi networks found nearby.',
      });
    },
    [lockParentWifi, unlockedPin]
  );

  const handleUnlockSubmit = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const trimmed = pinInput.trim();
      if (!trimmed) {
        uiSfx.lockedRattle();
        setPinError('Enter your 4–8 digit Parent PIN.');
        setPinShake(true);
        window.setTimeout(() => setPinShake(false), 400);
        return;
      }

      setPinBusy(true);
      setPinError(null);
      const res = await verifyParentPin(trimmed);
      setPinBusy(false);

      if (!res.ok) {
        uiSfx.lockedRattle();
        setPinError(res.error ?? 'Incorrect Parent PIN.');
        setPinShake(true);
        window.setTimeout(() => setPinShake(false), 400);
        return;
      }

      uiSfx.coinMintFanfare();
      setParentUnlocked(true);
      setUnlockedPin(trimmed);
      setPinInput('');
      setPinError(null);
      setShowPinPrompt(false);
      if (controlsRef.current.wifiEnabled) {
        handleScanWifi(trimmed);
      } else {
        setWifiFeedback({ tone: 'info', text: 'Parent Wi-Fi unlocked. Turn Wi-Fi On to scan networks.' });
      }
    },
    [handleScanWifi, pinInput]
  );

  const handleToggleWifiRadio = useCallback(async () => {
    if (!unlockedPin) return;
    uiSfx.clickThunk();
    const cur = controlsRef.current;
    const nextEnabled = !cur.wifiEnabled;
    setTogglingWifi(true);
    setWifiFeedback({ tone: 'info', text: nextEnabled ? 'Turning Wi-Fi On...' : 'Turning Wi-Fi Off...' });
    const res = await toggleWifiRadio(unlockedPin, nextEnabled);
    setTogglingWifi(false);

    if (res.unauthorized) {
      uiSfx.lockedRattle();
      lockParentWifi(res.error ?? 'Parent PIN required.');
      return;
    }

    if (res.ok && res.controls) {
      onControlsChange(res.controls);
      setWifiFeedback({
        tone: 'ok',
        text: res.controls.wifiEnabled ? 'Wi-Fi radio turned On.' : 'Wi-Fi radio turned Off.',
      });
      if (!res.controls.wifiEnabled) {
        setSelectedSsid(null);
        setNetworks([]);
      } else {
        handleScanWifi(unlockedPin);
      }
      return;
    }

    if (res.offline) {
      const nextState: DeviceControlsState = {
        ...cur,
        wifiEnabled: nextEnabled,
        wifiConnected: nextEnabled,
        wifiSsid: nextEnabled ? (cur.wifiSsid ?? 'Home-WiFi-5G') : null,
        wifiSignal: nextEnabled ? (cur.wifiSignal || 88) : 0,
      };
      onControlsChange(nextState);
      setWifiFeedback({
        tone: 'ok',
        text: nextEnabled ? 'Wi-Fi radio turned On (preview).' : 'Wi-Fi radio turned Off (preview).',
      });
      if (nextEnabled) {
        setNetworks(FALLBACK_WIFI_NETWORKS);
      } else {
        setSelectedSsid(null);
        setNetworks([]);
      }
      return;
    }

    uiSfx.lockedRattle();
    setWifiFeedback({ tone: 'err', text: res.error ?? 'Could not toggle Wi-Fi radio.' });
  }, [handleScanWifi, lockParentWifi, onControlsChange, unlockedPin]);

  const handleConnectWifi = useCallback(
    async (ssid: string) => {
      if (!unlockedPin) return;
      uiSfx.clickThunk();
      setConnectingSsid(ssid);
      setWifiFeedback({ tone: 'info', text: `Connecting to ${ssid}...` });
      const res = await connectWifiNetwork(unlockedPin, ssid, wifiPassword);
      setConnectingSsid(null);

      if (res.unauthorized) {
        uiSfx.lockedRattle();
        lockParentWifi(res.error ?? 'Parent PIN required.');
        return;
      }

      if (res.ok && res.controls) {
        uiSfx.coinMintFanfare();
        onControlsChange(res.controls);
        setNetworks((prev) => prev.map((n) => ({ ...n, active: n.ssid === ssid })));
        setSelectedSsid(null);
        setWifiPassword('');
        setWifiFeedback({ tone: 'ok', text: `Connected to ${ssid}!` });
        onNotify?.(`📶 Connected to ${ssid}!`);
        return;
      }

      if (res.offline) {
        uiSfx.coinMintFanfare();
        const cur = controlsRef.current;
        const found = networks.find((n) => n.ssid === ssid);
        onControlsChange({
          ...cur,
          wifiEnabled: true,
          wifiConnected: true,
          wifiSsid: ssid,
          wifiSignal: found?.signal ?? 82,
        });
        setNetworks((prev) => prev.map((n) => ({ ...n, active: n.ssid === ssid })));
        setSelectedSsid(null);
        setWifiPassword('');
        setWifiFeedback({ tone: 'ok', text: `Connected to ${ssid} (preview)!` });
        onNotify?.(`📶 Connected to ${ssid}!`);
        return;
      }

      uiSfx.lockedRattle();
      setWifiFeedback({ tone: 'err', text: res.error ?? `Failed to connect to ${ssid}.` });
    },
    [lockParentWifi, networks, onControlsChange, onNotify, unlockedPin, wifiPassword]
  );

  const handleKeypadDigit = useCallback((digit: string) => {
    uiSfx.clickThunk();
    setPinError(null);
    setPinInput((prev) => (prev.length < 8 ? `${prev}${digit}` : prev));
  }, []);

  if (!open) return null;

  const clampedVolume = Math.min(controls.volumePercent, controls.maxVolumePercent);
  const effectiveVolumeDisplay = controls.muted ? 0 : clampedVolume;
  const parentDashLanUrl = controls.lanIp
    ? `https://${controls.lanIp}:8443`
    : controls.adminUrl || 'https://127.0.0.1:8443';

  return (
    <div
      ref={popoverRef}
      data-testid="control-center-popover"
      role="dialog"
      aria-label="XploreOS Quick Settings and Control Center"
      onClick={(e) => e.stopPropagation()}
      className="xploreos-control-center xploreos-save-sheet"
    >
      {/* Popover Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '2px 4px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <span style={{ fontSize: 18 }}>🎛️</span>
          <div>
            <div style={{ fontSize: 15, fontWeight: 900, lineHeight: 1.15 }}>Quick Settings</div>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#8A5D20' }}>
              XploreOS Control Center {controls.mode === 'mock' ? '· Preview' : '· MacBook Pro'}
            </div>
          </div>
        </div>
        <button
          type="button"
          data-testid="cc-close-btn"
          className="xploreos-menu-item"
          aria-label="Close Control Center"
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => {
            uiSfx.clickThunk();
            onClose();
          }}
          style={{ fontSize: 15, padding: '4px 8px' }}
        >
          ✕
        </button>
      </div>

      {/* SECTION 0: 🔋 Battery & MagSafe Power Status */}
      {(controls.batteryPresent || controls.acConnected) && (() => {
        const pct = controls.batteryPercent ?? 100;
        const isCharging = controls.batteryStatus === 'charging';
        const isFull = controls.batteryStatus === 'full' || (controls.acConnected && pct >= 99);
        const isLow = controls.batteryPresent && !controls.acConnected && pct <= 20;
        const isCritical = controls.batteryPresent && !controls.acConnected && pct <= 12;
        const fillColor = isCritical
          ? '#DC2626'
          : isLow
            ? '#F59E0B'
            : isCharging || isFull || controls.acConnected
              ? '#16A34A'
              : '#2563EB';
        const eta = formatBatteryEta(controls.batteryTimeRemainingMinutes, isCharging);
        const statusLabel = !controls.batteryPresent
          ? 'AC Power Connected'
          : isFull
            ? 'Fully Charged · Plugged In'
            : isCharging
              ? 'Charging · MagSafe Connected'
              : controls.acConnected
                ? 'Plugged In · Not Charging'
                : isCritical
                  ? 'Very Low Battery!'
                  : isLow
                    ? 'Low Battery'
                    : 'Running on Battery';
        return (
          <section className="xploreos-cc-section" data-testid="cc-battery-section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span style={{ fontSize: 15 }}>{controls.acConnected || isCharging ? '⚡' : '🔋'}</span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 900, lineHeight: 1.2 }}>
                    Battery &amp; Charger
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      color: isCritical ? '#B91C1C' : isLow ? '#B45309' : '#6E4615',
                    }}
                  >
                    {statusLabel}
                    {eta ? ` · ${eta}` : ''}
                  </div>
                </div>
              </div>
              {controls.batteryPresent && controls.batteryPercent !== null && (
                <span
                  data-testid="cc-battery-readout"
                  style={{
                    fontSize: 16,
                    fontWeight: 900,
                    color: isCritical ? '#B91C1C' : isLow ? '#B45309' : '#4A2B0B',
                    flexShrink: 0,
                  }}
                >
                  {pct}%
                </span>
              )}
            </div>

            {controls.batteryPresent && controls.batteryPercent !== null && (
              <div
                style={{
                  width: '100%',
                  height: 11,
                  borderRadius: 999,
                  background: '#EFE0B8',
                  border: '2px solid #C8963E',
                  overflow: 'hidden',
                  boxShadow: 'inset 0 1px 3px rgba(74, 43, 11, 0.2)',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${Math.max(4, pct)}%`,
                    background: fillColor,
                    borderRadius: 999,
                    transition: 'width 260ms ease, background 200ms ease',
                  }}
                />
              </div>
            )}

            {isLow && (
              <div
                style={{
                  background: isCritical ? '#FEF2F2' : '#FFFBEB',
                  border: `1.5px solid ${isCritical ? '#F87171' : '#F59E0B'}`,
                  borderRadius: 10,
                  padding: '5px 9px',
                  fontSize: 11.5,
                  fontWeight: 900,
                  color: isCritical ? '#991B1B' : '#92400E',
                }}
              >
                ⚡ Plug in the MagSafe charger so your stories &amp; games stay safe!
              </div>
            )}
          </section>
        );
      })()}

      {/* SECTION 1: 🔊 Volume (Kid-Accessible, Parent Ceiling Enforced) */}
      <section className="xploreos-cc-section" data-testid="cc-volume-section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <button
            type="button"
            data-testid="cc-mute-btn"
            className={`xploreos-pill-btn ${controls.muted ? 'xploreos-pill-danger' : 'xploreos-pill-green'}`}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={handleToggleMute}
            style={{ padding: '4px 11px', fontSize: 12.5, whiteSpace: 'nowrap' }}
          >
            {controls.muted ? '🔇 Muted' : '🔊 Sound On'}
          </button>

          <span
            data-testid="cc-volume-readout"
            style={{
              fontSize: 17,
              fontWeight: 900,
              color: controls.muted ? '#B91C1C' : '#4A2B0B',
              minWidth: 44,
              textAlign: 'right',
            }}
          >
            {effectiveVolumeDisplay}%
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            data-testid="cc-volume-down"
            className="xploreos-step-btn"
            aria-label="Decrease Volume"
            disabled={clampedVolume <= 0}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => handleVolumeStep(-5)}
          >
            −
          </button>
          <input
            type="range"
            data-testid="cc-volume-slider"
            aria-label="Volume"
            className="xploreos-range-slider"
            min={0}
            max={Math.max(1, controls.maxVolumePercent)}
            step={1}
            disabled={controls.maxVolumePercent <= 0}
            value={clampedVolume}
            onChange={(e) => handleVolumeSlider(Number(e.target.value))}
            style={{
              background: sliderFillBackground(
                clampedVolume,
                0,
                Math.max(1, controls.maxVolumePercent),
                controls.muted ? '#D97706' : '#229B53'
              ),
            }}
          />
          <button
            type="button"
            data-testid="cc-volume-up"
            className="xploreos-step-btn"
            aria-label="Increase Volume"
            disabled={clampedVolume >= controls.maxVolumePercent}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => handleVolumeStep(5)}
          >
            +
          </button>
        </div>

        <div
          data-testid="cc-volume-ceiling-pill"
          style={{
            alignSelf: 'flex-start',
            background: 'linear-gradient(180deg, #FFF5CC 0%, #F7DB88 100%)',
            border: '1.5px solid #C8963E',
            borderRadius: 999,
            padding: '3px 10px',
            fontSize: 11.5,
            fontWeight: 900,
            color: '#6A400E',
          }}
        >
          🛡️ Max {controls.maxVolumePercent}% set by Parent
        </div>
      </section>

      {/* SECTION 2: ☀️ Display Brightness, Keyboard Glow & Cozy Warm Light */}
      <section className="xploreos-cc-section" data-testid="cc-brightness-section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 13.5, fontWeight: 900 }}>☀️ Display Brightness</span>
          <span data-testid="cc-brightness-readout" style={{ fontSize: 15, fontWeight: 900, color: '#8A520B' }}>
            {controls.brightnessPercent}%
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            data-testid="cc-brightness-down"
            className="xploreos-step-btn"
            aria-label="Decrease Brightness"
            disabled={controls.brightnessPercent <= 15}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => handleBrightnessStep(-10)}
          >
            −
          </button>
          <input
            type="range"
            data-testid="cc-brightness-slider"
            aria-label="Display Brightness"
            className="xploreos-range-slider"
            min={15}
            max={100}
            step={1}
            value={controls.brightnessPercent}
            onChange={(e) => handleBrightnessSlider(Number(e.target.value))}
            style={{
              background: sliderFillBackground(controls.brightnessPercent, 15, 100, '#F59E0B'),
            }}
          />
          <button
            type="button"
            data-testid="cc-brightness-up"
            className="xploreos-step-btn"
            aria-label="Increase Brightness"
            disabled={controls.brightnessPercent >= 100}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => handleBrightnessStep(10)}
          >
            +
          </button>
        </div>

        {/* Keyboard Backlight Glow */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
          <span
            data-testid="cc-kbd-readout"
            style={{ fontSize: 12, fontWeight: 900, color: '#6E4615', whiteSpace: 'nowrap', minWidth: 82 }}
          >
            ⌨️ Keys {controls.keyboardBacklightPercent}%
          </span>
          <button
            type="button"
            data-testid="cc-kbd-down"
            className="xploreos-step-btn"
            aria-label="Decrease Keyboard Backlight"
            disabled={controls.keyboardBacklightPercent <= 0}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => handleKeyboardGlowStep(-20)}
            style={{ width: 26, height: 26, fontSize: 14 }}
          >
            −
          </button>
          <input
            type="range"
            data-testid="cc-kbd-slider"
            aria-label="Keyboard Backlight Glow"
            className="xploreos-range-slider"
            min={0}
            max={100}
            step={5}
            value={controls.keyboardBacklightPercent}
            onChange={(e) => handleKeyboardGlowSlider(Number(e.target.value))}
            style={{
              background: sliderFillBackground(controls.keyboardBacklightPercent, 0, 100, '#3B82F6'),
            }}
          />
          <button
            type="button"
            data-testid="cc-kbd-up"
            className="xploreos-step-btn"
            aria-label="Increase Keyboard Backlight"
            disabled={controls.keyboardBacklightPercent >= 100}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => handleKeyboardGlowStep(20)}
            style={{ width: 26, height: 26, fontSize: 14 }}
          >
            +
          </button>
        </div>

        {/* Cozy Warm Light Toggle */}
        <button
          type="button"
          data-testid="cc-warm-light-toggle"
          aria-pressed={warmLightEnabled}
          className={`xploreos-warm-toggle ${warmLightEnabled ? 'active' : ''}`}
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => {
            uiSfx.clickThunk();
            onToggleWarmLight();
          }}
        >
          <span>🌙 Cozy Warm Light</span>
          <span
            style={{
              padding: '2px 9px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 900,
              background: warmLightEnabled ? '#78350F' : '#E7D1A1',
              color: warmLightEnabled ? '#FEF3C7' : '#5B3710',
            }}
          >
            {warmLightEnabled ? 'ON ✨' : 'OFF'}
          </span>
        </button>
      </section>

      {/* SECTION 3: 📶 Wi-Fi & Parent Setup (Parent-PIN-Guarded!) */}
      <section ref={wifiSectionRef} className="xploreos-cc-section" data-testid="cc-wifi-section">
        {/* Always-Visible Live Wi-Fi Status & Parent Dashboard URL Pill */}
        <div
          data-testid="cc-wifi-status-pill"
          style={{
            background: controls.wifiEnabled && controls.wifiConnected ? '#ECFDF5' : '#FAF3DF',
            border: `2px solid ${controls.wifiEnabled && controls.wifiConnected ? '#34D399' : '#D9BC82'}`,
            borderRadius: 13,
            padding: '8px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  flexShrink: 0,
                  background:
                    controls.wifiEnabled && controls.wifiConnected
                      ? '#16A34A'
                      : controls.wifiEnabled
                        ? '#F59E0B'
                        : '#9CA3AF',
                  boxShadow:
                    controls.wifiEnabled && controls.wifiConnected ? '0 0 8px rgba(22, 163, 74, 0.7)' : undefined,
                }}
              />
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 900,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {controls.wifiEnabled && controls.wifiConnected && controls.wifiSsid
                  ? `Connected: ${controls.wifiSsid}`
                  : controls.wifiEnabled
                    ? 'Wi-Fi On · Not Connected'
                    : 'Wi-Fi Off'}
              </span>
            </div>

            {controls.wifiEnabled && controls.wifiConnected && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                <SignalBars signal={controls.wifiSignal} />
                <span style={{ fontSize: 11.5, fontWeight: 900, color: '#15803D' }}>{controls.wifiSignal}%</span>
              </div>
            )}
          </div>

          <div
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: '#6E4615',
              background: 'rgba(255, 255, 255, 0.75)',
              borderRadius: 8,
              padding: '4px 7px',
              border: '1px solid rgba(200, 150, 62, 0.35)',
              lineHeight: 1.35,
            }}
          >
            🛡️ Parent Dashboard: <strong>{parentDashLanUrl}</strong>
            <span style={{ opacity: 0.85 }}> · xploreos.local:8443</span>
          </div>
        </div>

        {/* Locked State vs Parent-Unlocked Wi-Fi Controls */}
        {!parentUnlocked ? (
          !showPinPrompt ? (
            <button
              type="button"
              data-testid="cc-parent-wifi-btn"
              className="xploreos-pill-btn"
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                setShowPinPrompt(true);
                setPinError(null);
                window.requestAnimationFrame(() => pinInputRef.current?.focus());
              }}
              style={{ width: '100%', padding: '8px 12px', fontSize: 13.5 }}
            >
              🔒 Parent Wi-Fi Setup
            </button>
          ) : (
            <form
              onSubmit={handleUnlockSubmit}
              data-testid="cc-pin-form"
              className={pinShake ? 'xploreos-card-rattle' : undefined}
              style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12.5, fontWeight: 900, color: '#5B3710' }}>🔒 Enter Parent PIN</span>
                <button
                  type="button"
                  className="xploreos-menu-item"
                  onClick={() => {
                    uiSfx.clickThunk();
                    setShowPinPrompt(false);
                    setPinInput('');
                    setPinError(null);
                  }}
                  style={{ fontSize: 11.5, padding: '2px 7px' }}
                >
                  Cancel
                </button>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  ref={pinInputRef}
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={8}
                  data-testid="cc-pin-input"
                  value={pinInput}
                  onChange={(e) => {
                    setPinError(null);
                    setPinInput(e.target.value.replace(/\D/g, '').slice(0, 8));
                  }}
                  placeholder="Parent PIN"
                  className="xploreos-story-input"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '7px 10px',
                    borderRadius: 10,
                    border: '2px solid #C8963E',
                    background: '#FFFDF8',
                    fontSize: 16,
                    fontWeight: 900,
                    letterSpacing: 4,
                    color: '#4A2B0B',
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  data-testid="cc-pin-unlock-btn"
                  disabled={pinBusy}
                  className="xploreos-pill-btn xploreos-pill-blue"
                  onMouseEnter={() => uiSfx.hoverPop()}
                  style={{ padding: '6px 14px', fontSize: 13, whiteSpace: 'nowrap' }}
                >
                  {pinBusy ? '...' : 'Unlock'}
                </button>
              </div>

              {/* Compact Tactile Numeric Keypad */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="xploreos-keypad-btn"
                    onClick={() => handleKeypadDigit(d)}
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  className="xploreos-keypad-btn"
                  aria-label="Clear PIN"
                  onClick={() => {
                    uiSfx.clickThunk();
                    setPinInput('');
                    setPinError(null);
                  }}
                  style={{ fontSize: 12 }}
                >
                  CLR
                </button>
                <button
                  type="button"
                  className="xploreos-keypad-btn"
                  onClick={() => handleKeypadDigit('0')}
                >
                  0
                </button>
                <button
                  type="button"
                  className="xploreos-keypad-btn"
                  aria-label="Backspace"
                  onClick={() => {
                    uiSfx.clickThunk();
                    setPinInput((p) => p.slice(0, -1));
                    setPinError(null);
                  }}
                >
                  ⌫
                </button>
              </div>

              {pinError && (
                <div
                  data-testid="cc-pin-error"
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#B91C1C',
                    background: '#FEE2E2',
                    border: '1.5px solid #FCA5A5',
                    borderRadius: 9,
                    padding: '5px 9px',
                  }}
                >
                  ⚠️ {pinError}
                </div>
              )}

              {controls.mode === 'mock' && (
                <div style={{ fontSize: 11, fontWeight: 800, color: '#8A5D20', textAlign: 'center' }}>
                  The Parent PIN is checked by XploreOS on this Mac.
                </div>
              )}
            </form>
          )
        ) : (
          <div data-testid="cc-wifi-unlocked-panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {/* Unlocked Controls Row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-testid="cc-parent-lock-btn"
                className="xploreos-pill-btn"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  lockParentWifi();
                }}
                style={{ padding: '4px 10px', fontSize: 12 }}
              >
                🔒 Lock
              </button>

              <button
                type="button"
                data-testid="cc-wifi-radio-toggle"
                disabled={togglingWifi}
                className={`xploreos-pill-btn ${controls.wifiEnabled ? 'xploreos-pill-green' : 'xploreos-pill-orange'}`}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={handleToggleWifiRadio}
                style={{ padding: '4px 10px', fontSize: 12 }}
              >
                {controls.wifiEnabled ? '📶 Wi-Fi On' : '📵 Wi-Fi Off'}
              </button>

              <button
                type="button"
                data-testid="cc-wifi-scan-btn"
                disabled={scanningWifi || !controls.wifiEnabled}
                className="xploreos-pill-btn xploreos-pill-blue"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  handleScanWifi();
                }}
                style={{ padding: '4px 10px', fontSize: 12, marginLeft: 'auto' }}
              >
                {scanningWifi ? '🔄 Scanning...' : '🔄 Scan Networks'}
              </button>
            </div>

            {wifiFeedback && (
              <div
                data-testid="cc-wifi-feedback"
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  borderRadius: 9,
                  padding: '5px 9px',
                  background:
                    wifiFeedback.tone === 'ok'
                      ? '#DCFCE7'
                      : wifiFeedback.tone === 'err'
                        ? '#FEE2E2'
                        : '#FEF3C7',
                  color:
                    wifiFeedback.tone === 'ok'
                      ? '#166534'
                      : wifiFeedback.tone === 'err'
                        ? '#991B1B'
                        : '#78350F',
                  border: `1.5px solid ${
                    wifiFeedback.tone === 'ok'
                      ? '#86EFAC'
                      : wifiFeedback.tone === 'err'
                        ? '#FCA5A5'
                        : '#FCD34D'
                  }`,
                }}
              >
                {wifiFeedback.text}
              </div>
            )}

            {/* Scrollable Discovered SSIDs List */}
            {controls.wifiEnabled && (
              <div
                data-testid="cc-wifi-network-list"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  maxHeight: 196,
                  overflowY: 'auto',
                  paddingRight: 2,
                }}
              >
                {networks.length === 0 && !scanningWifi ? (
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#8A5D20', textAlign: 'center', padding: 8 }}>
                    Tap &ldquo;Scan Networks&rdquo; to discover nearby Wi-Fi.
                  </div>
                ) : (
                  networks.map((net) => {
                    const isConnected = Boolean(
                      controls.wifiEnabled && controls.wifiConnected && controls.wifiSsid === net.ssid
                    );
                    const isSelected = selectedSsid === net.ssid;
                    const isOpenNet = !net.security || /^open|none|--$/i.test(net.security);
                    return (
                      <div key={net.ssid} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <button
                          type="button"
                          data-testid={`cc-wifi-ssid-${net.ssid}`}
                          className={`xploreos-wifi-row ${isConnected ? 'connected' : isSelected ? 'selected' : ''}`}
                          onMouseEnter={() => uiSfx.hoverPop()}
                          onClick={() => {
                            uiSfx.clickThunk();
                            if (isConnected) return;
                            setSelectedSsid((prev) => (prev === net.ssid ? null : net.ssid));
                            setWifiPassword('');
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <SignalBars signal={net.signal} />
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: 13,
                                  fontWeight: 900,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {net.ssid}
                              </div>
                              <div style={{ fontSize: 10.5, fontWeight: 800, color: '#7D511B' }}>
                                {isOpenNet ? '🔓 Open' : `🔒 ${net.security}`} · {net.signal}%
                              </div>
                            </div>
                          </div>

                          {isConnected ? (
                            <span
                              style={{
                                background: '#16A34A',
                                color: '#fff',
                                borderRadius: 999,
                                padding: '2px 8px',
                                fontSize: 10.5,
                                fontWeight: 900,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              ✓ Connected
                            </span>
                          ) : (
                            <span style={{ fontSize: 11, fontWeight: 900, color: '#2563EB', whiteSpace: 'nowrap' }}>
                              {isSelected ? '▲' : 'Join'}
                            </span>
                          )}
                        </button>

                        {isSelected && !isConnected && (
                          <div
                            style={{
                              background: '#EFF6FF',
                              border: '2px solid #93C5FD',
                              borderRadius: 11,
                              padding: 8,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                            }}
                          >
                            <input
                              type="password"
                              data-testid="cc-wifi-password-input"
                              value={wifiPassword}
                              onChange={(e) => setWifiPassword(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleConnectWifi(net.ssid);
                                }
                              }}
                              placeholder={isOpenNet ? 'Open network (password optional)' : `Password for ${net.ssid}`}
                              className="xploreos-story-input"
                              style={{
                                width: '100%',
                                boxSizing: 'border-box',
                                padding: '6px 9px',
                                borderRadius: 8,
                                border: '1.5px solid #60A5FA',
                                background: '#FFFFFF',
                                fontSize: 13,
                                fontWeight: 700,
                                color: '#1E3A8A',
                                outline: 'none',
                              }}
                            />
                            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                className="xploreos-menu-item"
                                onClick={() => {
                                  uiSfx.clickThunk();
                                  setSelectedSsid(null);
                                  setWifiPassword('');
                                }}
                                style={{ fontSize: 12 }}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                data-testid="cc-wifi-connect-btn"
                                disabled={connectingSsid === net.ssid}
                                className="xploreos-pill-btn xploreos-pill-green"
                                onMouseEnter={() => uiSfx.hoverPop()}
                                onClick={() => handleConnectWifi(net.ssid)}
                                style={{ padding: '4px 12px', fontSize: 12 }}
                              >
                                {connectingSsid === net.ssid ? 'Connecting...' : 'Connect'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
