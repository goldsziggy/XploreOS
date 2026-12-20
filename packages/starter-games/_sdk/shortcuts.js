/**
 * Mac keyboard shortcut matching & macOS text-editing keymap for XploreOS v0.5.
 * Command arrives as `metaKey` (with `ctrlKey` documented fallback on dev setups).
 *
 * Exports:
 *  - `matchMacShortcut(event)` — preserved for Keyboard Meadow + unit tests
 *  - `shellLeavesShortcutToGame(event, gameFocused)` — preserved for shell routing
 *  - `computeMacTextEdit(value, start, end, action)` — pure testable text/caret engine
 *  - `classifyMacTextKey(event, macKeyboardMode)` — maps KeyboardEvent -> Mac text action
 *  - `applyMacTextEditKey(event, el, macKeyboardMode)` — DOM handler for <input>/<textarea>
 *  - `installMacKeymap(target, isEnabledFn)` — attaches global keydown listener inside iframes
 */

export function matchMacShortcut(event) {
  if (!event || typeof event !== 'object') return null;
  const key = String(event.key || '');
  const meta = event.metaKey === true;
  const ctrl = event.ctrlKey === true;
  const alt = event.altKey === true;
  if (alt && !meta && !ctrl) {
    if (key === 'ArrowLeft') return 'word-left';
    if (key === 'ArrowRight') return 'word-right';
    if (key === 'Backspace') return 'delete-word';
    return null;
  }
  if (alt) return null;
  if (meta || ctrl) {
    const lower = key.toLowerCase();
    if (lower === 'c') return 'copy';
    if (lower === 'v') return 'paste';
    if (lower === 'x') return 'cut';
    if (lower === 'a') return 'select-all';
    if (lower === 'z') return event.shiftKey ? 'redo' : 'undo';
    if (lower === 's') return 'save';
    if (lower === 'f') return 'find';
    if (key === 'ArrowLeft') return 'line-start';
    if (key === 'ArrowRight') return 'line-end';
    if (key === 'ArrowUp') return 'doc-start';
    if (key === 'ArrowDown') return 'doc-end';
    if (key === 'Backspace') return 'delete-line-start';
    return null;
  }
  if (key === 'Tab') return 'tab';
  if (key === 'ArrowLeft') return 'arrow-left';
  if (key === 'ArrowRight') return 'arrow-right';
  if (key === 'ArrowUp') return 'arrow-up';
  if (key === 'ArrowDown') return 'arrow-down';
  return null;
}

/** When a game iframe is focused, these keys belong to the game, not the shell. */
export function shellLeavesShortcutToGame(event, gameFocused) {
  if (!gameFocused) return false;
  const name = matchMacShortcut(event);
  if (!name) return false;
  return (
    name === 'copy' ||
    name === 'paste' ||
    name === 'cut' ||
    name === 'select-all' ||
    name === 'undo' ||
    name === 'redo' ||
    name === 'save' ||
    name === 'tab' ||
    name === 'line-start' ||
    name === 'line-end' ||
    name === 'doc-start' ||
    name === 'doc-end' ||
    name === 'word-left' ||
    name === 'word-right' ||
    name === 'delete-line-start' ||
    name === 'delete-word' ||
    name.startsWith('arrow-')
  );
}

/**
 * Classifies a KeyboardEvent into a macOS text navigation/editing action when `macKeyboardMode` is true.
 * Returns null when `macKeyboardMode` is false or event is not a handled macOS editing chord.
 */
export function classifyMacTextKey(event, macKeyboardMode = true) {
  if (!macKeyboardMode || !event || typeof event !== 'object') return null;
  const key = String(event.key || '');
  const meta = event.metaKey === true;
  const alt = event.altKey === true;
  const ctrl = event.ctrlKey === true;
  const shift = event.shiftKey === true;

  // Cmd + Arrows / Backspace (ignore if Ctrl or Alt also held)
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
    return null;
  }

  // Option (Alt) + Arrows / Backspace (ignore if Meta or Ctrl also held)
  if (alt && !meta && !ctrl) {
    if (key === 'ArrowLeft') return shift ? 'select-word-left' : 'word-left';
    if (key === 'ArrowRight') return shift ? 'select-word-right' : 'word-right';
    if (key === 'Backspace') return 'delete-word';
  }

  return null;
}

