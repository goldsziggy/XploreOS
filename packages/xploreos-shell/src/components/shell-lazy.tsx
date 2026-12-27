import React, { Suspense } from 'react';
import type {
  PickerProfile,
  SystemTelemetry,
  VisualTheme,
} from '@xploreos/shared';
import {
  VISUAL_THEME_META,
  isVisualTheme,
  resolveVisualTheme,
} from '@xploreos/shared';
import {
  X,
} from 'lucide-react';
import {
  CURRICULUM_APP_TITLES,
  type BuiltinCurriculumAppSlug,
  type CurriculumAppWindowProps,
} from '../utils/curriculum-api';

export type CurriculumWindowId = BuiltinCurriculumAppSlug;

export type AppWindowId =
  | 'finder'
  | 'education-center'
  | 'classroom'
  | 'apps'
  | 'games'
  | 'store'
  | 'writer'
  | 'slides'
  | 'sketch'
  | 'clock'
  | 'xplore-preview'
  | 'mail'
  | 'grokbot'
  | 'active-game'
  | 'telemetry'
  | 'personalize'
  | CurriculumWindowId;

export type ShellPhase = 'picker' | 'desk' | 'parent';

export interface XploreosGpuInfo {
  vendor: string;
  renderer: string;
  hardwareAccelerated: boolean;
}

export interface XploreosRafMetrics {
  frames: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  fps: number;
}

export interface XploreosPerfProbe {
  getGpuInfo: () => XploreosGpuInfo;
  measureRaf: (durationMs?: number) => Promise<XploreosRafMetrics>;
}

declare global {
  interface Window {
    __xploreosPerf?: XploreosPerfProbe;
  }
}

// Preloadable lazy helper: once preloaded on Dock/menu hover, renders synchronously with 0 Suspense flash!
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function createPreloadableLazy<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>
): { Component: React.FC<React.ComponentProps<T>>; preload: () => void } {
  let loaded: T | null = null;
  let pending: Promise<{ default: T }> | null = null;
  const load = () => {
    if (!pending) {
      pending = loader().then((mod) => {
        loaded = mod.default;
        return mod;
      });
    }
    return pending;
  };
  const LazyInner = React.lazy(load);
  const Wrapper: React.FC<React.ComponentProps<T>> = (props) => {
    if (loaded) {
      return React.createElement(loaded, props);
    }
    return React.createElement(LazyInner, props);
  };
  return {
    Component: Wrapper,
    preload: () => {
      void load();
    },
  };
}

const lazyFinder = createPreloadableLazy(() => import('../apps/XploreFinder').then((m) => ({ default: m.XploreFinder })));
const lazyEducationCenter = createPreloadableLazy(() =>
  import('../apps/EducationCenter').then((m) => ({ default: m.EducationCenter }))
);
const lazyClassroom = createPreloadableLazy(() =>
  import('../apps/compass-classroom/CompassClassroom').then((m) => ({ default: m.CompassClassroom }))
);
const lazyWriter = createPreloadableLazy(() => import('../apps/StoryWriter').then((m) => ({ default: m.StoryWriter })));
const lazySlideStudio = createPreloadableLazy(() => import('../apps/SlideStudio').then((m) => ({ default: m.SlideStudio })));
const lazySketch = createPreloadableLazy(() => import('../apps/XploreSketch').then((m) => ({ default: m.XploreSketch })));
const lazyClock = createPreloadableLazy(() => import('../apps/XploreClock').then((m) => ({ default: m.XploreClock })));
const lazyPreview = createPreloadableLazy(() => import('../apps/XplorePreview').then((m) => ({ default: m.XplorePreview })));
const lazyMail = createPreloadableLazy(() => import('../apps/ClubhouseMail').then((m) => ({ default: m.ClubhouseMail })));
const lazyGrokbot = createPreloadableLazy(() => import('../apps/GrokbotPal').then((m) => ({ default: m.GrokbotPal })));
const lazyTelemetry = createPreloadableLazy(() =>
  import('./SystemTelemetry').then((m) => ({ default: m.SystemTelemetryPanel }))
);
const lazyPersonalize = createPreloadableLazy(() =>
  import('./PersonalizePanel').then((m) => ({ default: m.PersonalizePanel }))
);
const lazyParentMode = createPreloadableLazy(() =>
  import('./ParentMode').then((m) => ({ default: m.ParentMode }))
);
const lazyControlCenter = createPreloadableLazy(() =>
  import('./ControlCenter').then((m) => ({ default: m.ControlCenter }))
);
const lazyAppsLauncher = createPreloadableLazy(() =>
  import('./AppsLauncher').then((m) => ({ default: m.AppsLauncher }))
);
const lazyGamesLibrary = createPreloadableLazy(() =>
  import('../apps/GamesLibrary').then((m) => ({ default: m.GamesLibrary }))
);
const lazyRewardStore = createPreloadableLazy(() =>
  import('../apps/RewardStore').then((m) => ({ default: m.RewardStore }))
);

