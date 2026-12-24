import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isBlockedBrowserShortcut,
  isBlockedUnhandledBubbleShortcut,
  type KioskKeyEventLike,
} from './kiosk-guard.js';

function makeKey(overrides: Partial<KioskKeyEventLike>): KioskKeyEventLike {
  return {
    key: '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target: null,
    ...overrides,
  };
}

describe('kiosk-guard browser shortcut blocker', () => {
  it('blocks history, downloads, tabs, windows, DevTools, reload, zoom, bookmarks, and navigation shortcuts', () => {
    const blocked: KioskKeyEventLike[] = [
      makeKey({ ctrlKey: true, key: 'h' }), // History
      makeKey({ metaKey: true, key: 'h' }), // History (Cmd)
      makeKey({ ctrlKey: true, key: 'j' }), // Downloads
      makeKey({ ctrlKey: true, key: 't' }), // New Tab
      makeKey({ ctrlKey: true, key: 'n' }), // New Window
      makeKey({ ctrlKey: true, key: 'w' }), // Close Tab
      makeKey({ ctrlKey: true, key: 'q' }), // Quit Browser
      makeKey({ ctrlKey: true, key: 'u' }), // View Source
      makeKey({ ctrlKey: true, key: 'o' }), // Open File
      makeKey({ ctrlKey: true, key: 'l' }), // Focus Location Bar
      makeKey({ ctrlKey: true, key: 'k' }), // Search Omnibox
      makeKey({ ctrlKey: true, key: 'd' }), // Bookmark
      makeKey({ ctrlKey: true, key: 'r' }), // Reload
      makeKey({ ctrlKey: true, key: 'g' }), // Find Next
      makeKey({ ctrlKey: true, key: '+' }), // Zoom In
      makeKey({ ctrlKey: true, key: '=' }), // Zoom In
      makeKey({ ctrlKey: true, key: '-' }), // Zoom Out
      makeKey({ ctrlKey: true, key: '0' }), // Reset Zoom
      makeKey({ ctrlKey: true, shiftKey: true, key: 'I' }), // DevTools
      makeKey({ ctrlKey: true, shiftKey: true, key: 'J' }), // Console
      makeKey({ ctrlKey: true, shiftKey: true, key: 'C' }), // Inspector
      makeKey({ ctrlKey: true, shiftKey: true, key: 'N' }), // Incognito
      makeKey({ ctrlKey: true, shiftKey: true, key: 'T' }), // Reopen Tab
      makeKey({ ctrlKey: true, shiftKey: true, key: 'B' }), // Bookmarks Bar
      makeKey({ ctrlKey: true, shiftKey: true, key: 'O' }), // Bookmark Manager
      makeKey({ ctrlKey: true, shiftKey: true, key: 'M' }), // Profile Switcher
      makeKey({ ctrlKey: true, shiftKey: true, key: 'Delete' }), // Clear Data
      makeKey({ shiftKey: true, key: 'Escape' }), // Chrome Task Manager
      makeKey({ altKey: true, key: 'ArrowLeft' }), // Browser Back
      makeKey({ altKey: true, key: 'ArrowRight' }), // Browser Forward
      makeKey({ altKey: true, key: 'Home' }), // Browser Home
      makeKey({ altKey: true, key: 'F4' }), // Close Window
      makeKey({ altKey: true, key: 'e' }), // Chrome Menu
      makeKey({ altKey: true, key: 'f' }), // Chrome Menu
      makeKey({ altKey: true, shiftKey: true, key: 'I' }), // Chrome Feedback
      makeKey({ metaKey: true, key: '[' }), // macOS Back
      makeKey({ metaKey: true, key: ']' }), // macOS Forward
      makeKey({ key: 'F1' }),
      makeKey({ key: 'F3' }),
      makeKey({ key: 'F5' }),
      makeKey({ key: 'F6' }),
      makeKey({ key: 'F7' }),
      makeKey({ key: 'F10' }),
      makeKey({ key: 'BrowserBack' }),
      makeKey({ key: 'BrowserForward' }),
      makeKey({ key: 'Backspace' }), // Outside input on desktop shell
    ];

    for (const ev of blocked) {
      assert.equal(
        isBlockedBrowserShortcut(ev),
        true,
        `Expected shortcut to be blocked: ${JSON.stringify(ev)}`
      );
    }
  });

  it('preserves legitimate XploreOS desktop, editing, game, fullscreen, and Parent Terminal shortcuts', () => {
    const inputTarget = { tagName: 'INPUT', isContentEditable: false } as unknown as EventTarget;
    const terminalTarget = {
      closest: (sel: string) => (sel.includes('.xterm') ? {} : null),
    } as unknown as EventTarget;

    const allowed: Array<{ ev: KioskKeyEventLike; opts?: { isGameIframe?: boolean } }> = [
      { ev: makeKey({ metaKey: true, key: 'w' }) }, // Close focused MacWindow
      { ev: makeKey({ metaKey: true, key: 'm' }) }, // Minimize focused MacWindow
      { ev: makeKey({ metaKey: true, key: 'p' }) }, // Unified Print
      { ev: makeKey({ ctrlKey: true, key: 'p' }) }, // Unified Print
      { ev: makeKey({ metaKey: true, key: ' ' }) }, // Spotlight
      { ev: makeKey({ ctrlKey: true, key: ' ' }) }, // Spotlight
      { ev: makeKey({ metaKey: true, key: 'Tab' }) }, // App Switcher
      { ev: makeKey({ altKey: true, key: 'Tab' }) }, // App Switcher
      { ev: makeKey({ key: 'F11' }) }, // Full Screen toggle
      { ev: makeKey({ ctrlKey: true, metaKey: true, key: 'f' }) }, // Ctrl+Cmd+F Full Screen
      { ev: makeKey({ key: 'F12' }) }, // Home
      { ev: makeKey({ ctrlKey: true, key: 'c' }) }, // Copy
      { ev: makeKey({ ctrlKey: true, key: 'v' }) }, // Paste
      { ev: makeKey({ ctrlKey: true, key: 'x' }) }, // Cut
      { ev: makeKey({ ctrlKey: true, key: 'a' }) }, // Select All
      { ev: makeKey({ ctrlKey: true, key: 'z' }) }, // Undo
      { ev: makeKey({ ctrlKey: true, shiftKey: true, key: 'Z' }) }, // Redo
      { ev: makeKey({ key: 'Backspace', target: inputTarget }) }, // Editing text
      { ev: makeKey({ key: 'Backspace' }), opts: { isGameIframe: true } }, // Games like Lunchbox Lab / Spell-O-Matic
      { ev: makeKey({ ctrlKey: true, key: 'd', target: terminalTarget }) }, // Parent Terminal EOF
      { ev: makeKey({ ctrlKey: true, key: 'l', target: terminalTarget }) }, // Parent Terminal Clear
      { ev: makeKey({ ctrlKey: true, shiftKey: true, key: 'C', target: terminalTarget }) }, // Parent Terminal Copy
    ];

    for (const { ev, opts } of allowed) {
      assert.equal(
        isBlockedBrowserShortcut(ev, opts),
        false,
        `Expected shortcut to remain allowed: ${JSON.stringify(ev)}`
      );
    }
  });

  it('catches unhandled Ctrl/Cmd+S and Ctrl/Cmd+F on bubble phase to suppress Save Page As and Find bar', () => {
    assert.equal(isBlockedUnhandledBubbleShortcut(makeKey({ ctrlKey: true, key: 's' })), true);
    assert.equal(isBlockedUnhandledBubbleShortcut(makeKey({ metaKey: true, key: 's' })), true);
    assert.equal(isBlockedUnhandledBubbleShortcut(makeKey({ ctrlKey: true, key: 'f' })), true);
    assert.equal(isBlockedUnhandledBubbleShortcut(makeKey({ metaKey: true, key: 'f' })), true);
    assert.equal(isBlockedUnhandledBubbleShortcut(makeKey({ ctrlKey: true, metaKey: true, key: 'f' })), false);
    assert.equal(isBlockedUnhandledBubbleShortcut(makeKey({ ctrlKey: true, key: 'c' })), false);
  });
});
