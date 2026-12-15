/**
 * Mac shortcut matching for Keyboard Meadow.
 * Command arrives as metaKey. Ctrl is the documented fallback when a machine
 * never delivers Meta (Linux dev sessions). Option chords are left alone.
 */

export function matchMacShortcut(event) {
  if (!event || typeof event !== 'object') return null;
  const key = String(event.key || '');
  const meta = event.metaKey === true;
  const ctrl = event.ctrlKey === true;
  const alt = event.altKey === true;
  if (alt) return null;
  if (meta || ctrl) {
    const lower = key.toLowerCase();
    if (lower === 'c') return 'copy';
    if (lower === 'v') return 'paste';
    if (lower === 'z') return 'undo';
    if (lower === 's') return 'save';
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
  return name === 'copy' || name === 'paste' || name === 'undo' || name === 'save' || name === 'tab' || name.startsWith('arrow-');
}