// v0.7 built-in curriculum windows (authored by curriculum-apps), lazy so the desk boot stays lean.
const lazyPhonogramChunkStudio = createPreloadableLazy<React.ComponentType<CurriculumAppWindowProps>>(() =>
  import('../apps/PhonogramChunkStudio').then((m) => ({ default: m.PhonogramChunkStudio }))
);
const lazyAncientChronicle = createPreloadableLazy<React.ComponentType<CurriculumAppWindowProps>>(() =>
  import('../apps/AncientChronicle').then((m) => ({ default: m.AncientChronicle }))
);
const lazyScrunchMapCaller = createPreloadableLazy<React.ComponentType<CurriculumAppWindowProps>>(() =>
  import('../apps/ScrunchMapCaller').then((m) => ({ default: m.ScrunchMapCaller }))
);
const lazyMakerQuestSnap = createPreloadableLazy<React.ComponentType<CurriculumAppWindowProps>>(() =>
  import('../apps/MakerQuestSnap').then((m) => ({ default: m.MakerQuestSnap }))
);

export const CURRICULUM_WINDOWS: Record<
  CurriculumWindowId,
  { Component: React.FC<CurriculumAppWindowProps>; preload: () => void; title: string }
> = {
  'phonogram-chunk-studio': { ...lazyPhonogramChunkStudio, title: CURRICULUM_APP_TITLES['phonogram-chunk-studio'] },
  'ancient-chronicle': { ...lazyAncientChronicle, title: CURRICULUM_APP_TITLES['ancient-chronicle'] },
  'scrunchmap-caller': { ...lazyScrunchMapCaller, title: CURRICULUM_APP_TITLES['scrunchmap-caller'] },
  'maker-quest-snap': { ...lazyMakerQuestSnap, title: CURRICULUM_APP_TITLES['maker-quest-snap'] },
};

export const preloadFinder = lazyFinder.preload;
export const preloadEducationCenter = lazyEducationCenter.preload;
export const preloadClassroom = lazyClassroom.preload;
export const preloadWriter = lazyWriter.preload;
export const preloadSlideStudio = lazySlideStudio.preload;
export const preloadSketch = lazySketch.preload;
export const preloadClock = lazyClock.preload;
export const preloadPreview = lazyPreview.preload;
export const preloadMail = lazyMail.preload;
export const preloadGrokbot = lazyGrokbot.preload;
export const preloadApps = lazyAppsLauncher.preload;
export const preloadGames = lazyGamesLibrary.preload;
export const preloadStore = lazyRewardStore.preload;
export const preloadControlCenter = lazyControlCenter.preload;
export const preloadTelemetry = lazyTelemetry.preload;
export const preloadPersonalize = lazyPersonalize.preload;
export const preloadParentMode = lazyParentMode.preload;

export const XploreFinder = lazyFinder.Component;
export const EducationCenter = lazyEducationCenter.Component;
export const CompassClassroom = lazyClassroom.Component;
export const StoryWriter = lazyWriter.Component;
export const SlideStudio = lazySlideStudio.Component;
export const XploreSketch = lazySketch.Component;
export const XploreClock = lazyClock.Component;
export const XplorePreview = lazyPreview.Component;
export const ClubhouseMail = lazyMail.Component;
export const GrokbotPal = lazyGrokbot.Component;
export const SystemTelemetryPanel = lazyTelemetry.Component;
export const PersonalizePanel = lazyPersonalize.Component;
export const ParentMode = lazyParentMode.Component;
export const ControlCenter = lazyControlCenter.Component;
export const AppsLauncher = lazyAppsLauncher.Component;
export const GamesLibrary = lazyGamesLibrary.Component;
export const RewardStore = lazyRewardStore.Component;

export const WindowLazyFallback: React.FC = () => (
  <div
    style={{
      height: '100%',
      minHeight: 160,
      display: 'grid',
      placeItems: 'center',
      background: 'var(--xplore-surface-window)',
      color: 'var(--xplore-text-muted)',
      fontSize: 13.5,
      fontWeight: 500,
    }}
  >
    Loading...
  </div>
);

export const OFFLINE_PROFILES: PickerProfile[] = [
  { id: 'child-explorer', kind: 'child', displayName: 'Explorer', avatarUrl: '/assets/avatar-fox.png', theme: 'explorers' },
  { id: 'child-sprout', kind: 'child', displayName: 'Sprout', avatarUrl: '/assets/avatar-owl.png', theme: 'little' },
  { id: 'child-scout', kind: 'child', displayName: 'Scout', avatarUrl: '/assets/avatar-bear.png', theme: 'adventurers' },
  { id: 'parent', kind: 'parent', displayName: 'Parent', avatarUrl: '/assets/avatar-parent.png' },
];

