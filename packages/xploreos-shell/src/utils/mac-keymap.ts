/**
 * Shell DOM macOS text navigation & editing keymap for XploreOS v0.5.
 * Handles Cmd+Arrows (+Shift), Option+Arrows (+Shift), Cmd/Option+Backspace,
 * and Cmd+A/C/X/V/Z/Shift+Z/S/F across <input>, <textarea>, and [contenteditable]
 * when `macKeyboardMode === true`, while leaving Cmd+Space, Cmd+Tab, Cmd+W, and Cmd+M
 * untouched for shell window management.
 */

export type MacTextAction =
  | 'line-start'
  | 'line-end'
  | 'doc-start'
  | 'doc-end'
  | 'word-left'
  | 'word-right'
  | 'select-line-start'
  | 'select-line-end'
  | 'select-doc-start'
  | 'select-doc-end'
  | 'select-word-left'
  | 'select-word-right'
  | 'delete-line-start'
  | 'delete-word'
  | 'select-all'
  | 'copy'
  | 'cut'
  | 'paste'
  | 'undo'
  | 'redo'
  | 'save'
  | 'find';

export interface MacKeyEventLike {
  key?: string;
  code?: string;
  metaKey?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

export interface MacTextEditResult {
  value: string;
  start: number;
  end: number;
  direction: 'forward' | 'backward' | 'none';
  mutated: boolean;
}

export interface MacKeymapOptions {
  onSave?: () => void;
  onFind?: () => void;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/**
 * Classifies a KeyboardEvent into a macOS text navigation/editing action when `macKeyboardMode` is true.
 * Returns null when disabled or when the chord belongs to the shell (Cmd+Space, Cmd+Tab, Cmd+W, Cmd+M).
 */
export function classifyMacTextKey(
  event: MacKeyEventLike | null | undefined,
  macKeyboardMode = true
): MacTextAction | null {
  if (!macKeyboardMode || !event || typeof event !== 'object') return null;
  const key = String(event.key ?? '');
  const meta = event.metaKey === true;
  const alt = event.altKey === true;
  const ctrl = event.ctrlKey === true;
  const shift = event.shiftKey === true;

  if (meta && !alt && !ctrl) {
    if (key === 'ArrowLeft') return shift ? 'select-line-start' : 'line-start';
    if (key === 'ArrowRight') return shift ? 'select-line-end' : 'line-end';
    if (key === 'ArrowUp') return shift ? 'select-doc-start' : 'doc-start';
    if (key === 'ArrowDown') return shift ? 'select-doc-end' : 'doc-end';
    if (key === 'Backspace') return 'delete-line-start';
    const lower = key.toLowerCase();
    if (lower === 'a') return 'select-all';
    if (lower === 'c') return 'copy';
    if (lower === 'x') return 'cut';
    if (lower === 'v') return 'paste';
    if (lower === 'z') return shift ? 'redo' : 'undo';
    if (lower === 's') return 'save';
    if (lower === 'f') return 'find';
    return null;
  }

  if (alt && !meta && !ctrl) {
    if (key === 'ArrowLeft') return shift ? 'select-word-left' : 'word-left';
    if (key === 'ArrowRight') return shift ? 'select-word-right' : 'word-right';
    if (key === 'Backspace') return 'delete-word';
  }

  return null;
}

function findLineStart(text: string, pos: number): number {
  const idx = text.lastIndexOf('\n', Math.max(0, pos - 1));
  return idx === -1 ? 0 : idx + 1;
}

function findLineEnd(text: string, pos: number): number {
  const idx = text.indexOf('\n', pos);
  return idx === -1 ? text.length : idx;
}

function findPrevWordBoundary(text: string, pos: number): number {
  let i = Math.max(0, Math.min(pos, text.length));
  while (i > 0 && /\s/.test(text[i - 1])) i -= 1;
  if (i === 0) return 0;
  const isWord = /[A-Za-z0-9_']/.test(text[i - 1]);
  if (isWord) {
    while (i > 0 && /[A-Za-z0-9_']/.test(text[i - 1])) i -= 1;
  } else {
    while (i > 0 && !/\s/.test(text[i - 1]) && !/[A-Za-z0-9_']/.test(text[i - 1])) i -= 1;
  }
  return i;
}

function findNextWordBoundary(text: string, pos: number): number {
  let i = Math.max(0, Math.min(pos, text.length));
  const len = text.length;
  while (i < len && /\s/.test(text[i])) i += 1;
  if (i >= len) return len;
  const isWord = /[A-Za-z0-9_']/.test(text[i]);
  if (isWord) {
    while (i < len && /[A-Za-z0-9_']/.test(text[i])) i += 1;
  } else {
    while (i < len && !/\s/.test(text[i]) && !/[A-Za-z0-9_']/.test(text[i])) i += 1;
  }
  return i;
}

/**
 * Pure, deterministic computation of the next value & selection range for macOS text navigation/deletion.
 */
export function computeMacTextEdit(
  value: string,
  selStart: number | null | undefined,
  selEnd: number | null | undefined,
  action: MacTextAction,
  direction: 'forward' | 'backward' | 'none' = 'forward'
): MacTextEditResult | null {
  const text = String(value ?? '');
  const start = Math.max(0, Math.min(Number(selStart ?? text.length), text.length));
  const end = Math.max(start, Math.min(Number(selEnd ?? start), text.length));
  const focus = direction === 'backward' ? start : end;
  const anchor = direction === 'backward' ? end : start;

  switch (action) {
    case 'line-start': {
      const p = findLineStart(text, start);
      return { value: text, start: p, end: p, direction: 'none', mutated: false };
    }
    case 'line-end': {
      const p = findLineEnd(text, end);
      return { value: text, start: p, end: p, direction: 'none', mutated: false };
    }
    case 'doc-start':
      return { value: text, start: 0, end: 0, direction: 'none', mutated: false };
    case 'doc-end':
      return { value: text, start: text.length, end: text.length, direction: 'none', mutated: false };
    case 'word-left': {
      const p = findPrevWordBoundary(text, start);
      return { value: text, start: p, end: p, direction: 'none', mutated: false };
    }
    case 'word-right': {
      const p = findNextWordBoundary(text, end);
      return { value: text, start: p, end: p, direction: 'none', mutated: false };
    }
    case 'select-line-start': {
      const next = findLineStart(text, focus);
      return {
        value: text,
        start: Math.min(anchor, next),
        end: Math.max(anchor, next),
        direction: next < anchor ? 'backward' : 'forward',
        mutated: false,
      };
    }
    case 'select-line-end': {
      const next = findLineEnd(text, focus);
      return {
        value: text,
        start: Math.min(anchor, next),
        end: Math.max(anchor, next),
        direction: next < anchor ? 'backward' : 'forward',
        mutated: false,
      };
    }
    case 'select-doc-start':
      return { value: text, start: 0, end: anchor, direction: 'backward', mutated: false };
    case 'select-doc-end':
      return { value: text, start: anchor, end: text.length, direction: 'forward', mutated: false };
    case 'select-word-left': {
      const next = findPrevWordBoundary(text, focus);
      return {
        value: text,
        start: Math.min(anchor, next),
        end: Math.max(anchor, next),
        direction: next < anchor ? 'backward' : 'forward',
        mutated: false,
      };
    }
    case 'select-word-right': {
      const next = findNextWordBoundary(text, focus);
      return {
        value: text,
        start: Math.min(anchor, next),
        end: Math.max(anchor, next),
        direction: next < anchor ? 'backward' : 'forward',
        mutated: false,
      };
    }
    case 'select-all':
      return { value: text, start: 0, end: text.length, direction: 'forward', mutated: false };
    case 'delete-line-start': {
      if (start !== end) {
        return {
          value: text.slice(0, start) + text.slice(end),
          start,
          end: start,
          direction: 'none',
          mutated: true,
        };
      }
      const lineStart = findLineStart(text, start);
      if (lineStart === start) {
        return { value: text, start, end: start, direction: 'none', mutated: false };
      }
      return {
        value: text.slice(0, lineStart) + text.slice(start),
        start: lineStart,
        end: lineStart,
        direction: 'none',
        mutated: true,
      };
    }
    case 'delete-word': {
      if (start !== end) {
        return {
          value: text.slice(0, start) + text.slice(end),
          start,
          end: start,
          direction: 'none',
          mutated: true,
        };
      }
      const prev = findPrevWordBoundary(text, start);
      if (prev === start) {
        return { value: text, start, end: start, direction: 'none', mutated: false };
      }
      return {
        value: text.slice(0, prev) + text.slice(start),
        start: prev,
        end: prev,
        direction: 'none',
        mutated: true,
      };
    }
    default:
      return null;
  }
}

function setNativeInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string,
  inputType: string = 'deleteContentBackward'
): void {
  const proto =
    typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, nextValue);
  else el.value = nextValue;
  try {
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
  } catch {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function isEditableTextControl(el: Element | null | undefined): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  if (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement) {
    return !el.disabled;
  }
  if (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement) {
    if (el.disabled) return false;
    return !NON_TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase());
  }
  return false;
}

type SelectionWithModify = Selection & {
  modify?: (
    alter: 'move' | 'extend',
    direction: 'forward' | 'backward',
    granularity: 'lineboundary' | 'word' | 'documentboundary'
  ) => void;
};

function applyContentEditableAction(
  event: MacKeyEventLike,
  el: HTMLElement,
  action: MacTextAction
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const sel = window.getSelection() as SelectionWithModify | null;
  if (!sel) return false;

  if (action === 'select-all') {
    event.preventDefault?.();
    event.stopPropagation?.();
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
    return true;
  }

  if (action === 'doc-start' || action === 'doc-end') {
    event.preventDefault?.();
    event.stopPropagation?.();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(action === 'doc-start');
    sel.removeAllRanges();
    sel.addRange(range);
    return true;
  }

  if (action === 'select-doc-start' || action === 'select-doc-end') {
    event.preventDefault?.();
    event.stopPropagation?.();
    if (typeof sel.modify === 'function') {
      sel.modify('extend', action === 'select-doc-start' ? 'backward' : 'forward', 'documentboundary');
      return true;
    }
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
    return true;
  }

  if (action === 'copy') {
    const selected = sel.toString();
    if (selected && navigator.clipboard?.writeText) {
      event.preventDefault?.();
      void navigator.clipboard.writeText(selected).catch(() => {});
      return true;
    }
    return false;
  }

  if (action === 'cut') {
    const selected = sel.toString();
    if (selected && sel.rangeCount > 0) {
      event.preventDefault?.();
      if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(selected).catch(() => {});
      sel.getRangeAt(0).deleteContents();
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    return false;
  }

  if (action === 'paste' && navigator.clipboard?.readText) {
    event.preventDefault?.();
    void navigator.clipboard
      .readText()
      .then((clip) => {
        if (!clip) return;
        const activeSel = window.getSelection();
        if (!activeSel || activeSel.rangeCount === 0) return;
        const range = activeSel.getRangeAt(0);
        range.deleteContents();
        const node = document.createTextNode(clip);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        activeSel.removeAllRanges();
        activeSel.addRange(range);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      })
      .catch(() => {});
    return true;
  }

  if (action === 'undo' || action === 'redo') {
    if (typeof document.execCommand === 'function') {
      const ok = document.execCommand(action);
      if (ok) {
        event.preventDefault?.();
        return true;
      }
    }
    return false;
  }

  if (typeof sel.modify !== 'function') return false;

  switch (action) {
    case 'line-start':
      event.preventDefault?.();
      event.stopPropagation?.();
      sel.modify('move', 'backward', 'lineboundary');
      return true;
    case 'line-end':
      event.preventDefault?.();
      event.stopPropagation?.();
      sel.modify('move', 'forward', 'lineboundary');
      return true;
    case 'select-line-start':
      event.preventDefault?.();
      event.stopPropagation?.();
      sel.modify('extend', 'backward', 'lineboundary');
      return true;
    case 'select-line-end':
      event.preventDefault?.();
      event.stopPropagation?.();
      sel.modify('extend', 'forward', 'lineboundary');
      return true;
    case 'word-left':
      event.preventDefault?.();
      event.stopPropagation?.();
      sel.modify('move', 'backward', 'word');
      return true;
    case 'word-right':
      event.preventDefault?.();
      event.stopPropagation?.();
      sel.modify('move', 'forward', 'word');
      return true;
    case 'select-word-left':
      event.preventDefault?.();
      event.stopPropagation?.();
      sel.modify('extend', 'backward', 'word');
      return true;
    case 'select-word-right':
      event.preventDefault?.();
      event.stopPropagation?.();
      sel.modify('extend', 'forward', 'word');
      return true;
    case 'delete-line-start':
    case 'delete-word': {
      event.preventDefault?.();
      event.stopPropagation?.();
      if (sel.isCollapsed) {
        sel.modify('extend', 'backward', action === 'delete-line-start' ? 'lineboundary' : 'word');
      }
      if (sel.rangeCount > 0) {
        sel.getRangeAt(0).deleteContents();
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return true;
    }
    default:
      return false;
  }
}

/**
 * Applies macOS text navigation & editing directly on a focused <input>, <textarea>, or [contenteditable].
 * Returns true if the event was handled.
 */
export function applyMacTextEditKey(
  event: MacKeyEventLike,
  el: Element | null | undefined,
  macKeyboardMode = true,
  opts?: MacKeymapOptions
): boolean {
  const action = classifyMacTextKey(event, macKeyboardMode);
  if (!action) return false;

  if (action === 'find') {
    if (opts?.onFind) {
      event.preventDefault?.();
      opts.onFind();
      return true;
    }
    return false;
  }

  if (action === 'save') {
    if (opts?.onSave) {
      event.preventDefault?.();
      opts.onSave();
      return true;
    }
    // Let app-specific Cmd+S handlers (like StoryWriter) run cleanly without swallowing propagation
    return false;
  }

  if (!el) return false;

  if (el instanceof HTMLElement && el.isContentEditable) {
    return applyContentEditableAction(event, el, action);
  }

  if (!isEditableTextControl(el)) return false;

  if (action === 'copy') {
    const selected = el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0);
    if (selected && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      event.preventDefault?.();
      void navigator.clipboard.writeText(selected).catch(() => {});
      return true;
    }
    return false;
  }

  if (action === 'cut') {
    if (el.readOnly) return false;
    const s = el.selectionStart ?? 0;
    const e = el.selectionEnd ?? 0;
    if (e > s) {
      event.preventDefault?.();
      const selected = el.value.slice(s, e);
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(selected).catch(() => {});
      }
      setNativeInputValue(el, el.value.slice(0, s) + el.value.slice(e), 'deleteByCut');
      try {
        el.setSelectionRange(s, s);
      } catch {
        // Ignore on unsupported input types
      }
      return true;
    }
    return false;
  }

  if (action === 'paste') {
    if (el.readOnly || typeof navigator === 'undefined' || !navigator.clipboard?.readText) return false;
    event.preventDefault?.();
    void navigator.clipboard
      .readText()
      .then((clip) => {
        if (!clip) return;
        const s = el.selectionStart ?? el.value.length;
        const e = el.selectionEnd ?? el.value.length;
        setNativeInputValue(el, el.value.slice(0, s) + clip + el.value.slice(e), 'insertFromPaste');
        const nextPos = s + clip.length;
        try {
          el.setSelectionRange(nextPos, nextPos);
        } catch {
          // Ignore on unsupported input types
        }
      })
      .catch(() => {});
    return true;
  }

  if (action === 'undo' || action === 'redo') {
    // Preserve StoryWriter's custom undo stack (which listens for Cmd/Ctrl+Z on window)
    if (el.closest('[data-testid="story-writer"]')) return false;
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      const ok = document.execCommand(action);
      if (ok) {
        event.preventDefault?.();
        return true;
      }
    }
    return false;
  }

  if ((action === 'delete-line-start' || action === 'delete-word') && el.readOnly) return false;

  const dir =
    el.selectionDirection === 'backward' || el.selectionDirection === 'forward'
      ? el.selectionDirection
      : 'forward';
  const result = computeMacTextEdit(
    el.value,
    el.selectionStart ?? el.value.length,
    el.selectionEnd ?? el.value.length,
    action,
    dir
  );
  if (!result) return false;

  event.preventDefault?.();
  event.stopPropagation?.();
  if (result.mutated) {
    setNativeInputValue(el, result.value, 'deleteContentBackward');
  }
  try {
    el.setSelectionRange(result.start, result.end, result.direction);
  } catch {
    try {
      el.setSelectionRange(result.start, result.end);
    } catch {
      // Ignore on input types without selection range support
    }
  }
  return true;
}

/**
 * Installs a capture-phase macOS text-editing keydown handler on the shell document/window.
 */
export function installShellMacKeymap(
  target: Document | Window,
  isEnabledFn: () => boolean,
  opts?: MacKeymapOptions
): () => void {
  if (!target || typeof target.addEventListener !== 'function') return () => {};
  const handler = (ev: Event) => {
    const keyEv = ev as KeyboardEvent;
    if (typeof isEnabledFn === 'function' && !isEnabledFn()) return;
    const doc = 'activeElement' in target ? target : target.document;
    const active = doc?.activeElement ?? null;
    applyMacTextEditKey(keyEv, active, true, opts);
  };
  target.addEventListener('keydown', handler, true);
  return () => target.removeEventListener('keydown', handler, true);
}
