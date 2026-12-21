/**
 * Shared Grid-Box & 3x4 PIN Keypad Contracts for XploreOS
 * Used across @xploreos/parent-dashboard (:8443), @xploreos/shell (:4000),
 * and curriculum chrome so touch/click geometry and PIN input stay consistent.
 */

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 8;

export type PinDigitKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
export type PinKeypadKey = PinDigitKey | 'back' | 'clear' | 'submit';

export interface PinKeypadCell {
  key: PinKeypadKey;
  label: string;
  ariaLabel: string;
  kind: 'digit' | 'action' | 'submit';
}

/**
 * Canonical 3x4 tactile squircle PIN keypad order:
 * Row 1: 1 2 3
 * Row 2: 4 5 6
 * Row 3: 7 8 9
 * Row 4: ⌫ 0 ✓
 */
export const PIN_KEYPAD_CELLS: ReadonlyArray<PinKeypadCell> = [
  { key: '1', label: '1', ariaLabel: '1', kind: 'digit' },
  { key: '2', label: '2', ariaLabel: '2', kind: 'digit' },
  { key: '3', label: '3', ariaLabel: '3', kind: 'digit' },
  { key: '4', label: '4', ariaLabel: '4', kind: 'digit' },
  { key: '5', label: '5', ariaLabel: '5', kind: 'digit' },
  { key: '6', label: '6', ariaLabel: '6', kind: 'digit' },
  { key: '7', label: '7', ariaLabel: '7', kind: 'digit' },
  { key: '8', label: '8', ariaLabel: '8', kind: 'digit' },
  { key: '9', label: '9', ariaLabel: '9', kind: 'digit' },
  { key: 'back', label: '⌫', ariaLabel: 'Backspace', kind: 'action' },
  { key: '0', label: '0', ariaLabel: '0', kind: 'digit' },
  { key: 'submit', label: '✓', ariaLabel: 'Unlock', kind: 'submit' },
] as const;

export interface PinKeyActionResult {
  pin: string;
  shouldSubmit: boolean;
}

/** Pure state transition for tactile keypad clicks and physical keyboard entry. */
export function applyPinKeyAction(
  currentPin: string,
  key: PinKeypadKey,
  opts?: { minLength?: number; maxLength?: number }
): PinKeyActionResult {
  const minLength = opts?.minLength ?? PIN_MIN_LENGTH;
  const maxLength = opts?.maxLength ?? PIN_MAX_LENGTH;
  const sanitized = currentPin.replace(/\D/g, '').slice(0, maxLength);

  if (key === 'clear') {
    return { pin: '', shouldSubmit: false };
  }
  if (key === 'back') {
    return { pin: sanitized.slice(0, -1), shouldSubmit: false };
  }
  if (key === 'submit') {
    return { pin: sanitized, shouldSubmit: sanitized.length >= minLength };
  }
  if (/^[0-9]$/.test(key)) {
    const next = sanitized.length >= maxLength ? sanitized : sanitized + key;
    return { pin: next, shouldSubmit: false };
  }
  return { pin: sanitized, shouldSubmit: false };
}

/** Maps KeyboardEvent.key to a canonical PIN keypad action. */
export function mapKeyboardEventToPinAction(key: string): PinKeypadKey | 'cancel' | null {
  if (/^[0-9]$/.test(key)) return key as PinDigitKey;
  if (key === 'Backspace') return 'back';
  if (key === 'Delete') return 'clear';
  if (key === 'Enter') return 'submit';
  if (key === 'Escape') return 'cancel';
  return null;
}

export type GridBoxTone = 'neutral' | 'ok' | 'warn' | 'danger';
export type GridBoxAccent = 'emerald' | 'amber' | 'rose' | 'purple' | 'blue' | 'sky' | 'teal';

export type LockCurtainActionId = 'spend-coins' | 'earn-tasks' | 'parent-pin' | 'switch-explorer';

/** Canonical geometry & tactile bounds shared across Parent Gateway (:8443) and Shell (:4000). */
export const GRID_BOX_TOKENS = {
  gridGapPx: 12,
  gridGapTightPx: 10,
  tileMinHeightPx: 118,
  actionBoxMinHeightPx: 56,
  toggleBoxMinHeightPx: 64,
  lockActionMinHeightPx: 82,
  profileBoxMinHeightPx: 148,
  checklistBoxMinHeightPx: 56,
  controlToggleMinHeightPx: 58,
  keypadGapPx: 10,
  keypadCellMinHeightPx: 56,
  keypadCellModalMinHeightPx: 60,
  keypadRadiusPx: 14,
  copilotButtonMinHeightPx: 44,
  touchIconMinPx: 40,
  tilePinMinPx: 36,
  pressScale: 0.97,
  keypadPressScale: 0.96,
} as const;

export const COMPASS_COPILOT_CONTRACT = {
  nudgeLabel: '✦ Nudge Me',
  talkLabel: 'Hold Right Cmd to Talk',
  minButtonHeightPx: 44,
  offlineBadge: 'Local Coach',
  liveBadge: 'Compass MCP · Live',
} as const;

/** @deprecated Use COMPASS_COPILOT_CONTRACT. */
export const SPARKY_COPILOT_CONTRACT = COMPASS_COPILOT_CONTRACT;
