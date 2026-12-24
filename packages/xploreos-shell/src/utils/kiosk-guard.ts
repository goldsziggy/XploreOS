export interface KioskKeyEventLike {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target?: EventTarget | null;
}

export interface KioskGuardOptions {
  /** True when guarding a same-origin local game iframe (keeps Backspace for games). */
  isGameIframe?: boolean;
}

function isEditableElement(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  const tag = (el.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

function isInsideParentTerminal(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { closest?: (selector: string) => unknown };
  if (typeof el.closest !== 'function') return false;
  const terminalSelector =
    import.meta.env?.VITE_WEB_DEMO === '1'
      ? '[data-testid="parent-terminal"]'
      : '.xterm, [data-testid="parent-terminal"]';
  return Boolean(el.closest(terminalSelector));
}

/**
 * Returns true if a keydown event corresponds to a browser-level shortcut
 * (history, downloads, new tab/window, DevTools, reload, zoom, bookmarks,
 * back/forward navigation, task manager, Chrome menus) that must be blocked
 * in XploreOS kiosk mode.
 *
 * Preserves legitimate XploreOS shortcuts:
 * - Cmd+W (close focused MacWindow), Cmd+M (minimize), Cmd/Ctrl+P (Print),
 *   Cmd/Ctrl+Space (Spotlight), Cmd/Alt+Tab (App Switcher), F11 / Ctrl+Cmd+F (Fullscreen),
 *   F12 (Home), Cmd+1..4 (Education Center), Ctrl/Cmd+A/C/V/X/Z/Y (editing),
 *   and terminal chords inside ParentTerminalWindow.
 */
export function isBlockedBrowserShortcut(ev: KioskKeyEventLike, opts?: KioskGuardOptions): boolean {
  const key = (ev.key || '').toLowerCase();
  const primary = ev.ctrlKey || ev.metaKey;
  const inTerminal = isInsideParentTerminal(ev.target);

  // Function keys reserved by Chromium (Help, Find, Reload, Focus Toolbar, Caret Browsing, Menu)
  if (
    key === 'f1' ||
    key === 'f3' ||
    key === 'f5' ||
    key === 'f6' ||
    key === 'f7' ||
    key === 'f10'
  ) {
    return true;
  }

  // Hardware browser keys (mouse/media back, forward, reload, home, search, bookmarks)
  if (
    key === 'browserback' ||
    key === 'browserforward' ||
    key === 'browserrefresh' ||
    key === 'browserhome' ||
    key === 'browsersearch' ||
    key === 'browserfavorites'
  ) {
    return true;
  }

  // Chrome Task Manager (Shift+Escape)
  if (ev.shiftKey && !primary && !ev.altKey && key === 'escape') {
    return true;
  }

  // Alt-based browser navigation & Chrome menu accelerators
  if (ev.altKey && !primary) {
    if (
      key === 'arrowleft' ||
      key === 'arrowright' ||
      key === 'home' ||
      key === 'f4' ||
      key === 'd' ||
      key === 'e' ||
      key === 'f'
    ) {
      return true;
    }
    // Alt+Shift+I = Chrome Feedback dialog
    if (ev.shiftKey && key === 'i') {
      return true;
    }
  }

  // Ctrl/Cmd + Shift browser shortcuts (DevTools, Incognito, Reopen Tab, Bookmarks, Profile, Clear Data, Hard Reload)
  if (primary && ev.shiftKey && !ev.altKey) {
    if (
      key === 'i' ||
      key === 'j' ||
      key === 'n' ||
      key === 't' ||
      key === 'w' ||
      key === 'q' ||
      key === 'b' ||
      key === 'o' ||
      key === 'm' ||
      key === 'h' ||
      key === 'r' ||
      key === 'p' ||
      key === 'delete' ||
      key === 'backspace'
    ) {
      return true;
    }
    // DevTools Element Inspector (Ctrl/Cmd+Shift+C) — keep copy working inside Parent Terminal
    if (key === 'c' && !inTerminal) {
      return true;
    }
  }

  // Ctrl/Cmd (non-shift, non-alt) browser shortcuts
  if (primary && !ev.shiftKey && !ev.altKey) {
    // Allow Ctrl+Cmd+F (XploreOS Full Screen toggle)
    if (ev.ctrlKey && ev.metaKey && key === 'f') {
      return false;
    }

    // Browser Zoom (Ctrl/Cmd + +, -, =, 0)
    if (key === '+' || key === '=' || key === '-' || key === '_' || key === '0') {
      return true;
    }

    // macOS Back / Forward in browser (Cmd+[ and Cmd+])
    if (ev.metaKey && (key === '[' || key === ']')) {
      return true;
    }

    // Browser Close Tab/Window (Ctrl+W) — preserve Meta+W so App.tsx closes the active MacWindow
    if (ev.ctrlKey && !ev.metaKey && key === 'w') {
      return true;
    }

    // History, Downloads, New Tab, New Window, Quit, View Source, Open File, Omnibox Search, Find Next
    if (
      key === 'h' ||
      key === 'j' ||
      key === 't' ||
      key === 'n' ||
      key === 'q' ||
      key === 'u' ||
      key === 'o' ||
      key === 'k' ||
      key === 'g'
    ) {
      return true;
    }

    // Bookmark (Ctrl/Cmd+D), Address bar (Ctrl/Cmd+L), Reload (Ctrl/Cmd+R) — preserve inside Parent Terminal
    if ((key === 'd' || key === 'l' || key === 'r') && !inTerminal) {
      return true;
    }
  }

  // Legacy Backspace browser-back outside editable fields on the desktop shell
  if (
    !opts?.isGameIframe &&
    !primary &&
    !ev.altKey &&
    key === 'backspace' &&
    !isEditableElement(ev.target)
  ) {
    return true;
  }

  return false;
}

/**
 * Bubble-phase guard: if an XploreOS app did NOT handle Ctrl/Cmd+S or Ctrl/Cmd+F,
 * prevent Chromium's native "Save Page As..." dialog or browser Find bar from opening.
 */
export function isBlockedUnhandledBubbleShortcut(ev: KioskKeyEventLike): boolean {
  const primary = ev.ctrlKey || ev.metaKey;
  if (!primary || ev.altKey || ev.shiftKey) return false;
  if (ev.ctrlKey && ev.metaKey) return false;
  const key = (ev.key || '').toLowerCase();
  return key === 's' || key === 'f';
}

const GUARDED_WINDOWS = new WeakSet<Window>();

/**
 * Installs defense-in-depth kiosk guards on the XploreOS shell window or a same-origin game iframe:
 * - Blocks browser history, bookmarks, downloads, DevTools, reload, zoom, task manager, and menu shortcuts
 * - Blocks unhandled Ctrl/Cmd+S ("Save Page As") and Ctrl/Cmd+F (browser Find bar)
 * - Suppresses Chrome's native context menu while preserving custom XploreOS context menus
 * - Blocks Ctrl/Meta+wheel zoom, middle-click new-tab, and mouse Back/Forward buttons (3/4)
 * - Blocks accidental drag-and-drop file/URL navigation
 * - Traps window.history popstate so browser Back/Forward cannot leave the shell
 */
export function installKioskGuard(win: Window | null | undefined, opts?: KioskGuardOptions): () => void {
  if (!win || typeof win.addEventListener !== 'function') return () => {};
  if (GUARDED_WINDOWS.has(win)) return () => {};
  GUARDED_WINDOWS.add(win);

  const isGameIframe = Boolean(opts?.isGameIframe);

  // Prevent 2-finger trackpad horizontal overscroll navigation
  try {
    if (win.document?.documentElement) {
      win.document.documentElement.style.overscrollBehavior = 'none';
    }
    if (win.document?.body) {
      win.document.body.style.overscrollBehavior = 'none';
    }
  } catch {
    // Ignore read-only document errors
  }

  // Lock history on top-level shell window so Back/Forward can never navigate away
  const onPopState = () => {
    try {
      win.history.pushState({ xploreosKiosk: true }, '', win.location.href);
    } catch {
      // Ignore history restrictions
    }
  };
  if (!isGameIframe) {
    try {
      win.history.replaceState({ xploreosKiosk: true }, '', win.location.href);
      win.history.pushState({ xploreosKiosk: true }, '', win.location.href);
    } catch {
      // Ignore history restrictions
    }
    win.addEventListener('popstate', onPopState);
  }

  const onKeyDownCapture = (ev: KeyboardEvent) => {
    if (isBlockedBrowserShortcut(ev, opts)) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  };

  const onKeyDownBubble = (ev: KeyboardEvent) => {
    if (!ev.defaultPrevented && isBlockedUnhandledBubbleShortcut(ev)) {
      ev.preventDefault();
    }
  };

  // Bubble-phase contextmenu blocker preserves XploreFinder & desktop custom menus (which call preventDefault)
  const onContextMenuBubble = (ev: MouseEvent) => {
    if (!ev.defaultPrevented) {
      ev.preventDefault();
    }
  };

  // Block Ctrl/Meta+wheel zoom
  const onWheelCapture = (ev: WheelEvent) => {
    if (ev.ctrlKey || ev.metaKey) {
      ev.preventDefault();
    }
  };

  // Block middle-click (button 1) and hardware Back/Forward mouse buttons (buttons 3 & 4)
  const onMouseButtonCapture = (ev: MouseEvent) => {
    if (ev.button === 1 || ev.button === 3 || ev.button === 4) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  };

  // Prevent dropping external files or links from navigating Chromium away from 127.0.0.1:4000
  const onDragOverBubble = (ev: DragEvent) => {
    if (!ev.defaultPrevented) {
      ev.preventDefault();
    }
  };
  const onDropBubble = (ev: DragEvent) => {
    if (!ev.defaultPrevented) {
      ev.preventDefault();
    }
  };

  win.addEventListener('keydown', onKeyDownCapture, true);
  win.addEventListener('keydown', onKeyDownBubble, false);
  win.addEventListener('contextmenu', onContextMenuBubble, false);
  win.addEventListener('wheel', onWheelCapture, { capture: true, passive: false });
  win.addEventListener('mousedown', onMouseButtonCapture, true);
  win.addEventListener('mouseup', onMouseButtonCapture, true);
  win.addEventListener('auxclick', onMouseButtonCapture, true);
  win.addEventListener('dragover', onDragOverBubble, false);
  win.addEventListener('drop', onDropBubble, false);

  return () => {
    GUARDED_WINDOWS.delete(win);
    if (!isGameIframe) {
      win.removeEventListener('popstate', onPopState);
    }
    win.removeEventListener('keydown', onKeyDownCapture, true);
    win.removeEventListener('keydown', onKeyDownBubble, false);
    win.removeEventListener('contextmenu', onContextMenuBubble, false);
    win.removeEventListener('wheel', onWheelCapture, true);
    win.removeEventListener('mousedown', onMouseButtonCapture, true);
    win.removeEventListener('mouseup', onMouseButtonCapture, true);
    win.removeEventListener('auxclick', onMouseButtonCapture, true);
    win.removeEventListener('dragover', onDragOverBubble, false);
    win.removeEventListener('drop', onDropBubble, false);
  };
}
