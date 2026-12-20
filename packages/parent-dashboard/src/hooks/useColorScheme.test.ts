import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  APPEARANCE_STORAGE_KEY,
  createColorSchemeController,
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  readStoredAppearance,
  resolveTheme,
  type DocumentLike,
  type MediaQueryListLike,
  type StorageLike,
} from './useColorScheme';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

function createFakeDoc() {
  const metaAttrs: Record<string, string> = { content: LIGHT_THEME_COLOR };
  const doc: DocumentLike = {
    documentElement: {
      dataset: {},
      style: {},
    },
    getElementById: (id: string) =>
      id === 'gw-theme-color'
        ? {
            setAttribute: (name, value) => {
              metaAttrs[name] = value;
            },
          }
        : null,
  };
  return { doc, metaAttrs };
}

function createFakeMediaQuery(initialMatches: boolean) {
  const listeners = new Set<(ev: { matches: boolean }) => void>();
  const mql: MediaQueryListLike = {
    matches: initialMatches,
    addEventListener: (_type, listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener);
    },
  };
  const trigger = (matches: boolean) => {
    mql.matches = matches;
    for (const listener of listeners) {
      listener({ matches });
    }
  };
  return { mql, trigger, listenerCount: () => listeners.size };
}

describe('useColorScheme controller & helpers', () => {
  it('resolves system, light, and dark preferences deterministically', () => {
    assert.equal(resolveTheme('system', false), 'light');
    assert.equal(resolveTheme('system', true), 'dark');
    assert.equal(resolveTheme('light', true), 'light');
    assert.equal(resolveTheme('dark', false), 'dark');
  });

  it('defaults to system appearance and follows live prefers-color-scheme changes', () => {
    const storage = createMemoryStorage();
    const { doc, metaAttrs } = createFakeDoc();
    const { mql, trigger, listenerCount } = createFakeMediaQuery(false);
    const changes: Array<{ appearance: string; resolvedTheme: string }> = [];

    const ctrl = createColorSchemeController({
      storage,
      mediaQuery: mql,
      doc,
      onChange: (state) => changes.push(state),
    });

    assert.equal(readStoredAppearance(storage), 'system');
    assert.deepEqual(ctrl.getState(), { appearance: 'system', resolvedTheme: 'light' });
    assert.equal(doc.documentElement.dataset.theme, 'light');
    assert.equal(metaAttrs.content, LIGHT_THEME_COLOR);
    assert.equal(listenerCount(), 1);

    // System flips to Dark Mode
    trigger(true);
    assert.deepEqual(ctrl.getState(), { appearance: 'system', resolvedTheme: 'dark' });
    assert.equal(doc.documentElement.dataset.theme, 'dark');
    assert.equal(doc.documentElement.style.colorScheme, 'dark');
    assert.equal(metaAttrs.content, DARK_THEME_COLOR);
    assert.equal(changes.length, 1);

    // System flips back to Light Mode
    trigger(false);
    assert.deepEqual(ctrl.getState(), { appearance: 'system', resolvedTheme: 'light' });
    assert.equal(doc.documentElement.dataset.theme, 'light');
    assert.equal(metaAttrs.content, LIGHT_THEME_COLOR);

    ctrl.dispose();
    assert.equal(listenerCount(), 0);
  });

  it('persists explicit light/dark overrides and ignores system changes while pinned', () => {
    const storage = createMemoryStorage();
    const { doc, metaAttrs } = createFakeDoc();
    const { mql, trigger } = createFakeMediaQuery(true);

    const ctrl = createColorSchemeController({ storage, mediaQuery: mql, doc });
    assert.equal(ctrl.getState().resolvedTheme, 'dark');

    // Pin to Light Mode
    ctrl.setAppearance('light');
    assert.equal(storage.getItem(APPEARANCE_STORAGE_KEY), 'light');
    assert.equal(doc.documentElement.dataset.theme, 'light');
    assert.equal(metaAttrs.content, LIGHT_THEME_COLOR);

    // System toggles shouldn't override pinned Light Mode
    trigger(false);
    trigger(true);
    assert.equal(ctrl.getState().resolvedTheme, 'light');
    assert.equal(doc.documentElement.dataset.theme, 'light');

    // Switch back to System -> immediately picks up dark system state
    ctrl.setAppearance('system');
    assert.equal(storage.getItem(APPEARANCE_STORAGE_KEY), 'system');
    assert.equal(ctrl.getState().resolvedTheme, 'dark');
    assert.equal(doc.documentElement.dataset.theme, 'dark');
    assert.equal(metaAttrs.content, DARK_THEME_COLOR);

    ctrl.dispose();
  });

  it('restores stored dark preference on fresh boot', () => {
    const storage = createMemoryStorage({ [APPEARANCE_STORAGE_KEY]: 'dark' });
    const { doc, metaAttrs } = createFakeDoc();
    const { mql } = createFakeMediaQuery(false);

    const ctrl = createColorSchemeController({ storage, mediaQuery: mql, doc });
    assert.deepEqual(ctrl.getState(), { appearance: 'dark', resolvedTheme: 'dark' });
    assert.equal(doc.documentElement.dataset.theme, 'dark');
    assert.equal(metaAttrs.content, DARK_THEME_COLOR);
    ctrl.dispose();
  });
});
