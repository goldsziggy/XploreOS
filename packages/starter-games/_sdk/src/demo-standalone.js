import { buildVisualThemeTokens, resolveVisualTheme } from './theme-tokens.js';

const DEMO_VERSES_FLAG = 'demoVerse';

export function insertIntoFocusedIframeInput(rawText) {
  if (typeof document === 'undefined') return false;
  const text = String(rawText || '').trim();
  if (!text) return false;
  let target = document.activeElement;
  const isEditable = (el) =>
    el &&
    ((el instanceof HTMLTextAreaElement && !el.disabled && !el.readOnly) ||
      (el instanceof HTMLInputElement && !el.disabled && !el.readOnly && !['button', 'checkbox', 'radio', 'range', 'hidden'].includes(el.type)));
  if (!isEditable(target)) {
    target = document.querySelector('textarea:not([disabled]), input[type="text"]:not([disabled]), input:not([type]):not([disabled])');
  }
  if (!isEditable(target)) return false;
  target.focus();
  const s = target.selectionStart ?? target.value.length;
  const e = target.selectionEnd ?? target.value.length;
  const before = target.value.slice(0, s);
  const after = target.value.slice(e);
  const lead = before.length > 0 && !/\s$/.test(before) && !/^[.,!?;:]/.test(text) ? ' ' : '';
  const inserted = `${lead}${text}`;
  const proto = target instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(target, before + inserted + after);
  else target.value = before + inserted + after;
  const caret = before.length + inserted.length;
  try {
    target.setSelectionRange(caret, caret);
  } catch {}
  try {
    target.dispatchEvent(new InputEvent('input', { bubbles: true, data: inserted, inputType: 'insertText' }));
  } catch {
    target.dispatchEvent(new Event('input', { bubbles: true }));
  }
  target.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

export function demoContext() {
  const params = new URLSearchParams(location.search);
  const theme = params.get('theme') === 'little' || params.get('theme') === 'adventurers' ? params.get('theme') : 'explorers';
  const visualTheme = resolveVisualTheme(params.get('visualTheme'));
  const grade = params.get('grade') === '1' || params.get('grade') === '2' ? params.get('grade') : '1';
  const grades = { math: grade, reading: grade, writing: grade, bible: grade, science: grade, logic: grade, typing: grade };
  const verses = params.get(DEMO_VERSES_FLAG) === '1'
    ? [{
        id: 'demo-practice',
        reference: 'Practice line',
        translationLabel: 'test data, not a family verse',
        text: 'Practice line. The sun is warm.',
        recitalStatus: 'none',
      }]
    : [];
  return {
    displayName: 'Explorer',
    theme,
    visualTheme,
    macKeyboardMode: params.get('macKeys') !== '0',
    tokens: buildVisualThemeTokens(theme, visualTheme),
    gradeBySubject: grades,
    readAloud: theme !== 'adventurers',
    reducedMotion: params.get('motion') === 'reduce',
    audio: { volumePercent: 100, muted: false, osApplied: false },
    showWpm: params.get('wpm') === 'live' || params.get('wpm') === 'best' ? params.get('wpm') : 'off',
    guideId: ['tumble', 'wren', 'juniper', 'bramble', 'pebble'].includes(params.get('guide') || '') ? params.get('guide') : 'tumble',
    stageStart: params.get('stage') || 'K0',
    coins: 42,
    minutesLeft: 38,
    verses,
    earnedStickers: [],
    demo: true,
  };
}

export function demoReport(round) {
  const attempts = Array.isArray(round.attempts) ? round.attempts : [];
  const hits = attempts.filter((item) => item.correct && item.firstTry).length;
  const accuracy = attempts.length ? hits / attempts.length : 0;
  const stars = accuracy >= 0.95 ? 3 : accuracy >= 0.85 ? 2 : 1;
  const mashed = accuracy < 0.6;
  return {
    ok: true,
    stars,
    mashed,
    awarded: mashed ? 0 : 5 + (stars === 3 ? 3 : 0),
    awards: mashed ? [] : [{ coins: 5, label: 'Round complete' }],
    levelUps: [],
    stickers: [],
    offerEasier: false,
    weakKeys: [],
    stage: { id: round.stageId || 'K0', passed: false, gate: '0 of 2 days at 90%', nextStep: 'Keep going.' },
    balance: null,
    demo: true,
  };
}

export function demoTelemetry() {
  return {
    hardwareModel: 'XploreOS Device (Retina 13")',
    cpuModel: 'Intel Core i5-5257U @ 2.70GHz',
    cpuLoadPercent: 4,
    memoryUsedMb: 1620,
    memoryTotalMb: 16384,
    storageUsedGb: 11.4,
    storageTotalGb: 251,
    fanRpm: 1300,
    cpuTempC: 46,
    batteryPercent: 84,
    displayWidth: 2560,
    displayHeight: 1600,
  };
}

export function demoSave(slug, key, value) {
  try {
    localStorage.setItem(`xplore-save:${slug}:${key}`, JSON.stringify(value));
  } catch {
    sessionStorage.setItem(`xplore-save:${slug}:${key}`, JSON.stringify(value));
  }
}

export function demoLoad(slug, key) {
  try {
    const raw = localStorage.getItem(`xplore-save:${slug}:${key}`) ?? sessionStorage.getItem(`xplore-save:${slug}:${key}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Zero-idle-CPU Universal Gamepad -> Keyboard Bridge for USB & Bluetooth (8BitDo / Xbox / Switch / PS)
export function installGameGamepadBridge() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return;
  }
  let rafId = null;
  const heldKeys = new Set();
  const prevBtns = new Map();
  const DEADZONE = 0.48;

  const setKeyHeld = (key, code, down) => {
    const was = heldKeys.has(key);
    if (down && !was) {
      heldKeys.add(key);
      window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
    } else if (!down && was) {
      heldKeys.delete(key);
      window.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }));
    }
  };

  const pulseKey = (key, code) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }));
  };

  const tick = () => {
    const pads = navigator.getGamepads();
    let any = false;
    let up = false;
    let down = false;
    let left = false;
    let right = false;

    for (let i = 0; i < pads.length; i += 1) {
      const p = pads[i];
      if (!p || !p.connected) {
        prevBtns.delete(i);
        continue;
      }
      any = true;
      const btns = p.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.5)));
      const prev = prevBtns.get(i) || [];
      prevBtns.set(i, btns);

      const axX = p.axes[0] || 0;
      const axY = p.axes[1] || 0;
      if (btns[12] || axY < -DEADZONE) up = true;
      if (btns[13] || axY > DEADZONE) down = true;
      if (btns[14] || axX < -DEADZONE) left = true;
      if (btns[15] || axX > DEADZONE) right = true;

      if (btns[0] && !prev[0]) {
        pulseKey(' ', 'Space');
        pulseKey('Enter', 'Enter');
      }
      if (btns[1] && !prev[1]) pulseKey('Backspace', 'Backspace');
      if (btns[9] && !prev[9]) pulseKey('Enter', 'Enter');
    }

    setKeyHeld('ArrowUp', 'ArrowUp', up);
    setKeyHeld('ArrowDown', 'ArrowDown', down);
    setKeyHeld('ArrowLeft', 'ArrowLeft', left);
    setKeyHeld('ArrowRight', 'ArrowRight', right);

    rafId = any ? window.requestAnimationFrame(tick) : null;
  };

  const sync = () => {
    const pads = navigator.getGamepads();
    let connected = false;
    for (let i = 0; i < pads.length; i += 1) {
      if (pads[i] && pads[i].connected) {
        connected = true;
        break;
      }
    }
    if (connected && rafId === null) rafId = window.requestAnimationFrame(tick);
  };

  window.addEventListener('gamepadconnected', sync);
  window.addEventListener('gamepaddisconnected', sync);
  sync();
}

export function getConnectedGamepads() {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  return Array.from(navigator.getGamepads())
    .filter((p) => Boolean(p && p.connected))
    .map((p) => ({ index: p.index, id: p.id, mapping: p.mapping }));
}
