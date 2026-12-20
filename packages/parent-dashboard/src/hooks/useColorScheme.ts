import { useCallback, useEffect, useRef, useState } from 'react';

export const APPEARANCE_STORAGE_KEY = 'xploreos-gateway-appearance';
export const LIGHT_THEME_COLOR = '#F6F7F9';
export const DARK_THEME_COLOR = '#0B0D11';

export type AppearancePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface MediaQueryListLike {
  matches: boolean;
  addEventListener?: (type: 'change', listener: (ev: { matches: boolean }) => void) => void;
  removeEventListener?: (type: 'change', listener: (ev: { matches: boolean }) => void) => void;
  addListener?: (listener: (ev: { matches: boolean }) => void) => void;
  removeListener?: (listener: (ev: { matches: boolean }) => void) => void;
}

export interface DocumentLike {
  documentElement: {
    dataset: Record<string, string | undefined>;
    style: { colorScheme?: string };
  };
  getElementById(id: string): { setAttribute(name: string, value: string): void } | null;
}

export function normalizeAppearance(raw: string | null | undefined): AppearancePreference {
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return 'system';
}

export function readStoredAppearance(storage?: StorageLike | null): AppearancePreference {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return 'system';
    return normalizeAppearance(target.getItem(APPEARANCE_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function persistAppearance(
  appearance: AppearancePreference,
  storage?: StorageLike | null
): void {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (target) {
      target.setItem(APPEARANCE_STORAGE_KEY, appearance);
    }
  } catch {
    // Private browsing or disabled storage
  }
}

export function resolveTheme(
  appearance: AppearancePreference,
  systemPrefersDark: boolean
): ResolvedTheme {
  if (appearance === 'light') return 'light';
  if (appearance === 'dark') return 'dark';
  return systemPrefersDark ? 'dark' : 'light';
}

export function applyThemeToDocument(
  resolved: ResolvedTheme,
  doc?: DocumentLike | null
): void {
  const target =
    doc !== undefined
      ? doc
      : typeof document !== 'undefined'
        ? (document as unknown as DocumentLike)
        : null;
  if (!target) return;

  target.documentElement.dataset.theme = resolved;
  target.documentElement.style.colorScheme = resolved;
  const themeMeta = target.getElementById('gw-theme-color');
  if (themeMeta) {
    themeMeta.setAttribute('content', resolved === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR);
  }
}

export interface ColorSchemeState {
  appearance: AppearancePreference;
  resolvedTheme: ResolvedTheme;
}

export interface ColorSchemeController {
  getState(): ColorSchemeState;
  setAppearance(next: AppearancePreference): ColorSchemeState;
  dispose(): void;
}

export function createColorSchemeController(options?: {
  storage?: StorageLike | null;
  mediaQuery?: MediaQueryListLike | null;
  doc?: DocumentLike | null;
  onChange?: (state: ColorSchemeState) => void;
}): ColorSchemeController {
  const storage = options?.storage;
  const doc = options?.doc;
  const mediaQuery: MediaQueryListLike | null =
    options?.mediaQuery !== undefined
      ? options.mediaQuery
      : typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

  let appearance: AppearancePreference = readStoredAppearance(storage);
  let systemDark = Boolean(mediaQuery?.matches);
  let resolvedTheme: ResolvedTheme = resolveTheme(appearance, systemDark);

  applyThemeToDocument(resolvedTheme, doc);

  const emit = () => {
    options?.onChange?.({ appearance, resolvedTheme });
  };

  const handleMediaChange = (ev: { matches: boolean }) => {
    systemDark = Boolean(ev.matches);
    const nextResolved = resolveTheme(appearance, systemDark);
    if (nextResolved !== resolvedTheme) {
      resolvedTheme = nextResolved;
      applyThemeToDocument(resolvedTheme, doc);
      emit();
    }
  };

  if (mediaQuery) {
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleMediaChange);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(handleMediaChange);
    }
  }

  return {
    getState: () => ({ appearance, resolvedTheme }),
    setAppearance: (next: AppearancePreference) => {
      appearance = normalizeAppearance(next);
      persistAppearance(appearance, storage);
      resolvedTheme = resolveTheme(appearance, systemDark);
      applyThemeToDocument(resolvedTheme, doc);
      emit();
      return { appearance, resolvedTheme };
    },
    dispose: () => {
      if (!mediaQuery) return;
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleMediaChange);
      } else if (typeof mediaQuery.removeListener === 'function') {
        mediaQuery.removeListener(handleMediaChange);
      }
    },
  };
}

export function useColorScheme(): {
  appearance: AppearancePreference;
  resolvedTheme: ResolvedTheme;
  setAppearance: (next: AppearancePreference) => void;
} {
  const controllerRef = useRef<ColorSchemeController | null>(null);
  const [state, setState] = useState<ColorSchemeState>(() => {
    const pref = readStoredAppearance();
    const sysDark =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    return {
      appearance: pref,
      resolvedTheme: resolveTheme(pref, sysDark),
    };
  });

  useEffect(() => {
    const ctrl = createColorSchemeController({
      onChange: (next) => setState(next),
    });
    controllerRef.current = ctrl;
    setState(ctrl.getState());
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  const setAppearance = useCallback((next: AppearancePreference) => {
    if (controllerRef.current) {
      controllerRef.current.setAppearance(next);
      return;
    }
    persistAppearance(next);
    const sysDark =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved = resolveTheme(next, sysDark);
    applyThemeToDocument(resolved);
    setState({ appearance: next, resolvedTheme: resolved });
  }, []);

  return {
    appearance: state.appearance,
    resolvedTheme: state.resolvedTheme,
    setAppearance,
  };
}