export function readStoredSession(): { phase: ShellPhase; child: PickerProfile | null } {
  try {
    const raw = sessionStorage.getItem('xploreos.session');
    if (!raw) return { phase: 'picker', child: null };
    const parsed = JSON.parse(raw) as { phase?: ShellPhase; child?: PickerProfile | null };
    if (parsed.phase === 'desk' && parsed.child?.kind === 'child') return { phase: 'desk', child: parsed.child };
    if (parsed.phase === 'parent') return { phase: 'parent', child: null };
  } catch {
    // Fallback to picker
  }
  return { phase: 'picker', child: null };
}

export function rememberSession(phase: ShellPhase, child: PickerProfile | null): void {
  sessionStorage.setItem('xploreos.session', JSON.stringify({ phase, child }));
}

export function visualThemeStorageKey(childId: string): string {
  return `xploreos:visualTheme:${childId}`;
}

export function wallpaperStorageKey(childId: string): string {
  return `xploreos:wallpaper:${childId}`;
}

export function readStoredVisualTheme(childId?: string | null): VisualTheme | null {
  if (!childId) return null;
  try {
    const raw = localStorage.getItem(visualThemeStorageKey(childId));
    return isVisualTheme(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function writeStoredVisualTheme(childId: string | null | undefined, vt: VisualTheme): void {
  if (!childId) return;
  try {
    localStorage.setItem(visualThemeStorageKey(childId), vt);
  } catch {
    // ignore storage errors
  }
}

export function readStoredWallpaper(childId?: string | null): string | null {
  if (!childId) return null;
  try {
    const raw = localStorage.getItem(wallpaperStorageKey(childId));
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function writeStoredWallpaper(childId: string | null | undefined, wp: string): void {
  if (!childId) return;
  try {
    localStorage.setItem(wallpaperStorageKey(childId), wp);
  } catch {
    // ignore storage errors
  }
}

export function resolveThemeWallpaper(vt: VisualTheme, candidate?: string | null): string {
  const meta = VISUAL_THEME_META[resolveVisualTheme(vt)];
  if (candidate && meta.wallpapers.some((w) => w.id === candidate)) {
    return candidate;
  }
  return meta.defaultWallpaper;
}

/** Crisp SVG Progress Ring for Top Menu Bar `Today X/Y` pill */
export const ProgressRingSvg: React.FC<{ done: number; total: number }> = ({ done, total }) => {
  const ratio = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  const r = 6;
  const c = 2 * Math.PI * r;
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2" />
      <circle
        cx="8"
        cy="8"
        r={r}
        fill="none"
        stroke="var(--xplore-semantic-ok)"
        strokeWidth="2"
        strokeDasharray={`${c * ratio} ${c}`}
        strokeLinecap="round"
        transform="rotate(-90 8 8)"
      />
    </svg>
  );
};

/** Crisp SVG Battery Capsule for Top Menu Bar */
export const BatteryCapsuleSvg: React.FC<{ percent: number; charging: boolean; low: boolean }> = ({
  percent,
  charging,
  low,
}) => {
  const fillW = Math.max(2, Math.round((Math.min(100, Math.max(0, percent)) / 100) * 16));
  const fillColor = low ? 'var(--xplore-semantic-stop)' : charging ? 'var(--xplore-semantic-ok)' : 'currentColor';
  return (
    <svg width="24" height="12" viewBox="0 0 24 12" aria-hidden="true">
      <rect x="0.75" y="1.25" width="19.5" height="9.5" rx="2.5" stroke="currentColor" strokeOpacity="0.65" strokeWidth="1.2" fill="none" />
      <rect x="2.5" y="3" width={fillW} height="6" rx="1.2" fill={fillColor} />
      <rect x="21" y="4" width="2" height="4" rx="0.8" fill="currentColor" fillOpacity="0.55" />
    </svg>
  );
};

/** Theme-inheriting monochrome Finder smiley vector for Dock */
export const FinderDockSvg: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.7" />
    <path d="M12.5 3.5C11.2 8 10.8 11.2 12.2 14.5H9.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="8.5" cy="9.5" r="1.1" fill="currentColor" />
    <circle cx="15.5" cy="9.5" r="1.1" fill="currentColor" />
    <path d="M8 15.8C9.3 17.3 14.7 17.3 16 15.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/** Graduation-cap + compass star emblem for Education Center Dock tile (Mock 37) */
export const EducationCenterDockSvg: React.FC = () => (
  <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">
    <path
      d="M13 4.2L22.2 8.7L13 13.2L3.8 8.7L13 4.2Z"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path
      d="M7.2 10.8V16.1C7.2 17.8 9.8 19.3 13 19.3C16.2 19.3 18.8 17.8 18.8 16.1V10.8"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M21.4 9.5V15.4" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    <path
      d="M13 14.7L13.9 16.5L15.7 17.4L13.9 18.3L13 20.1L12.1 18.3L10.3 17.4L12.1 16.5L13 14.7Z"
      fill="currentColor"
    />
  </svg>
);