function findLineStart(text, pos) {
  const idx = text.lastIndexOf('\n', Math.max(0, pos - 1));
  return idx === -1 ? 0 : idx + 1;
}

function findLineEnd(text, pos) {
  const idx = text.indexOf('\n', pos);
  return idx === -1 ? text.length : idx;
}

function findPrevWordBoundary(text, pos) {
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

function findNextWordBoundary(text, pos) {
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
export function computeMacTextEdit(value, selStart, selEnd, action, direction = 'forward') {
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

function setNativeInputValue(el, nextValue) {
  const proto =
    typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : null;
  const setter = proto ? Object.getOwnPropertyDescriptor(proto, 'value')?.set : null;
  if (setter) setter.call(el, nextValue);
  else el.value = nextValue;
  try {
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  } catch {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

/**
 * Applies macOS text navigation & editing directly on a focused <input> or <textarea>.
 * Returns true if the event was handled (and prevented).
 */
export function applyMacTextEditKey(event, el, macKeyboardMode = true) {
  const action = classifyMacTextKey(event, macKeyboardMode);
  if (!action || !el) return false;
  const isTextEl =
    (typeof HTMLInputElement !== 'undefined' && el instanceof HTMLInputElement) ||
    (typeof HTMLTextAreaElement !== 'undefined' && el instanceof HTMLTextAreaElement);
  if (!isTextEl || el.disabled) return false;

  if (action === 'copy' || action === 'cut' || action === 'paste' || action === 'undo' || action === 'redo') {
    if (action === 'copy') {
      const selected = el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0);
      if (selected && navigator.clipboard?.writeText) {
        event.preventDefault();
        void navigator.clipboard.writeText(selected).catch(() => {});
        return true;
      }
      return false;
    }
    if (action === 'cut' && !el.readOnly) {
      const s = el.selectionStart ?? 0;
      const e = el.selectionEnd ?? 0;
      if (e > s) {
        event.preventDefault();
        const selected = el.value.slice(s, e);
        if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(selected).catch(() => {});
        setNativeInputValue(el, el.value.slice(0, s) + el.value.slice(e));
        try { el.setSelectionRange(s, s); } catch {}
        return true;
      }
      return false;
    }
    if (action === 'paste' && !el.readOnly && navigator.clipboard?.readText) {
      event.preventDefault();
      void navigator.clipboard
        .readText()
        .then((clip) => {
          if (!clip) return;
          const s = el.selectionStart ?? el.value.length;
          const e = el.selectionEnd ?? el.value.length;
          setNativeInputValue(el, el.value.slice(0, s) + clip + el.value.slice(e));
          const nextPos = s + clip.length;
          try { el.setSelectionRange(nextPos, nextPos); } catch {}
        })
        .catch(() => {});
      return true;
    }
    return false;
  }

  if ((action === 'delete-line-start' || action === 'delete-word') && el.readOnly) return false;

  const result = computeMacTextEdit(
    el.value,
    el.selectionStart ?? el.value.length,
    el.selectionEnd ?? el.value.length,
    action,
    el.selectionDirection || 'forward'
  );
  if (!result) return false;

  event.preventDefault();
  event.stopPropagation();
  if (result.mutated) {
    setNativeInputValue(el, result.value);
  }
  try {
    el.setSelectionRange(result.start, result.end, result.direction);
  } catch {
    try { el.setSelectionRange(result.start, result.end); } catch {}
  }
  return true;
}

export function installMacKeymap(targetDoc, isEnabledFn) {
  if (!targetDoc || typeof targetDoc.addEventListener !== 'function') return () => {};
  const handler = (ev) => {
    if (typeof isEnabledFn === 'function' && !isEnabledFn()) return;
    const active = targetDoc.activeElement;
    if (!active) return;
    applyMacTextEditKey(ev, active, true);
  };
  targetDoc.addEventListener('keydown', handler, true);
  return () => targetDoc.removeEventListener('keydown', handler, true);
}
