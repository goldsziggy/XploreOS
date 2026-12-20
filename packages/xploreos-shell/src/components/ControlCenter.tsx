import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DeviceControlsState, WifiNetwork } from '@xploreos/shared';
import { Keyboard, Lock, Moon, RefreshCw, SlidersHorizontal, Sun, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react';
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

function sliderTrackBg(value: number, min: number, max: number, fillHex: string): string {
  const span = Math.max(1, max - min);
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  return `linear-gradient(90deg, ${fillHex} 0%, ${fillHex} ${pct}%, rgba(255, 255, 255, 0.14) ${pct}%, rgba(255, 255, 255, 0.14) 100%)`;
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

  // Parent-PIN Wi-Fi Setup State (strictly for changing Wi-Fi SSID/password)
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinShake, setPinShake] = useState(false);

  const [parentUnlocked, setParentUnlocked] = useState(false);
  const [unlockedPin, setUnlockedPin] = useState('');
  const [networks, setNetworks] = useState<WifiNetwork[]>([]);
  const [scanningWifi, setScanningWifi] = useState(false);
  const [togglingWifi, setTogglingWifi] = useState(false);
  const [selectedSsid, setSelectedSsid] = useState<string | null>(null);
  const [wifiPassword, setWifiPassword] = useState('');
  const [connectingSsid, setConnectingSsid] = useState<string | null>(null);
  const [wifiFeedback, setWifiFeedback] = useState<{ tone: 'info' | 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    return () => {
      if (volumeDebounceRef.current !== null) window.clearTimeout(volumeDebounceRef.current);
      if (brightnessDebounceRef.current !== null) window.clearTimeout(brightnessDebounceRef.current);
      if (kbdDebounceRef.current !== null) window.clearTimeout(kbdDebounceRef.current);
    };
  }, []);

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

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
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
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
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
    if (notice) setShowPinPrompt(true);
  }, []);

  const handleToggleMute = useCallback(async () => {
    uiSfx.clickThunk();
    const cur = controlsRef.current;
    const nextMuted = !cur.muted;
    onControlsChange({ ...cur, muted: nextMuted });
    const res = await updateVolumeControl({ muted: nextMuted });
    if (res.ok && res.controls) onControlsChange(res.controls);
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
        if (res.ok && res.controls) onControlsChange(res.controls);
      }, 65);
    },
    [onControlsChange]
  );

  const handleBrightnessSlider = useCallback(
    (rawVal: number) => {
      const cur = controlsRef.current;
      const clamped = Math.max(15, Math.min(100, Math.round(rawVal)));
      onControlsChange({ ...cur, brightnessPercent: clamped });

      if (brightnessDebounceRef.current !== null) window.clearTimeout(brightnessDebounceRef.current);
      brightnessDebounceRef.current = window.setTimeout(async () => {
        brightnessDebounceRef.current = null;
        const res = await updateBrightnessControl({ brightnessPercent: clamped });
        if (res.ok && res.controls) onControlsChange(res.controls);
      }, 65);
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
        if (res.ok && res.controls) onControlsChange(res.controls);
      }, 65);
    },
    [onControlsChange]
  );

  const handleScanWifi = useCallback(
    async (pinOverride?: string) => {
      const pinToUse = pinOverride ?? unlockedPin;
      if (!pinToUse) return;
      setScanningWifi(true);
      setWifiFeedback({ tone: 'info', text: 'Scanning Wi-Fi networks...' });
      const res = await scanWifiNetworks(pinToUse);
      setScanningWifi(false);

      if (res.unauthorized) {
        uiSfx.lockedRattle();
        lockParentWifi(res.error ?? 'Parent PIN required.');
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
        text: merged.length > 0 ? `${merged.length} network${merged.length === 1 ? '' : 's'} found` : 'No networks found.',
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
        setPinError('Enter Parent PIN.');
        setPinShake(true);
        window.setTimeout(() => setPinShake(false), 320);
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
        window.setTimeout(() => setPinShake(false), 320);
        return;
      }

      uiSfx.coinMintFanfare();
      setParentUnlocked(true);
      setUnlockedPin(trimmed);
      setPinInput('');
      setPinError(null);
      setShowPinPrompt(false);
      if (controlsRef.current.wifiEnabled) {
        void handleScanWifi(trimmed);
      } else {
        setWifiFeedback({ tone: 'info', text: 'Wi-Fi setup unlocked.' });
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
    const res = await toggleWifiRadio(unlockedPin, nextEnabled);
    setTogglingWifi(false);

    if (res.unauthorized) {
      uiSfx.lockedRattle();
      lockParentWifi(res.error ?? 'Parent PIN required.');
      return;
    }
    if (res.ok && res.controls) {
      onControlsChange(res.controls);
      if (!res.controls.wifiEnabled) {
        setSelectedSsid(null);
        setNetworks([]);
      } else {
        void handleScanWifi(unlockedPin);
      }
      return;
    }
    if (res.offline) {
      onControlsChange({
        ...cur,
        wifiEnabled: nextEnabled,
        wifiConnected: nextEnabled,
        wifiSsid: nextEnabled ? cur.wifiSsid ?? 'Home-WiFi-5G' : null,
        wifiSignal: nextEnabled ? cur.wifiSignal || 88 : 0,
      });
      setNetworks(nextEnabled ? FALLBACK_WIFI_NETWORKS : []);
    }
  }, [handleScanWifi, lockParentWifi, onControlsChange, unlockedPin]);

  const handleConnectWifi = useCallback(
    async (ssid: string) => {
      if (!unlockedPin) return;
      uiSfx.clickThunk();
      setConnectingSsid(ssid);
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
        setWifiFeedback({ tone: 'ok', text: `Connected to ${ssid}` });
        onNotify?.(`Connected to ${ssid}`);
        return;
      }
      if (res.offline) {
        uiSfx.coinMintFanfare();
        const cur = controlsRef.current;
        onControlsChange({ ...cur, wifiEnabled: true, wifiConnected: true, wifiSsid: ssid });
        setSelectedSsid(null);
        setWifiPassword('');
        onNotify?.(`Connected to ${ssid}`);
        return;
      }
      uiSfx.lockedRattle();
      setWifiFeedback({ tone: 'err', text: res.error ?? `Failed to connect to ${ssid}` });
    },
    [lockParentWifi, onControlsChange, onNotify, unlockedPin, wifiPassword]
  );

  if (!open) return null;

  const clampedVolume = Math.min(controls.volumePercent, controls.maxVolumePercent);
  const volumeDisplay = controls.muted ? 0 : clampedVolume;

  return (
    <div
      ref={popoverRef}
      data-testid="control-center-popover"
      role="dialog"
      aria-label="Control Center"
      onClick={(e) => e.stopPropagation()}
      className="xploreos-control-center xploreos-save-sheet"
    >
      {/* Header (Mock 15) */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '2px 2px 4px',
        }}
      >
        <span style={{ fontSize: 15, fontWeight: 600, color: '#F3F4F6' }}>Control Center</span>
        <SlidersHorizontal size={16} color="#9CA3AF" />
      </div>

      {/* Sound Tile — Wide Crew-Dragon Pill-Track Slider */}
      <div className="xploreos-cc-tile" data-testid="cc-volume-section">
        <div className="xploreos-avionics-slider-row">
          <button
            type="button"
            data-testid="cc-mute-btn"
            aria-label={controls.muted ? 'Unmute sound' : 'Mute sound'}
            onClick={handleToggleMute}
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              border: 'none',
              background: 'transparent',
              color: controls.muted ? '#EF4444' : '#F3C677',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {controls.muted || volumeDisplay === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: '#F3F4F6' }}>Sound</span>
              <span
                data-testid="cc-volume-readout"
                style={{ fontSize: 12, fontWeight: 600, color: '#9CA3AF', fontFamily: 'var(--xplore-font-mono)' }}
              >
                {volumeDisplay}%
              </span>
            </div>
            <input
              type="range"
              data-testid="cc-volume-slider"
              aria-label="Sound volume"
              className="xploreos-avionics-slider"
              min={0}
              max={Math.max(1, controls.maxVolumePercent)}
              step={1}
              value={clampedVolume}
              onChange={(e) => handleVolumeSlider(Number(e.target.value))}
              style={{
                background: sliderTrackBg(
                  clampedVolume,
                  0,
                  Math.max(1, controls.maxVolumePercent),
                  controls.muted ? '#6B7280' : '#EAB354'
                ),
              }}
            />
          </div>
        </div>
      </div>

      {/* Display Tile */}
      <div className="xploreos-cc-tile" data-testid="cc-brightness-section">
        <div className="xploreos-avionics-slider-row">
          <div style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', color: '#F3C677', flexShrink: 0 }}>
            <Sun size={20} />
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: '#F3F4F6' }}>Display</span>
              <span
                data-testid="cc-brightness-readout"
                style={{ fontSize: 12, fontWeight: 600, color: '#9CA3AF', fontFamily: 'var(--xplore-font-mono)' }}
              >
                {controls.brightnessPercent}%
              </span>
            </div>
            <input
              type="range"
              data-testid="cc-brightness-slider"
              aria-label="Display brightness"
              className="xploreos-avionics-slider"
              min={15}
              max={100}
              step={1}
              value={controls.brightnessPercent}
              onChange={(e) => handleBrightnessSlider(Number(e.target.value))}
              style={{
                background: sliderTrackBg(controls.brightnessPercent, 15, 100, '#EAB354'),
              }}
            />
          </div>
        </div>
      </div>

      {/* Keyboard Backlight Tile */}
      <div className="xploreos-cc-tile">
        <div className="xploreos-avionics-slider-row">
          <div style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', color: '#9CA3AF', flexShrink: 0 }}>
            <Keyboard size={20} />
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: '#F3F4F6' }}>Keyboard</span>
              <span
                data-testid="cc-kbd-readout"
                style={{ fontSize: 12, fontWeight: 600, color: '#9CA3AF', fontFamily: 'var(--xplore-font-mono)' }}
              >
                {controls.keyboardBacklightPercent}%
              </span>
            </div>
            <input
              type="range"
              data-testid="cc-kbd-slider"
              aria-label="Keyboard backlight"
              className="xploreos-avionics-slider"
              min={0}
              max={100}
              step={5}
              value={controls.keyboardBacklightPercent}
              onChange={(e) => handleKeyboardGlowSlider(Number(e.target.value))}
              style={{
                background: sliderTrackBg(controls.keyboardBacklightPercent, 0, 100, '#94A3B8'),
              }}
            />
          </div>
        </div>
      </div>

      {/* Night Warmth Full-Tile Toggle (Mock 15) */}
      <button
        type="button"
        data-testid="cc-warm-light-toggle"
        aria-pressed={warmLightEnabled}
        className={`xploreos-night-tile ${warmLightEnabled ? 'active' : ''}`}
        onMouseEnter={() => uiSfx.hoverPop()}
        onClick={() => {
          uiSfx.clickThunk();
          onToggleWarmLight();
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 36,
              height: 36,
              display: 'grid',
              placeItems: 'center',
              color: warmLightEnabled ? '#F59E0B' : '#9CA3AF',
            }}
          >
            <Moon size={20} />
          </div>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: '#F3F4F6' }}>Night Warmth</div>
            <div style={{ fontSize: 12, color: warmLightEnabled ? '#FBBF24' : '#9CA3AF' }}>
              {warmLightEnabled ? 'On' : 'Off'}
            </div>
          </div>
        </div>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: warmLightEnabled ? '#F59E0B' : 'rgba(156, 163, 175, 0.35)',
          }}
        />
      </button>

      {/* Wi-Fi Status Footer Row + PIN-Gated SSID Setup */}
      <div ref={wifiSectionRef} data-testid="cc-wifi-section" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button
          type="button"
          data-testid="cc-parent-wifi-btn"
          onClick={() => {
            uiSfx.clickThunk();
            if (!parentUnlocked) {
              setShowPinPrompt((s) => !s);
              setPinError(null);
              window.requestAnimationFrame(() => pinInputRef.current?.focus());
            }
          }}
          style={{
            width: '100%',
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 12px',
            borderRadius: 11,
            border: '1px solid rgba(255, 255, 255, 0.08)',
            background: 'rgba(20, 25, 34, 0.65)',
            color: '#F3F4F6',
            cursor: 'pointer',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {controls.wifiEnabled ? (
              <Wifi size={16} color={controls.wifiConnected ? '#F3C677' : '#9CA3AF'} />
            ) : (
              <WifiOff size={16} color="#9CA3AF" />
            )}
            <span
              style={{
                fontSize: 13,
                fontWeight: 500,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              Wi-Fi ·{' '}
              <span style={{ color: '#9CA3AF' }}>
                {controls.wifiEnabled && controls.wifiConnected && controls.wifiSsid
                  ? controls.wifiSsid
                  : controls.wifiEnabled
                    ? 'Not Connected'
                    : 'Off'}
              </span>
            </span>
          </div>
          {controls.wifiEnabled && controls.wifiConnected ? (
            <SignalBars signal={controls.wifiSignal} />
          ) : (
            <Lock size={13} color="#9CA3AF" />
          )}
        </button>

        {/* PIN Prompt (only for changing Wi-Fi SSID/password) */}
        {!parentUnlocked && showPinPrompt && (
          <form
            onSubmit={handleUnlockSubmit}
            data-testid="cc-pin-form"
            className={`xploreos-cc-tile ${pinShake ? 'xploreos-card-rattle' : ''}`}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#D1D5DB' }}>Parent PIN for Wi-Fi Setup</span>
              <button
                type="button"
                className="xploreos-menu-item"
                style={{ fontSize: 11.5, padding: '2px 6px' }}
                onClick={() => {
                  setShowPinPrompt(false);
                  setPinInput('');
                  setPinError(null);
                }}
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
                placeholder="PIN"
                className="xploreos-story-input"
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '7px 10px',
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.16)',
                  background: 'rgba(14, 17, 23, 0.85)',
                  color: '#F3F4F6',
                  fontSize: 15,
                  letterSpacing: 4,
                  outline: 'none',
                }}
              />
              <button
                type="submit"
                data-testid="cc-pin-unlock-btn"
                disabled={pinBusy}
                className="xploreos-pill-btn xploreos-pill-green"
              >
                {pinBusy ? '...' : 'Unlock'}
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  className="xploreos-keypad-btn"
                  onClick={() => {
                    uiSfx.clickThunk();
                    setPinError(null);
                    setPinInput((p) => (p.length < 8 ? `${p}${d}` : p));
                  }}
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                className="xploreos-keypad-btn"
                onClick={() => {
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
                onClick={() => {
                  uiSfx.clickThunk();
                  setPinInput((p) => (p.length < 8 ? `${p}0` : p));
                }}
              >
                0
              </button>
              <button
                type="button"
                className="xploreos-keypad-btn"
                onClick={() => setPinInput((p) => p.slice(0, -1))}
              >
                ⌫
              </button>
            </div>
            {pinError && (
              <div data-testid="cc-pin-error" style={{ fontSize: 12, color: '#FCA5A5' }}>
                {pinError}
              </div>
            )}
          </form>
        )}

        {/* Parent-Unlocked Wi-Fi Network Manager */}
        {parentUnlocked && (
          <div data-testid="cc-wifi-unlocked-panel" className="xploreos-cc-tile">
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" data-testid="cc-parent-lock-btn" className="xploreos-pill-btn" onClick={() => lockParentWifi()}>
                Lock
              </button>
              <button
                type="button"
                data-testid="cc-wifi-radio-toggle"
                disabled={togglingWifi}
                className={`xploreos-pill-btn ${controls.wifiEnabled ? 'xploreos-pill-green' : 'xploreos-pill-amber'}`}
                onClick={handleToggleWifiRadio}
              >
                {controls.wifiEnabled ? 'Wi-Fi On' : 'Wi-Fi Off'}
              </button>
              <button
                type="button"
                data-testid="cc-wifi-scan-btn"
                disabled={scanningWifi || !controls.wifiEnabled}
                className="xploreos-pill-btn"
                style={{ marginLeft: 'auto' }}
                onClick={() => void handleScanWifi()}
              >
                <RefreshCw size={12} />
                {scanningWifi ? 'Scanning' : 'Scan'}
              </button>
            </div>

            {wifiFeedback && (
              <div
                data-testid="cc-wifi-feedback"
                style={{
                  fontSize: 12,
                  color: wifiFeedback.tone === 'ok' ? '#6EE7B7' : wifiFeedback.tone === 'err' ? '#FCA5A5' : '#FDE68A',
                }}
              >
                {wifiFeedback.text}
              </div>
            )}

            {controls.wifiEnabled && (
              <div
                data-testid="cc-wifi-network-list"
                style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 170, overflowY: 'auto' }}
              >
                {networks.map((net) => {
                  const isConnected = Boolean(controls.wifiConnected && controls.wifiSsid === net.ssid);
                  const isSelected = selectedSsid === net.ssid;
                  return (
                    <div key={net.ssid} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <button
                        type="button"
                        data-testid={`cc-wifi-ssid-${net.ssid}`}
                        className={`xploreos-wifi-row ${isConnected ? 'connected' : isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          if (isConnected) return;
                          setSelectedSsid((prev) => (prev === net.ssid ? null : net.ssid));
                          setWifiPassword('');
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                          <SignalBars signal={net.signal} />
                          <span style={{ fontSize: 12.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {net.ssid}
                          </span>
                        </div>
                        <span style={{ fontSize: 11, color: isConnected ? '#34D399' : '#9CA3AF' }}>
                          {isConnected ? 'Connected' : isSelected ? '▲' : 'Join'}
                        </span>
                      </button>

                      {isSelected && !isConnected && (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input
                            type="password"
                            data-testid="cc-wifi-password-input"
                            value={wifiPassword}
                            onChange={(e) => setWifiPassword(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleConnectWifi(net.ssid);
                              }
                            }}
                            placeholder="Wi-Fi password"
                            style={{
                              flex: 1,
                              minWidth: 0,
                              padding: '6px 9px',
                              borderRadius: 8,
                              border: '1px solid rgba(56,189,248,0.45)',
                              background: 'rgba(14, 17, 23, 0.9)',
                              color: '#F3F4F6',
                              fontSize: 12.5,
                              outline: 'none',
                            }}
                          />
                          <button
                            type="button"
                            data-testid="cc-wifi-connect-btn"
                            disabled={connectingSsid === net.ssid}
                            className="xploreos-pill-btn xploreos-pill-green"
                            onClick={() => void handleConnectWifi(net.ssid)}
                          >
                            {connectingSsid === net.ssid ? '...' : 'Connect'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
