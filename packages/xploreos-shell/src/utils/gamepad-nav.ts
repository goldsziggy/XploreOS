/**
 * Zero-Idle-CPU W3C Gamepad API Navigator for XploreOS Shell.
 * Supports USB & Bluetooth controllers (8BitDo X-Input / Switch / D-Input / macOS,
 * Xbox, PlayStation, Nintendo Pro, Logitech, Generic HID).
 *
 * Performance Guardrail:
 * - Zero timers or rAF loops run when no gamepad is connected (0.00% idle CPU).
 * - Automatically pauses shell key dispatch when an active game <iframe> is focused
 *   so games receive clean native Gamepad API + SDK input without double-events.
 */

export interface ConnectedBrowserGamepad {
  index: number;
  id: string;
  label: string;
}

export function cleanGamepadLabel(rawId: string): string {
  const cleaned = rawId
    .replace(/\((?:STANDARD GAMEPAD )?Vendor:\s*[0-9a-f]+\s+Product:\s*[0-9a-f]+\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'USB / Bluetooth Gamepad';
}

export function listBrowserGamepads(): ConnectedBrowserGamepad[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  const pads = navigator.getGamepads();
  const out: ConnectedBrowserGamepad[] = [];
  for (let i = 0; i < pads.length; i += 1) {
    const p = pads[i];
    if (p && p.connected) {
      out.push({ index: p.index, id: p.id, label: cleanGamepadLabel(p.id) });
    }
  }
  return out;
}

function dispatchSyntheticKey(key: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const active = document.activeElement;
  // Let focused game iframes handle their own native Gamepad API / SDK bridge
  if (active instanceof HTMLIFrameElement) return;
  const target: EventTarget = active && active !== document.body ? active : window;
  const init: KeyboardEventInit = { key, bubbles: true, cancelable: true };
  target.dispatchEvent(new KeyboardEvent('keydown', init));
  target.dispatchEvent(new KeyboardEvent('keyup', init));
}

export function installShellGamepadNav(opts?: {
  onChange?: (pads: ConnectedBrowserGamepad[]) => void;
  onConnectToast?: (label: string) => void;
}): () => void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return () => {};
  }

  let rafId: number | null = null;
  const prevButtons = new Map<number, boolean[]>();
  const dirHoldStart = new Map<string, number>();
  const dirLastRepeat = new Map<string, number>();

  const DEADZONE = 0.48;
  const INITIAL_REPEAT_MS = 300;
  const REPEAT_INTERVAL_MS = 120;

  const fireDir = (key: string, pressed: boolean, now: number) => {
    if (!pressed) {
      dirHoldStart.delete(key);
      dirLastRepeat.delete(key);
      return;
    }
    const start = dirHoldStart.get(key);
    if (start === undefined) {
      dirHoldStart.set(key, now);
      dirLastRepeat.set(key, now);
      dispatchSyntheticKey(key);
      return;
    }
    const last = dirLastRepeat.get(key) ?? start;
    if (now - start >= INITIAL_REPEAT_MS && now - last >= REPEAT_INTERVAL_MS) {
      dirLastRepeat.set(key, now);
      dispatchSyntheticKey(key);
    }
  };

  const shouldPausePolling = () => {
    if (typeof document === 'undefined') return false;
    if (document.hidden) return true;
    return document.activeElement?.tagName === 'IFRAME';
  };

  const poll = () => {
    if (shouldPausePolling()) {
      rafId = null;
      return;
    }
    const pads = navigator.getGamepads();
    let anyConnected = false;
    const now = performance.now();

    for (let i = 0; i < pads.length; i += 1) {
      const pad = pads[i];
      if (!pad || !pad.connected) {
        prevButtons.delete(i);
        continue;
      }
      anyConnected = true;

      const btns = pad.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.5)));
      const prev = prevButtons.get(i) ?? [];
      prevButtons.set(i, btns);

      const justPressed = (idx: number) => Boolean(btns[idx] && !prev[idx]);

      // Directional inputs: D-Pad buttons 12-15 + Left Stick axes 0/1
      const axX = pad.axes[0] ?? 0;
      const axY = pad.axes[1] ?? 0;
      fireDir(`pad${i}:ArrowUp`, Boolean(btns[12]) || axY < -DEADZONE, now);
      fireDir(`pad${i}:ArrowDown`, Boolean(btns[13]) || axY > DEADZONE, now);
      fireDir(`pad${i}:ArrowLeft`, Boolean(btns[14]) || axX < -DEADZONE, now);
      fireDir(`pad${i}:ArrowRight`, Boolean(btns[15]) || axX > DEADZONE, now);

      // Action buttons (standard mapping across 8BitDo X-Input / Switch / D-Input / macOS)
      if (justPressed(0) || justPressed(9)) dispatchSyntheticKey('Enter');
      if (justPressed(1)) dispatchSyntheticKey('Escape');
      if (justPressed(2)) dispatchSyntheticKey('f');
      if (justPressed(3)) dispatchSyntheticKey('m');
      if (justPressed(16)) dispatchSyntheticKey('F12');
    }

    if (anyConnected && !shouldPausePolling()) {
      rafId = window.requestAnimationFrame(poll);
    } else {
      rafId = null;
    }
  };

  const syncLoop = () => {
    const connected = listBrowserGamepads();
    opts?.onChange?.(connected);
    if (connected.length > 0 && !shouldPausePolling() && rafId === null) {
      rafId = window.requestAnimationFrame(poll);
    } else if ((connected.length === 0 || shouldPausePolling()) && rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const onConnected = (ev: GamepadEvent) => {
    opts?.onConnectToast?.(cleanGamepadLabel(ev.gamepad?.id ?? 'Gamepad'));
    syncLoop();
  };
  const onDisconnected = () => {
    syncLoop();
  };
  const onFocusOrVisibility = () => {
    syncLoop();
  };

  window.addEventListener('gamepadconnected', onConnected);
  window.addEventListener('gamepaddisconnected', onDisconnected);
  window.addEventListener('focus', onFocusOrVisibility);
  window.addEventListener('blur', onFocusOrVisibility);
  document.addEventListener('visibilitychange', onFocusOrVisibility);
  // Check once on mount in case a USB/BT controller was already connected before page load
  syncLoop();

  return () => {
    window.removeEventListener('gamepadconnected', onConnected);
    window.removeEventListener('gamepaddisconnected', onDisconnected);
    window.removeEventListener('focus', onFocusOrVisibility);
    window.removeEventListener('blur', onFocusOrVisibility);
    document.removeEventListener('visibilitychange', onFocusOrVisibility);
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
}
