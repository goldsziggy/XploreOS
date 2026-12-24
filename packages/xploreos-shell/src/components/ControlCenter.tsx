import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  PIN_KEYPAD_CELLS,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  applyPinKeyAction,
  mapKeyboardEventToPinAction,
  type DeviceControlsState,
  type GamepadsState,
  type PinKeypadKey,
  type WifiNetwork,
} from '@xploreos/shared';
import {
  Bluetooth,
  BluetoothOff,
  BookOpen,
  Command,
  Gamepad2,
  Keyboard,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  Trash2,
  Usb,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  connectWifiNetwork,
  disconnectBluetoothGamepad,
  FALLBACK_GAMEPADS_STATE,
  FALLBACK_WIFI_NETWORKS,
  fetchGamepads,
  forgetBluetoothGamepad,
  pairBluetoothGamepad,
  scanBluetoothGamepads,
  scanWifiNetworks,
  setBluetoothPower,
  toggleWifiRadio,
  updateBrightnessControl,
  updateVolumeControl,
  verifyParentPin,
} from '../utils/api';
import { useCapabilities } from '../context/TransportContext';
import { uiSfx } from '../utils/sound-fx';

export interface ControlCenterProps {
  open: boolean;
  controls: DeviceControlsState;
  warmLightEnabled: boolean;
  macKeyboardMode: boolean;
  readAloudEnabled?: boolean;
  gamepads?: GamepadsState;
  browserGamepadNames?: string[];
  initialSection?: 'default' | 'wifi' | 'controllers';
  openNonce?: number;
  triggerContainerRef?: React.RefObject<HTMLElement | null>;
  onControlsChange: (next: DeviceControlsState) => void;
  onGamepadsChange?: (next: GamepadsState) => void;
  onToggleWarmLight: () => void;
  onToggleMacKeyboardMode: () => void;
  onToggleReadAloud?: () => void;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

function sliderPctStyle(value: number, min: number, max: number): React.CSSProperties {
  const span = Math.max(1, max - min);
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  return { '--slider-pct': `${pct.toFixed(1)}%` } as React.CSSProperties;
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
  macKeyboardMode,
  readAloudEnabled,
  gamepads: externalGamepads,
  browserGamepadNames = [],
  initialSection = 'default',
  openNonce = 0,
  triggerContainerRef,
  onControlsChange,
  onGamepadsChange,
  onToggleWarmLight,
  onToggleMacKeyboardMode,
  onToggleReadAloud,
  onClose,
  onNotify,
}) => {
  const capabilities = useCapabilities();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const wifiSectionRef = useRef<HTMLDivElement | null>(null);
  const controllersSectionRef = useRef<HTMLDivElement | null>(null);
  const pinFormRef = useRef<HTMLFormElement | null>(null);
  const controlsRef = useRef<DeviceControlsState>(controls);
  controlsRef.current = controls;

  const [internalReadAloud, setInternalReadAloud] = useState(true);
  const effectiveReadAloud = readAloudEnabled ?? internalReadAloud;

  const volumeDebounceRef = useRef<number | null>(null);
  const brightnessDebounceRef = useRef<number | null>(null);
  const kbdDebounceRef = useRef<number | null>(null);

  // Parent-PIN Wi-Fi Setup State (strictly for changing Wi-Fi SSID/password)
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [wifiPanelOpen, setWifiPanelOpen] = useState(false);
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

  // USB & Bluetooth Gamepads (8BitDo / Xbox / Switch / PS / Generic HID)
  const [localGamepads, setLocalGamepads] = useState<GamepadsState>(externalGamepads ?? FALLBACK_GAMEPADS_STATE);
  const [showControllersPanel, setShowControllersPanel] = useState(false);
  const [btBusy, setBtBusy] = useState(false);
  const [pairingMac, setPairingMac] = useState<string | null>(null);
  const [gamepadFeedback, setGamepadFeedback] = useState<{ tone: 'info' | 'ok' | 'err'; text: string } | null>(null);
  const gpState = externalGamepads ?? localGamepads;

  const updateGpState = useCallback(
    (next: GamepadsState) => {
      setLocalGamepads(next);
      onGamepadsChange?.(next);
    },
    [onGamepadsChange]
  );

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
      setWifiPanelOpen(false);
      setPinInput('');
      setPinError(null);
      setPinShake(false);
      setParentUnlocked(false);
      setUnlockedPin('');
      setSelectedSsid(null);
      setWifiPassword('');
      setWifiFeedback(null);
      setShowControllersPanel(false);
      setGamepadFeedback(null);
      return;
    }

    // Refresh connected USB & Bluetooth controllers whenever Control Center opens
    void fetchGamepads(false).then((res) => {
      if (res.ok && res.gamepads) updateGpState(res.gamepads);
    });

    if (initialSection === 'controllers') {
      setShowControllersPanel(true);
      window.requestAnimationFrame(() => {
        controllersSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    } else if (initialSection === 'wifi') {
      setShowPinPrompt(true);
      setWifiPanelOpen(true);
      window.requestAnimationFrame(() => {
        wifiSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        pinFormRef.current?.focus();
      });
    }
  }, [open, initialSection, openNonce, updateGpState]);

  // While scanning for Bluetooth controllers, poll fresh discovered devices cleanly every 2.5s
  useEffect(() => {
    if (!open || !showControllersPanel || !gpState.scanning) return;
    const id = window.setInterval(() => {
      void fetchGamepads(true).then((res) => {
        if (res.ok && res.gamepads) updateGpState(res.gamepads);
      });
    }, 2500);
    return () => window.clearInterval(id);
  }, [gpState.scanning, open, showControllersPanel, updateGpState]);

  const handleToggleBluetooth = useCallback(async () => {
    uiSfx.clickThunk();
    setBtBusy(true);
    const res = await setBluetoothPower(!gpState.bluetoothPowered);
    setBtBusy(false);
    if (res.ok && res.gamepads) {
      updateGpState(res.gamepads);
    }
  }, [gpState.bluetoothPowered, updateGpState]);

  const handleToggleGamepadScan = useCallback(async () => {
    uiSfx.clickThunk();
    setBtBusy(true);
    const action = gpState.scanning ? 'stop' : 'start';
    setGamepadFeedback(
      action === 'start'
        ? { tone: 'info', text: 'Scanning for 8BitDo & Bluetooth gamepads (18s)...' }
        : null
    );
    const res = await scanBluetoothGamepads(action);
    setBtBusy(false);
    if (res.ok && res.gamepads) {
      updateGpState(res.gamepads);
    }
  }, [gpState.scanning, updateGpState]);

  const handlePairGamepad = useCallback(
    async (mac: string, name: string) => {
      uiSfx.clickThunk();
      setPairingMac(mac);
      setGamepadFeedback({ tone: 'info', text: `Pairing ${name}...` });
      const res = await pairBluetoothGamepad(mac);
      setPairingMac(null);
      if (res.gamepads) updateGpState(res.gamepads);
      if (res.ok) {
        uiSfx.coinMintFanfare();
        setGamepadFeedback({ tone: 'ok', text: `Connected ${name}!` });
        onNotify?.(`Controller paired: ${name}`);
      } else {
        uiSfx.lockedRattle();
        setGamepadFeedback({ tone: 'err', text: res.error ?? `Could not pair ${name}. Hold Pair button and retry.` });
      }
    },
    [onNotify, updateGpState]
  );

  const handleDisconnectGamepad = useCallback(
    async (mac: string) => {
      uiSfx.clickThunk();
      const res = await disconnectBluetoothGamepad(mac);
      if (res.ok && res.gamepads) updateGpState(res.gamepads);
    },
    [updateGpState]
  );

  const handleForgetGamepad = useCallback(
    async (mac: string) => {
      uiSfx.clickThunk();
      const res = await forgetBluetoothGamepad(mac);
      if (res.ok && res.gamepads) updateGpState(res.gamepads);
    },
    [updateGpState]
  );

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
    if (notice) {
      setShowPinPrompt(true);
      setWifiPanelOpen(true);
    } else {
      setWifiPanelOpen(false);
    }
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

  const handleUnlockWithPin = useCallback(
    async (candidatePin: string) => {
      const trimmed = candidatePin.trim();
      if (trimmed.length < PIN_MIN_LENGTH) {
        uiSfx.lockedRattle();
        setPinError(`Enter at least ${PIN_MIN_LENGTH} digits.`);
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
        setPinInput('');
        setPinError(res.error ?? 'Incorrect Parent PIN.');
        setPinShake(true);
        window.setTimeout(() => setPinShake(false), 320);
        return;
      }

      uiSfx.coinMintFanfare();
      setParentUnlocked(true);
      setWifiPanelOpen(true);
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
    [handleScanWifi]
  );

  const handleUnlockSubmit = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      await handleUnlockWithPin(pinInput);
    },
    [handleUnlockWithPin, pinInput]
  );

  const handlePinKeyAction = useCallback(
    (action: PinKeypadKey | 'cancel') => {
      if (pinBusy) return;
      if (action === 'cancel') {
        setShowPinPrompt(false);
        setWifiPanelOpen(false);
        setPinInput('');
        setPinError(null);
        return;
      }
      uiSfx.clickThunk();
      setPinError(null);
      const next = applyPinKeyAction(pinInput, action, {
        minLength: PIN_MIN_LENGTH,
        maxLength: PIN_MAX_LENGTH,
      });
      setPinInput(next.pin);
      if (action === 'submit') {
        if (next.shouldSubmit) {
          void handleUnlockWithPin(next.pin);
        } else {
          uiSfx.lockedRattle();
          setPinError(`Enter at least ${PIN_MIN_LENGTH} digits.`);
          setPinShake(true);
          window.setTimeout(() => setPinShake(false), 320);
        }
      }
    },
    [handleUnlockWithPin, pinBusy, pinInput]
  );

  // Full physical keyboard support for the 3x4 Wi-Fi Parent PIN keypad
  useEffect(() => {
    if (!open || parentUnlocked || !showPinPrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const mapped = mapKeyboardEventToPinAction(e.key);
      if (!mapped) return;
      e.preventDefault();
      e.stopPropagation();
      handlePinKeyAction(mapped);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handlePinKeyAction, open, parentUnlocked, showPinPrompt]);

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
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '2px 2px 4px',
        }}
      >
        <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--xplore-text-primary)' }}>Control Center</span>
        <SlidersHorizontal size={16} color="var(--xplore-text-muted)" />
      </div>

      {/* Sound Tile */}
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
              color: controls.muted ? 'var(--xplore-semantic-stop)' : 'var(--xplore-text-primary)',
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
              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--xplore-text-primary)' }}>Sound</span>
              <span
                data-testid="cc-volume-readout"
                style={{ fontSize: 12, fontWeight: 600, color: 'var(--xplore-text-muted)', fontFamily: 'var(--xplore-font-mono)' }}
              >
                {volumeDisplay}%
              </span>
            </div>
            <input
              type="range"
              data-testid="cc-volume-slider"
              aria-label="Sound volume"
              className={`xploreos-avionics-slider sound ${controls.muted ? 'muted' : ''}`}
              min={0}
              max={Math.max(1, controls.maxVolumePercent)}
              step={1}
              value={clampedVolume}
              onChange={(e) => handleVolumeSlider(Number(e.target.value))}
              style={sliderPctStyle(clampedVolume, 0, Math.max(1, controls.maxVolumePercent))}
            />
          </div>
        </div>
      </div>

      {/* Display Tile */}
      <div className="xploreos-cc-tile" data-testid="cc-brightness-section">
        <div className="xploreos-avionics-slider-row">
          <div style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', color: 'var(--xplore-text-primary)', flexShrink: 0 }}>
            <Sun size={20} />
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--xplore-text-primary)' }}>Display</span>
              <span
                data-testid="cc-brightness-readout"
                style={{ fontSize: 12, fontWeight: 600, color: 'var(--xplore-text-muted)', fontFamily: 'var(--xplore-font-mono)' }}
              >
                {controls.brightnessPercent}%
              </span>
            </div>
            <input
              type="range"
              data-testid="cc-brightness-slider"
              aria-label="Display brightness"
              className="xploreos-avionics-slider display"
              min={15}
              max={100}
              step={1}
              value={controls.brightnessPercent}
              onChange={(e) => handleBrightnessSlider(Number(e.target.value))}
              style={sliderPctStyle(controls.brightnessPercent, 15, 100)}
            />
          </div>
        </div>
      </div>

      {/* Keyboard Backlight Tile */}
      <div className="xploreos-cc-tile">
        <div className="xploreos-avionics-slider-row">
          <div style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', color: 'var(--xplore-text-muted)', flexShrink: 0 }}>
            <Keyboard size={20} />
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--xplore-text-primary)' }}>Keyboard</span>
              <span
                data-testid="cc-kbd-readout"
                style={{ fontSize: 12, fontWeight: 600, color: 'var(--xplore-text-muted)', fontFamily: 'var(--xplore-font-mono)' }}
              >
                {controls.keyboardBacklightPercent}%
              </span>
            </div>
            <input
              type="range"
              data-testid="cc-kbd-slider"
              aria-label="Keyboard backlight"
              className="xploreos-avionics-slider keyboard"
              min={0}
              max={100}
              step={5}
              value={controls.keyboardBacklightPercent}
              onChange={(e) => handleKeyboardGlowSlider(Number(e.target.value))}
              style={sliderPctStyle(controls.keyboardBacklightPercent, 0, 100)}
            />
          </div>
        </div>
      </div>

      {/* 2×2 Squircle Quick Toggle-Box Grid */}
      <div data-testid="cc-quick-grid" className="xploreos-cc-quick-grid">
        {/* 1. Night Warmth */}
        <button
          type="button"
          data-testid="cc-warm-light-toggle"
          aria-pressed={warmLightEnabled}
          className={`xploreos-cc-toggle-box ${warmLightEnabled ? 'active-warn' : ''}`}
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => {
            uiSfx.clickThunk();
            onToggleWarmLight();
          }}
        >
          <span className="xploreos-cc-toggle-label">Night Warmth</span>
          <div className="xploreos-cc-toggle-foot">
            <span className={`xploreos-cc-icon-sq ${warmLightEnabled ? 'accent-amber' : ''}`} aria-hidden="true">
              <Moon size={14} />
            </span>
            <span className={`xploreos-cc-status-pill ${warmLightEnabled ? 'tone-warn' : ''}`}>
              {warmLightEnabled ? 'ON' : 'OFF'}
            </span>
          </div>
        </button>

        {/* 2. Mac Keys ⌘ */}
        <button
          type="button"
          data-testid="control-center-mac-keys-toggle"
          aria-pressed={macKeyboardMode}
          className={`xploreos-cc-toggle-box ${macKeyboardMode ? 'active-sky' : ''}`}
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => {
            uiSfx.clickThunk();
            onToggleMacKeyboardMode();
          }}
        >
          <span className="xploreos-cc-toggle-label">Mac Keys ⌘</span>
          <div className="xploreos-cc-toggle-foot">
            <span className={`xploreos-cc-icon-sq ${macKeyboardMode ? 'accent-sky' : ''}`} aria-hidden="true">
              <Command size={14} />
            </span>
            <span className={`xploreos-cc-status-pill ${macKeyboardMode ? 'tone-sky' : ''}`}>
              {macKeyboardMode ? 'ON' : 'OFF'}
            </span>
          </div>
        </button>

        {/* 3. Read Aloud */}
        <button
          type="button"
          data-testid="cc-read-aloud-toggle"
          aria-pressed={effectiveReadAloud}
          className={`xploreos-cc-toggle-box ${effectiveReadAloud ? 'active-ok' : ''}`}
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => {
            uiSfx.clickThunk();
            if (onToggleReadAloud) {
              onToggleReadAloud();
            } else {
              setInternalReadAloud((prev) => {
                const next = !prev;
                onNotify?.(next ? 'Read Aloud turned on' : 'Read Aloud turned off');
                return next;
              });
            }
          }}
        >
          <span className="xploreos-cc-toggle-label">Read Aloud</span>
          <div className="xploreos-cc-toggle-foot">
            <span className={`xploreos-cc-icon-sq ${effectiveReadAloud ? 'accent-purple' : ''}`} aria-hidden="true">
              <BookOpen size={14} />
            </span>
            <span className={`xploreos-cc-status-pill ${effectiveReadAloud ? 'tone-ok' : ''}`}>
              {effectiveReadAloud ? 'ON' : 'OFF'}
            </span>
          </div>
        </button>

        {/* 4. Wi-Fi (Tap to expand PIN gate / Wi-Fi manager below) */}
        <button
          type="button"
          data-testid="cc-parent-wifi-btn"
          aria-expanded={(!parentUnlocked && showPinPrompt) || (parentUnlocked && wifiPanelOpen)}
          className={`xploreos-cc-toggle-box ${controls.wifiEnabled && controls.wifiConnected ? 'active-ok' : ''}`}
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => {
            uiSfx.clickThunk();
            if (!parentUnlocked) {
              setShowPinPrompt((prev) => {
                const next = !prev;
                setWifiPanelOpen(next);
                setPinError(null);
                if (next) {
                  window.requestAnimationFrame(() => {
                    wifiSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    pinFormRef.current?.focus();
                  });
                }
                return next;
              });
            } else {
              setWifiPanelOpen((prev) => !prev);
            }
          }}
        >
          <span className="xploreos-cc-toggle-label">Wi-Fi</span>
          <div className="xploreos-cc-toggle-foot">
            <span
              className={`xploreos-cc-icon-sq ${
                controls.wifiEnabled && controls.wifiConnected ? 'accent-emerald' : controls.wifiEnabled ? 'accent-amber' : ''
              }`}
              aria-hidden="true"
            >
              {controls.wifiEnabled ? <Wifi size={14} /> : <WifiOff size={14} />}
            </span>
            <span
              className={`xploreos-cc-status-pill ${
                controls.wifiEnabled && controls.wifiConnected ? 'tone-ok' : controls.wifiEnabled ? 'tone-warn' : ''
              }`}
              title={controls.wifiEnabled && controls.wifiConnected && controls.wifiSsid ? controls.wifiSsid : undefined}
            >
              {controls.wifiEnabled && controls.wifiConnected && controls.wifiSsid
                ? controls.wifiSsid
                : controls.wifiEnabled
                  ? 'Setup'
                  : 'Off'}
            </span>
          </div>
        </button>
      </div>

      {/* Expandable Wi-Fi PIN Gate (3×4 Tactile Squircle Keypad) & Network Manager */}
      {((!parentUnlocked && showPinPrompt) || (parentUnlocked && wifiPanelOpen)) && (
        <div ref={wifiSectionRef} data-testid="cc-wifi-section" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* PIN Prompt (only for changing Wi-Fi SSID/password) */}
          {!parentUnlocked && showPinPrompt && (
            <form
              ref={pinFormRef}
              tabIndex={-1}
              onSubmit={handleUnlockSubmit}
              data-testid="cc-pin-form"
              className={`xploreos-cc-tile ${pinShake ? 'xploreos-card-rattle' : ''}`}
              style={{ outline: 'none', gap: 10 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--xplore-text-secondary)' }}>
                  Parent PIN · Wi-Fi Setup
                </span>
                <button
                  type="button"
                  className="xploreos-pill-btn"
                  style={{ fontSize: 11.5, padding: '3px 9px' }}
                  onClick={() => handlePinKeyAction('cancel')}
                >
                  Cancel
                </button>
              </div>

              {/* Top PIN Dots */}
              <div
                data-testid="cc-pin-dots"
                className="xploreos-cc-pin-dots"
                role="status"
                aria-label={`${pinInput.length} PIN digits entered`}
              >
                {Array.from({ length: Math.max(PIN_MIN_LENGTH, Math.min(PIN_MAX_LENGTH, pinInput.length)) }, (_, i) => (
                  <span
                    key={i}
                    className={`xploreos-cc-pin-dot ${i < pinInput.length ? 'filled' : ''}`}
                    aria-hidden="true"
                  />
                ))}
              </div>

              {/* Unified 3×4 Tactile Squircle Keypad */}
              <div data-testid="cc-pin-keypad" className="xploreos-cc-keypad">
                {PIN_KEYPAD_CELLS.map((cell) => {
                  const isSubmit = cell.kind === 'submit';
                  const isAction = cell.kind === 'action';
                  const isReady = isSubmit && pinInput.length >= PIN_MIN_LENGTH;
                  return (
                    <button
                      key={cell.key}
                      type={isSubmit ? 'submit' : 'button'}
                      data-testid={`cc-pin-key-${cell.key}`}
                      aria-label={cell.ariaLabel}
                      disabled={pinBusy || (isAction && pinInput.length === 0)}
                      className={`xploreos-keypad-btn ${isAction ? 'is-action' : ''} ${
                        isSubmit ? `is-submit ${isReady ? 'ready' : ''}` : ''
                      }`}
                      onClick={(e) => {
                        if (isSubmit) {
                          e.preventDefault();
                        }
                        handlePinKeyAction(cell.key);
                      }}
                    >
                      {isSubmit && pinBusy ? '…' : cell.label}
                    </button>
                  );
                })}
              </div>

              {pinError && (
                <div
                  data-testid="cc-pin-error"
                  role="alert"
                  style={{ fontSize: 12, fontWeight: 600, color: 'var(--xplore-semantic-stop)', textAlign: 'center' }}
                >
                  {pinError}
                </div>
              )}
            </form>
          )}

          {/* Parent-Unlocked Wi-Fi Network Manager */}
          {parentUnlocked && wifiPanelOpen && (
            <div data-testid="cc-wifi-unlocked-panel" className="xploreos-cc-tile">
              {capabilities.isWebDemo ? (
                <div style={{ fontSize: 12.5, opacity: 0.8 }}>
                  Hardware Appliance Only — Wi-Fi SSID mutations are disabled in the public web demo.
                </div>
              ) : (
              <>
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
                    color:
                      wifiFeedback.tone === 'ok'
                        ? 'var(--xplore-semantic-ok)'
                        : wifiFeedback.tone === 'err'
                          ? 'var(--xplore-semantic-stop)'
                          : 'var(--xplore-semantic-warn)',
                  }}
                >
                  {wifiFeedback.text}
                </div>
              )}

              {controls.wifiEnabled && (
                <div
                  data-testid="cc-wifi-network-list"
                  style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 196, overflowY: 'auto' }}
                >
                  {networks.map((net) => {
                    const isConnected = Boolean(controls.wifiConnected && controls.wifiSsid === net.ssid);
                    const isSelected = selectedSsid === net.ssid;
                    return (
                      <div key={net.ssid} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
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
                            <span style={{ fontSize: 12.5, fontWeight: 650, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {net.ssid}
                            </span>
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 700, color: isConnected ? 'var(--xplore-semantic-ok)' : 'var(--xplore-text-muted)' }}>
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
                                padding: '7px 10px',
                                borderRadius: 10,
                                border: '1px solid var(--xplore-accent-cyan)',
                                background: 'var(--xplore-surface-input)',
                                color: 'var(--xplore-text-primary)',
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
              </>
              )}
            </div>
          )}
        </div>
      )}

      {/* USB & Bluetooth Gamepads (8BitDo, Switch, Xbox, PS, Generic HID) */}
      <div ref={controllersSectionRef} data-testid="cc-controllers-section" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button
          type="button"
          data-testid="cc-controllers-toggle-btn"
          className="xploreos-cc-wifi-btn"
          onClick={() => {
            uiSfx.clickThunk();
            setShowControllersPanel((prev) => {
              const next = !prev;
              if (next) {
                void fetchGamepads(true).then((res) => {
                  if (res.ok && res.gamepads) updateGpState(res.gamepads);
                });
              }
              return next;
            });
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <Gamepad2
              size={16}
              color={
                gpState.connectedCount > 0 || browserGamepadNames.length > 0
                  ? 'var(--xplore-semantic-ok)'
                  : 'var(--xplore-text-muted)'
              }
            />
            <span
              style={{
                fontSize: 13,
                fontWeight: 600,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              Controllers ·{' '}
              <span style={{ color: 'var(--xplore-text-muted)', fontWeight: 500 }}>
                {gpState.connectedCount > 0
                  ? `${gpState.connectedCount} Connected`
                  : browserGamepadNames.length > 0
                    ? `${browserGamepadNames.length} Ready`
                    : gpState.bluetoothPowered
                      ? 'USB & Bluetooth Ready'
                      : 'Bluetooth Off'}
              </span>
            </span>
          </div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color:
                gpState.connectedCount > 0 || browserGamepadNames.length > 0
                  ? 'var(--xplore-semantic-ok)'
                  : 'var(--xplore-accent-cyan)',
            }}
          >
            {showControllersPanel ? '▲' : 'Pair 8BitDo'}
          </span>
        </button>

        {showControllersPanel && (
          <div data-testid="cc-controllers-panel" className="xploreos-cc-tile" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                data-testid="cc-bt-power-btn"
                disabled={btBusy}
                className={`xploreos-pill-btn ${gpState.bluetoothPowered ? 'xploreos-pill-green' : 'xploreos-pill-amber'}`}
                onClick={() => void handleToggleBluetooth()}
              >
                {gpState.bluetoothPowered ? <Bluetooth size={12} /> : <BluetoothOff size={12} />}
                {gpState.bluetoothPowered ? 'BT On' : 'BT Off'}
              </button>
              <button
                type="button"
                data-testid="cc-bt-scan-btn"
                disabled={btBusy}
                className={`xploreos-pill-btn ${gpState.scanning ? 'xploreos-pill-amber' : ''}`}
                style={{ marginLeft: 'auto' }}
                onClick={() => void handleToggleGamepadScan()}
              >
                <RefreshCw size={12} />
                {gpState.scanning ? 'Stop Scan' : 'Pair 8BitDo / BT'}
              </button>
            </div>

            <div style={{ fontSize: 11, color: 'var(--xplore-text-muted)', lineHeight: 1.35 }}>
              Plug in USB anytime, or hold <strong>Pair</strong> on your 8BitDo (X-Input or Switch mode) until LEDs blink, then click <strong>Pair 8BitDo / BT</strong>.
            </div>

            {gamepadFeedback && (
              <div
                data-testid="cc-gamepad-feedback"
                style={{
                  fontSize: 11.5,
                  color:
                    gamepadFeedback.tone === 'ok'
                      ? 'var(--xplore-semantic-ok)'
                      : gamepadFeedback.tone === 'err'
                        ? 'var(--xplore-semantic-stop)'
                        : 'var(--xplore-semantic-warn)',
                }}
              >
                {gamepadFeedback.text}
              </div>
            )}

            {/* Connected & Paired Controllers */}
            {gpState.controllers.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {gpState.controllers.map((pad) => (
                  <div
                    key={pad.id}
                    data-testid={`cc-gamepad-${pad.id}`}
                    className={`xploreos-wifi-row ${pad.connected ? 'connected' : ''}`}
                    style={{ cursor: 'default', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                      {pad.connection === 'usb' ? (
                        <Usb size={13} color="var(--xplore-semantic-ok)" />
                      ) : (
                        <Bluetooth size={13} color={pad.connected ? 'var(--xplore-semantic-ok)' : 'var(--xplore-text-muted)'} />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {pad.name}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--xplore-text-muted)' }}>
                          {pad.connection === 'usb' ? 'USB Plugged In' : pad.connected ? 'Bluetooth Connected' : 'Paired'}
                          {pad.batteryPercent !== null ? ` · ${pad.batteryPercent}%` : ''}
                        </div>
                      </div>
                    </div>
                    {pad.connection === 'bluetooth' && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {pad.connected ? (
                          <button
                            type="button"
                            className="xploreos-pill-btn"
                            style={{ fontSize: 10.5, padding: '2px 7px' }}
                            onClick={() => void handleDisconnectGamepad(pad.id)}
                          >
                            Disconnect
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-green"
                            style={{ fontSize: 10.5, padding: '2px 7px' }}
                            disabled={pairingMac === pad.id}
                            onClick={() => void handlePairGamepad(pad.id, pad.name)}
                          >
                            {pairingMac === pad.id ? '...' : 'Connect'}
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Forget ${pad.name}`}
                          className="xploreos-pill-btn"
                          style={{ padding: '3px 5px' }}
                          onClick={() => void handleForgetGamepad(pad.id)}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Newly Discovered Bluetooth Gamepads */}
            {gpState.discovered.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--xplore-text-muted)', textTransform: 'uppercase' }}>
                  Nearby Gamepads
                </div>
                {gpState.discovered.map((pad) => (
                  <div
                    key={pad.id}
                    data-testid={`cc-gamepad-discovered-${pad.id}`}
                    className="xploreos-wifi-row"
                    style={{ cursor: 'default', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {pad.name}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--xplore-text-muted)' }}>
                        {pad.vendor || 'Bluetooth'} · {pad.id}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`cc-gamepad-pair-${pad.id}`}
                      disabled={pairingMac === pad.id}
                      className="xploreos-pill-btn xploreos-pill-green"
                      style={{ fontSize: 11, padding: '3px 9px' }}
                      onClick={() => void handlePairGamepad(pad.id, pad.name)}
                    >
                      {pairingMac === pad.id ? 'Pairing...' : 'Pair'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
