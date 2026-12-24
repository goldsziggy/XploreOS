import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivePlaySession,
  AgeTheme,
  AppManifest,
  CanvasMcpCommand,
  CanvasStateSnapshot,
  CompassAiConfig,
  DailyBatchedAssignment,
  DeskFileEntry,
  DeskFolder,
  DeviceControlsState,
  DictationState,
  GameProgressSummary,
  GamepadsState,
  HardwareOsdKind,
  PickerProfile,
  ScreenTimeGrantKind,
  ScreenTimeStatus,
  ShellWsEvent,
  SystemTelemetry,
  UnifiedWindowEntry,
  VisualTheme,
  WorksheetDocument,
} from '@xploreos/shared';
import {
  COMPASS_DEFAULT_MODULE_IDS,
  DEFAULT_VISUAL_THEME,
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  SHELL_APP_SLUGS,
  VISUAL_THEME_META,
  isVisualTheme,
  resolveVisualTheme,
  themeCssVars,
} from '@xploreos/shared';
import {
  AppWindow,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Compass,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  GraduationCap,
  Hand,
  LayoutGrid,
  Lock,
  Magnet,
  Mail,
  Maximize2,
  Mic,
  Minimize2,
  Monitor,
  Moon,
  Palette,
  PanelLeft,
  PenLine,
  Pencil,
  Play,
  Presentation,
  Printer,
  RefreshCw,
  Save,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import './styles/tactile.css';
import './styles/themes.css';
import './styles/xplore-preview.css';
import './styles/education-center.css';
import { MacWindow } from './components/MacWindow';
import { TactileDesktopIcon, TactileDockIcon, type DesktopIconKind } from './components/TactileIcon';
import { XploreLogo } from './components/XploreLogo';
import { BootSplashOverlay, shouldShowColdBootSplash } from './components/BootSplashOverlay';
import { DailyChecklist, type CheckItem } from './components/DailyChecklist';
import { GuideSpriteAvatar } from './components/GuideSpriteAvatar';
import { resolveChecklistLaunchTarget } from './utils/checklist-launch';
import { ProfilePicker } from './components/ProfilePicker';
import { TimeUpOverlay } from './components/TimeUpOverlay';
import { CmdTabSwitcher, type SwitcherEntry } from './components/CmdTabSwitcher';
import { ContextMenu, type ContextMenuState } from './components/ContextMenu';
import { DictationHud } from './components/DictationHud';
import { TopBarClock } from './components/TopBarClock';
import { ScreenTimePill } from './components/ScreenTimePill';
import type { AppsFilter, OfficeAppId } from './components/AppsLauncher';
import type { GameLaunchOptions } from './apps/GameOpenBox';
import type { ActiveWritingPrompt, ExternalStoryDoc, OfficeFileActionCommand } from './apps/StoryWriter';
import { parseSlideDeckJson, type ExternalSlideDeck } from './apps/SlideStudio';
import type { PreviewDictationEvent, PreviewMenuCommand, XplorePreviewTarget } from './apps/XplorePreview';
import type {
  EducationCenterDictationEvent,
  EducationCenterMenuCommand,
  EducationCenterNavState,
} from './apps/EducationCenter';
import type { GrokbotStreamUpdate } from './apps/GrokbotPal';
import { installKioskGuard } from './utils/kiosk-guard';
import {
  AGENT_HTTP,
  AGENT_WS,
  DEFAULT_DICTATION_STATE,
  FALLBACK_APPS,
  FALLBACK_DESK_FILES,
  FALLBACK_DEVICE_CONTROLS,
  FALLBACK_GAMEPADS_STATE,
  agentFetch,
  createDeskFolder,
  extendChildTime,
  fetchBootstrap,
  fetchDeskDocContent,
  fetchDeskFiles,
  fetchDeviceControls,
  fetchDictationState,
  fetchExternalWindows,
  fetchKidMail,
  fetchKidPrinterStatus,
  fetchPickerProfiles,
  fetchSystemTelemetry,
  focusExternalWindow,
  insertTextIntoActiveElement,
  isEditableElement,
  launchExternalWindow,
  normalizeDeviceControls,
  postPresence,
  printKidWorksheet,
  resolveAppEntryUrl,
  resolveLoopbackUrl,
  resumeParentFrozenApp,
  returnToHomeShell,
  saveKidDeck,
  saveKidStory,
  selectChildSession,
  sendKidActivityHeartbeat,
  setFirstParentPin,
  setParentFreeExplore,
  setShellProfileId,
  setSpeechAudioState,
  speakText,
  spendCoinsExtendTime,
  startDictation,
  stopDictation,
  trashDeskFile,
  unlockParent,
  updateProfilePreferences,
} from './utils/api';
import { installShellMacKeymap } from './utils/mac-keymap';
import { installShellGamepadNav } from './utils/gamepad-nav';
import { uiSfx } from './utils/sound-fx';
import { buildKidActivityHeartbeat, type ActiveWorksheetInfo } from './utils/activity-heartbeat';
import {
  BUILTIN_CURRICULUM_APP_SLUGS,
  CURRICULUM_APP_TITLES,
  askKidMcpCoPilot,
  isBuiltinCurriculumAppSlug,
  postKidCanvasState,
  type BuiltinCurriculumAppSlug,
  type CurriculumAppWindowProps,
  type KidCurriculumToday,
} from './utils/curriculum-api';

type CurriculumWindowId = BuiltinCurriculumAppSlug;

type AppWindowId =
  | 'finder'
  | 'education-center'
  | 'apps'
  | 'games'
  | 'store'
  | 'writer'
  | 'slides'
  | 'xplore-preview'
  | 'mail'
  | 'grokbot'
  | 'active-game'
  | 'telemetry'
  | 'personalize'
  | CurriculumWindowId;

type ShellPhase = 'picker' | 'desk' | 'parent';

interface XploreosGpuInfo {
  vendor: string;
  renderer: string;
  hardwareAccelerated: boolean;
}

interface XploreosRafMetrics {
  frames: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  fps: number;
}

interface XploreosPerfProbe {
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

const lazyFinder = createPreloadableLazy(() => import('./apps/XploreFinder').then((m) => ({ default: m.XploreFinder })));
const lazyEducationCenter = createPreloadableLazy(() =>
  import('./apps/EducationCenter').then((m) => ({ default: m.EducationCenter }))
);
const lazyWriter = createPreloadableLazy(() => import('./apps/StoryWriter').then((m) => ({ default: m.StoryWriter })));
const lazySlideStudio = createPreloadableLazy(() => import('./apps/SlideStudio').then((m) => ({ default: m.SlideStudio })));
const lazyPreview = createPreloadableLazy(() => import('./apps/XplorePreview').then((m) => ({ default: m.XplorePreview })));
const lazyMail = createPreloadableLazy(() => import('./apps/ClubhouseMail').then((m) => ({ default: m.ClubhouseMail })));
const lazyGrokbot = createPreloadableLazy(() => import('./apps/GrokbotPal').then((m) => ({ default: m.GrokbotPal })));
const lazyTelemetry = createPreloadableLazy(() =>
  import('./components/SystemTelemetry').then((m) => ({ default: m.SystemTelemetryPanel }))
);
const lazyPersonalize = createPreloadableLazy(() =>
  import('./components/PersonalizePanel').then((m) => ({ default: m.PersonalizePanel }))
);
const lazyParentMode = createPreloadableLazy(() =>
  import('./components/ParentMode').then((m) => ({ default: m.ParentMode }))
);
const lazyControlCenter = createPreloadableLazy(() =>
  import('./components/ControlCenter').then((m) => ({ default: m.ControlCenter }))
);
const lazyAppsLauncher = createPreloadableLazy(() =>
  import('./components/AppsLauncher').then((m) => ({ default: m.AppsLauncher }))
);
const lazyGamesLibrary = createPreloadableLazy(() =>
  import('./apps/GamesLibrary').then((m) => ({ default: m.GamesLibrary }))
);
const lazyRewardStore = createPreloadableLazy(() =>
  import('./apps/RewardStore').then((m) => ({ default: m.RewardStore }))
);

// v0.7 built-in curriculum windows (authored by curriculum-apps), lazy so the desk boot stays lean.
const lazyPhonogramChunkStudio = createPreloadableLazy<React.ComponentType<CurriculumAppWindowProps>>(() =>
  import('./apps/PhonogramChunkStudio').then((m) => ({ default: m.PhonogramChunkStudio }))
);
const lazyAncientChronicle = createPreloadableLazy<React.ComponentType<CurriculumAppWindowProps>>(() =>
  import('./apps/AncientChronicle').then((m) => ({ default: m.AncientChronicle }))
);
const lazyScrunchMapCaller = createPreloadableLazy<React.ComponentType<CurriculumAppWindowProps>>(() =>
  import('./apps/ScrunchMapCaller').then((m) => ({ default: m.ScrunchMapCaller }))
);
const lazyMakerQuestSnap = createPreloadableLazy<React.ComponentType<CurriculumAppWindowProps>>(() =>
  import('./apps/MakerQuestSnap').then((m) => ({ default: m.MakerQuestSnap }))
);

const CURRICULUM_WINDOWS: Record<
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
export const preloadWriter = lazyWriter.preload;
export const preloadSlideStudio = lazySlideStudio.preload;
export const preloadPreview = lazyPreview.preload;
export const preloadMail = lazyMail.preload;
export const preloadGrokbot = lazyGrokbot.preload;
export const preloadApps = lazyAppsLauncher.preload;
export const preloadGames = lazyGamesLibrary.preload;
export const preloadStore = lazyRewardStore.preload;
export const preloadControlCenter = lazyControlCenter.preload;
const preloadTelemetry = lazyTelemetry.preload;
const preloadPersonalize = lazyPersonalize.preload;
const preloadParentMode = lazyParentMode.preload;

const XploreFinder = lazyFinder.Component;
const EducationCenter = lazyEducationCenter.Component;
const StoryWriter = lazyWriter.Component;
const SlideStudio = lazySlideStudio.Component;
const XplorePreview = lazyPreview.Component;
const ClubhouseMail = lazyMail.Component;
const GrokbotPal = lazyGrokbot.Component;
const SystemTelemetryPanel = lazyTelemetry.Component;
const PersonalizePanel = lazyPersonalize.Component;
const ParentMode = lazyParentMode.Component;
const ControlCenter = lazyControlCenter.Component;
const AppsLauncher = lazyAppsLauncher.Component;
const GamesLibrary = lazyGamesLibrary.Component;
const RewardStore = lazyRewardStore.Component;

const WindowLazyFallback: React.FC = () => (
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

const OFFLINE_PROFILES: PickerProfile[] = [
  { id: 'child-explorer', kind: 'child', displayName: 'Explorer', avatarUrl: '/assets/avatar-fox.png', theme: 'explorers' },
  { id: 'child-sprout', kind: 'child', displayName: 'Sprout', avatarUrl: '/assets/avatar-owl.png', theme: 'little' },
  { id: 'child-scout', kind: 'child', displayName: 'Scout', avatarUrl: '/assets/avatar-bear.png', theme: 'adventurers' },
  { id: 'parent', kind: 'parent', displayName: 'Parent', avatarUrl: '/assets/avatar-parent.png' },
];

function readStoredSession(): { phase: ShellPhase; child: PickerProfile | null } {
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

function rememberSession(phase: ShellPhase, child: PickerProfile | null): void {
  sessionStorage.setItem('xploreos.session', JSON.stringify({ phase, child }));
}

function visualThemeStorageKey(childId: string): string {
  return `xploreos:visualTheme:${childId}`;
}

function wallpaperStorageKey(childId: string): string {
  return `xploreos:wallpaper:${childId}`;
}

function readStoredVisualTheme(childId?: string | null): VisualTheme | null {
  if (!childId) return null;
  try {
    const raw = localStorage.getItem(visualThemeStorageKey(childId));
    return isVisualTheme(raw) ? raw : null;
  } catch {
    return null;
  }
}

function writeStoredVisualTheme(childId: string | null | undefined, vt: VisualTheme): void {
  if (!childId) return;
  try {
    localStorage.setItem(visualThemeStorageKey(childId), vt);
  } catch {
    // ignore storage errors
  }
}

function readStoredWallpaper(childId?: string | null): string | null {
  if (!childId) return null;
  try {
    const raw = localStorage.getItem(wallpaperStorageKey(childId));
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

function writeStoredWallpaper(childId: string | null | undefined, wp: string): void {
  if (!childId) return;
  try {
    localStorage.setItem(wallpaperStorageKey(childId), wp);
  } catch {
    // ignore storage errors
  }
}

function resolveThemeWallpaper(vt: VisualTheme, candidate?: string | null): string {
  const meta = VISUAL_THEME_META[resolveVisualTheme(vt)];
  if (candidate && meta.wallpapers.some((w) => w.id === candidate)) {
    return candidate;
  }
  return meta.defaultWallpaper;
}

/** Crisp SVG Progress Ring for Top Menu Bar `Today X/Y` pill */
const ProgressRingSvg: React.FC<{ done: number; total: number }> = ({ done, total }) => {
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
const BatteryCapsuleSvg: React.FC<{ percent: number; charging: boolean; low: boolean }> = ({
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
const FinderDockSvg: React.FC = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="1.7" />
    <path d="M12.5 3.5C11.2 8 10.8 11.2 12.2 14.5H9.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="8.5" cy="9.5" r="1.1" fill="currentColor" />
    <circle cx="15.5" cy="9.5" r="1.1" fill="currentColor" />
    <path d="M8 15.8C9.3 17.3 14.7 17.3 16 15.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/** Graduation-cap + compass star emblem for Education Center Dock tile (Mock 37) */
const EducationCenterDockSvg: React.FC = () => (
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

export const App: React.FC = () => {
  // Core Piggy Bank & System State
  const [coins, setCoins] = useState<number>(42);
  const [apps, setApps] = useState<AppManifest[]>(FALLBACK_APPS);
  const [freeExploreMode, setFreeExploreMode] = useState<boolean>(false);
  const [bedtimeOverrideUntilMs, setBedtimeOverrideUntilMs] = useState<number>(0);
  const [unlockedSlugs, setUnlockedSlugs] = useState<string[]>([]);
  const [frozenSession, setFrozenSession] = useState<ActivePlaySession | null>(null);
  const [frozenOverlayMinimized, setFrozenOverlayMinimized] = useState<boolean>(false);
  const [unreadMailCount, setUnreadMailCount] = useState<number>(1);
  const [deskFiles, setDeskFiles] = useState<DeskFileEntry[]>(FALLBACK_DESK_FILES);

  // Real Multi-Window State: open, minimized (preserving state!), deterministic MRU windowOrder
  const [openWindows, setOpenWindows] = useState<AppWindowId[]>(['grokbot']);
  const [minimizedWindows, setMinimizedWindows] = useState<AppWindowId[]>([]);
  const [windowOrder, setWindowOrder] = useState<AppWindowId[]>(['grokbot']);
  const focusedWindow: AppWindowId | null = useMemo(() => {
    for (let i = windowOrder.length - 1; i >= 0; i--) {
      const id = windowOrder[i];
      if (openWindows.includes(id) && !minimizedWindows.includes(id)) return id;
    }
    return null;
  }, [minimizedWindows, openWindows, windowOrder]);

  // Unified Wayland External Windows & Telemetry & Dictation
  const [externalWindows, setExternalWindows] = useState<UnifiedWindowEntry[]>([]);
  const [dictation, setDictation] = useState<DictationState>(DEFAULT_DICTATION_STATE);
  const [uninsertedTranscript, setUninsertedTranscript] = useState<string | null>(null);
  const [spotlightDictating, setSpotlightDictating] = useState<boolean>(false);
  const [telemetrySnapshot, setTelemetrySnapshot] = useState<SystemTelemetry | null>(null);
  const prevDictationStatusRef = useRef<DictationState['status']>('idle');
  const lastFocusedEditableRef = useRef<HTMLElement | null>(null);
  const lastHandledTranscriptRef = useRef<{ id?: string; text: string; at: number } | null>(null);
  const uninsertedTimerRef = useRef<number | null>(null);
  const spotlightTalkStartedAtRef = useRef<number>(0);
  const focusedWindowRef = useRef<AppWindowId | null>(focusedWindow);
  focusedWindowRef.current = focusedWindow;
  const showSpotlightRef = useRef<boolean>(false);

  // Today Checklist Drawer & Personalization
  const [todayCollapsed, setTodayCollapsed] = useState<boolean>(false);
  const [todaySummary, setTodaySummary] = useState<{ done: number; total: number }>({ done: 2, total: 4 });
  const [checklistRefreshNonce, setChecklistRefreshNonce] = useState<number>(0);
  // v0.7 Curriculum + Compass MCP (kid_tutor plane)
  const [curriculumRefreshNonce, setCurriculumRefreshNonce] = useState<number>(0);
  const [curriculumToday, setCurriculumToday] = useState<KidCurriculumToday | null>(null);
  const [curriculumEnrollments, setCurriculumEnrollments] = useState<Record<string, string>>({});
  const [mcpCommands, setMcpCommands] = useState<Record<string, CanvasMcpCommand>>({});
  const seenMcpCommandIdsRef = useRef<string[]>([]);
  const mcpLive = Boolean(curriculumToday?.ok && curriculumToday.mcpLive);
  /** Explicit Today-card launch wins; else the first unfinished (then any) assignment targeting that app. */
  const enrollmentForSlug = useCallback(
    (slug: string): string | null => {
      if (curriculumEnrollments[slug]) return curriculumEnrollments[slug];
      const list = curriculumToday?.assignments ?? [];
      const open = list.find((a) => a.launchTarget === slug && a.status !== 'done' && a.status !== 'approved');
      const any = open ?? list.find((a) => a.launchTarget === slug);
      return any?.enrollmentId ?? null;
    },
    [curriculumEnrollments, curriculumToday]
  );
  const enrollmentForSlugRef = useRef(enrollmentForSlug);
  enrollmentForSlugRef.current = enrollmentForSlug;
  const [visualTheme, setVisualTheme] = useState<VisualTheme>(() => {
    const stored = readStoredSession();
    return resolveVisualTheme(stored.child?.visualTheme ?? readStoredVisualTheme(stored.child?.id));
  });
  const visualThemeRef = useRef<VisualTheme>(visualTheme);
  visualThemeRef.current = visualTheme;
  const [wallpaper, setWallpaper] = useState<string>(() => {
    const stored = readStoredSession();
    const vt = resolveVisualTheme(stored.child?.visualTheme ?? readStoredVisualTheme(stored.child?.id));
    return resolveThemeWallpaper(vt, readStoredWallpaper(stored.child?.id));
  });
  const [guideOverride, setGuideOverride] = useState<string | undefined>(undefined);
  const [macKeyboardMode, setMacKeyboardMode] = useState<boolean>(
    () => readStoredSession().child?.macKeyboardMode ?? true
  );
  const macKeyboardModeRef = useRef<boolean>(macKeyboardMode);
  macKeyboardModeRef.current = macKeyboardMode;

  // Cold-Boot Console Splash & Replay State
  const [showBootSplash, setShowBootSplash] = useState<boolean>(() => shouldShowColdBootSplash());
  const [bootReplay, setBootReplay] = useState<boolean>(false);
  const [bootReady, setBootReady] = useState<boolean>(false);

  // Ask Compass & Streaming State
  const [aiConfig, setAiConfig] = useState<CompassAiConfig | null>(null);
  const [grokbotDisplayName, setGrokbotDisplayName] = useState<string>('Compass');
  const [grokbotRefreshNonce, setGrokbotRefreshNonce] = useState<number>(0);
  const [grokbotStreamUpdate, setGrokbotStreamUpdate] = useState<GrokbotStreamUpdate | null>(null);
  const aiDisplayName = aiConfig?.displayAlias?.trim() || grokbotDisplayName?.trim() || 'Compass';

  // Apps Launcher, Games & Writer Title
  const [appsFilter, setAppsFilter] = useState<AppsFilter>('all');
  const [activeGame, setActiveGame] = useState<AppManifest | null>(null);
  const [activeGameLaunchOpts, setActiveGameLaunchOpts] = useState<GameLaunchOptions>({});
  const [gameProgress, setGameProgress] = useState<Record<string, GameProgressSummary>>({});
  const [gamesWindowTitle, setGamesWindowTitle] = useState<string>('Games — Library');
  const [writerWindowTitle, setWriterWindowTitle] = useState<string>('The Secret Treehouse');
  const [slidesWindowTitle, setSlidesWindowTitle] = useState<string>('My Space Presentation');
  const [rattlingSlug, setRattlingSlug] = useState<string | null>(null);
  const [toastBanner, setToastBanner] = useState<string | null>(null);

  // Desktop Icons, Marquee Selection & Context Menus
  const [selectedDesktopIcons, setSelectedDesktopIcons] = useState<string[]>([]);
  const [desktopContextMenu, setDesktopContextMenu] = useState<ContextMenuState | null>(null);
  const desktopRootRef = useRef<HTMLDivElement | null>(null);
  const desktopIconRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [desktopMarquee, setDesktopMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const desktopMarqueeOriginRef = useRef<{ x: number; y: number } | null>(null);
  const desktopMarqueeRafRef = useRef<number | null>(null);
  const desktopMarqueePointRef = useRef<{ clientX: number; clientY: number } | null>(null);

  // Dock & System Menus
  const [hoveredDockIdx, setHoveredDockIdx] = useState<number | null>(null);
  const [trashDockDropActive, setTrashDockDropActive] = useState<boolean>(false);
  const [showSpotlight, setShowSpotlight] = useState<boolean>(false);
  showSpotlightRef.current = showSpotlight;
  const [spotlightQuery, setSpotlightQuery] = useState<string>('');
  const [showSystemMenu, setShowSystemMenu] = useState<boolean>(false);
  const [showFileMenu, setShowFileMenu] = useState<boolean>(false);
  const [activePreviewMenu, setActivePreviewMenu] = useState<'view' | 'markup' | 'help' | null>(null);
  const [activeEducationMenu, setActiveEducationMenu] = useState<'grade' | 'subject' | 'practice' | 'help' | null>(null);
  const [writerFileAction, setWriterFileAction] = useState<OfficeFileActionCommand | null>(null);
  const [slidesFileAction, setSlidesFileAction] = useState<OfficeFileActionCommand | null>(null);
  const [previewTarget, setPreviewTarget] = useState<XplorePreviewTarget | null>(null);
  const previewTargetRef = useRef<XplorePreviewTarget | null>(previewTarget);
  previewTargetRef.current = previewTarget;
  const [activePreviewWorksheet, setActivePreviewWorksheet] = useState<ActiveWorksheetInfo>({
    id: null,
    title: null,
    filled: 0,
    total: 0,
  });
  const activePreviewWorksheetRef = useRef<ActiveWorksheetInfo>(activePreviewWorksheet);
  activePreviewWorksheetRef.current = activePreviewWorksheet;
  const lastInteractionAtRef = useRef<number>(Date.now());
  const [previewWindowTitle, setPreviewWindowTitle] = useState<string>('XplorePreview');
  const [previewMenuCommand, setPreviewMenuCommand] = useState<PreviewMenuCommand | null>(null);
  const [previewDictationEvent, setPreviewDictationEvent] = useState<PreviewDictationEvent | null>(null);
  const [previewRefreshNonce, setPreviewRefreshNonce] = useState<number>(0);
  const [educationCenterRefreshNonce, setEducationCenterRefreshNonce] = useState<number>(0);
  const [educationCenterWindowTitle, setEducationCenterWindowTitle] = useState<string>('Education Center');
  const [educationCenterMenuCommand, setEducationCenterMenuCommand] = useState<EducationCenterMenuCommand | null>(null);
  const [educationCenterNavState, setEducationCenterNavState] = useState<EducationCenterNavState>({
    activeGrades: [],
    enabledSubjects: [],
    selectedGrade: null,
    selectedSubject: null,
  });
  const [educationCenterDictationEvent, setEducationCenterDictationEvent] =
    useState<EducationCenterDictationEvent | null>(null);
  const [sleepCurtain, setSleepCurtain] = useState<boolean>(false);

  useEffect(() => {
    if (!showFileMenu && !showSystemMenu && !activePreviewMenu && !activeEducationMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.xploreos-menubar')) return;
      setShowFileMenu(false);
      setShowSystemMenu(false);
      setActivePreviewMenu(null);
      setActiveEducationMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowFileMenu(false);
        setShowSystemMenu(false);
        setActivePreviewMenu(null);
        setActiveEducationMenu(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [activeEducationMenu, activePreviewMenu, showFileMenu, showSystemMenu]);

  // Unified Cmd+Tab Switcher State
  const [cmdTabOpen, setCmdTabOpen] = useState<boolean>(false);
  const [cmdTabIndex, setCmdTabIndex] = useState<number>(0);

  // Profile Session & Screen Time State
  const [phase, setPhase] = useState<ShellPhase>(() => readStoredSession().phase);
  const [activeChild, setActiveChild] = useState<PickerProfile | null>(() => readStoredSession().child);
  const [pickerProfiles, setPickerProfiles] = useState<PickerProfile[]>(OFFLINE_PROFILES);
  const [mustChangePin, setMustChangePin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [parentToken, setParentToken] = useState<string | null>(null);
  const [screenTime, setScreenTime] = useState<ScreenTimeStatus | null>(null);
  const [childAccess, setChildAccess] = useState<{ restricted: boolean; slugs: string[] } | null>(null);
  const [unreadByChild, setUnreadByChild] = useState<Record<string, number>>({});
  const phaseRef = useRef<ShellPhase>(phase);
  phaseRef.current = phase;
  const activeChildRef = useRef<PickerProfile | null>(activeChild);
  activeChildRef.current = activeChild;
  const shellAllowedRef = useRef<(slug: string) => boolean>(() => true);
  const ageTheme: AgeTheme = activeChild?.theme ?? 'explorers';

  // Quick Settings & Device Controls
  const [deviceControls, setDeviceControls] = useState<DeviceControlsState>(FALLBACK_DEVICE_CONTROLS);
  const deviceControlsRef = useRef(deviceControls);
  deviceControlsRef.current = deviceControls;
  const [showControlCenter, setShowControlCenter] = useState<boolean>(false);
  const [controlCenterMounted, setControlCenterMounted] = useState<boolean>(false);
  const [controlCenterSection, setControlCenterSection] = useState<'default' | 'wifi' | 'controllers'>('default');
  const [gamepadsState, setGamepadsState] = useState<GamepadsState>(FALLBACK_GAMEPADS_STATE);
  const [browserGamepadNames, setBrowserGamepadNames] = useState<string[]>([]);
  const [controlCenterNonce, setControlCenterNonce] = useState<number>(0);
  const [nightWarmth, setNightWarmth] = useState<boolean>(false);
  const [readAloudEnabled, setReadAloudEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('xploreos:readAloud');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [hardwareOsd, setHardwareOsd] = useState<{ kind: HardwareOsdKind; controls: DeviceControlsState } | null>(null);
  const quickSettingsTriggerRef = useRef<HTMLDivElement | null>(null);
  const showControlCenterRef = useRef<boolean>(false);
  showControlCenterRef.current = showControlCenter;
  const osdTimerRef = useRef<number | null>(null);

  // Cross-app coordination
  const [finderFolder, setFinderFolder] = useState<DeskFolder>('My Art');
  const [finderFolderNonce, setFinderFolderNonce] = useState<number>(0);
  const [finderPreselect, setFinderPreselect] = useState<string | null>(null);
  const [filesRefreshNonce, setFilesRefreshNonce] = useState<number>(0);
  const [mailRefreshNonce, setMailRefreshNonce] = useState<number>(0);
  const [storeRefreshNonce, setStoreRefreshNonce] = useState<number>(0);
  const [externalStoryDoc, setExternalStoryDoc] = useState<ExternalStoryDoc | null>(null);
  const [externalSlideDeck, setExternalSlideDeck] = useState<ExternalSlideDeck | null>(null);
  const [activeWritingPrompt, setActiveWritingPrompt] = useState<ActiveWritingPrompt | null>(null);

  const wsConnectedRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);
  const pendingMilestoneTimerRef = useRef<number | null>(null);
  const recentLocalCoinSyncRef = useRef<{ balance: number; at: number } | null>(null);
  const lastFanfareAtRef = useRef<number>(0);
  const grokbotDisplayNameRef = useRef<string>('Compass');
  grokbotDisplayNameRef.current = aiDisplayName;
  const gameFrameRef = useRef<HTMLIFrameElement | null>(null);
  const activeGameRef = useRef<AppManifest | null>(activeGame);
  activeGameRef.current = activeGame;

  /**
   * Routes a Compass `CanvasMcpCommand` to its target: built-in curriculum windows and Story Writer
   * read it from `mcpCommands[appSlug]`; matching starter-game iframes receive `XPLOREOS_MCP_COMMAND`.
   * Deduped by `commandId` so the `/ws/kid` broadcast + ask reply never double-fire.
   */
  const routeMcpCommand = useCallback((command: CanvasMcpCommand, opts?: { skipIframe?: boolean }) => {
    if (!command || typeof command !== 'object' || !command.appSlug) return;
    const seen = seenMcpCommandIdsRef.current;
    if (command.commandId) {
      if (seen.includes(command.commandId)) return;
      seen.push(command.commandId);
      if (seen.length > 60) seen.shift();
    }
    const targetSlug =
      command.appSlug === 'writer' || command.toolName?.startsWith('writer.')
        ? SHELL_APP_SLUGS.storyWriter
        : command.appSlug;
    setMcpCommands((prev) => ({ ...prev, [command.appSlug]: command, [targetSlug]: command }));
    if (opts?.skipIframe) return;
    const frame = gameFrameRef.current?.contentWindow;
    if (frame && activeGameRef.current?.slug === command.appSlug) {
      frame.postMessage({ type: 'XPLOREOS_MCP_COMMAND', command }, '*');
    }
  }, []);

  // Sync deviceControls volume/mute/mode into Avionics SFX, unified single-channel TTS, and active game iframe
  useEffect(() => {
    uiSfx.setAudioState({ muted: deviceControls.muted, volumePercent: deviceControls.volumePercent });
    setSpeechAudioState({
      muted: deviceControls.muted,
      volumePercent: deviceControls.volumePercent,
      mode: deviceControls.mode,
    });
    const frame = gameFrameRef.current?.contentWindow;
    if (frame) {
      frame.postMessage(
        {
          type: 'XPLOREOS_AUDIO',
          audio: {
            volumePercent: deviceControls.volumePercent,
            muted: Boolean(deviceControls.muted) || deviceControls.volumePercent === 0,
            osApplied: deviceControls.mode === 'linux',
          },
        },
        '*'
      );
    }
  }, [deviceControls]);

  // Install shell-wide macOS text navigation/editing keymap & broadcast mode to active game iframe
  useEffect(() => {
    return installShellMacKeymap(document, () => macKeyboardModeRef.current, {
      onFind: () => {
        uiSfx.clickThunk();
        setShowSystemMenu(false);
        setShowControlCenter(false);
        setShowSpotlight(true);
      },
    });
  }, []);

  useEffect(() => {
    const frame = gameFrameRef.current?.contentWindow;
    if (frame) {
      frame.postMessage({ type: 'XPLOREOS_MAC_KEYMAP', enabled: macKeyboardMode }, '*');
    }
  }, [macKeyboardMode]);

  const showToast = useCallback((message: string, durationMs = 3400) => {
    setToastBanner(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastBanner(null), durationMs);
  }, []);

  // Track the most recently focused editable input across the desktop so dictation never drops text
  useEffect(() => {
    const onFocusIn = (ev: FocusEvent) => {
      const target = ev.target as Element | null;
      if (isEditableElement(target)) {
        lastFocusedEditableRef.current = target;
      }
    };
    document.addEventListener('focusin', onFocusIn, true);
    return () => {
      document.removeEventListener('focusin', onFocusIn, true);
      if (uninsertedTimerRef.current !== null) window.clearTimeout(uninsertedTimerRef.current);
    };
  }, []);

  const resolveDictationTarget = useCallback((): HTMLElement | null => {
    if (typeof document === 'undefined') return null;

    // 1. Currently active editable element
    const active = document.activeElement;
    if (isEditableElement(active)) return active;

    // 2. Quick Find (Spotlight) input when open
    if (showSpotlightRef.current) {
      const spot = document.querySelector<HTMLElement>('[data-testid="spotlight-input"]');
      if (isEditableElement(spot)) return spot;
    }

    const frontWindow = focusedWindowRef.current;

    // 3. Last focused editable element if still visible and inside the frontmost window
    const last = lastFocusedEditableRef.current;
    if (isEditableElement(last)) {
      if (!frontWindow) return last;
      const winEl = last.closest<HTMLElement>('[data-window-id]');
      if (!winEl || winEl.dataset.windowId === frontWindow) {
        return last;
      }
    }

    // 4. Primary text input of the frontmost open window
    const windowSelectors: Record<string, string> = {
      grokbot: '[data-testid="grokbot-input"]',
      'education-center': '[data-testid="edu-twist-input"]',
      games: '[data-testid="games-search-input"]',
      writer: '[data-testid="story-writer-body"], [data-testid="story-writer"] textarea',
      mail: '[data-testid="mail-note-input"], [data-testid="clubhouse-mail"] textarea, [data-testid="clubhouse-mail"] input[type="text"]',
      finder: '[data-testid="xplore-finder"] input:not([disabled])',
    };
    if (frontWindow && windowSelectors[frontWindow]) {
      const candidate = document.querySelector<HTMLElement>(windowSelectors[frontWindow]);
      if (isEditableElement(candidate)) return candidate;
    }

    // 5. Fallback: any visible editable element inside the focused MacWindow
    const focusedWindowInputs = document.querySelectorAll<HTMLElement>(
      '.xploreos-window[data-focused="true"] textarea, .xploreos-window[data-focused="true"] input'
    );
    for (const el of Array.from(focusedWindowInputs)) {
      if (isEditableElement(el)) return el;
    }

    return null;
  }, []);

  const deliverDictatedTranscript = useCallback(
    (rawText: string, transcriptId?: string, preferredTarget?: HTMLElement | null): boolean => {
      const clean = rawText.trim();
      if (!clean) return false;
      const now = Date.now();
      const prev = lastHandledTranscriptRef.current;
      if (prev) {
        if (transcriptId && prev.id && prev.id === transcriptId) return true;
        if (prev.text === clean && now - prev.at < 450) return true;
      }
      lastHandledTranscriptRef.current = { id: transcriptId, text: clean, at: now };

      // Route voice-to-field dictation into XplorePreview so spoken numbers are parsed and
      // help questions go to Compass Co-Pilot instead of overwriting a number box!
      const activeOuterEl = typeof document !== 'undefined' ? document.activeElement : null;
      if (
        !showSpotlightRef.current &&
        focusedWindowRef.current === 'xplore-preview' &&
        (!preferredTarget || Boolean(preferredTarget.closest('[data-window-id="xplore-preview"]'))) &&
        (!activeOuterEl ||
          !isEditableElement(activeOuterEl) ||
          Boolean(activeOuterEl.closest('[data-window-id="xplore-preview"]')))
      ) {
        setPreviewDictationEvent({ text: clean, transcriptId, nonce: Date.now() });
        setUninsertedTranscript(null);
        if (uninsertedTimerRef.current !== null) {
          window.clearTimeout(uninsertedTimerRef.current);
          uninsertedTimerRef.current = null;
        }
        return true;
      }

      // Route Right Cmd voice dictation into Education Center Fun Twist input cleanly
      if (
        !showSpotlightRef.current &&
        focusedWindowRef.current === 'education-center' &&
        (!preferredTarget || Boolean(preferredTarget.closest('[data-window-id="education-center"]'))) &&
        (!activeOuterEl ||
          !isEditableElement(activeOuterEl) ||
          Boolean(activeOuterEl.closest('[data-window-id="education-center"]')))
      ) {
        setEducationCenterDictationEvent({ text: clean, transcriptId, nonce: Date.now() });
        setUninsertedTranscript(null);
        if (uninsertedTimerRef.current !== null) {
          window.clearTimeout(uninsertedTimerRef.current);
          uninsertedTimerRef.current = null;
        }
        return true;
      }

      // If the focused window is an active game iframe and no outer shell input (like Spotlight) is active,
      // forward the dictated transcript directly into the game iframe!
      const hasOuterInput =
        isEditableElement(preferredTarget) ||
        showSpotlightRef.current ||
        isEditableElement(activeOuterEl);
      if (
        !hasOuterInput &&
        focusedWindowRef.current === 'active-game' &&
        gameFrameRef.current?.contentWindow
      ) {
        gameFrameRef.current.contentWindow.postMessage(
          { type: 'XPLOREOS_DICTATION_TEXT', text: clean, transcriptId },
          '*'
        );
        setUninsertedTranscript(null);
        if (uninsertedTimerRef.current !== null) {
          window.clearTimeout(uninsertedTimerRef.current);
          uninsertedTimerRef.current = null;
        }
        return true;
      }

      const target = isEditableElement(preferredTarget) ? preferredTarget : resolveDictationTarget();
      const inserted = insertTextIntoActiveElement(clean, target);
      if (inserted) {
        setUninsertedTranscript(null);
        if (uninsertedTimerRef.current !== null) {
          window.clearTimeout(uninsertedTimerRef.current);
          uninsertedTimerRef.current = null;
        }
        return true;
      }

      // No open/focused input (empty desktop): keep transcript visible in DictationHud with Copy / Insert buttons
      setUninsertedTranscript(clean);
      if (uninsertedTimerRef.current !== null) window.clearTimeout(uninsertedTimerRef.current);
      uninsertedTimerRef.current = window.setTimeout(() => {
        setUninsertedTranscript(null);
        uninsertedTimerRef.current = null;
      }, 8500);
      return false;
    },
    [resolveDictationTarget]
  );

  const deliverDictatedTranscriptRef = useRef(deliverDictatedTranscript);
  deliverDictatedTranscriptRef.current = deliverDictatedTranscript;

  const dismissUninsertedTranscript = useCallback(() => {
    setUninsertedTranscript(null);
    if (uninsertedTimerRef.current !== null) {
      window.clearTimeout(uninsertedTimerRef.current);
      uninsertedTimerRef.current = null;
    }
  }, []);

  const stopSpotlightDictation = useCallback(async () => {
    if (!spotlightDictating) return;
    setSpotlightDictating(false);
    const res = await stopDictation();
    if (res.ok && res.text?.trim()) {
      const spotInput = document.querySelector<HTMLElement>('[data-testid="spotlight-input"]');
      deliverDictatedTranscript(res.text.trim(), res.transcriptId, spotInput);
    }
  }, [deliverDictatedTranscript, spotlightDictating]);

  const startSpotlightDictation = useCallback(async () => {
    if (spotlightDictating) {
      void stopSpotlightDictation();
      return;
    }
    spotlightTalkStartedAtRef.current = Date.now();
    setSpotlightDictating(true);
    const started = await startDictation();
    if (!started.ok || started.offline) {
      setSpotlightDictating(false);
    }
  }, [spotlightDictating, stopSpotlightDictation]);

  useEffect(() => {
    if (
      spotlightDictating &&
      (dictation.status === 'idle' || dictation.status === 'injected' || dictation.status === 'error')
    ) {
      setSpotlightDictating(false);
    }
  }, [dictation.status, spotlightDictating]);

  const triggerHardwareOsd = useCallback((kind: HardwareOsdKind, controls: DeviceControlsState) => {
    setHardwareOsd({ kind, controls });
    if (osdTimerRef.current !== null) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => {
      osdTimerRef.current = null;
      setHardwareOsd(null);
    }, 1600);
  }, []);

  const refreshDeskList = useCallback(async () => {
    const { files } = await fetchDeskFiles();
    setDeskFiles(files);
  }, []);

  const focusWindow = useCallback((id: AppWindowId) => {
    setMinimizedWindows((prev) => prev.filter((w) => w !== id));
    setWindowOrder((prev) => [...prev.filter((w) => w !== id), id]);
  }, []);

  const openOrFocus = useCallback((id: AppWindowId) => {
    setShowSpotlight(false);
    setShowSystemMenu(false);
    setShowControlCenter(false);
    setDesktopContextMenu(null);
    const currentTheme = activeChildRef.current?.theme ?? 'explorers';
    if (
      currentTheme === 'little' &&
      typeof window !== 'undefined' &&
      window.innerWidth <= 1366 &&
      (id === 'writer' ||
        id === 'xplore-preview' ||
        id === 'education-center' ||
        id === 'finder' ||
        id === 'active-game' ||
        id === 'games' ||
        id === 'phonogram-chunk-studio' ||
        id === 'ancient-chronicle' ||
        id === 'maker-quest-snap')
    ) {
      setTodayCollapsed(true);
    }
    setOpenWindows((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setMinimizedWindows((prev) => prev.filter((w) => w !== id));
    setWindowOrder((prev) => [...prev.filter((w) => w !== id), id]);
  }, []);

  const handleInsertUninsertedToCompass = useCallback(
    (text: string) => {
      dismissUninsertedTranscript();
      openOrFocus('grokbot');
      window.setTimeout(() => {
        const input = document.querySelector<HTMLElement>('[data-testid="grokbot-input"]');
        if (input) {
          insertTextIntoActiveElement(text, input);
        }
      }, 120);
    },
    [dismissUninsertedTranscript, openOrFocus]
  );

  const handleWindowSnapOrMaximize = useCallback(() => {
    const currentTheme = activeChildRef.current?.theme ?? 'explorers';
    if (currentTheme === 'little' && typeof window !== 'undefined' && window.innerWidth <= 1366) {
      setTodayCollapsed(true);
    }
  }, []);

  const prevAgeThemeRef = useRef<AgeTheme>(ageTheme);
  useEffect(() => {
    const prevTheme = prevAgeThemeRef.current;
    prevAgeThemeRef.current = ageTheme;
    if (
      prevTheme !== 'little' &&
      ageTheme === 'little' &&
      typeof window !== 'undefined' &&
      window.innerWidth <= 1366 &&
      openWindows.some(
        (w) => w === 'writer' || w === 'xplore-preview' || w === 'finder' || w === 'active-game' || w === 'games'
      )
    ) {
      setTodayCollapsed(true);
    }
  }, [ageTheme, openWindows]);

  const [fullscreenWindow, setFullscreenWindow] = useState<AppWindowId | null>(null);

  const toggleWindowFullscreen = useCallback((id: AppWindowId, force?: boolean) => {
    setFullscreenWindow((prev) => {
      const next = force !== undefined ? (force ? id : prev === id ? null : prev) : prev === id ? null : id;
      return next;
    });
    if (id === 'active-game') {
      window.requestAnimationFrame(() => {
        try {
          gameFrameRef.current?.focus();
          gameFrameRef.current?.contentWindow?.focus();
        } catch {
          // Ignore focus restrictions
        }
      });
    }
  }, []);

  const minimizeWindow = useCallback((id: AppWindowId) => {
    setMinimizedWindows((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setFullscreenWindow((prev) => (prev === id ? null : prev));
  }, []);

  const closeWindow = useCallback((id: AppWindowId) => {
    setOpenWindows((prev) => prev.filter((w) => w !== id));
    setMinimizedWindows((prev) => prev.filter((w) => w !== id));
    setWindowOrder((prev) => prev.filter((w) => w !== id));
    setFullscreenWindow((prev) => (prev === id ? null : prev));
  }, []);

  const handleTodaySummaryChange = useCallback((done: number, total: number) => {
    setTodaySummary((prev) => (prev.done === done && prev.total === total ? prev : { done, total }));
  }, []);

  const handleToggleTodayCollapse = useCallback(() => {
    setTodayCollapsed((c) => !c);
  }, []);

  const handleOpenTelemetry = useCallback(() => {
    openOrFocus('telemetry');
  }, [openOrFocus]);

  const handleOpenGamesLibrary = useCallback(() => {
    openOrFocus('games');
  }, [openOrFocus]);

  const handleOpenEducationCenter = useCallback(
    (opts?: { focusPractice?: boolean; refresh?: boolean }) => {
      preloadEducationCenter();
      if (opts?.refresh) {
        setEducationCenterRefreshNonce((n) => n + 1);
      }
      openOrFocus('education-center');
      if (opts?.focusPractice) {
        setEducationCenterMenuCommand({ action: 'focus-practice', nonce: Date.now() });
      }
    },
    [openOrFocus]
  );

  const handleOpenEducationWorksheet = useCallback(
    (ws: WorksheetDocument) => {
      preloadPreview();
      setPreviewTarget({
        worksheetId: ws.id,
        deskPath: ws.deskRelativePath,
        title: ws.title,
        nonce: Date.now(),
      });
      openOrFocus('xplore-preview');
    },
    [openOrFocus]
  );

  const handleOpenEducationWorksheetById = useCallback(
    (worksheetId: string, title?: string) => {
      preloadPreview();
      setPreviewTarget({
        worksheetId,
        title,
        nonce: Date.now(),
      });
      openOrFocus('xplore-preview');
    },
    [openOrFocus]
  );

  const handleSlideDeckSave = useCallback(
    async (folder: 'My Stories' | 'School', filename: string, deckJson: string) => {
      const result = await saveKidDeck(folder, filename, deckJson);
      if (typeof result.balance === 'number') {
        recentLocalCoinSyncRef.current = { balance: result.balance, at: Date.now() };
        setCoins(result.balance);
      }
      setFilesRefreshNonce((n) => n + 1);
      void refreshDeskList();
      return result;
    },
    [refreshDeskList]
  );

  // Zero-idle-CPU W3C Gamepad API listener (USB & Bluetooth 8BitDo / Xbox / Switch / PS)
  useEffect(() => {
    return installShellGamepadNav({
      onChange: (pads) => setBrowserGamepadNames(pads.map((p) => p.label)),
      onConnectToast: (label) => {
        uiSfx.coinMintFanfare();
        showToast(`Controller connected: ${label}`, 3200);
      },
    });
  }, [showToast]);

  const handleGamesViewChange = useCallback((view: 'library' | 'open-box', title?: string) => {
    setGamesWindowTitle(view === 'open-box' && title ? `Games — Open Box · ${title}` : 'Games — Library');
  }, []);

  const handleCoinsSynced = useCallback((newBalance: number) => {
    recentLocalCoinSyncRef.current = { balance: newBalance, at: Date.now() };
    setCoins(newBalance);
  }, []);

  const handleFilesMutated = useCallback(() => {
    setFilesRefreshNonce((n) => n + 1);
    void refreshDeskList();
  }, [refreshDeskList]);

  const handleStorySave = useCallback(
    async (folder: 'My Stories' | 'School', filename: string, content: string) => {
      const result = await saveKidStory(folder, filename, content);
      if (typeof result.balance === 'number') {
        recentLocalCoinSyncRef.current = { balance: result.balance, at: Date.now() };
        setCoins(result.balance);
      }
      setFilesRefreshNonce((n) => n + 1);
      void refreshDeskList();
      return result;
    },
    [refreshDeskList]
  );

  const handleGrokbotNotify = useCallback((msg: string) => showToast(msg, 3600), [showToast]);
  const handleStoryNotify = useCallback((msg: string) => showToast(msg, 3800), [showToast]);
  const handleFinderNotify = useCallback((msg: string) => showToast(msg, 3200), [showToast]);
  const handlePersonalizeNotify = useCallback((msg: string) => showToast(msg, 2400), [showToast]);
  const handleControlCenterNotify = useCallback((msg: string) => showToast(msg), [showToast]);
  const handleCloseControlCenter = useCallback(() => setShowControlCenter(false), []);
  const handleToggleNightWarmth = useCallback(() => setNightWarmth((v) => !v), []);
  const handleToggleReadAloud = useCallback(() => {
    setReadAloudEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('xploreos:readAloud', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      showToast(next ? 'Read Aloud on' : 'Read Aloud off', 2200);
      return next;
    });
  }, [showToast]);
  const handleSetMacKeyboardMode = useCallback(
    (next: boolean) => {
      setMacKeyboardMode(next);
      setActiveChild((prev) => {
        if (!prev) return prev;
        const updated: PickerProfile = { ...prev, macKeyboardMode: next };
        rememberSession('desk', updated);
        return updated;
      });
      const frame = gameFrameRef.current?.contentWindow;
      if (frame) {
        frame.postMessage({ type: 'XPLOREOS_MAC_KEYMAP', enabled: next }, '*');
      }
      void updateProfilePreferences({ macKeyboardMode: next });
      showToast(
        next ? 'Command Keyboard Mode on (⌘ + Arrows)' : 'Standard Keyboard Mode on (Ctrl + Arrows)',
        2600
      );
    },
    [showToast]
  );
  const handleToggleMacKeyboardMode = useCallback(() => {
    handleSetMacKeyboardMode(!macKeyboardModeRef.current);
  }, [handleSetMacKeyboardMode]);
  const notifyGameIframeTheme = useCallback((nextAgeTheme: AgeTheme, nextVisualTheme: VisualTheme) => {
    const frame = gameFrameRef.current?.contentWindow;
    if (!frame) return;
    frame.postMessage(
      {
        type: 'XPLOREOS_THEME',
        visualTheme: nextVisualTheme,
        theme: nextAgeTheme,
        tokens: themeCssVars(nextAgeTheme, nextVisualTheme),
      },
      '*'
    );
  }, []);

  const handleChangePersonalizeTheme = useCallback(
    (nextTheme: AgeTheme) => {
      setActiveChild((prev) => {
        if (!prev) return prev;
        const next: PickerProfile = { ...prev, theme: nextTheme };
        rememberSession('desk', next);
        return next;
      });
      notifyGameIframeTheme(nextTheme, visualThemeRef.current);
    },
    [notifyGameIframeTheme]
  );

  const handleChangeVisualTheme = useCallback(
    (nextVt: VisualTheme) => {
      const vt = resolveVisualTheme(nextVt);
      const childId = activeChildRef.current?.id;
      setVisualTheme(vt);
      writeStoredVisualTheme(childId, vt);
      setActiveChild((prev) => {
        if (!prev) return prev;
        const next: PickerProfile = { ...prev, visualTheme: vt };
        rememberSession('desk', next);
        return next;
      });
      setWallpaper((prev) => {
        const nextWp = resolveThemeWallpaper(vt, prev);
        writeStoredWallpaper(childId, nextWp);
        return nextWp;
      });
      uiSfx.setVisualTheme(vt);
      uiSfx.themeSwitch(vt);
      notifyGameIframeTheme(activeChildRef.current?.theme ?? 'explorers', vt);
    },
    [notifyGameIframeTheme]
  );

  const handleChangeWallpaper = useCallback((nextWp: string) => {
    const resolved = resolveThemeWallpaper(visualThemeRef.current, nextWp);
    setWallpaper(resolved);
    writeStoredWallpaper(activeChildRef.current?.id, resolved);
  }, []);

  const handleBuddyInfoChange = useCallback(
    (info: { enabled: boolean; displayName: string; avatarUrl: string; bedtimeLocked: boolean }) => {
      if (info.displayName) {
        setGrokbotDisplayName((prev) => (prev === info.displayName ? prev : info.displayName));
        grokbotDisplayNameRef.current = info.displayName;
      }
    },
    []
  );

  const syncBootstrap = useCallback(async () => {
    const data = await fetchBootstrap();
    if (!data) return;
    setCoins(data.balance);
    if (Array.isArray(data.apps)) setApps(data.apps);
    if (data.gameProgress && typeof data.gameProgress === 'object') {
      setGameProgress(data.gameProgress);
    }
    if (data.gamepads) {
      setGamepadsState(data.gamepads);
    }
    if (data.policies) {
      if (typeof data.policies.freeExploreMode === 'boolean') {
        setFreeExploreMode(data.policies.freeExploreMode);
      }
      if (typeof data.policies.bedtimeOverrideUntilMs === 'number') {
        setBedtimeOverrideUntilMs(data.policies.bedtimeOverrideUntilMs);
      }
      if (typeof data.policies.macKeyboardMode === 'boolean') {
        setMacKeyboardMode(data.policies.macKeyboardMode);
      }
    }
    if (typeof data.macKeyboardMode === 'boolean') {
      setMacKeyboardMode(data.macKeyboardMode);
    }
    if (typeof data.freeExploreMode === 'boolean') setFreeExploreMode(data.freeExploreMode);
    if (data.bedtimeOverrideActive) {
      setBedtimeOverrideUntilMs(Date.now() + 3600_000);
    }
    if (data.screenTime) setScreenTime(data.screenTime);
    if (typeof data.mustChangePin === 'boolean') setMustChangePin(data.mustChangePin);
    if (data.profile) {
      const nextVt = resolveVisualTheme(
        data.profile.visualTheme ?? readStoredVisualTheme(data.profile.id) ?? DEFAULT_VISUAL_THEME
      );
      setVisualTheme(nextVt);
      writeStoredVisualTheme(data.profile.id, nextVt);
      setWallpaper((prev) => {
        const nextWp = resolveThemeWallpaper(nextVt, readStoredWallpaper(data.profile!.id) ?? prev);
        writeStoredWallpaper(data.profile!.id, nextWp);
        return nextWp;
      });
      setChildAccess({
        restricted: Boolean(data.profile.appsRestricted),
        slugs: data.profile.allowedAppSlugs ?? [],
      });
      if (typeof data.profile.macKeyboardMode === 'boolean') {
        setMacKeyboardMode(data.profile.macKeyboardMode);
      }
      setActiveChild((prev) => {
        if (!prev) return prev;
        const next: PickerProfile = {
          ...prev,
          displayName: data.profile?.displayName ?? prev.displayName,
          avatarUrl: data.profile?.avatarUrl ?? prev.avatarUrl,
          theme: data.profile?.theme ?? prev.theme,
          visualTheme: nextVt,
          macKeyboardMode: data.profile?.macKeyboardMode ?? prev.macKeyboardMode ?? true,
        };
        rememberSession('desk', next);
        return next;
      });
    }
    setFrozenSession(data.frozenSession ?? null);
    if (data.frozenSession) setFrozenOverlayMinimized(false);
    setUnlockedSlugs(Array.isArray(data.unlockedSlugs) ? data.unlockedSlugs : []);
    if (typeof data.unreadMailCount === 'number') setUnreadMailCount(data.unreadMailCount);
    if (data.aiConfig) {
      setAiConfig(data.aiConfig);
    }
    const resolvedCompanionName =
      data.aiConfig?.displayAlias?.trim() || data.grokbot?.displayName?.trim() || 'Compass';
    setGrokbotDisplayName(resolvedCompanionName);
    grokbotDisplayNameRef.current = resolvedCompanionName;
    if (data.deviceControls) setDeviceControls(normalizeDeviceControls(data.deviceControls));
    if (Array.isArray(data.externalWindows)) setExternalWindows(data.externalWindows);
    if (data.dictation) setDictation(data.dictation);
    if (data.telemetry) setTelemetrySnapshot(data.telemetry);
    setBootReady(true);
  }, []);

  // Zero-overhead live GPU & rAF performance probe (0 idle work; invoked only on demand)
  useEffect(() => {
    const getGpuInfo = (): XploreosGpuInfo => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const gl = (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
        if (!gl) {
          return { vendor: 'unavailable', renderer: 'unavailable', hardwareAccelerated: false };
        }
        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        const vendor = String(
          debugInfo ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR) || 'unknown'
        );
        const renderer = String(
          debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || 'unknown'
        );
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        const softwarePattern = /swiftshader|llvmpipe|softpipe|software|basic render/i;
        const hardwareAccelerated = Boolean(renderer && renderer !== 'unavailable' && !softwarePattern.test(renderer));
        return { vendor, renderer, hardwareAccelerated };
      } catch {
        return { vendor: 'error', renderer: 'error', hardwareAccelerated: false };
      }
    };

    const measureRaf = (durationMs = 1500): Promise<XploreosRafMetrics> =>
      new Promise((resolve) => {
        const targetMs = Math.max(50, Number(durationMs) || 1500);
        const deltas: number[] = [];
        let startTs: number | null = null;
        let prevTs: number | null = null;

        const step = (ts: number) => {
          if (startTs === null) {
            startTs = ts;
            prevTs = ts;
            window.requestAnimationFrame(step);
            return;
          }
          if (prevTs !== null) {
            deltas.push(ts - prevTs);
          }
          prevTs = ts;
          if (ts - startTs < targetMs) {
            window.requestAnimationFrame(step);
            return;
          }
          const frames = deltas.length;
          if (frames === 0) {
            resolve({ frames: 0, avgMs: 0, p95Ms: 0, maxMs: 0, fps: 0 });
            return;
          }
          const sum = deltas.reduce((acc, d) => acc + d, 0);
          const avg = sum / frames;
          const sorted = [...deltas].sort((a, b) => a - b);
          const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
          resolve({
            frames,
            avgMs: Number(avg.toFixed(2)),
            p95Ms: Number(sorted[p95Idx].toFixed(2)),
            maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
            fps: avg > 0 ? Number((1000 / avg).toFixed(1)) : 0,
          });
        };

        window.requestAnimationFrame(step);
      });

    window.__xploreosPerf = { getGpuInfo, measureRaf };

    // Opt-in live hardware self-probe (only active when URL contains ?perfProbe=1; 0 overhead otherwise)
    let probeCancelled = false;
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('perfProbe') === '1') {
      void (async () => {
        const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
        const nextFrame = () => new Promise<number>((r) => window.requestAnimationFrame(r));
        await sleep(600);
        if (probeCancelled) return;
        for (let i = 0; i < 30 && !probeCancelled; i += 1) {
          if (document.querySelector('[data-testid="dock-icon-writer"]')) break;
          const pickerBtn =
            document.querySelector<HTMLElement>('[data-testid="profile-child-explorer"]') ||
            document.querySelector<HTMLElement>('[data-testid^="profile-child-"]');
          if (pickerBtn) {
            pickerBtn.click();
          }
          await sleep(120);
        }
        if (probeCancelled) return;

        // Let initial desktop hydration settle (just like a live user session) before benchmarking
        await sleep(2200);
        if (probeCancelled) return;

        // 1. Baseline idle rAF on settled desktop (zero DOM mutations)
        const idleRaf = await measureRaf(1000);
        if (probeCancelled) return;

        // 2. Measure Story Writer open latency after Dock hover preload (real user path)
        const writerDock = document.querySelector<HTMLElement>('[data-testid="dock-icon-writer"]');
        let windowOpenMs = -1;
        let windowReopenMs = -1;
        if (writerDock) {
          preloadWriter();
          await sleep(250);
          const t0 = performance.now();
          writerDock.click();
          for (let i = 0; i < 120; i += 1) {
            if (document.querySelector('[data-testid="story-writer"]')) {
              await nextFrame();
              windowOpenMs = Math.round((performance.now() - t0) * 10) / 10;
              break;
            }
            await nextFrame();
          }
          await sleep(300);
          // Close & reopen to measure warm window launch latency
          const closeBtn = document
            .querySelector('[data-testid="story-writer"]')
            ?.closest<HTMLElement>('.xploreos-window')
            ?.querySelector<HTMLElement>('button[aria-label="Close"]');
          if (closeBtn) {
            closeBtn.click();
            await sleep(200);
            const t1 = performance.now();
            writerDock.click();
            for (let i = 0; i < 120; i += 1) {
              if (document.querySelector('[data-testid="story-writer"]')) {
                await nextFrame();
                windowReopenMs = Math.round((performance.now() - t1) * 10) / 10;
                break;
              }
              await nextFrame();
            }
          }
        }
        if (probeCancelled) return;
        await sleep(300);

        // 3. Measure live translate3d window drag frame pacing synced to vsync rAF
        const winEl = document.querySelector('[data-testid="story-writer"]')?.closest<HTMLElement>('.xploreos-window');
        const titleEl =
          winEl?.querySelector<HTMLElement>('.xploreos-window-titlebar') ??
          document.querySelector<HTMLElement>('.xploreos-window-titlebar');
        let dragRaf: Record<string, unknown> = { error: 'no-titlebar' };
        let resizeRaf: Record<string, unknown> = { error: 'no-handle' };
        if (titleEl && winEl) {
          const rect = titleEl.getBoundingClientRect();
          const sx = rect.left + rect.width * 0.5;
          const sy = rect.top + rect.height * 0.5;
          titleEl.dispatchEvent(
            new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, clientX: sx, clientY: sy })
          );
          const hasDragClass = document.documentElement.classList.contains('is-dragging');
          let usedTranslate3d = false;
          let jsTotalMs = 0;
          let jsMaxMs = 0;
          const deltas: number[] = [];
          await nextFrame();
          let prevTs = performance.now();
          for (let i = 1; i <= 75; i += 1) {
            const ts = await nextFrame();
            deltas.push(ts - prevTs);
            prevTs = ts;
            const jsStart = performance.now();
            const dx = Math.sin((i / 75) * Math.PI * 2) * 160;
            const dy = (1 - Math.cos((i / 75) * Math.PI * 2)) * 36;
            titleEl.dispatchEvent(
              new PointerEvent('pointermove', {
                bubbles: true,
                button: 0,
                pointerId: 1,
                clientX: sx + dx,
                clientY: sy + dy,
              })
            );
            const jsDur = performance.now() - jsStart;
            jsTotalMs += jsDur;
            if (jsDur > jsMaxMs) jsMaxMs = jsDur;
            if (winEl.style.transform.includes('translate3d')) usedTranslate3d = true;
          }
          titleEl.dispatchEvent(
            new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1, clientX: sx, clientY: sy })
          );
          const sorted = [...deltas].sort((a, b) => a - b);
          const avg = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length);
          const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
          dragRaf = {
            frames: deltas.length,
            avgMs: Number(avg.toFixed(2)),
            p95Ms: Number(p95.toFixed(2)),
            maxMs: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
            fps: avg > 0 ? Number((1000 / avg).toFixed(1)) : 0,
            jsAvgMs: Number((jsTotalMs / Math.max(1, deltas.length)).toFixed(2)),
            jsMaxMs: Number(jsMaxMs.toFixed(2)),
            hasDragClass,
            usedTranslate3d,
          };

          // 4. Measure 8-edge SE resize frame pacing
          await sleep(200);
          const seHandle = winEl.querySelector<HTMLElement>('[data-resize-handle="se"]');
          if (seHandle) {
            const hr = seHandle.getBoundingClientRect();
            const hx = hr.left + hr.width * 0.5;
            const hy = hr.top + hr.height * 0.5;
            seHandle.dispatchEvent(
              new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 2, clientX: hx, clientY: hy })
            );
            const rDeltas: number[] = [];
            await nextFrame();
            let rPrev = performance.now();
            for (let i = 1; i <= 45; i += 1) {
              const ts = await nextFrame();
              rDeltas.push(ts - rPrev);
              rPrev = ts;
              const rx = Math.sin((i / 45) * Math.PI * 2) * 80;
              const ry = Math.sin((i / 45) * Math.PI * 2) * 40;
              seHandle.dispatchEvent(
                new PointerEvent('pointermove', {
                  bubbles: true,
                  button: 0,
                  pointerId: 2,
                  clientX: hx + rx,
                  clientY: hy + ry,
                })
              );
            }
            seHandle.dispatchEvent(
              new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 2, clientX: hx, clientY: hy })
            );
            const rSorted = [...rDeltas].sort((a, b) => a - b);
            const rAvg = rDeltas.reduce((a, b) => a + b, 0) / Math.max(1, rDeltas.length);
            const rP95 = rSorted[Math.min(rSorted.length - 1, Math.floor(rSorted.length * 0.95))] ?? 0;
            resizeRaf = {
              frames: rDeltas.length,
              avgMs: Number(rAvg.toFixed(2)),
              p95Ms: Number(rP95.toFixed(2)),
              maxMs: Number((rSorted[rSorted.length - 1] ?? 0).toFixed(2)),
              fps: rAvg > 0 ? Number((1000 / rAvg).toFixed(1)) : 0,
            };
          }
        }
        // Query WebGL GPU renderer LAST so context creation never perturbs drag measurements
        const gpu = getGpuInfo();
        if (!probeCancelled) {
          console.error(
            `XPLOREOS_PERF_PROBE=${JSON.stringify({ gpu, idleRaf, windowOpenMs, windowReopenMs, dragRaf, resizeRaf })}`
          );
        }
      })();
    }

    return () => {
      probeCancelled = true;
      delete window.__xploreosPerf;
      if (desktopMarqueeRafRef.current !== null) {
        window.cancelAnimationFrame(desktopMarqueeRafRef.current);
        desktopMarqueeRafRef.current = null;
      }
    };
  }, []);

  // Picker profiles & initial cold-boot readiness signal
  useEffect(() => {
    const fallbackTimer = window.setTimeout(() => setBootReady(true), 500);
    void fetchPickerProfiles().then((res) => {
      if (!res.offline && res.profiles.length > 0) setPickerProfiles(res.profiles);
      setMustChangePin(res.mustChangePin);
      if (!res.offline) setUnreadByChild(res.unreadByChild);
      setBootReady(true);
    });
    return () => window.clearTimeout(fallbackTimer);
  }, [phase]);

  // Age-tier + Visual-theme CSS variables & per-theme audio engine bank
  useEffect(() => {
    const theme: AgeTheme = phase === 'desk' ? ageTheme : 'explorers';
    const vt: VisualTheme = visualTheme;
    const root = document.documentElement;
    root.dataset.ageTheme = theme;
    root.dataset.visualTheme = vt;
    for (const [k, v] of Object.entries(themeCssVars(theme, vt))) {
      root.style.setProperty(k, v);
    }
    uiSfx.setVisualTheme(vt);
  }, [ageTheme, visualTheme, phase]);

  // Keep wallpaper valid whenever visualTheme changes
  useEffect(() => {
    setWallpaper((prev) => {
      const resolved = resolveThemeWallpaper(visualTheme, prev);
      if (resolved !== prev) {
        writeStoredWallpaper(activeChildRef.current?.id, resolved);
      }
      return resolved;
    });
  }, [visualTheme]);

  // Active child hydration
  useEffect(() => {
    if (phase !== 'desk' || !activeChild) return;
    const hydratedVt = resolveVisualTheme(
      activeChild.visualTheme ?? readStoredVisualTheme(activeChild.id) ?? DEFAULT_VISUAL_THEME
    );
    setVisualTheme(hydratedVt);
    writeStoredVisualTheme(activeChild.id, hydratedVt);
    setWallpaper(resolveThemeWallpaper(hydratedVt, readStoredWallpaper(activeChild.id)));
    setShellProfileId(activeChild.id);
    void selectChildSession(activeChild.id).then((r) => {
      if (r.screenTime) setScreenTime(r.screenTime);
    });
    void syncBootstrap();
    void refreshDeskList();
    void fetchKidMail().then((mail) => setUnreadMailCount(mail.unreadCount));
    void fetchDeviceControls().then(({ controls, offline }) => {
      if (!offline) setDeviceControls(controls);
    });
    void fetchExternalWindows().then(({ windows, offline }) => {
      if (!offline) setExternalWindows(windows);
    });
    void fetchDictationState().then(setDictation);

    const presenceId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (screenTimeBlockedRef.current) return;
      void postPresence(true).then((next) => {
        if (next) setScreenTime(next);
      });
    }, 45_000);
    return () => window.clearInterval(presenceId);
  }, [phase, activeChild?.id, refreshDeskList, syncBootstrap]);

  // Defense-in-depth kiosk lockdown: disable browser history, DevTools, zoom, native context menus & navigation escapes
  useEffect(() => installKioskGuard(window), []);

  // Passive interaction timestamp tracker for live child activity idleSeconds (zero re-renders)
  useEffect(() => {
    const markInteraction = () => {
      const now = Date.now();
      if (now - lastInteractionAtRef.current >= 1000) {
        lastInteractionAtRef.current = now;
      }
    };
    window.addEventListener('pointerdown', markInteraction, { passive: true });
    window.addEventListener('keydown', markInteraction, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', markInteraction);
      window.removeEventListener('keydown', markInteraction);
    };
  }, []);

  const openWindowsKey = openWindows.join(',');
  const emitKidActivityHeartbeat = useCallback(() => {
    if (phaseRef.current === 'parent') return;
    if (!activeChildRef.current?.id) return;
    const eduGrade = educationCenterNavState.selectedGrade
      ? (EDUCATION_GRADE_LABELS[educationCenterNavState.selectedGrade] ??
        `Grade ${educationCenterNavState.selectedGrade}`)
      : null;
    const eduSubject = educationCenterNavState.selectedSubject
      ? (EDUCATION_SUBJECT_META[educationCenterNavState.selectedSubject]?.kidLabel ??
        educationCenterNavState.selectedSubject)
      : null;
    const wsInfo: ActiveWorksheetInfo | null =
      activePreviewWorksheet.id || activePreviewWorksheet.title
        ? activePreviewWorksheet
        : previewTarget?.worksheetId
          ? { id: previewTarget.worksheetId, title: previewTarget.title ?? null, filled: 0, total: 0 }
          : null;
    const idleSeconds = Math.max(0, Math.floor((Date.now() - lastInteractionAtRef.current) / 1000));
    const payload = buildKidActivityHeartbeat({
      phase: phaseRef.current,
      focusedWindow,
      openWindows,
      activeGame: activeGame ? { slug: activeGame.slug, title: activeGame.title } : null,
      aiDisplayName,
      writerWindowTitle,
      slidesWindowTitle,
      gamesWindowTitle,
      finderFolder,
      educationCenterGrade: eduGrade,
      educationCenterSubject: eduSubject,
      activeWorksheet: wsInfo,
      previewWindowTitle,
      curriculumTitles: CURRICULUM_APP_TITLES,
      idleSeconds,
    });
    void sendKidActivityHeartbeat(payload);
  }, [
    activeGame,
    activePreviewWorksheet,
    aiDisplayName,
    educationCenterNavState.selectedGrade,
    educationCenterNavState.selectedSubject,
    finderFolder,
    focusedWindow,
    gamesWindowTitle,
    openWindows,
    previewTarget?.title,
    previewTarget?.worksheetId,
    previewWindowTitle,
    slidesWindowTitle,
    writerWindowTitle,
  ]);
  const emitKidActivityHeartbeatRef = useRef(emitKidActivityHeartbeat);
  emitKidActivityHeartbeatRef.current = emitKidActivityHeartbeat;

  // Send immediate (lightly debounced) heartbeat on surface/window/worksheet/game transitions
  useEffect(() => {
    if (phase === 'parent' || !activeChild?.id) return;
    const timer = window.setTimeout(() => {
      emitKidActivityHeartbeatRef.current();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [
    phase,
    activeChild?.id,
    focusedWindow,
    openWindowsKey,
    activeGame?.slug,
    activeGame?.title,
    activePreviewWorksheet.id,
    activePreviewWorksheet.title,
    activePreviewWorksheet.filled,
    activePreviewWorksheet.total,
    previewTarget?.worksheetId,
    educationCenterNavState.selectedGrade,
    educationCenterNavState.selectedSubject,
    writerWindowTitle,
    slidesWindowTitle,
    gamesWindowTitle,
    finderFolder,
  ]);

  // Lightweight 15-second live activity heartbeat while a child profile is signed in
  useEffect(() => {
    if (phase !== 'desk' || !activeChild?.id) return;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      emitKidActivityHeartbeatRef.current();
    }, 15_000);
    return () => window.clearInterval(intervalId);
  }, [phase, activeChild?.id]);

  // Unified Kid Desktop Print Handler (direct CUPS worksheet print with clean window.print() fallback)
  const handleUnifiedPrint = useCallback(
    async (explicitWindowId?: AppWindowId | null) => {
      uiSfx.clickThunk();
      setShowFileMenu(false);
      setShowSystemMenu(false);
      setActivePreviewMenu(null);
      setActiveEducationMenu(null);
      const targetWin = explicitWindowId !== undefined ? explicitWindowId : focusedWindowRef.current;

      if (targetWin === 'xplore-preview') {
        const wsId = activePreviewWorksheetRef.current.id ?? previewTargetRef.current?.worksheetId ?? null;
        if (wsId) {
          const status = await fetchKidPrinterStatus();
          if (status.ready) {
            const res = await printKidWorksheet(wsId);
            if (res.ok) {
              const printerName = res.printer || status.defaultPrinter || 'printer';
              showToast(`Sent to ${printerName}!`, 3200);
              return;
            }
          }
        }
      }

      document.querySelectorAll('.xploreos-window[data-print-focus="true"]').forEach((el) => {
        el.removeAttribute('data-print-focus');
      });
      if (targetWin) {
        const winEl = document.querySelector(`.xploreos-window[data-window-id="${targetWin}"]`);
        winEl?.setAttribute('data-print-focus', 'true');
      }
      window.print();
    },
    [showToast]
  );

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void postPresence(false);
        return;
      }
      if (phaseRef.current === 'parent') setParentToken(null);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const bedtimeOverridden = bedtimeOverrideUntilMs > Date.now();
  const effectiveTimeUp = Boolean(!freeExploreMode && screenTime?.timeUp);
  const effectiveBedtime = Boolean(!freeExploreMode && !bedtimeOverridden && screenTime?.bedtimeActive);
  const screenTimeBlockedRef = useRef(false);
  screenTimeBlockedRef.current = effectiveTimeUp || effectiveBedtime || freeExploreMode;

  const shellAllowed = useCallback(
    (slug: string) => {
      if (!childAccess?.restricted) return true;
      return childAccess.slugs.includes(slug);
    },
    [childAccess]
  );
  shellAllowedRef.current = shellAllowed;

  const openShellApp = useCallback(
    (slug: string, id: AppWindowId, before?: () => void) => {
      if (effectiveTimeUp || effectiveBedtime) return;
      if (!shellAllowed(slug)) {
        uiSfx.lockedRattle();
        showToast('A grown-up turned this app off.');
        return;
      }
      before?.();
      openOrFocus(id);
    },
    [effectiveBedtime, effectiveTimeUp, openOrFocus, shellAllowed, showToast]
  );

  const openFinderAt = useCallback(
    (folder: DeskFolder, preselectFile?: string | null) => {
      const slug = folder === 'My Art' ? SHELL_APP_SLUGS.paint : SHELL_APP_SLUGS.finder;
      openShellApp(slug, 'finder', () => {
        setFinderFolder(folder);
        setFinderPreselect(preselectFile ?? null);
        setFinderFolderNonce((n) => n + 1);
      });
    },
    [openShellApp]
  );

  const openControlCenter = useCallback((section: 'default' | 'wifi' | 'controllers' = 'default') => {
    setShowSpotlight(false);
    setShowSystemMenu(false);
    setControlCenterMounted(true);
    setControlCenterSection(section);
    setControlCenterNonce((n) => n + 1);
    setShowControlCenter(true);
  }, []);

  const handleOpenControllers = useCallback(() => {
    openControlCenter('controllers');
  }, [openControlCenter]);

  const toggleControlCenter = useCallback(() => {
    setShowSystemMenu(false);
    setShowSpotlight(false);
    setControlCenterMounted(true);
    setControlCenterSection('default');
    setControlCenterNonce((n) => n + 1);
    setShowControlCenter((prev) => !prev);
  }, []);

  // Live Auto-Reconnecting WebSocket (including all v0.3 events!)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      try {
        ws = new WebSocket(AGENT_WS);
      } catch {
        reconnectTimer = window.setTimeout(connect, 2200);
        return;
      }

      ws.onopen = () => {
        wsConnectedRef.current = true;
        void syncBootstrap();
      };

      ws.onclose = () => {
        wsConnectedRef.current = false;
        if (!disposed) reconnectTimer = window.setTimeout(connect, 2200);
      };

      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };

      ws.onmessage = (event) => {
        let msg: ShellWsEvent;
        try {
          msg = JSON.parse(String(event.data)) as ShellWsEvent;
        } catch {
          return;
        }

        switch (msg.type) {
          case 'COINS_UPDATED': {
            if (pendingMilestoneTimerRef.current !== null) {
              window.clearTimeout(pendingMilestoneTimerRef.current);
              pendingMilestoneTimerRef.current = null;
            }
            setCoins(msg.balance);
            const recent = recentLocalCoinSyncRef.current;
            const isDuplicate = recent && recent.balance === msg.balance && Date.now() - recent.at < 1200;
            if (!isDuplicate) {
              if (msg.delta > 0) {
                lastFanfareAtRef.current = Date.now();
                uiSfx.coinMintFanfare();
                showToast(`+${msg.delta} Coins · ${msg.note ?? 'Nice work!'}`, 3600);
                if (msg.announceTts) {
                  void speakText(`You earned ${msg.delta} coins! ${msg.note ?? ''}`);
                }
              } else if (msg.delta < 0) {
                showToast(`${msg.delta} Coins · ${msg.note ?? 'Updated'}`, 3200);
              }
            }
            break;
          }
          case 'CATALOG_UPDATED': {
            void syncBootstrap();
            showToast('Apps catalog updated', 2600);
            break;
          }
          case 'MAIL_UPDATED': {
            const signedIn = activeChildRef.current?.id;
            if (typeof msg.unreadCount === 'number' && (!msg.profileId || msg.profileId === signedIn)) {
              setUnreadMailCount(msg.unreadCount);
            } else if (!msg.profileId) {
              void fetchKidMail().then((m) => setUnreadMailCount(m.unreadCount));
            }
            if (msg.unreadByChild) setUnreadByChild(msg.unreadByChild);
            setMailRefreshNonce((n) => n + 1);
            break;
          }
          case 'PLAY_FROZEN': {
            setFrozenSession(msg.session);
            setFrozenOverlayMinimized(false);
            uiSfx.lockedRattle();
            showToast(`${msg.session.appTitle} is safely paused in memory`, 4200);
            break;
          }
          case 'PLAY_RESUMED': {
            setFrozenSession(null);
            setFrozenOverlayMinimized(false);
            uiSfx.coinMintFanfare();
            showToast('Play session resumed', 3600);
            void syncBootstrap();
            break;
          }
          case 'SCREEN_BANNER': {
            uiSfx.coinMintFanfare();
            showToast(msg.message, 5000);
            if (msg.speakTts) void speakText(msg.message);
            break;
          }
          case 'WRITING_PROMPT': {
            uiSfx.coinMintFanfare();
            setActiveWritingPrompt({
              title: msg.title,
              prompt: msg.prompt,
              rewardCoins: msg.rewardCoins,
              nonce: Date.now(),
            });
            if (shellAllowedRef.current(SHELL_APP_SLUGS.storyWriter)) openOrFocus('writer');
            showToast(`Story Quest: ${msg.title} (+${msg.rewardCoins} Coins)`, 4200);
            break;
          }
          case 'FILES_UPDATED': {
            setFilesRefreshNonce((n) => n + 1);
            void refreshDeskList();
            break;
          }
          case 'POLICIES_UPDATED': {
            if (typeof msg.policies.freeExploreMode === 'boolean') {
              setFreeExploreMode(msg.policies.freeExploreMode);
            }
            if (typeof msg.policies.bedtimeOverrideUntilMs === 'number') {
              setBedtimeOverrideUntilMs(msg.policies.bedtimeOverrideUntilMs);
            }
            if (typeof msg.policies.macKeyboardMode === 'boolean') {
              setMacKeyboardMode(msg.policies.macKeyboardMode);
            }
            setDeviceControls((prev) => ({
              ...prev,
              maxVolumePercent: msg.policies.maxVolumePercent,
              volumePercent: Math.min(prev.volumePercent, msg.policies.maxVolumePercent),
            }));
            break;
          }
          case 'SCREEN_TIME': {
            const signedIn = activeChildRef.current;
            if (!signedIn || msg.profileId === signedIn.id) {
              setScreenTime((prev) =>
                prev
                  ? {
                      ...prev,
                      timeUp: msg.timeUp,
                      bedtimeActive: msg.bedtimeActive,
                      remainingMinutes: msg.remainingMinutes,
                    }
                  : prev
              );
            }
            break;
          }
          case 'DEVICE_CONTROLS_UPDATED': {
            if (msg.controls) {
              const nextControls = normalizeDeviceControls(msg.controls);
              setDeviceControls(nextControls);
              if (msg.osd && (!showControlCenterRef.current || msg.osd === 'power')) {
                triggerHardwareOsd(msg.osd, nextControls);
              }
            }
            break;
          }
          case 'GROKBOT_UPDATED': {
            setGrokbotRefreshNonce((n) => n + 1);
            if (typeof msg.coinsAwarded === 'number' && msg.coinsAwarded > 0 && Date.now() - lastFanfareAtRef.current > 900) {
              lastFanfareAtRef.current = Date.now();
              uiSfx.coinMintFanfare();
              showToast(`+${msg.coinsAwarded} Coins · Curiosity Bonus`, 3600);
            }
            break;
          }
          case 'GROKBOT_STREAM_CHUNK': {
            setGrokbotStreamUpdate({
              messageId: msg.messageId,
              threadId: msg.threadId,
              chunk: msg.chunk,
              fullText: msg.fullText,
              done: msg.done,
              nonce: Date.now(),
            });
            break;
          }
          case 'DICTATION_STATE': {
            const prevStatus = prevDictationStatusRef.current;
            prevDictationStatusRef.current = msg.dictation.status;
            if (prevStatus !== 'listening' && msg.dictation.status === 'listening') {
              uiSfx.dictationStart();
            } else if (prevStatus === 'listening' && msg.dictation.status !== 'listening') {
              uiSfx.dictationStop();
            }
            setDictation(msg.dictation);
            break;
          }
          case 'DICTATION_TEXT': {
            if (msg.target === 'dom' && msg.text) {
              deliverDictatedTranscriptRef.current(msg.text, msg.transcriptId);
            }
            break;
          }
          case 'WINDOWS_UPDATED': {
            setExternalWindows(msg.windows);
            break;
          }
          case 'OVERRIDES_UPDATED': {
            setFreeExploreMode(msg.freeExploreMode);
            setBedtimeOverrideUntilMs(msg.bedtimeOverrideUntilMs);
            setUnlockedSlugs(msg.unlockedSlugs);
            if (msg.dismissedTimeUp || msg.freeExploreMode) {
              setFrozenSession(null);
              setScreenTime((prev) => (prev ? { ...prev, timeUp: false, bedtimeActive: false } : prev));
            } else if (msg.bedtimeOverrideUntilMs > Date.now()) {
              setScreenTime((prev) => (prev ? { ...prev, bedtimeActive: false } : prev));
            }
            showToast(
              msg.freeExploreMode ? 'Free Explore Mode enabled' : 'Parent override applied',
              3200
            );
            break;
          }
          case 'PROFILE_UPDATED': {
            const signedIn = activeChildRef.current;
            if (signedIn && signedIn.id === msg.profileId) {
              const nextVt = isVisualTheme(msg.visualTheme) ? msg.visualTheme : undefined;
              if (typeof msg.macKeyboardMode === 'boolean') {
                setMacKeyboardMode(msg.macKeyboardMode);
              }
              setActiveChild((prev) => {
                if (!prev || prev.id !== msg.profileId) return prev;
                const next: PickerProfile = {
                  ...prev,
                  theme: msg.theme ?? prev.theme,
                  visualTheme: nextVt ?? prev.visualTheme,
                  macKeyboardMode:
                    typeof msg.macKeyboardMode === 'boolean' ? msg.macKeyboardMode : prev.macKeyboardMode,
                  displayName: msg.displayName ?? prev.displayName,
                  avatarUrl: msg.avatarUrl ?? prev.avatarUrl,
                };
                rememberSession('desk', next);
                return next;
              });
              if (nextVt) {
                setVisualTheme(nextVt);
                writeStoredVisualTheme(msg.profileId, nextVt);
                const nextWp = resolveThemeWallpaper(
                  nextVt,
                  msg.wallpaper ?? readStoredWallpaper(msg.profileId)
                );
                setWallpaper(nextWp);
                writeStoredWallpaper(msg.profileId, nextWp);
                notifyGameIframeTheme(msg.theme ?? signedIn.theme ?? 'explorers', nextVt);
              } else if (msg.wallpaper) {
                const nextWp = resolveThemeWallpaper(visualThemeRef.current, msg.wallpaper);
                setWallpaper(nextWp);
                writeStoredWallpaper(msg.profileId, nextWp);
              } else if (msg.theme) {
                notifyGameIframeTheme(msg.theme, visualThemeRef.current);
              }
              if (msg.guideId) {
                setGuideOverride(msg.guideId);
              }
              if (msg.grokbotAgentId !== undefined || msg.grokbotDisplayName !== undefined) {
                setGrokbotRefreshNonce((n) => n + 1);
                if (typeof msg.grokbotDisplayName === 'string' && msg.grokbotDisplayName.trim()) {
                  setGrokbotDisplayName(msg.grokbotDisplayName);
                  grokbotDisplayNameRef.current = msg.grokbotDisplayName;
                } else {
                  void syncBootstrap();
                }
              }
            }
            break;
          }
          case 'CHECKLIST_UPDATED': {
            const signedIn = activeChildRef.current;
            if (!msg.profileId || !signedIn || msg.profileId === signedIn.id) {
              setChecklistRefreshNonce((n) => n + 1);
              setEducationCenterRefreshNonce((n) => n + 1);
            }
            break;
          }
          case 'CURRICULUM_UPDATED': {
            const signedIn = activeChildRef.current;
            if (!msg.profileId || !signedIn || msg.profileId === signedIn.id) {
              setCurriculumRefreshNonce((n) => n + 1);
              setEducationCenterRefreshNonce((n) => n + 1);
            }
            break;
          }
          case 'EDUCATION_CENTER_UPDATED': {
            const signedIn = activeChildRef.current;
            if (!msg.profileId || !signedIn || msg.profileId === signedIn.id) {
              setEducationCenterRefreshNonce((n) => n + 1);
              setChecklistRefreshNonce((n) => n + 1);
            }
            break;
          }
          case 'STORE_UPDATED': {
            setStoreRefreshNonce((n) => n + 1);
            break;
          }
          case 'PROFILE_DELETED': {
            void fetchPickerProfiles().then((res) => {
              if (!res.offline && res.profiles.length > 0) {
                setPickerProfiles(res.profiles);
                setMustChangePin(res.mustChangePin);
                setUnreadByChild(res.unreadByChild ?? {});
              }
            });
            const signedIn = activeChildRef.current;
            if (signedIn && signedIn.id === msg.profileId) {
              setShellProfileId(null);
              setActiveChild(null);
              setPhase('picker');
              rememberSession('picker', null);
              showToast('This account was removed by a parent.');
            }
            break;
          }
          case 'MCP_CANVAS_COMMAND': {
            if (phaseRef.current === 'desk') routeMcpCommand(msg.command);
            break;
          }
          case 'GAMEPADS_UPDATED': {
            setGamepadsState(msg.gamepads);
            break;
          }
          case 'WORKSHEET_UPDATED': {
            const signedIn = activeChildRef.current;
            if (!msg.profileId || !signedIn || msg.profileId === signedIn.id) {
              setChecklistRefreshNonce((n) => n + 1);
              setFilesRefreshNonce((n) => n + 1);
              setPreviewRefreshNonce((n) => n + 1);
              setEducationCenterRefreshNonce((n) => n + 1);
              void refreshDeskList();
              if (msg.status === 'assigned' && msg.title) {
                showToast(`New worksheet ready: ${msg.title}`, 3800);
              } else if (msg.status === 'approved') {
                showToast(`Worksheet approved${msg.title ? `: ${msg.title}` : '!'}`, 3400);
              }
            }
            break;
          }
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (osdTimerRef.current !== null) window.clearTimeout(osdTimerRef.current);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [notifyGameIframeTheme, openOrFocus, refreshDeskList, routeMcpCommand, showToast, syncBootstrap, triggerHardwareOsd]);

  // Starter game milestone bridge
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'XPLOREOS_MILESTONE') return;
      const slug = String(e.data.slug ?? activeGame?.slug ?? 'starter-game');
      const earned = Math.max(1, Number(e.data.coins) || 15);
      const label = String(e.data.label ?? 'Nice work!');

      const forward = async () => {
        pendingMilestoneTimerRef.current = null;
        try {
          const res = await agentFetch(`${AGENT_HTTP}/api/kid/milestone`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slug, coins: earned, label }),
          });
          if (res.ok) {
            const json = await res.json();
            if (typeof json.balance === 'number') {
              recentLocalCoinSyncRef.current = { balance: json.balance, at: Date.now() };
              setCoins(json.balance);
            }
            if (typeof json.awarded !== 'number' || json.awarded > 0) {
              uiSfx.coinMintFanfare();
              showToast(`+${typeof json.awarded === 'number' ? json.awarded : earned} Coins · ${label}`, 3400);
            }
            return;
          }
        } catch {
          // offline fallback
        }
        uiSfx.coinMintFanfare();
        setCoins((c) => c + earned);
        showToast(`+${earned} Coins · ${label}`, 3400);
      };

      if (pendingMilestoneTimerRef.current !== null) window.clearTimeout(pendingMilestoneTimerRef.current);
      if (wsConnectedRef.current) {
        pendingMilestoneTimerRef.current = window.setTimeout(forward, 600);
      } else {
        void forward();
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pendingMilestoneTimerRef.current !== null) window.clearTimeout(pendingMilestoneTimerRef.current);
    };
  }, [activeGame, showToast]);

  const launchApp = useCallback(
    async (app: AppManifest, opts?: GameLaunchOptions) => {
      if (app.slug === 'grokbot-pal') {
        uiSfx.clickThunk();
        openOrFocus('grokbot');
        return;
      }
      if (app.slug === SHELL_APP_SLUGS.finder) {
        openShellApp(SHELL_APP_SLUGS.finder, 'finder');
        return;
      }
      if (app.slug === SHELL_APP_SLUGS.storyWriter) {
        openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
        return;
      }
      if (app.slug === SHELL_APP_SLUGS.paint) {
        openFinderAt('My Art');
        return;
      }
      if (app.slug === SHELL_APP_SLUGS.mail) {
        openShellApp(SHELL_APP_SLUGS.mail, 'mail');
        return;
      }
      if (isBuiltinCurriculumAppSlug(app.slug)) {
        uiSfx.clickThunk();
        CURRICULUM_WINDOWS[app.slug].preload();
        openShellApp(app.slug, app.slug);
        return;
      }

      if (frozenSession && frozenSession.appSlug === app.slug) {
        setFrozenOverlayMinimized(false);
        setActiveGame(app);
        openOrFocus('active-game');
        return;
      }

      const cost = app.unlockCostCoins || (app.economyTier === 'play' ? 20 : 0);
      const isLocked = app.economyTier === 'play' && !freeExploreMode && !unlockedSlugs.includes(app.slug);

      if (isLocked) {
        if (coins < cost) {
          uiSfx.lockedRattle();
          setRattlingSlug(app.slug);
          window.setTimeout(() => setRattlingSlug(null), 320);
          showToast(`Need ${cost - coins} more Coins — earn coins in Learn apps!`, 3200);
          return;
        }
        try {
          const res = await agentFetch(`${AGENT_HTTP}/api/kid/play/unlock`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slug: app.slug }),
          });
          if (res.ok) {
            const json = await res.json();
            if (typeof json.balance === 'number') {
              recentLocalCoinSyncRef.current = { balance: json.balance, at: Date.now() };
              setCoins(json.balance);
            } else {
              setCoins((c) => Math.max(0, c - cost));
            }
            if (Array.isArray(json.unlockedSlugs)) setUnlockedSlugs(json.unlockedSlugs);
            else setUnlockedSlugs((prev) => (prev.includes(app.slug) ? prev : [...prev, app.slug]));
            uiSfx.coinMintFanfare();
            showToast(`Unlocked ${app.title} (-${cost} Coins)`, 3200);
          } else {
            const errJson = await res.json().catch(() => ({}));
            uiSfx.lockedRattle();
            setRattlingSlug(app.slug);
            window.setTimeout(() => setRattlingSlug(null), 320);
            showToast(errJson.error ?? `Need ${cost} Coins to unlock ${app.title}`, 3200);
            return;
          }
        } catch {
          uiSfx.coinMintFanfare();
          setCoins((c) => Math.max(0, c - cost));
          setUnlockedSlugs((prev) => (prev.includes(app.slug) ? prev : [...prev, app.slug]));
        }
      } else {
        uiSfx.clickThunk();
      }

      // Native Flatpak / Retro Wayland windows launch via unified /api/kid/windows/launch
      if (app.runner === 'flatpak' || app.runner === 'retro') {
        const launched = await launchExternalWindow(app.slug);
        if (launched.ok) {
          showToast(`Launching ${app.title}...`, 2600);
          return;
        }
      }

      setActiveGameLaunchOpts(opts ?? {});
      setActiveGame(app);
      openOrFocus('active-game');
      if (opts?.fullscreen) {
        setFullscreenWindow('active-game');
      }
    },
    [coins, freeExploreMode, frozenSession, openFinderAt, openOrFocus, openShellApp, showToast, unlockedSlugs]
  );

  const handleOpenOfficeApp = useCallback(
    (appId: OfficeAppId) => {
      if (appId === 'slides') {
        preloadSlideStudio();
        openOrFocus('slides');
      } else {
        preloadWriter();
        openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
      }
    },
    [openOrFocus, openShellApp]
  );

  // ---------------- v0.7 Curriculum window + Today-card wiring ----------------
  const handleCurriculumChange = useCallback((today: KidCurriculumToday) => {
    setCurriculumToday(today);
  }, []);

  const handleCurriculumUpdated = useCallback(() => {
    setCurriculumRefreshNonce((n) => n + 1);
  }, []);

  const handleCurriculumCoins = useCallback(
    (newBalance: number, delta: number, note?: string) => {
      if (typeof newBalance === 'number' && Number.isFinite(newBalance)) handleCoinsSynced(newBalance);
      if (delta > 0) {
        lastFanfareAtRef.current = Date.now();
        uiSfx.coinMintFanfare();
        showToast(`+${delta} Coins · ${note ?? 'Great school work!'}`, 3400);
      }
    },
    [handleCoinsSynced, showToast]
  );

  const openCurriculumTarget = useCallback(
    (target: string, fallbackTitle?: string): boolean => {
      if (isBuiltinCurriculumAppSlug(target)) {
        CURRICULUM_WINDOWS[target].preload();
        openShellApp(target, target);
        return true;
      }
      if (target === SHELL_APP_SLUGS.storyWriter || target === 'writer') {
        openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
        return true;
      }
      if (target === 'grokbot-pal' || target === 'grokbot') {
        openOrFocus('grokbot');
        return true;
      }
      if (target === SHELL_APP_SLUGS.mail) {
        openShellApp(SHELL_APP_SLUGS.mail, 'mail');
        return true;
      }
      if (target === SHELL_APP_SLUGS.finder) {
        openFinderAt('My Stories');
        return true;
      }
      if (target === 'xplore-preview') {
        preloadPreview();
        openOrFocus('xplore-preview');
        return true;
      }
      const app = apps.find((x) => x.slug === target) ?? FALLBACK_APPS.find((x) => x.slug === target);
      if (app) {
        void launchApp(app);
        return true;
      }
      if (target === 'tuxpaint') {
        const artFallback = apps.find((x) => x.slug === 'tuxpaint' || x.slug === 'maker-quest-snap');
        if (artFallback) {
          void launchApp(artFallback);
          return true;
        }
        CURRICULUM_WINDOWS['maker-quest-snap'].preload();
        openShellApp('maker-quest-snap', 'maker-quest-snap');
        return true;
      }
      if (target === 'luk-logic-deck' || target === 'wrap-ups-drill') {
        void launchApp({
          slug: target,
          title: CURRICULUM_APP_TITLES[target] ?? fallbackTitle ?? target,
          subtitle: target === 'luk-logic-deck' ? 'Visual Logic & Spatial Analogies' : 'String-Wrap Fact Keys & Integer Bars',
          runner: 'webapp',
          economyTier: 'learn',
          iconUrl: `/assets/card-${target}.svg`,
          visible: true,
          earnCoinsPer15Min: 15,
          dailyEarnCap: 60,
          maxMilestoneCoinsPerHour: 45,
          unlockCostCoins: 0,
          sessionBlockMinutes: 15,
          webapp: { mode: 'local-bundle', entryUrl: `/games/${target}/index.html`, allowedDomains: [] },
        });
        return true;
      }
      showToast(`${fallbackTitle ?? 'That activity'} happens away from the screen today. Tell a grown-up when it is done!`, 3800);
      return false;
    },
    [apps, launchApp, openFinderAt, openOrFocus, openShellApp, showToast]
  );

  const handleLaunchAssignment = useCallback(
    (assignment: DailyBatchedAssignment) => {
      const target = assignment.launchTarget;
      setCurriculumEnrollments((prev) =>
        prev[target] === assignment.enrollmentId ? prev : { ...prev, [target]: assignment.enrollmentId }
      );
      openCurriculumTarget(target, assignment.title);
    },
    [openCurriculumTarget]
  );

  const handleLaunchChecklistItem = useCallback(
    (item: CheckItem) => {
      const resolution = resolveChecklistLaunchTarget(item, apps);
      if (resolution.type === 'launcher') {
        openOrFocus('games');
        showToast(`Opened Apps for ${resolution.label}`, 2400);
        return;
      }
      if (resolution.target === 'xplore-preview') {
        preloadPreview();
        setPreviewTarget({
          worksheetId: resolution.worksheetId ?? item.worksheetId ?? undefined,
          title: item.title,
          nonce: Date.now(),
        });
        openOrFocus('xplore-preview');
        return;
      }
      if (resolution.target === SHELL_APP_SLUGS.storyWriter && resolution.prefillStoryTitle) {
        const cleanTitle = resolution.prefillStoryTitle.trim();
        setExternalStoryDoc({
          filename: `${cleanTitle.replace(/[^A-Z0-9]+/gi, '_').slice(0, 28) || 'STORY_TIME'}.DOC`,
          folder: 'My Stories',
          title: cleanTitle,
          body: '',
          nonce: Date.now(),
        });
      }
      const launched = openCurriculumTarget(resolution.target, resolution.label);
      if (!launched) {
        openOrFocus('games');
      }
    },
    [apps, openCurriculumTarget, openOrFocus, showToast]
  );

  const handleCurriculumOpenApp = useCallback(
    (slug: string, initialDraft?: { title?: string; body?: string }) => {
      if ((slug === SHELL_APP_SLUGS.storyWriter || slug === 'writer') && initialDraft && (initialDraft.title || initialDraft.body)) {
        const title = (initialDraft.title || 'SCHOOL NOTES').trim();
        setExternalStoryDoc({
          filename: `${title.replace(/[^A-Z0-9]+/gi, '_').slice(0, 28) || 'SCHOOL_NOTES'}.DOC`,
          folder: 'School',
          title,
          body: initialDraft.body ?? '',
          nonce: Date.now(),
        });
      }
      openCurriculumTarget(slug, CURRICULUM_APP_TITLES[slug]);
    },
    [openCurriculumTarget]
  );

  // Game SDK postMessage bridge — with SINGLE-CHANNEL TTS + XPLOREOS_SPOKEN reply!
  useEffect(() => {
    const reply = (source: MessageEventSource | null, message: unknown) => {
      if (source && 'postMessage' in source) source.postMessage(message, { targetOrigin: '*' });
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        requestId?: string;
        round?: { game?: string };
        key?: string;
        value?: unknown;
        slug?: string;
        guideId?: string;
        verseId?: string;
        text?: string;
        game?: string;
        folder?: string;
        filename?: string;
        content?: string;
        prompt?: string;
      } | null;
      if (!data || typeof data.type !== 'string' || !data.type.startsWith('XPLOREOS_') || data.type === 'XPLOREOS_MILESTONE') return;
      const requestId = data.requestId;
      const source = event.source;
      const child = activeChildRef.current;
      const gameAudio = () => {
        const controls = deviceControlsRef.current;
        return {
          volumePercent: controls.volumePercent,
          muted: Boolean(controls.muted) || controls.volumePercent === 0,
          osApplied: controls.mode === 'linux',
        };
      };
      const fallbackContext = () => {
        const effAgeTheme: AgeTheme = child?.theme ?? 'explorers';
        const effVisualTheme: VisualTheme = visualThemeRef.current;
        return {
          displayName: child?.displayName ?? 'Explorer',
          theme: effAgeTheme,
          visualTheme: effVisualTheme,
          macKeyboardMode: macKeyboardModeRef.current,
          tokens: themeCssVars(effAgeTheme, effVisualTheme),
          gradeBySubject: { math: 'K', reading: 'K', writing: 'K', bible: 'K', science: 'K', logic: 'K', typing: 'K' },
          readAloud: true,
          reducedMotion: false,
          showWpm: 'off',
          guideId: guideOverride ?? 'tumble',
          stageStart: 'K0',
          coins,
          minutesLeft: screenTime?.remainingMinutes ?? 38,
          verses: [],
          earnedStickers: [],
          audio: gameAudio(),
        };
      };

      if (data.type === 'XPLOREOS_MCP_STATE' || data.type === 'XPLOREOS_MCP_ASK') {
        // Only the hosted starter-game iframe may drive the kid_tutor MCP plane.
        const frameWin = gameFrameRef.current?.contentWindow;
        if (!frameWin || source !== frameWin) return;
        const gameSlugNow = activeGameRef.current?.slug ?? 'starter-game';
        const mcpData = event.data as {
          snapshot?: Partial<CanvasStateSnapshot>;
          appSlug?: string;
          prompt?: string;
          nudge?: boolean;
          hintAttemptCount?: number;
          state?: Record<string, unknown>;
        };
        if (data.type === 'XPLOREOS_MCP_STATE') {
          const snap = mcpData.snapshot ?? {};
          const appSlug = typeof snap.appSlug === 'string' && snap.appSlug ? snap.appSlug : gameSlugNow;
          void postKidCanvasState({
            appSlug,
            appTitle:
              typeof snap.appTitle === 'string' && snap.appTitle
                ? snap.appTitle
                : activeGameRef.current?.title ?? CURRICULUM_APP_TITLES[appSlug] ?? appSlug,
            enrollmentId: snap.enrollmentId ?? enrollmentForSlugRef.current(appSlug),
            unitNumber: snap.unitNumber,
            prompt: snap.prompt,
            state: snap.state && typeof snap.state === 'object' ? snap.state : {},
            updatedAt: typeof snap.updatedAt === 'string' ? snap.updatedAt : new Date().toISOString(),
          });
          return;
        }
        const appSlug = typeof mcpData.appSlug === 'string' && mcpData.appSlug ? mcpData.appSlug : gameSlugNow;
        void askKidMcpCoPilot({
          appSlug,
          prompt: typeof mcpData.prompt === 'string' ? mcpData.prompt : undefined,
          nudge: Boolean(mcpData.nudge),
          hintAttemptCount: typeof mcpData.hintAttemptCount === 'number' ? mcpData.hintAttemptCount : undefined,
          state: mcpData.state && typeof mcpData.state === 'object' ? mcpData.state : undefined,
          enrollmentId: enrollmentForSlugRef.current(appSlug) ?? undefined,
        }).then((res) => {
          const command = res.command ?? null;
          if (command) routeMcpCommand(command, { skipIframe: true });
          reply(source, { type: 'XPLOREOS_MCP_COMMAND', requestId, command });
        });
        return;
      }

      if (data.type === 'XPLOREOS_READY') {
        const effAgeTheme: AgeTheme = child?.theme ?? 'explorers';
        const effVisualTheme: VisualTheme = visualThemeRef.current;
        const cssTokens = themeCssVars(effAgeTheme, effVisualTheme);
        void agentFetch(`${AGENT_HTTP}/api/kid/context`)
          .then(async (res) => {
            const json = res.ok ? await res.json() : null;
            const context = json?.context ?? fallbackContext();
            context.audio = gameAudio();
            context.visualTheme = effVisualTheme;
            context.macKeyboardMode = macKeyboardModeRef.current;
            context.tokens = cssTokens;
            if (child?.id) context.profileId = child.id;
            reply(source, { type: 'XPLOREOS_CONTEXT', requestId, context });
          })
          .catch(() => reply(source, { type: 'XPLOREOS_CONTEXT', requestId, context: fallbackContext() }));
        return;
      }
      if (data.type === 'XPLOREOS_REPORT') {
        void agentFetch(`${AGENT_HTTP}/api/kid/results`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data.round ?? {}),
        })
          .then(async (res) => {
            const json = await res.json().catch(() => ({ ok: false }));
            if (typeof json.balance === 'number') setCoins(json.balance);
            if (json.awarded > 0) {
              uiSfx.coinMintFanfare();
              showToast(`+${json.awarded} Coins`, 2600);
            }
            reply(source, { type: 'XPLOREOS_RESULT', requestId, result: json });
          })
          .catch(() => reply(source, { type: 'XPLOREOS_RESULT', requestId, result: { ok: false, awarded: 0, awards: [] } }));
        return;
      }
      if (data.type === 'XPLOREOS_SAVE') {
        const slug = String(data.game ?? data.round?.game ?? 'greenhollow');
        void agentFetch(`${AGENT_HTTP}/api/kid/save/${encodeURIComponent(slug)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: data.key, value: data.value }),
        }).finally(() => reply(source, { type: 'XPLOREOS_SAVED', requestId, result: { ok: true } }));
        return;
      }
      if (data.type === 'XPLOREOS_LOAD') {
        const slug = String(data.game ?? 'greenhollow');
        void agentFetch(`${AGENT_HTTP}/api/kid/save/${encodeURIComponent(slug)}?key=${encodeURIComponent(String(data.key ?? 'main'))}`)
          .then(async (res) => reply(source, { type: 'XPLOREOS_LOADED', requestId, result: res.ok ? await res.json() : { value: null } }))
          .catch(() => reply(source, { type: 'XPLOREOS_LOADED', requestId, result: { value: null } }));
        return;
      }
      if (data.type === 'XPLOREOS_LAUNCH' && data.slug) {
        const target = apps.find((item) => item.slug === data.slug);
        if (target) void launchApp(target);
        reply(source, { type: 'XPLOREOS_LAUNCHED', requestId, result: { ok: Boolean(target) } });
        return;
      }
      if (data.type === 'XPLOREOS_GUIDE') {
        void agentFetch(`${AGENT_HTTP}/api/kid/guide`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guideId: data.guideId }),
        }).finally(() => reply(source, { type: 'XPLOREOS_GUIDE_SET', requestId, result: { ok: true, guideId: data.guideId } }));
        return;
      }
      if (data.type === 'XPLOREOS_RECITAL') {
        void agentFetch(`${AGENT_HTTP}/api/kid/recital`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verseId: data.verseId }),
        })
          .then(async (res) => reply(source, { type: 'XPLOREOS_RECITAL_FILED', requestId, result: res.ok ? await res.json() : { ok: false } }))
          .catch(() => reply(source, { type: 'XPLOREOS_RECITAL_FILED', requestId, result: { ok: false } }));
        return;
      }
      if (data.type === 'XPLOREOS_SPEAK') {
        const text = String(data.text ?? '');
        const audio = gameAudio();
        if (audio.muted || !text.trim()) {
          reply(source, { type: 'XPLOREOS_SPOKEN', requestId });
          return;
        }
        // Single-channel unified speech controller + completion callback to iframe!
        void speakText(text, {
          volume: audio.osApplied ? 1 : audio.volumePercent / 100,
        }).finally(() => {
          reply(source, { type: 'XPLOREOS_SPOKEN', requestId });
        });
        return;
      }
      if (data.type === 'XPLOREOS_DICTATE_START') {
        void startDictation()
          .then((res) => reply(source, { type: 'XPLOREOS_DICTATE_STARTED', requestId, result: res }))
          .catch(() => reply(source, { type: 'XPLOREOS_DICTATE_STARTED', requestId, result: { ok: false } }));
        return;
      }
      if (data.type === 'XPLOREOS_DICTATE_STOP') {
        void stopDictation()
          .then((res) => reply(source, { type: 'XPLOREOS_DICTATE_STOPPED', requestId, result: res }))
          .catch(() =>
            reply(source, { type: 'XPLOREOS_DICTATE_STOPPED', requestId, result: { ok: false, text: '' } })
          );
        return;
      }
      if (data.type === 'XPLOREOS_EXPORT_FILE') {
        const folder: 'My Stories' | 'School' = data.folder === 'School' ? 'School' : 'My Stories';
        const filename = String(data.filename ?? 'EXPORT.DOC');
        const content = String(data.content ?? '');
        void saveKidStory(folder, filename, content)
          .then((res) => {
            if (typeof res.balance === 'number') {
              recentLocalCoinSyncRef.current = { balance: res.balance, at: Date.now() };
              setCoins(res.balance);
            }
            setFilesRefreshNonce((n) => n + 1);
            void refreshDeskList();
            if (res.ok) {
              uiSfx.coinMintFanfare();
              showToast(`Saved ${res.savedName} to ${folder}`, 3200);
            }
            reply(source, { type: 'XPLOREOS_FILE_EXPORTED', requestId, result: res });
          })
          .catch(() =>
            reply(source, {
              type: 'XPLOREOS_FILE_EXPORTED',
              requestId,
              result: { ok: false, savedName: filename, authorBonusAwarded: false, offline: true },
            })
          );
        return;
      }
      if (data.type === 'XPLOREOS_TELEMETRY') {
        void fetchSystemTelemetry()
          .then((res) => reply(source, { type: 'XPLOREOS_TELEMETRY_RESULT', requestId, result: res.telemetry }))
          .catch(() => reply(source, { type: 'XPLOREOS_TELEMETRY_RESULT', requestId, result: null }));
        return;
      }
      if (data.type === 'XPLOREOS_ASK_SPARKY_JSON' || data.type === 'XPLOREOS_ASK_COMPASS_JSON') {
        const replyType =
          data.type === 'XPLOREOS_ASK_COMPASS_JSON'
            ? 'XPLOREOS_COMPASS_JSON_RESULT'
            : 'XPLOREOS_SPARKY_JSON_RESULT';
        const prompt = String(data.prompt ?? '').trim();
        if (!prompt) {
          reply(source, { type: replyType, requestId, result: null });
          return;
        }
        void agentFetch(`${AGENT_HTTP}/api/kid/grokbot/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: prompt }),
        })
          .then(async (res) => {
            if (!res.ok) {
              reply(source, { type: replyType, requestId, result: null });
              return;
            }
            const json = (await res.json().catch(() => null)) as {
              botMessage?: { textSanitized?: string };
              state?: { mode?: string };
            } | null;
            const text = String(json?.botMessage?.textSanitized ?? '').trim();
            if (!text) {
              reply(source, { type: replyType, requestId, result: null });
              return;
            }
            let parsed: unknown = null;
            const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
            const candidate = fenced ? fenced[1].trim() : text;
            const braceStart = candidate.indexOf('{');
            const braceEnd = candidate.lastIndexOf('}');
            if (braceStart !== -1 && braceEnd > braceStart) {
              try {
                parsed = JSON.parse(candidate.slice(braceStart, braceEnd + 1));
              } catch {
                parsed = null;
              }
            }
            const result =
              parsed && typeof parsed === 'object' && !Array.isArray(parsed)
                ? { ...(parsed as Record<string, unknown>), text, json: parsed, mode: json?.state?.mode ?? 'mock' }
                : { text, json: parsed, mode: json?.state?.mode ?? 'mock' };
            reply(source, { type: replyType, requestId, result });
          })
          .catch(() => reply(source, { type: replyType, requestId, result: null }));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [apps, coins, guideOverride, launchApp, refreshDeskList, routeMcpCommand, screenTime?.remainingMinutes, showToast]);

  // Unified Cmd+Tab Switcher Entries (Built-in MacWindows + External Sway Wayland Windows)
  const switcherEntries: SwitcherEntry[] = useMemo(() => {
    const labelFor = (id: AppWindowId): string => {
      if (id === 'finder') return `Finder`;
      if (id === 'education-center') return 'Education Center';
      if (id === 'apps') return 'Apps';
      if (id === 'games') return 'Games';
      if (id === 'store') return 'Reward Store';
      if (id === 'writer') return 'Xplore Docs';
      if (id === 'slides') return 'Slide Studio';
      if (id === 'xplore-preview') return 'XplorePreview';
      if (id === 'mail') return 'Clubhouse Mail';
      if (id === 'grokbot') return `Ask ${aiDisplayName}`;
      if (id === 'telemetry') return 'About XploreOS';
      if (id === 'personalize') return 'Personalize';
      if (isBuiltinCurriculumAppSlug(id)) return CURRICULUM_WINDOWS[id].title;
      return activeGame?.title ?? 'App';
    };
    const builtins: SwitcherEntry[] = [...windowOrder]
      .reverse()
      .filter((id) => openWindows.includes(id))
      .map((id) => ({
        id,
        source: 'builtin' as const,
        title: labelFor(id),
        slug: id,
        minimized: minimizedWindows.includes(id),
      }));

    const waylands: SwitcherEntry[] = externalWindows.map((w) => ({
      id: w.id,
      source: 'wayland' as const,
      title: w.title,
      slug: w.slug,
      minimized: w.minimized,
      frozen: w.frozen,
      workspace: w.workspace,
    }));

    return [...builtins, ...waylands];
  }, [activeGame?.title, aiDisplayName, externalWindows, minimizedWindows, openWindows, windowOrder]);

  const confirmSwitcherEntry = useCallback(
    (entry: SwitcherEntry) => {
      setCmdTabOpen(false);
      if (entry.source === 'builtin') {
        openOrFocus(entry.id as AppWindowId);
      } else {
        void focusExternalWindow({ id: entry.id, workspace: entry.workspace, slug: entry.slug });
      }
    },
    [openOrFocus]
  );

  // Desktop spatial icons definition (Mock 14: Xplore HD, My Stories, My Art, Games)
  const desktopIcons: Array<{ label: string; kind: DesktopIconKind; action: () => void; slug?: string }> = useMemo(
    () =>
      [
        { label: 'Xplore HD', kind: 'hd' as const, action: () => openFinderAt('Desktop'), slug: SHELL_APP_SLUGS.finder },
        { label: 'My Stories', kind: 'stories' as const, action: () => openFinderAt('My Stories'), slug: SHELL_APP_SLUGS.finder },
        { label: 'My Art', kind: 'art' as const, action: () => openFinderAt('My Art'), slug: SHELL_APP_SLUGS.paint },
        { label: 'Games', kind: 'games' as const, action: () => openOrFocus('games') },
      ].filter((item) => !item.slug || shellAllowed(item.slug)),
    [openFinderAt, openOrFocus, shellAllowed]
  );

  // Global Keyboard Shortcuts: Cmd+Space, Cmd/Alt+Tab, F12 Home, Desktop Arrow-Key Navigation, Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const gameFocused = document.activeElement instanceof HTMLIFrameElement;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'F12') {
        e.preventDefault();
        void returnToHomeShell();
        return;
      }

      // Unified Cmd+Tab / Alt+Tab App Switcher
      if ((e.metaKey || e.altKey) && e.key === 'Tab' && switcherEntries.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        if (!cmdTabOpen) {
          setCmdTabOpen(true);
          setCmdTabIndex(switcherEntries.length > 1 ? 1 : 0);
        } else {
          setCmdTabIndex((idx) => (idx + (e.shiftKey ? -1 : 1) + switcherEntries.length) % switcherEntries.length);
        }
        return;
      }

      if (cmdTabOpen && e.key === 'Enter') {
        e.preventDefault();
        const entry = switcherEntries[cmdTabIndex];
        if (entry) confirmSwitcherEntry(entry);
        return;
      }

      if (gameFocused && (e.key === 'Tab' || e.key.startsWith('Arrow'))) return;

      if ((e.metaKey || e.ctrlKey) && e.code === 'Space') {
        e.preventDefault();
        uiSfx.clickThunk();
        setShowSystemMenu(false);
        setShowControlCenter(false);
        setShowSpotlight((s) => !s);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p') {
        if (phaseRef.current === 'desk') {
          e.preventDefault();
          void handleUnifiedPrint();
          return;
        }
      }

      if (
        phaseRef.current === 'desk' &&
        focusedWindow &&
        (e.key === 'F11' || (e.metaKey && e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f'))
      ) {
        e.preventDefault();
        uiSfx.windowSnap();
        toggleWindowFullscreen(focusedWindow);
        return;
      }

      if (e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey && focusedWindow) {
        const lower = e.key.toLowerCase();
        if (lower === 'w') {
          e.preventDefault();
          closeWindow(focusedWindow);
          return;
        }
        if (lower === 'm') {
          e.preventDefault();
          minimizeWindow(focusedWindow);
          return;
        }
      }

      if (e.key === 'Escape') {
        setCmdTabOpen(false);
        setShowSpotlight(false);
        setShowSystemMenu(false);
        setShowControlCenter(false);
        setDesktopContextMenu(null);
        setSleepCurtain(false);
        return;
      }

      // Desktop Icon Arrow-Key Navigation when no input is focused and desktop has selection or no active window
      if (!isTyping && !focusedWindow && desktopIcons.length > 0) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const cur = selectedDesktopIcons[0];
          const curIdx = desktopIcons.findIndex((i) => i.label === cur);
          const step = e.key === 'ArrowDown' ? 1 : -1;
          const nextIdx = curIdx < 0 ? 0 : (curIdx + step + desktopIcons.length) % desktopIcons.length;
          setSelectedDesktopIcons([desktopIcons[nextIdx].label]);
        } else if (e.key === 'Enter' && selectedDesktopIcons.length > 0) {
          const match = desktopIcons.find((i) => i.label === selectedDesktopIcons[0]);
          if (match) {
            e.preventDefault();
            match.action();
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (cmdTabOpen && (e.key === 'Meta' || e.key === 'Alt')) {
        const entry = switcherEntries[cmdTabIndex];
        if (entry) confirmSwitcherEntry(entry);
        else setCmdTabOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    closeWindow,
    cmdTabIndex,
    cmdTabOpen,
    confirmSwitcherEntry,
    desktopIcons,
    focusedWindow,
    handleUnifiedPrint,
    minimizeWindow,
    selectedDesktopIcons,
    switcherEntries,
    toggleWindowFullscreen,
  ]);

  useEffect(() => {
    const blocked = Boolean(screenTime?.timeUp || screenTime?.bedtimeActive) && !freeExploreMode;
    if (phase !== 'desk' || blocked) {
      setFullscreenWindow(null);
    }
  }, [phase, screenTime?.timeUp, screenTime?.bedtimeActive, freeExploreMode]);

  // Desktop rubber-band marquee drag
  const handleDesktopPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.target as HTMLElement;
    if (el.closest('.xploreos-window') || el.closest('.xploreos-dock') || el.closest('.xploreos-menubar') || el.closest('.daily-checklist') || el.closest('.xploreos-desktop-icon') || el.closest('.xploreos-control-center')) {
      return;
    }
    setSelectedDesktopIcons([]);
    setShowSystemMenu(false);
    setShowFileMenu(false);
    setShowControlCenter(false);
    setDesktopContextMenu(null);
    const root = desktopRootRef.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;
    desktopMarqueeOriginRef.current = { x: ox, y: oy };
    setDesktopMarquee({ x: ox, y: oy, w: 0, h: 0 });
  };

  const handleDesktopPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!desktopMarqueeOriginRef.current) return;
    desktopMarqueePointRef.current = { clientX: e.clientX, clientY: e.clientY };
    if (desktopMarqueeRafRef.current !== null) return;
    desktopMarqueeRafRef.current = window.requestAnimationFrame(() => {
      desktopMarqueeRafRef.current = null;
      const origin = desktopMarqueeOriginRef.current;
      const root = desktopRootRef.current;
      const pt = desktopMarqueePointRef.current;
      if (!origin || !root || !pt) return;
      const rect = root.getBoundingClientRect();
      const cx = pt.clientX - rect.left;
      const cy = pt.clientY - rect.top;
      const box = {
        x: Math.min(origin.x, cx),
        y: Math.min(origin.y, cy),
        w: Math.abs(cx - origin.x),
        h: Math.abs(cy - origin.y),
      };
      setDesktopMarquee(box);

      if (box.w > 6 || box.h > 6) {
        const hits: string[] = [];
        desktopIconRefs.current.forEach((btn, label) => {
          const br = btn.getBoundingClientRect();
          const bx = br.left - rect.left;
          const by = br.top - rect.top;
          if (!(bx + br.width < box.x || bx > box.x + box.w || by + br.height < box.y || by > box.y + box.h)) {
            hits.push(label);
          }
        });
        setSelectedDesktopIcons(hits);
      }
    });
  };

  const handleDesktopPointerUp = () => {
    if (desktopMarqueeRafRef.current !== null) {
      window.cancelAnimationFrame(desktopMarqueeRafRef.current);
      desktopMarqueeRafRef.current = null;
    }
    desktopMarqueePointRef.current = null;
    if (!desktopMarqueeOriginRef.current) return;
    desktopMarqueeOriginRef.current = null;
    setDesktopMarquee(null);
  };

  const handleDesktopContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    if (el.closest('.xploreos-window') || el.closest('.xploreos-menubar') || el.closest('.xploreos-dock')) return;
    e.preventDefault();
    setShowSystemMenu(false);
    setShowFileMenu(false);
    setShowControlCenter(false);
    setDesktopContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          id: 'new-folder',
          label: 'New Folder in My Stories',
          icon: <FolderPlus size={14} />,
          onSelect: async () => {
            await createDeskFolder('My Stories', `New Folder ${new Date().getMinutes()}`);
            setFilesRefreshNonce((n) => n + 1);
            openFinderAt('My Stories');
          },
        },
        {
          id: 'open-finder',
          label: 'Open Finder',
          icon: <Folder size={14} />,
          onSelect: () => openFinderAt('My Art'),
        },
        {
          id: 'personalize',
          label: 'Personalize Desktop...',
          icon: <Palette size={14} />,
          dividerBefore: true,
          onSelect: () => openOrFocus('personalize'),
        },
        {
          id: 'telemetry',
          label: 'About XploreOS · Telemetry',
          icon: <Monitor size={14} />,
          onSelect: () => openOrFocus('telemetry'),
        },
      ],
    });
  };

  const handleOpenDocumentInWriter = useCallback(
    (entry: DeskFileEntry, fullContent: string) => {
      const targetFolder: 'My Stories' | 'School' = entry.folder === 'School' ? 'School' : 'My Stories';
      if (entry.extension === '.DECK' || /\.deck$/i.test(entry.name)) {
        const parsed = parseSlideDeckJson(fullContent, entry.name.replace(/\.deck$/i, ''));
        setExternalSlideDeck({
          filename: entry.name,
          folder: targetFolder,
          deck: parsed,
          nonce: Date.now(),
        });
        preloadSlideStudio();
        openOrFocus('slides');
        return;
      }
      const lines = fullContent.split(/\r?\n/);
      const firstLine = (lines[0] ?? '').trim();
      const hasTitleHeader = lines.length >= 2 && lines[1].trim() === '' && firstLine.length > 0 && firstLine.length <= 60;
      const docTitle = hasTitleHeader ? firstLine : entry.name.replace(/\.doc$/i, '');
      const docBody = hasTitleHeader ? lines.slice(2).join('\n') : fullContent;

      setExternalStoryDoc({
        filename: entry.name,
        folder: targetFolder,
        title: docTitle,
        body: docBody,
        nonce: Date.now(),
      });
      openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
    },
    [openOrFocus, openShellApp]
  );

  const handleOpenPdfInPreview = useCallback(
    (entry: DeskFileEntry) => {
      const relPath = `${entry.folder}/${entry.subpath ? `${entry.subpath}/` : ''}${entry.name}`;
      preloadPreview();
      setPreviewTarget({
        fileEntry: entry,
        deskPath: relPath,
        title: entry.name,
        nonce: Date.now(),
      });
      openOrFocus('xplore-preview');
    },
    [openOrFocus]
  );

  const handleSendToStoryWriter = useCallback(
    (draftText: string, suggestedTitle: string) => {
      const cleanTitle = (suggestedTitle || `${grokbotDisplayNameRef.current.toUpperCase()}'S STORY`).trim();
      setExternalStoryDoc({
        filename: `${cleanTitle.replace(/[^A-Z0-9]+/gi, '_').slice(0, 28) || 'STORY'}.DOC`,
        folder: 'My Stories',
        title: cleanTitle,
        body: draftText,
        nonce: Date.now(),
      });
      openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
    },
    [openShellApp]
  );

  const handleDockTrashDrop = async (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setTrashDockDropActive(false);
    const raw = e.dataTransfer.getData('application/x-xploreos-file');
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { folder: DeskFolder; subpath?: string; name: string };
      if (!parsed.name || parsed.folder === 'Trash') return;
      uiSfx.clickThunk();
      await trashDeskFile(parsed.folder, parsed.name, parsed.subpath);
      setFilesRefreshNonce((n) => n + 1);
      void refreshDeskList();
      showToast(`Moved ${parsed.name} to Trash`);
    } catch {
      // ignore
    }
  };

  const visibleCatalogApps = useMemo(() => {
    const base = apps.filter((a) => a.visible !== false && a.slug !== 'grokbot-pal');
    const hasCreate = base.some((a) => a.economyTier === 'create');
    if (hasCreate) return base;
    const builtinCandidates: AppManifest[] = [
      {
        slug: 'story-writer',
        title: 'Story Writer',
        subtitle: 'Write illustrated stories on ivory paper',
        runner: 'builtin',
        economyTier: 'create',
        iconUrl: '/assets/icon-story-writer.jpg',
        visible: true,
        earnCoinsPer15Min: 0,
        dailyEarnCap: 0,
        maxMilestoneCoinsPerHour: 0,
        unlockCostCoins: 0,
        sessionBlockMinutes: 15,
      },
      {
        slug: 'paint',
        title: 'Paint Studio',
        subtitle: 'Draw artwork into My Art',
        runner: 'builtin',
        economyTier: 'create',
        iconUrl: '/assets/icon-paint.jpg',
        visible: true,
        earnCoinsPer15Min: 0,
        dailyEarnCap: 0,
        maxMilestoneCoinsPerHour: 0,
        unlockCostCoins: 0,
        sessionBlockMinutes: 15,
      },
      {
        slug: 'clubhouse-mail',
        title: 'Clubhouse Mail',
        subtitle: 'Send family postcards & voice notes',
        runner: 'builtin',
        economyTier: 'create',
        iconUrl: '/assets/icon-mail.jpg',
        visible: true,
        earnCoinsPer15Min: 0,
        dailyEarnCap: 0,
        maxMilestoneCoinsPerHour: 0,
        unlockCostCoins: 0,
        sessionBlockMinutes: 15,
      },
    ];
    const builtins = builtinCandidates.filter((b) => shellAllowed(b.slug));
    return [...base, ...builtins];
  }, [apps, shellAllowed]);

  const spotlightResults = useMemo(() => {
    const q = spotlightQuery.trim().toLowerCase();
    const matchedApps = apps
      .filter((a) => a.visible !== false)
      .filter((a) => !q || a.title.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q) || a.slug.toLowerCase().includes(q));
    const matchedFiles = deskFiles
      .filter((f) => f.folder !== 'Trash')
      .filter((f) => !q || f.name.toLowerCase().includes(q) || (f.previewText ?? '').toLowerCase().includes(q));
    return { matchedApps, matchedFiles };
  }, [apps, deskFiles, spotlightQuery]);

  const handleDockToggle = (id: AppWindowId, allowSlug?: string, before?: () => void) => {
    if (allowSlug && !shellAllowed(allowSlug)) {
      uiSfx.lockedRattle();
      showToast('A grown-up turned this app off.');
      return;
    }
    if (openWindows.includes(id) && !minimizedWindows.includes(id) && focusedWindow === id) {
      minimizeWindow(id);
    } else {
      before?.();
      openOrFocus(id);
    }
  };

  const handlePaintDockClick = () => {
    const tuxPaint = apps.find((a) => a.slug === 'tux-paint' || a.slug === 'tuxpaint');
    if (tuxPaint && tuxPaint.runner === 'flatpak') {
      void launchApp(tuxPaint);
      return;
    }
    openFinderAt('My Art');
  };

  const dockItems = [
    {
      id: 'finder',
      label: 'Finder',
      testId: 'dock-icon-finder',
      icon: <FinderDockSvg />,
      running: openWindows.includes('finder'),
      minimized: minimizedWindows.includes('finder'),
      onPreload: preloadFinder,
      onClick: () => handleDockToggle('finder', SHELL_APP_SLUGS.finder),
      allowed: shellAllowed(SHELL_APP_SLUGS.finder),
    },
    {
      id: 'education-center',
      label: 'Education Center',
      testId: 'dock-icon-education-center',
      icon: <EducationCenterDockSvg />,
      running: openWindows.includes('education-center'),
      minimized: minimizedWindows.includes('education-center'),
      extraClassName: 'edu-tile',
      onPreload: preloadEducationCenter,
      onClick: () => handleDockToggle('education-center'),
      allowed: true,
    },
    {
      id: 'apps',
      label: 'Apps',
      testId: 'dock-icon-launchpad',
      icon: <LayoutGrid size={22} strokeWidth={1.75} />,
      running: openWindows.includes('apps'),
      minimized: openWindows.includes('apps') && minimizedWindows.includes('apps'),
      onPreload: preloadApps,
      onClick: () => handleDockToggle('apps'),
      allowed: true,
    },
    {
      id: 'games',
      label: 'Games',
      testId: 'dock-icon-games',
      icon: <Gamepad2 size={22} strokeWidth={1.75} color={visualTheme === 'obsidian' ? '#38BDF8' : 'currentColor'} />,
      running: openWindows.includes('games') || openWindows.includes('active-game'),
      minimized: openWindows.includes('games') && minimizedWindows.includes('games'),
      onPreload: preloadGames,
      onClick: () => handleDockToggle('games'),
      allowed: true,
    },
    {
      id: 'store',
      label: 'Store',
      testId: 'dock-icon-store',
      icon: <ShoppingBag size={21} strokeWidth={1.75} color={visualTheme === 'obsidian' ? '#F59E0B' : 'currentColor'} />,
      running: openWindows.includes('store'),
      minimized: openWindows.includes('store') && minimizedWindows.includes('store'),
      onPreload: preloadStore,
      onClick: () => handleDockToggle('store'),
      allowed: true,
    },
    {
      id: 'writer',
      label: 'Writer',
      testId: 'dock-icon-writer',
      icon: <PenLine size={21} strokeWidth={1.75} color={visualTheme === 'obsidian' ? '#E5C07B' : 'currentColor'} />,
      running: openWindows.includes('writer'),
      minimized: minimizedWindows.includes('writer'),
      onPreload: preloadWriter,
      onClick: () => handleDockToggle('writer', SHELL_APP_SLUGS.storyWriter),
      allowed: shellAllowed(SHELL_APP_SLUGS.storyWriter),
    },
    {
      id: 'paint',
      label: 'Paint',
      testId: 'dock-icon-paint',
      icon: <Palette size={21} strokeWidth={1.75} color={visualTheme === 'obsidian' ? '#E5C07B' : 'currentColor'} />,
      running: openWindows.includes('finder') && finderFolder === 'My Art',
      minimized: false,
      onPreload: preloadFinder,
      onClick: handlePaintDockClick,
      allowed: shellAllowed(SHELL_APP_SLUGS.paint),
    },
    {
      id: 'mail',
      label: 'Mail',
      testId: 'dock-icon-mail',
      icon: <Mail size={21} strokeWidth={1.75} />,
      running: openWindows.includes('mail'),
      minimized: minimizedWindows.includes('mail'),
      badgeCount: unreadMailCount,
      onPreload: preloadMail,
      onClick: () => handleDockToggle('mail', SHELL_APP_SLUGS.mail),
      allowed: shellAllowed(SHELL_APP_SLUGS.mail),
    },
    {
      id: 'grokbot',
      label: `Ask ${aiDisplayName}`,
      testId: 'dock-icon-ai-buddy',
      icon: <XploreLogo variant="compass" visualTheme={visualTheme} size={28} alt="" />,
      running: openWindows.includes('grokbot'),
      minimized: minimizedWindows.includes('grokbot'),
      extraClassName: 'compass-tile',
      onPreload: preloadGrokbot,
      onClick: () => handleDockToggle('grokbot'),
      allowed: true,
    },
  ].filter((item) => item.allowed);

  if (openWindows.includes('xplore-preview')) {
    dockItems.push({
      id: 'xplore-preview',
      label: 'XplorePreview',
      testId: 'dock-icon-xplore-preview',
      icon: <FileText size={21} strokeWidth={1.75} color={visualTheme === 'obsidian' ? '#38BDF8' : 'currentColor'} />,
      running: true,
      minimized: minimizedWindows.includes('xplore-preview'),
      onPreload: preloadPreview,
      onClick: () => handleDockToggle('xplore-preview'),
      allowed: true,
    });
  }

  // Running curriculum windows get dynamic Dock tiles (restore after minimize, Mock 23/24 Dock).
  const curriculumDockIcons: Record<CurriculumWindowId, React.ReactElement> = {
    'phonogram-chunk-studio': <Magnet size={21} strokeWidth={1.75} />,
    'ancient-chronicle': <BookOpen size={21} strokeWidth={1.75} />,
    'scrunchmap-caller': <Compass size={21} strokeWidth={1.75} />,
    'maker-quest-snap': <Camera size={21} strokeWidth={1.75} />,
  };
  for (const slug of BUILTIN_CURRICULUM_APP_SLUGS) {
    if (!openWindows.includes(slug)) continue;
    dockItems.push({
      id: slug,
      label: CURRICULUM_WINDOWS[slug].title,
      testId: `dock-icon-${slug}`,
      icon: curriculumDockIcons[slug],
      running: true,
      minimized: minimizedWindows.includes(slug),
      onPreload: CURRICULUM_WINDOWS[slug].preload,
      onClick: () => handleDockToggle(slug, slug),
      allowed: true,
    });
  }

  const activeMenuTitle =
    focusedWindow === 'education-center'
      ? 'Education Center'
      : focusedWindow === 'apps'
        ? 'Apps'
      : focusedWindow === 'games'
        ? 'Games'
        : focusedWindow === 'store'
          ? 'Reward Store'
        : focusedWindow === 'active-game' && activeGame
        ? activeGame.title
        : focusedWindow === 'grokbot'
          ? `Ask ${aiDisplayName}`
          : focusedWindow === 'writer'
            ? 'Xplore Docs'
            : focusedWindow === 'slides'
              ? 'Slide Studio'
              : focusedWindow === 'xplore-preview'
                ? 'XplorePreview'
                : focusedWindow === 'mail'
              ? 'Clubhouse Mail'
              : focusedWindow === 'telemetry'
                ? 'About XploreOS'
                : focusedWindow === 'personalize'
                  ? 'Personalize'
                  : focusedWindow && isBuiltinCurriculumAppSlug(focusedWindow)
                    ? CURRICULUM_WINDOWS[focusedWindow].title
                    : 'Finder';

  const zIndexFor = (id: AppWindowId) => {
    const idx = windowOrder.indexOf(id);
    return 20 + (idx >= 0 ? idx * 2 : 0);
  };

  const enterChild = (profile: PickerProfile) => {
    void (async () => {
      const frame = gameFrameRef.current?.contentWindow;
      if (frame) {
        const requestId = `switch-${Date.now()}`;
        await new Promise<void>((resolve) => {
          const onFlush = (event: MessageEvent) => {
            const data = event.data as { type?: string; requestId?: string } | null;
            if (data?.type === 'XPLOREOS_FLUSHED' && data.requestId === requestId) {
              window.removeEventListener('message', onFlush);
              resolve();
            }
          };
          window.addEventListener('message', onFlush);
          frame.postMessage({ type: 'XPLOREOS_FLUSH', requestId }, '*');
          window.setTimeout(() => {
            window.removeEventListener('message', onFlush);
            resolve();
          }, 800);
        });
      }
      setShellProfileId(profile.id);
      const nextVt = resolveVisualTheme(profile.visualTheme ?? readStoredVisualTheme(profile.id) ?? DEFAULT_VISUAL_THEME);
      const nextMacMode = profile.macKeyboardMode ?? true;
      setVisualTheme(nextVt);
      writeStoredVisualTheme(profile.id, nextVt);
      setMacKeyboardMode(nextMacMode);
      setWallpaper(resolveThemeWallpaper(nextVt, readStoredWallpaper(profile.id)));
      setActiveChild({ ...profile, visualTheme: nextVt, macKeyboardMode: nextMacMode });
      setPhase('desk');
      setParentToken(null);
      setPinError(null);
      rememberSession('desk', { ...profile, visualTheme: nextVt, macKeyboardMode: nextMacMode });
      setOpenWindows(['grokbot']);
      setMinimizedWindows([]);
      setWindowOrder(['grokbot']);
      void selectChildSession(profile.id);
    })();
  };

  const bootSplashNode = showBootSplash ? (
    <BootSplashOverlay
      ready={bootReady}
      replay={bootReplay}
      muted={deviceControls.muted}
      volumePercent={deviceControls.volumePercent}
      onFinished={() => {
        setShowBootSplash(false);
        setBootReplay(false);
      }}
    />
  ) : null;

  if (phase === 'parent' && parentToken) {
    return (
      <>
        <Suspense
          fallback={
            <div
              style={{
                height: '100vh',
                display: 'grid',
                placeItems: 'center',
                background: 'var(--xplore-canvas-bg)',
                color: 'var(--xplore-text-muted)',
                fontSize: 14,
                fontWeight: 500,
              }}
            >
              Loading...
            </div>
          }
        >
          <ParentMode
            token={parentToken}
            onClose={() => {
              setParentToken(null);
              setPhase('picker');
              rememberSession('picker', null);
            }}
            onChanged={() => {
              void syncBootstrap();
            }}
          />
        </Suspense>
        {bootSplashNode}
      </>
    );
  }

  if (phase !== 'desk' || !activeChild) {
    return (
      <>
        <ProfilePicker
          profiles={pickerProfiles}
          visualTheme={visualTheme}
          unreadByChild={unreadByChild}
          mustChangePin={mustChangePin}
          pinError={pinError}
          showParentPin={phase === 'parent'}
          onPickChild={enterChild}
          onPickParent={() => {
            preloadParentMode();
            setPinError(null);
            setPhase('parent');
            rememberSession('parent', null);
          }}
          onCancelParent={() => {
            setPinError(null);
            setPhase('picker');
            rememberSession('picker', null);
          }}
          onSubmitPin={(pin) => {
            void unlockParent(pin).then((result) => {
              if (!result.ok || !result.token) {
                setMustChangePin(Boolean(result.mustChangePin));
                setPinError(result.error ?? 'Incorrect Parent PIN');
                return;
              }
              setPinError(null);
              setParentToken(result.token);
            });
          }}
          onSubmitNewPin={(pin) => {
            void setFirstParentPin(pin).then((result) => {
              if (!result.ok || !result.token) {
                setPinError(result.error ?? 'Choose a different PIN');
                return;
              }
              setMustChangePin(false);
              setPinError(null);
              setParentToken(result.token);
            });
          }}
        />
        {bootSplashNode}
      </>
    );
  }

  const activeGameEntryUrl = (() => {
    const raw = activeGame ? resolveAppEntryUrl(activeGame) : null;
    if (!raw) return null;
    const params = new URLSearchParams();
    params.set('theme', ageTheme);
    if (activeChild?.id) params.set('profileId', activeChild.id);
    if (activeGameLaunchOpts.tier) params.set('tier', activeGameLaunchOpts.tier);
    if (activeGameLaunchOpts.slotId) params.set('slot', activeGameLaunchOpts.slotId);
    const join = raw.includes('?') ? '&' : '?';
    return `${raw}${join}${params.toString()}`;
  })();

  const remainingMin = screenTime?.remainingMinutes ?? 38;
  const battPct = deviceControls.batteryPercent ?? 100;
  const battCharging =
    deviceControls.acConnected ||
    deviceControls.batteryStatus === 'charging' ||
    deviceControls.batteryStatus === 'full';
  const battLow = deviceControls.batteryPresent && !battCharging && battPct <= 15;

  const visualBrightnessFilter =
    deviceControls.mode === 'linux'
      ? undefined
      : deviceControls.brightnessPercent < 99
        ? `brightness(${(0.55 + ((Math.max(15, deviceControls.brightnessPercent) - 15) / 85) * 0.45).toFixed(3)})`
        : undefined;

  // Age-tier safe desktop spawn corridor (clear of TODAY drawer, right desktop icons, and bottom Dock)
  const vpW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vpH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const safeLeftMin = todayCollapsed ? 16 : ageTheme === 'little' ? 296 : ageTheme === 'adventurers' ? 240 : 252;
  const safeRightGutter = ageTheme === 'little' ? 120 : 112;
  const safeAvailW = Math.max(360, vpW - safeLeftMin - safeRightGutter);
  const safeMenuH = ageTheme === 'little' ? 42 : ageTheme === 'adventurers' ? 34 : 36;
  const safeDockReserve = ageTheme === 'little' ? 98 : ageTheme === 'adventurers' ? 88 : 92;
  const safeAvailH = Math.max(260, vpH - safeMenuH - safeDockReserve - 14);
  const spawnCentered = (prefW: number, prefH: number, topOffset: number) => {
    const w = Math.min(prefW, safeAvailW);
    const h = Math.min(prefH, safeAvailH);
    const l = Math.max(safeLeftMin, safeLeftMin + Math.floor((safeAvailW - w) / 2));
    return { left: l, top: safeMenuH + topOffset, width: w, height: h };
  };
  const appsSpawn = spawnCentered(820, 610, 10);
  const gamesSpawn = spawnCentered(960, 650, 8);
  const grokbotSpawn = spawnCentered(680, 490, 20);
  const writerSpawn = {
    left: safeLeftMin,
    top: safeMenuH + 10,
    width: Math.min(ageTheme === 'little' && vpW <= 1366 ? 610 : 680, safeAvailW),
    height: Math.min(540, safeAvailH),
  };
  const slidesSpawn = spawnCentered(880, 610, 10);
  const educationCenterSafeLeft = Math.max(296, safeLeftMin);
  const educationCenterW = Math.min(960, Math.max(560, vpW - 312 - 16));
  const educationCenterSpawn = {
    left: Math.max(educationCenterSafeLeft, Math.min(312, vpW - educationCenterW - 16)),
    top: Math.max(54, safeMenuH + 14),
    width: educationCenterW,
    height: Math.min(660, safeAvailH),
  };
  const basePreviewSpawn = spawnCentered(960, 660, 8);
  const previewSpawn = openWindows.includes('education-center')
    ? {
        left: Math.max(
          safeLeftMin,
          Math.min(vpW - basePreviewSpawn.width - 16, educationCenterSpawn.left + 44)
        ),
        top: Math.max(
          safeMenuH + 8,
          Math.min(vpH - safeDockReserve - basePreviewSpawn.height - 6, educationCenterSpawn.top + 38)
        ),
        width: basePreviewSpawn.width,
        height: basePreviewSpawn.height,
      }
    : basePreviewSpawn;
  const finderW = Math.min(520, safeAvailW);
  const finderSpawn = {
    left: Math.max(safeLeftMin, vpW - safeRightGutter - finderW),
    top: safeMenuH + 10,
    width: finderW,
    height: Math.min(380, safeAvailH),
  };
  const mailW = Math.min(480, safeAvailW);
  const mailH = Math.min(370, safeAvailH);
  const mailSpawn = {
    left: Math.max(safeLeftMin, vpW - safeRightGutter - mailW),
    top: Math.min(safeMenuH + 220, Math.max(safeMenuH + 10, vpH - safeDockReserve - mailH - 8)),
    width: mailW,
    height: mailH,
  };
  const gameSpawn = spawnCentered(920, 650, 8);
  const storeSpawn = spawnCentered(860, 620, 12);
  const telemetrySpawn = spawnCentered(660, 560, 14);
  const personalizeSpawn = spawnCentered(600, 560, 28);

  // Curriculum window spawns: Ancient Chronicle (left) + ScrunchMap Radio Caller (right companion) overlap cleanly (Mock 24).
  const chronicleW = Math.min(820, Math.max(360, safeAvailW - (safeAvailW >= 1180 ? 420 : 0)));
  const scrunchW = Math.min(420, safeAvailW);
  const curriculumSpawns: Record<CurriculumWindowId, { left: number; top: number; width: number; height: number }> = {
    'phonogram-chunk-studio': spawnCentered(1000, 640, 8),
    'ancient-chronicle': {
      left: safeLeftMin,
      top: safeMenuH + 10,
      width: chronicleW,
      height: Math.min(600, safeAvailH),
    },
    'scrunchmap-caller': {
      left: Math.max(safeLeftMin, vpW - safeRightGutter - scrunchW),
      top: safeMenuH + 48,
      width: scrunchW,
      height: Math.min(470, safeAvailH),
    },
    'maker-quest-snap': spawnCentered(960, 640, 12),
  };

  const renderCurriculumWindow = (id: CurriculumWindowId) => {
    if (!openWindows.includes(id)) return null;
    const entry = CURRICULUM_WINDOWS[id];
    const CurriculumComponent = entry.Component;
    const spawn = curriculumSpawns[id];
    return (
      <MacWindow
        key={id}
        windowId={id}
        title={entry.title}
        focused={focusedWindow === id}
        minimized={minimizedWindows.includes(id)}
        zIndex={zIndexFor(id)}
        left={spawn.left}
        top={spawn.top}
        width={spawn.width}
        height={spawn.height}
        minWidth={id === 'scrunchmap-caller' ? 340 : 520}
        minHeight={id === 'scrunchmap-caller' ? 280 : 380}
        safeLeftMin={safeLeftMin}
        safeRightGutter={safeRightGutter}
        noPadding
        onFocus={() => focusWindow(id)}
        onClose={() => closeWindow(id)}
        onMinimize={() => minimizeWindow(id)}
        onSnapOrMaximize={handleWindowSnapOrMaximize}
        fullscreen={fullscreenWindow === id}
        onToggleFullscreen={(next) => toggleWindowFullscreen(id, next)}
        onPrint={() => void handleUnifiedPrint(id)}
      >
        <Suspense fallback={<WindowLazyFallback />}>
          <CurriculumComponent
            visualTheme={visualTheme}
            aiDisplayName={aiDisplayName}
            profileId={activeChild.id}
            enrollmentId={enrollmentForSlug(id)}
            mcpCommand={mcpCommands[id] ?? null}
            mcpLive={mcpLive}
            dictation={dictation}
            onDictationTranscript={deliverDictatedTranscript}
            onCoinsUpdated={handleCurriculumCoins}
            onCurriculumUpdated={handleCurriculumUpdated}
            onOpenApp={handleCurriculumOpenApp}
            onNotify={handleGrokbotNotify}
          />
        </Suspense>
      </MacWindow>
    );
  };

  return (
    <>
    <div
      ref={desktopRootRef}
      data-testid="xploreos-desktop-root"
      data-wallpaper={wallpaper}
      onPointerDown={handleDesktopPointerDown}
      onPointerMove={handleDesktopPointerMove}
      onPointerUp={handleDesktopPointerUp}
      onContextMenu={handleDesktopContextMenu}
      style={{
        width: '100vw',
        height: '100vh',
        position: 'relative',
        overflow: 'clip',
        filter: visualBrightnessFilter,
        transition: 'filter 140ms ease',
      }}
    >
      {/* Desktop Rubber-Band Marquee Box */}
      {desktopMarquee && (desktopMarquee.w > 5 || desktopMarquee.h > 5) && (
        <div
          className="xploreos-marquee"
          style={{
            left: desktopMarquee.x,
            top: desktopMarquee.y,
            width: desktopMarquee.w,
            height: desktopMarquee.h,
          }}
        />
      )}

      {/* Clean SpaceX/xAI Top Menu Bar (Mock 14) */}
      <header className="xploreos-menubar kid-chrome" onClick={(e) => e.stopPropagation()}>
        {/* XploreOS System Menu */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            data-testid="golden-star-menu-btn"
            className={`xploreos-menu-item brand ${showSystemMenu ? 'open' : ''}`}
            aria-label="XploreOS Menu"
            aria-expanded={showSystemMenu}
            onClick={() => {
              uiSfx.clickThunk();
              setShowControlCenter(false);
              setShowFileMenu(false);
              setActivePreviewMenu(null);
              setActiveEducationMenu(null);
              setShowSystemMenu((s) => !s);
            }}
          >
            <XploreLogo variant="mark" size={20} alt="" />
            <span>XploreOS</span>
          </button>

          {showSystemMenu && (
            <div
              data-testid="golden-star-dropdown"
              className="xploreos-context-menu xploreos-save-sheet"
              style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 244 }}
            >
              <button
                type="button"
                data-testid="menu-about-telemetry"
                className="xploreos-context-item"
                onMouseEnter={preloadTelemetry}
                onFocus={preloadTelemetry}
                onClick={() => {
                  setShowSystemMenu(false);
                  openOrFocus('telemetry');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <XploreLogo variant="mark" size={14} alt="" /> About XploreOS · Telemetry
                </span>
              </button>
              <button
                type="button"
                data-testid="menu-personalize"
                className="xploreos-context-item"
                onMouseEnter={preloadPersonalize}
                onFocus={preloadPersonalize}
                onClick={() => {
                  setShowSystemMenu(false);
                  openOrFocus('personalize');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Palette size={14} color="var(--xplore-semantic-warn)" /> Personalize...
                </span>
              </button>
              <div className="xploreos-context-divider" />
              <button
                type="button"
                data-testid="star-menu-wifi-setup"
                className="xploreos-context-item"
                onMouseEnter={preloadControlCenter}
                onFocus={preloadControlCenter}
                onClick={() => {
                  setShowSystemMenu(false);
                  openControlCenter('wifi');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Wifi size={14} /> Wi-Fi Setup
                </span>
              </button>
              <button
                type="button"
                className="xploreos-context-item"
                onClick={() => {
                  setShowSystemMenu(false);
                  setSleepCurtain(true);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Moon size={14} /> Sleep
                </span>
              </button>
              <div className="xploreos-context-divider" />
              <button
                type="button"
                data-testid="star-menu-switch-profile"
                className="xploreos-context-item"
                onClick={() => {
                  setShowSystemMenu(false);
                  setPhase('picker');
                  rememberSession('picker', null);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <GuideSpriteAvatar
                    avatarUrl={activeChild.avatarUrl}
                    guideId={guideOverride}
                    size={18}
                    radius="50%"
                    animation="idle"
                    waveOnHover
                  />
                  Switch Explorer ({activeChild.displayName})
                </span>
              </button>
              <button
                type="button"
                data-testid="star-menu-parent-lock"
                className="xploreos-context-item"
                onMouseEnter={preloadParentMode}
                onFocus={preloadParentMode}
                onClick={() => {
                  setShowSystemMenu(false);
                  setPinError(null);
                  setParentToken(null);
                  setPhase('parent');
                  rememberSession('parent', null);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Lock size={14} /> Parent Mode
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Context-Aware Active App Menus */}
        <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--xplore-chrome-text)', padding: '0 8px' }}>
          {activeMenuTitle}
        </span>

        {/* Top OS File Dropdown Menu (New Document / New Presentation / Open / Save / Save As) */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            data-testid="menubar-file-btn"
            aria-haspopup="menu"
            aria-expanded={showFileMenu}
            className={`xploreos-menu-item ${showFileMenu ? 'open' : ''}`}
            onMouseEnter={() => {
              preloadFinder();
              preloadWriter();
              preloadSlideStudio();
            }}
            onClick={() => {
              uiSfx.clickThunk();
              setShowSystemMenu(false);
              setShowControlCenter(false);
              setActivePreviewMenu(null);
              setActiveEducationMenu(null);
              setShowFileMenu((s) => !s);
            }}
          >
            File
          </button>

          {showFileMenu && (
            <div
              role="menu"
              data-testid="menubar-file-dropdown"
              className="xploreos-context-menu xploreos-save-sheet"
              style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 236 }}
            >
              <button
                type="button"
                role="menuitem"
                data-testid="menubar-file-new-doc"
                className="xploreos-context-item"
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  preloadWriter();
                  openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
                  setWriterFileAction({ action: 'new', nonce: Date.now() });
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <FilePlus2 size={14} /> New Document
                </span>
                {focusedWindow === 'writer' && (
                  <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘N</span>
                )}
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="menubar-file-new-slides"
                className="xploreos-context-item"
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  preloadSlideStudio();
                  openOrFocus('slides');
                  setSlidesFileAction({ action: 'new', nonce: Date.now() });
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Presentation size={14} /> New Presentation
                </span>
                {focusedWindow === 'slides' && (
                  <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘N</span>
                )}
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="menubar-file-open"
                className="xploreos-context-item"
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  openFinderAt(focusedWindow === 'slides' ? 'School' : 'My Stories');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <FolderOpen size={14} /> Open from Finder…
                </span>
                <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘O</span>
              </button>
              <div className="xploreos-context-divider" />
              <button
                type="button"
                role="menuitem"
                data-testid="menubar-file-print"
                className="xploreos-context-item"
                onClick={() => {
                  void handleUnifiedPrint();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Printer size={14} /> Print…
                </span>
                <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘P</span>
              </button>

              {(focusedWindow === 'writer' || focusedWindow === 'slides') && (
                <>
                  <div className="xploreos-context-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-file-save"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      if (focusedWindow === 'writer') {
                        setWriterFileAction({ action: 'save', nonce: Date.now() });
                      } else {
                        setSlidesFileAction({ action: 'save', nonce: Date.now() });
                      }
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Save size={14} /> Save
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘S</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-file-save-as"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      if (focusedWindow === 'writer') {
                        setWriterFileAction({ action: 'save-as', nonce: Date.now() });
                      } else {
                        setSlidesFileAction({ action: 'save-as', nonce: Date.now() });
                      }
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Save size={14} /> Save As…
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⇧⌘S</span>
                  </button>
                </>
              )}

              {focusedWindow === 'education-center' && (
                <>
                  <div className="xploreos-context-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-edu-refresh"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      setEducationCenterMenuCommand({ action: 'refresh', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <RefreshCw size={14} /> Refresh Schoolwork
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-edu-close"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      closeWindow('education-center');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <X size={14} /> Close Window
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘W</span>
                  </button>
                </>
              )}

              {focusedWindow === 'xplore-preview' && (
                <>
                  <div className="xploreos-context-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-preview-save"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      setPreviewMenuCommand({ action: 'save', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Save size={14} /> Save Worksheet
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘S</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-preview-turn-in"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      setPreviewMenuCommand({ action: 'turn-in', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <CheckCircle2 size={14} color="var(--xplore-semantic-ok)" /> Turn In Worksheet
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-preview-close"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      closeWindow('xplore-preview');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <X size={14} /> Close Window
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘W</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {focusedWindow === 'education-center' ? (
          <>
            {/* Grade Dropdown (ONLY Parent-Enabled Grades) */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-edu-grade-btn"
                className={`xploreos-menu-item ${activeEducationMenu === 'grade' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActiveEducationMenu((m) => (m === 'grade' ? null : 'grade'));
                }}
              >
                Grade
              </button>
              {activeEducationMenu === 'grade' && (
                <div
                  role="menu"
                  data-testid="menubar-edu-grade-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 214 }}
                >
                  {educationCenterNavState.activeGrades.length === 0 ? (
                    <div className="xploreos-context-item" style={{ opacity: 0.65, cursor: 'default' }}>
                      Loading grades…
                    </div>
                  ) : (
                    educationCenterNavState.activeGrades.map((grade, idx) => {
                      const active = educationCenterNavState.selectedGrade === grade.gradeBand;
                      const label = EDUCATION_GRADE_LABELS[grade.gradeBand] ?? `Grade ${grade.gradeBand}`;
                      return (
                        <button
                          key={grade.gradeBand}
                          type="button"
                          role="menuitem"
                          data-testid={`menubar-edu-grade-${grade.gradeBand}`}
                          className="xploreos-context-item"
                          onClick={() => {
                            uiSfx.clickThunk();
                            setActiveEducationMenu(null);
                            setEducationCenterMenuCommand({
                              action: 'select-grade',
                              gradeBand: grade.gradeBand,
                              nonce: Date.now(),
                            });
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 14, display: 'inline-grid', placeItems: 'center' }}>
                              {active ? <Check size={13} color="var(--xplore-semantic-ok)" /> : null}
                            </span>
                            <span>
                              {label}
                              {grade.labelTag && grade.labelTag !== 'Core' ? ` · ${grade.labelTag}` : ''}
                            </span>
                          </span>
                          <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>
                            ⌘{idx + 1}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Subject Dropdown (Enabled Subjects in Selected Grade) */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-edu-subject-btn"
                className={`xploreos-menu-item ${activeEducationMenu === 'subject' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActiveEducationMenu((m) => (m === 'subject' ? null : 'subject'));
                }}
              >
                Subject
              </button>
              {activeEducationMenu === 'subject' && (
                <div
                  role="menu"
                  data-testid="menubar-edu-subject-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 224 }}
                >
                  {educationCenterNavState.enabledSubjects.map((slug) => {
                    const active = educationCenterNavState.selectedSubject === slug;
                    return (
                      <button
                        key={slug}
                        type="button"
                        role="menuitem"
                        data-testid={`menubar-edu-subject-${slug}`}
                        className="xploreos-context-item"
                        onClick={() => {
                          uiSfx.clickThunk();
                          setActiveEducationMenu(null);
                          setEducationCenterMenuCommand({
                            action: 'select-subject',
                            subject: slug,
                            nonce: Date.now(),
                          });
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 14, display: 'inline-grid', placeItems: 'center' }}>
                            {active ? <Check size={13} color="var(--xplore-semantic-ok)" /> : null}
                          </span>
                          <span>{EDUCATION_SUBJECT_META[slug].kidLabel}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Practice Dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-edu-practice-btn"
                className={`xploreos-menu-item ${activeEducationMenu === 'practice' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActiveEducationMenu((m) => (m === 'practice' ? null : 'practice'));
                }}
              >
                Practice
              </button>
              {activeEducationMenu === 'practice' && (
                <div
                  role="menu"
                  data-testid="menubar-edu-practice-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 244 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActiveEducationMenu(null);
                      setEducationCenterMenuCommand({ action: 'focus-practice', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Compass size={14} color="var(--xplore-accent-cyan)" /> Build Practice with {aiDisplayName}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActiveEducationMenu(null);
                      setEducationCenterMenuCommand({ action: 'refresh', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <RefreshCw size={14} /> Refresh Schoolwork
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Read Aloud */}
            <button
              type="button"
              data-testid="menubar-edu-read-aloud"
              className="xploreos-menu-item"
              onClick={() => {
                uiSfx.clickThunk();
                setShowFileMenu(false);
                setActiveEducationMenu(null);
                setEducationCenterMenuCommand({ action: 'read-aloud', nonce: Date.now() });
              }}
            >
              Read Aloud
            </button>

            {/* Help Dropdown */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-edu-help-btn"
                className={`xploreos-menu-item ${activeEducationMenu === 'help' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActiveEducationMenu((m) => (m === 'help' ? null : 'help'));
                }}
              >
                Help
              </button>
              {activeEducationMenu === 'help' && (
                <div
                  role="menu"
                  data-testid="menubar-edu-help-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 252 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActiveEducationMenu(null);
                      const msg =
                        'Tip: Pick a skill, hold Right Command to speak a fun twist, and click Make My Practice!';
                      showToast(msg, 4000);
                      void speakText(msg);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Mic size={14} color="var(--xplore-accent-cyan)" /> Voice Twist Guide (Right ⌘)
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActiveEducationMenu(null);
                      openOrFocus('grokbot');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Sparkles size={14} color="var(--xplore-semantic-warn)" /> Open Ask {aiDisplayName}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </>
        ) : focusedWindow === 'xplore-preview' ? (
          <>
            <button
              type="button"
              className="xploreos-menu-item"
              onClick={() => {
                uiSfx.clickThunk();
                setShowFileMenu(false);
                setActivePreviewMenu(null);
                setPreviewMenuCommand({ action: 'undo', nonce: Date.now() });
              }}
            >
              Edit
            </button>

            {/* View Menu */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-preview-view-btn"
                className={`xploreos-menu-item ${activePreviewMenu === 'view' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActivePreviewMenu((m) => (m === 'view' ? null : 'view'));
                }}
              >
                View
              </button>
              {activePreviewMenu === 'view' && (
                <div
                  role="menu"
                  data-testid="menubar-preview-view-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 224 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'zoom-in', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <ZoomIn size={14} /> Zoom In
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘+</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'zoom-out', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <ZoomOut size={14} /> Zoom Out
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘-</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'zoom-100', nonce: Date.now() });
                    }}
                  >
                    Actual Size (100%)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'zoom-fit', nonce: Date.now() });
                    }}
                  >
                    Fit to Window
                  </button>
                  <div className="xploreos-context-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'toggle-thumbnails', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <PanelLeft size={14} /> Toggle Thumbnails
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Markup Menu */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-preview-markup-btn"
                className={`xploreos-menu-item ${activePreviewMenu === 'markup' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActivePreviewMenu((m) => (m === 'markup' ? null : 'markup'));
                }}
              >
                Markup
              </button>
              {activePreviewMenu === 'markup' && (
                <div
                  role="menu"
                  data-testid="menubar-preview-markup-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 214 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'mode-fill', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <PenLine size={14} /> Tab Fill Mode
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'mode-pencil', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Pencil size={14} /> Scratch Pencil
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'mode-hand', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Hand size={14} /> Hand / Pan
                    </span>
                  </button>
                  <div className="xploreos-context-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'clear-scratch', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Trash2 size={14} /> Clear Scratchwork
                    </span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="menubar-preview-read-aloud"
              className="xploreos-menu-item"
              onClick={() => {
                uiSfx.clickThunk();
                setShowFileMenu(false);
                setActivePreviewMenu(null);
                setPreviewMenuCommand({ action: 'read-aloud', nonce: Date.now() });
              }}
            >
              Read Aloud
            </button>

            {/* Help Menu */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-preview-help-btn"
                className={`xploreos-menu-item ${activePreviewMenu === 'help' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActivePreviewMenu((m) => (m === 'help' ? null : 'help'));
                }}
              >
                Help
              </button>
              {activePreviewMenu === 'help' && (
                <div
                  role="menu"
                  data-testid="menubar-preview-help-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 244 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'nudge', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Sparkles size={14} color="var(--xplore-semantic-warn)" /> Ask {aiDisplayName} for a Nudge
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      const msg = 'Tip: Click any answer box and hold Right Command to speak your answer aloud!';
                      showToast(msg, 3800);
                      void speakText(msg);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Mic size={14} color="var(--xplore-accent-cyan)" /> Voice Input Guide (Right ⌘)
                    </span>
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          (['Edit', 'Read Aloud'] as const).map((menuLabel) => {
            const preloadMenu = menuLabel === 'Edit' ? preloadWriter : undefined;
            return (
              <button
                key={menuLabel}
                type="button"
                className="xploreos-menu-item"
                onMouseEnter={preloadMenu}
                onFocus={preloadMenu}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  if (menuLabel === 'Edit') {
                    if (focusedWindow === 'writer') showToast('Use ⌘Z to undo or ⌘S to save your document.');
                    else if (focusedWindow === 'slides') showToast('Use ⌘N for a new deck or ⌘S to save your presentation.');
                    else openOrFocus('writer');
                  } else if (menuLabel === 'Read Aloud') {
                    const msg = `Tip: Click Read Aloud in Xplore Docs, Slide Studio, XplorePreview, Ask ${aiDisplayName}, or press Space in Finder.`;
                    showToast(msg, 3600);
                    void speakText(msg);
                  }
                }}
              >
                {menuLabel}
              </button>
            );
          })
        )}

        {/* Always-accessible 1-click Print & Full Screen buttons in Top Menu Bar */}
        <button
          type="button"
          data-testid="menubar-print-btn"
          className="xploreos-menu-item"
          title="Print current window (⌘P)"
          onClick={() => {
            void handleUnifiedPrint();
          }}
        >
          <Printer size={14} />
          <span>Print</span>
        </button>

        {focusedWindow && (
          <button
            type="button"
            data-testid="menubar-fullscreen-btn"
            className="xploreos-menu-item"
            title={
              fullscreenWindow === focusedWindow
                ? 'Exit Full Screen (⌃⌘F or F11)'
                : 'Enter Full Screen (⌃⌘F or F11)'
            }
            onClick={() => {
              uiSfx.windowSnap();
              toggleWindowFullscreen(focusedWindow);
            }}
          >
            {fullscreenWindow === focusedWindow ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{fullscreenWindow === focusedWindow ? 'Exit Full Screen' : 'Full Screen'}</span>
          </button>
        )}

        {/* Right Telemetry Cluster (Mock 14) */}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          {frozenSession && frozenOverlayMinimized && (
            <button
              type="button"
              className="xploreos-telemetry-pill warn"
              onClick={() => setFrozenOverlayMinimized(false)}
            >
              Paused · {frozenSession.appTitle}
            </button>
          )}

          {/* Today X/Y Progress Ring Pill (Toggles Collapsible Left Drawer) */}
          <button
            type="button"
            data-testid="topbar-today-pill"
            className="xploreos-telemetry-pill"
            onClick={() => {
              uiSfx.clickThunk();
              setTodayCollapsed((c) => !c);
            }}
            title={todayCollapsed ? 'Show Today drawer' : 'Hide Today drawer'}
          >
            <ProgressRingSvg done={todaySummary.done} total={todaySummary.total} />
            <span>
              Today {todaySummary.done}/{todaySummary.total}
            </span>
          </button>

          {/* Compass MCP live / Offline Tutor pill (Mock 22) */}
          <span
            data-testid="topbar-compass-mcp-pill"
            data-mcp-live={mcpLive ? 'true' : 'false'}
            className="xploreos-telemetry-pill"
            role="status"
            title={
              mcpLive
                ? `${aiDisplayName} Co-Pilot is live and helping inside your school apps`
                : `${aiDisplayName} is using offline hints right now`
            }
            style={
              mcpLive
                ? {
                    color: visualTheme === 'toybox' ? '#14532D' : visualTheme === 'obsidian' ? '#34D399' : '#047857',
                    background: visualTheme === 'toybox' ? '#BBF7D0' : 'rgba(16, 185, 129, 0.14)',
                    borderColor: visualTheme === 'toybox' ? '#1F2937' : 'rgba(16, 185, 129, 0.45)',
                  }
                : {
                    color: 'var(--xplore-chrome-muted, var(--xplore-text-muted))',
                    background: visualTheme === 'toybox' ? '#E2E8F0' : 'rgba(100, 116, 139, 0.14)',
                    borderColor: visualTheme === 'toybox' ? '#1F2937' : 'rgba(100, 116, 139, 0.35)',
                  }
            }
          >
            <XploreLogo variant="compass" size={14} alt="" />
            <span>{mcpLive ? `${aiDisplayName} · Ready` : `${aiDisplayName} · Offline`}</span>
          </span>

          {/* Coins Telemetry Pill */}
          <button
            type="button"
            data-testid="piggy-bank-pill"
            className="xploreos-telemetry-pill"
            title="Open Reward Store"
            onMouseEnter={preloadStore}
            onFocus={preloadStore}
            onClick={() => {
              uiSfx.clickThunk();
              openOrFocus('store');
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: 'radial-gradient(circle at 35% 30%, #FDE68A, #D97706)',
                border: '1px solid #F59E0B',
              }}
            />
            <span data-testid="piggy-bank-balance">{coins} Coins</span>
          </button>

          {/* Timer / Free Explore Pill */}
          <ScreenTimePill
            freeExploreMode={freeExploreMode}
            remainingMinutes={remainingMin}
            onPreload={preloadTelemetry}
            onClick={handleOpenTelemetry}
          />

          {/* Subtle Quick Find Trigger */}
          <button
            type="button"
            data-testid="spotlight-trigger-btn"
            className="xploreos-qs-btn"
            aria-label="Quick Find (Cmd+Space)"
            title="Quick Find (⌘Space)"
            onClick={() => {
              uiSfx.clickThunk();
              setShowControlCenter(false);
              setShowSpotlight((s) => !s);
            }}
          >
            <Search size={14} color="var(--xplore-chrome-text)" />
          </button>

          {/* Control Center / Wi-Fi / Battery Cluster */}
          <div
            ref={quickSettingsTriggerRef}
            data-testid="menubar-quick-settings"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
          >
            <button
              type="button"
              data-testid="menubar-wifi-btn"
              className={`xploreos-qs-btn ${showControlCenter ? 'open' : ''}`}
              aria-label="Control Center"
              aria-expanded={showControlCenter}
              onMouseEnter={preloadControlCenter}
              onFocus={preloadControlCenter}
              onClick={() => {
                uiSfx.clickThunk();
                toggleControlCenter();
              }}
            >
              {deviceControls.wifiEnabled ? (
                <Wifi
                  size={15}
                  color={deviceControls.wifiConnected ? 'var(--xplore-chrome-text)' : 'var(--xplore-semantic-warn)'}
                />
              ) : (
                <WifiOff size={15} color="var(--xplore-chrome-muted)" />
              )}
            </button>

            {(deviceControls.batteryPresent || deviceControls.acConnected) && (
              <button
                type="button"
                data-testid="menubar-battery-btn"
                className={`xploreos-qs-btn ${battLow ? 'battery-low' : battCharging ? 'battery-charging' : ''}`}
                aria-label="Battery"
                onMouseEnter={preloadControlCenter}
                onFocus={preloadControlCenter}
                onClick={() => {
                  uiSfx.clickThunk();
                  toggleControlCenter();
                }}
              >
                <span style={{ fontSize: 12 }}>{battPct}%</span>
                <BatteryCapsuleSvg percent={battPct} charging={battCharging} low={battLow} />
              </button>
            )}
          </div>

          <TopBarClock />
        </div>
      </header>

      {/* Avionics Control Center Popover (Mock 15) */}
      {controlCenterMounted && (
        <Suspense fallback={null}>
          <ControlCenter
            open={showControlCenter}
            controls={deviceControls}
            warmLightEnabled={nightWarmth}
            macKeyboardMode={macKeyboardMode}
            readAloudEnabled={readAloudEnabled}
            gamepads={gamepadsState}
            browserGamepadNames={browserGamepadNames}
            initialSection={controlCenterSection}
            openNonce={controlCenterNonce}
            triggerContainerRef={quickSettingsTriggerRef}
            onControlsChange={setDeviceControls}
            onGamepadsChange={setGamepadsState}
            onToggleWarmLight={handleToggleNightWarmth}
            onToggleMacKeyboardMode={handleToggleMacKeyboardMode}
            onToggleReadAloud={handleToggleReadAloud}
            onClose={handleCloseControlCenter}
            onNotify={handleControlCenterNotify}
          />
        </Suspense>
      )}

      {/* Hardware Hotkey OSD */}
      {hardwareOsd && (() => {
        const c = hardwareOsd.controls;
        let label = 'Sound';
        let valuePct = c.muted ? 0 : Math.min(c.volumePercent, c.maxVolumePercent);
        let fillColor = c.muted ? 'var(--xplore-semantic-stop)' : 'var(--xplore-semantic-warn)';
        if (hardwareOsd.kind === 'brightness') {
          label = 'Display';
          valuePct = c.brightnessPercent;
        } else if (hardwareOsd.kind === 'keyboard') {
          label = 'Keyboard';
          valuePct = c.keyboardBacklightPercent;
          fillColor = 'var(--xplore-accent-cyan)';
        } else if (hardwareOsd.kind === 'power') {
          label = c.acConnected ? 'MagSafe Connected' : 'On Battery';
          valuePct = c.batteryPercent ?? 100;
          fillColor = c.acConnected ? 'var(--xplore-semantic-ok)' : 'var(--xplore-semantic-warn)';
        }
        const totalPips = 16;
        const litPips = Math.round((Math.max(0, Math.min(100, valuePct)) / 100) * totalPips);
        return (
          <div
            data-testid="hardware-hotkey-osd"
            className="xploreos-hw-osd"
            role="status"
            aria-live="polite"
            style={{ color: 'var(--xplore-text-primary)' }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {hardwareOsd.kind === 'power' && <Zap size={14} color={fillColor} />}
              {label} · {valuePct}%
            </div>
            <div className="xploreos-hw-osd-pips" aria-hidden="true">
              {Array.from({ length: totalPips }, (_, i) => (
                <span
                  key={i}
                  className="xploreos-hw-osd-pip"
                  style={{ background: i < litPips ? fillColor : 'rgba(148, 163, 184, 0.28)' }}
                />
              ))}
            </div>
          </div>
        );
      })()}

      {/* Dictation Waveform HUD (Non-Focus-Stealing) */}
      <DictationHud
        dictation={dictation}
        aiDisplayName={aiDisplayName}
        uninsertedTranscript={uninsertedTranscript}
        onInsertUninsertedToCompass={handleInsertUninsertedToCompass}
        onDismissUninserted={dismissUninsertedTranscript}
      />

      {/* Theme-Aware Toast Banner */}
      {toastBanner && (
        <div
          data-testid="screen-toast-banner"
          className="xploreos-save-sheet"
          style={{
            position: 'absolute',
            top: 48,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--xplore-surface-elevated)',
            border: '1px solid var(--xplore-border-strong)',
            borderRadius: 999,
            padding: '7px 18px',
            fontWeight: 600,
            fontSize: 13,
            color: 'var(--xplore-text-primary)',
            boxShadow: visualTheme === 'toybox' ? '3px 3px 0 #1E293B' : '0 14px 32px rgba(0, 0, 0, 0.28)',
            zIndex: 95,
            maxWidth: '82vw',
            textAlign: 'center',
          }}
        >
          {toastBanner}
        </div>
      )}

      {/* Collapsible Left TODAY Drawer (Mock 14) */}
      <DailyChecklist
        theme={ageTheme}
        childName={activeChild.displayName}
        guideOverride={guideOverride}
        collapsed={todayCollapsed}
        refreshNonce={checklistRefreshNonce}
        curriculumRefreshNonce={curriculumRefreshNonce}
        onToggleCollapse={handleToggleTodayCollapse}
        onSummaryChange={handleTodaySummaryChange}
        onLaunchAssignment={handleLaunchAssignment}
        onLaunchItem={handleLaunchChecklistItem}
        onCurriculumChange={handleCurriculumChange}
        onOpenEducationCenter={() => handleOpenEducationCenter({ refresh: true })}
      />

      {/* Right-Aligned 4 Spatial Desktop Icons (Mock 14) */}
      <aside
        onClick={(e) => e.stopPropagation()}
        onMouseOver={(e) => {
          const icon = (e.target as HTMLElement).closest<HTMLElement>('[data-desktop-icon]')?.dataset.desktopIcon;
          if (icon === 'Games') preloadGames();
          else if (icon) preloadFinder();
        }}
        onFocus={(e) => {
          const icon = (e.target as HTMLElement).dataset.desktopIcon;
          if (icon === 'Games') preloadGames();
          else if (icon) preloadFinder();
        }}
        style={{
          position: 'absolute',
          right: 16,
          top: 56,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          alignItems: 'center',
          zIndex: 10,
        }}
      >
        {desktopIcons.map((item) => (
          <TactileDesktopIcon
            key={item.label}
            label={item.label}
            kind={item.kind}
            selected={selectedDesktopIcons.includes(item.label)}
            iconRef={(el) => {
              if (el) desktopIconRefs.current.set(item.label, el);
              else desktopIconRefs.current.delete(item.label);
            }}
            onSelect={(e) => {
              if (e.metaKey || e.ctrlKey) {
                setSelectedDesktopIcons((prev) =>
                  prev.includes(item.label) ? prev.filter((x) => x !== item.label) : [...prev, item.label]
                );
              } else {
                setSelectedDesktopIcons([item.label]);
              }
            }}
            onOpen={item.action}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setSelectedDesktopIcons([item.label]);
              setDesktopContextMenu({
                x: e.clientX,
                y: e.clientY,
                items: [
                  { id: 'open', label: `Open ${item.label}`, icon: <Folder size={14} />, onSelect: item.action },
                  { id: 'personalize', label: 'Personalize...', icon: <Palette size={14} />, dividerBefore: true, onSelect: () => openOrFocus('personalize') },
                  { id: 'telemetry', label: 'About XploreOS', icon: <Monitor size={14} />, onSelect: () => openOrFocus('telemetry') },
                ],
              });
            }}
          />
        ))}
      </aside>

      {/* ============================================================
          Real Draggable / 8-Edge Resizable / Snappable Windows
         ============================================================ */}

      {/* Unified Apps Window (Mock 15) */}
      {openWindows.includes('apps') && (
        <MacWindow
          windowId="apps"
          title="Apps"
          focused={focusedWindow === 'apps'}
          minimized={minimizedWindows.includes('apps')}
          zIndex={zIndexFor('apps')}
          left={appsSpawn.left}
          top={appsSpawn.top}
          width={appsSpawn.width}
          height={appsSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('apps')}
          onClose={() => closeWindow('apps')}
          onMinimize={() => minimizeWindow('apps')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'apps'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('apps', next)}
          onPrint={() => void handleUnifiedPrint('apps')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <AppsLauncher
              apps={visibleCatalogApps}
              filter={appsFilter}
              unlockedSlugs={unlockedSlugs}
              freeExploreMode={freeExploreMode}
              rattlingSlug={rattlingSlug}
              onFilterChange={setAppsFilter}
              onLaunch={launchApp}
              onOpenOfficeApp={handleOpenOfficeApp}
              onOpenGamesLibrary={handleOpenGamesLibrary}
              onOpenEducationCenter={() => handleOpenEducationCenter({ refresh: true })}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Unified Plex-Style Games Library & 3D Open Box Inspector */}
      {openWindows.includes('games') && (
        <MacWindow
          windowId="games"
          title={gamesWindowTitle}
          focused={focusedWindow === 'games'}
          minimized={minimizedWindows.includes('games')}
          zIndex={zIndexFor('games')}
          left={gamesSpawn.left}
          top={gamesSpawn.top}
          width={gamesSpawn.width}
          height={gamesSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('games')}
          onClose={() => closeWindow('games')}
          onMinimize={() => minimizeWindow('games')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'games'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('games', next)}
          onPrint={() => void handleUnifiedPrint('games')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <GamesLibrary
              apps={visibleCatalogApps}
              visualTheme={visualTheme}
              gameProgress={gameProgress}
              unlockedSlugs={unlockedSlugs}
              freeExploreMode={freeExploreMode}
              coins={coins}
              rattlingSlug={rattlingSlug}
              dictation={dictation}
              gamepads={gamepadsState}
              browserGamepadNames={browserGamepadNames}
              focused={focusedWindow === 'games' && !showSpotlight}
              onOpenControllers={handleOpenControllers}
              onDictationTranscript={deliverDictatedTranscript}
              onLaunch={launchApp}
              onViewChange={handleGamesViewChange}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Kid Reward Store Window */}
      {openWindows.includes('store') && (
        <MacWindow
          windowId="store"
          title="Reward Store"
          focused={focusedWindow === 'store'}
          minimized={minimizedWindows.includes('store')}
          zIndex={zIndexFor('store')}
          left={storeSpawn.left}
          top={storeSpawn.top}
          width={storeSpawn.width}
          height={storeSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('store')}
          onClose={() => closeWindow('store')}
          onMinimize={() => minimizeWindow('store')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'store'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('store', next)}
          onPrint={() => void handleUnifiedPrint('store')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <RewardStore
              coins={coins}
              childName={activeChild.displayName}
              visualTheme={visualTheme}
              playApps={visibleCatalogApps.filter((a) => a.economyTier === 'play')}
              unlockedSlugs={unlockedSlugs}
              freeExploreMode={freeExploreMode}
              refreshNonce={storeRefreshNonce}
              onCoinsUpdated={handleCoinsSynced}
              onLaunchGame={(app) => void launchApp(app)}
              onOpenGamesLibrary={handleOpenGamesLibrary}
              onNotify={(msg) => showToast(msg)}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Ask Compass Window (Mock 14) */}
      {openWindows.includes('grokbot') && (
        <MacWindow
          windowId="grokbot"
          title={`Ask ${aiDisplayName}`}
          focused={focusedWindow === 'grokbot'}
          minimized={minimizedWindows.includes('grokbot')}
          zIndex={zIndexFor('grokbot')}
          left={grokbotSpawn.left}
          top={grokbotSpawn.top}
          width={grokbotSpawn.width}
          height={grokbotSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('grokbot')}
          onClose={() => closeWindow('grokbot')}
          onMinimize={() => minimizeWindow('grokbot')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'grokbot'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('grokbot', next)}
          onPrint={() => void handleUnifiedPrint('grokbot')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <GrokbotPal
              visualTheme={visualTheme}
              displayNameOverride={aiDisplayName}
              refreshNonce={grokbotRefreshNonce}
              focused={focusedWindow === 'grokbot' && !showSpotlight}
              artRefreshNonce={filesRefreshNonce}
              streamUpdate={grokbotStreamUpdate}
              dictation={dictation}
              onDictationTranscript={deliverDictatedTranscript}
              onBuddyInfoChange={handleBuddyInfoChange}
              onCoinsUpdated={handleCoinsSynced}
              onSendToStoryWriter={handleSendToStoryWriter}
              onNotify={handleGrokbotNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Xplore Docs Window (Upgraded Word-Style Story Writer) */}
      {openWindows.includes('writer') && (
        <MacWindow
          windowId="writer"
          title={`Xplore Docs — ${writerWindowTitle}`}
          focused={focusedWindow === 'writer'}
          minimized={minimizedWindows.includes('writer')}
          zIndex={zIndexFor('writer')}
          left={writerSpawn.left}
          top={writerSpawn.top}
          width={writerSpawn.width}
          height={writerSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('writer')}
          onClose={() => closeWindow('writer')}
          onMinimize={() => minimizeWindow('writer')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'writer'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('writer', next)}
          onPrint={() => void handleUnifiedPrint('writer')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <StoryWriter
              theme={ageTheme}
              visualTheme={visualTheme}
              aiDisplayName={aiDisplayName}
              mcpCommand={mcpCommands[SHELL_APP_SLUGS.storyWriter] ?? null}
              mcpLive={mcpLive}
              focused={focusedWindow === 'writer' && !showSpotlight}
              externalDocument={externalStoryDoc}
              fileActionCommand={writerFileAction}
              activePrompt={activeWritingPrompt}
              artRefreshNonce={filesRefreshNonce}
              dictation={dictation}
              onDictationTranscript={deliverDictatedTranscript}
              onTitleChange={setWriterWindowTitle}
              onOpenFinder={openFinderAt}
              onSave={handleStorySave}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Slide Studio Window (Kid-First PowerPoint-Style Presentations) */}
      {openWindows.includes('slides') && (
        <MacWindow
          windowId="slides"
          title={`Slide Studio — ${slidesWindowTitle}`}
          focused={focusedWindow === 'slides'}
          minimized={minimizedWindows.includes('slides')}
          zIndex={zIndexFor('slides')}
          left={slidesSpawn.left}
          top={slidesSpawn.top}
          width={slidesSpawn.width}
          height={slidesSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('slides')}
          onClose={() => closeWindow('slides')}
          onMinimize={() => minimizeWindow('slides')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'slides'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('slides', next)}
          onPrint={() => void handleUnifiedPrint('slides')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <SlideStudio
              visualTheme={visualTheme}
              focused={focusedWindow === 'slides' && !showSpotlight}
              externalDeck={externalSlideDeck}
              fileActionCommand={slidesFileAction}
              artRefreshNonce={filesRefreshNonce}
              dictation={dictation}
              onDictationTranscript={deliverDictatedTranscript}
              onTitleChange={setSlidesWindowTitle}
              onOpenFinder={openFinderAt}
              onSave={handleSlideDeckSave}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Kid Desktop Education Center Window (Mocks 37 & 38) */}
      {openWindows.includes('education-center') && (
        <MacWindow
          windowId="education-center"
          title={educationCenterWindowTitle}
          focused={focusedWindow === 'education-center'}
          minimized={minimizedWindows.includes('education-center')}
          zIndex={zIndexFor('education-center')}
          left={educationCenterSpawn.left}
          top={educationCenterSpawn.top}
          width={educationCenterSpawn.width}
          height={educationCenterSpawn.height}
          minWidth={620}
          minHeight={460}
          safeLeftMin={educationCenterSafeLeft}
          safeRightGutter={16}
          noPadding
          onFocus={() => focusWindow('education-center')}
          onClose={() => closeWindow('education-center')}
          onMinimize={() => minimizeWindow('education-center')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'education-center'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('education-center', next)}
          onPrint={() => void handleUnifiedPrint('education-center')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <EducationCenter
              theme={ageTheme}
              visualTheme={visualTheme}
              aiDisplayName={aiDisplayName}
              focused={focusedWindow === 'education-center' && !showSpotlight}
              refreshNonce={educationCenterRefreshNonce}
              menuCommand={educationCenterMenuCommand}
              dictation={dictation}
              dictationEvent={educationCenterDictationEvent}
              onTitleChange={setEducationCenterWindowTitle}
              onNavStateChange={setEducationCenterNavState}
              onOpenWorksheet={handleOpenEducationWorksheet}
              onOpenWorksheetById={handleOpenEducationWorksheetById}
              onLaunchApp={(target, title, enrollmentId) => {
                if (enrollmentId) {
                  setCurriculumEnrollments((prev) =>
                    prev[target] === enrollmentId ? prev : { ...prev, [target]: enrollmentId }
                  );
                }
                openCurriculumTarget(target, title);
              }}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* XplorePreview Desktop PDF Reader & Fillable Worksheet Studio (Mocks 26 & 28) */}
      {openWindows.includes('xplore-preview') && (
        <MacWindow
          windowId="xplore-preview"
          title={previewWindowTitle}
          focused={focusedWindow === 'xplore-preview'}
          minimized={minimizedWindows.includes('xplore-preview')}
          zIndex={zIndexFor('xplore-preview')}
          left={previewSpawn.left}
          top={previewSpawn.top}
          width={previewSpawn.width}
          height={previewSpawn.height}
          minWidth={560}
          minHeight={420}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('xplore-preview')}
          onClose={() => closeWindow('xplore-preview')}
          onMinimize={() => minimizeWindow('xplore-preview')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'xplore-preview'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('xplore-preview', next)}
          onPrint={() => void handleUnifiedPrint('xplore-preview')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <XplorePreview
              theme={ageTheme}
              visualTheme={visualTheme}
              aiDisplayName={aiDisplayName}
              target={previewTarget}
              focused={focusedWindow === 'xplore-preview' && !showSpotlight}
              refreshNonce={previewRefreshNonce}
              menuCommand={previewMenuCommand}
              dictation={dictation}
              dictationEvent={previewDictationEvent}
              mcpCommand={mcpCommands['xplore-preview'] ?? null}
              mcpLive={mcpLive}
              onTitleChange={setPreviewWindowTitle}
              onActiveWorksheetChange={setActivePreviewWorksheet}
              onOpenFinder={(folder) => openFinderAt(folder ?? 'School')}
              onOpenEducationCenter={handleOpenEducationCenter}
              onWorksheetUpdated={() => {
                setChecklistRefreshNonce((n) => n + 1);
                setFilesRefreshNonce((n) => n + 1);
                setEducationCenterRefreshNonce((n) => n + 1);
                void refreshDeskList();
              }}
              onCoinsUpdated={handleCurriculumCoins}
              onClose={() => closeWindow('xplore-preview')}
              onNotify={handleStoryNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Xplore Finder Window (Mock 16) */}
      {openWindows.includes('finder') && (
        <MacWindow
          windowId="finder"
          title={`Finder — ${finderFolder}`}
          focused={focusedWindow === 'finder'}
          minimized={minimizedWindows.includes('finder')}
          zIndex={zIndexFor('finder')}
          left={finderSpawn.left}
          top={finderSpawn.top}
          width={finderSpawn.width}
          height={finderSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('finder')}
          onClose={() => closeWindow('finder')}
          onMinimize={() => minimizeWindow('finder')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'finder'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('finder', next)}
          onPrint={() => void handleUnifiedPrint('finder')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <XploreFinder
              initialFolder={finderFolder}
              folderRequestNonce={finderFolderNonce}
              preselectFileName={finderPreselect}
              focused={focusedWindow === 'finder' && !showSpotlight}
              refreshNonce={filesRefreshNonce}
              onFolderChange={setFinderFolder}
              onOpenDocument={handleOpenDocumentInWriter}
              onOpenPdf={handleOpenPdfInPreview}
              onFilesMutated={handleFilesMutated}
              onNotify={handleFinderNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Clubhouse Mail Window (Mock 16) */}
      {openWindows.includes('mail') && (
        <MacWindow
          windowId="mail"
          title="Clubhouse Mail"
          focused={focusedWindow === 'mail'}
          minimized={minimizedWindows.includes('mail')}
          zIndex={zIndexFor('mail')}
          left={mailSpawn.left}
          top={mailSpawn.top}
          width={mailSpawn.width}
          height={mailSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => focusWindow('mail')}
          onClose={() => closeWindow('mail')}
          onMinimize={() => minimizeWindow('mail')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'mail'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('mail', next)}
          onPrint={() => void handleUnifiedPrint('mail')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <ClubhouseMail
              refreshNonce={mailRefreshNonce}
              focused={focusedWindow === 'mail' && !showSpotlight}
              dictation={dictation}
              onDictationTranscript={deliverDictatedTranscript}
              onUnreadCountChange={setUnreadMailCount}
              onCoinsUpdated={handleCoinsSynced}
              onNotify={handleGrokbotNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Active Game / Learning World Window */}
      {openWindows.includes('active-game') && activeGame && (
        <MacWindow
          windowId="active-game"
          title={activeGame.title}
          focused={focusedWindow === 'active-game'}
          minimized={minimizedWindows.includes('active-game')}
          zIndex={zIndexFor('active-game')}
          left={gameSpawn.left}
          top={gameSpawn.top}
          width={gameSpawn.width}
          height={gameSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          noPadding
          onFocus={() => {
            focusWindow('active-game');
            window.requestAnimationFrame(() => {
              try {
                gameFrameRef.current?.focus();
                gameFrameRef.current?.contentWindow?.focus();
              } catch {
                // Ignore focus restrictions
              }
            });
          }}
          onClose={() => closeWindow('active-game')}
          onMinimize={() => minimizeWindow('active-game')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'active-game'}
          hideTitlebarInFullscreen
          onToggleFullscreen={(next) => toggleWindowFullscreen('active-game', next)}
          onPrint={() => void handleUnifiedPrint('active-game')}
        >
          {activeGameEntryUrl ? (
            <iframe
              ref={gameFrameRef}
              src={activeGameEntryUrl}
              title={activeGame.title}
              allow="gamepad; autoplay; fullscreen; pointer-lock"
              allowFullScreen
              onLoad={(ev) => {
                const frameEl = ev.currentTarget;
                try {
                  installKioskGuard(frameEl.contentWindow, { isGameIframe: true });
                  frameEl.focus();
                  frameEl.contentWindow?.focus();
                } catch {
                  // Ignore focus or cross-origin restrictions
                }
              }}
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
                display: 'block',
                background: 'var(--xplore-surface-window)',
              }}
            />
          ) : (
            <div
              style={{
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                padding: 28,
                textAlign: 'center',
                color: 'var(--xplore-text-primary)',
              }}
            >
              <img
                src={resolveLoopbackUrl(activeGame.iconUrl || '/assets/icon-launchpad.jpg')}
                alt={activeGame.title}
                width={96}
                height={96}
                decoding="async"
                style={{ width: 96, height: 96, borderRadius: 16, objectFit: 'cover' }}
              />
              <h2 style={{ margin: 0, fontSize: 20 }}>{activeGame.title}</h2>
              <p style={{ margin: 0, maxWidth: 420, fontSize: 14, color: 'var(--xplore-text-muted)' }}>
                This native application launches directly in XploreOS Wayland on this machine.
              </p>
              <button type="button" className="xploreos-pill-btn" onClick={() => openOrFocus('apps')}>
                Back to Apps
              </button>
            </div>
          )}
        </MacWindow>
      )}

      {/* v0.7 Built-in Curriculum Windows (Mocks 23 / 24) */}
      {BUILTIN_CURRICULUM_APP_SLUGS.map((slug) => renderCurriculumWindow(slug))}

      {/* About XploreOS & System Telemetry Window (No Locks!) */}
      {openWindows.includes('telemetry') && (
        <MacWindow
          windowId="telemetry"
          title="About XploreOS · System Telemetry"
          focused={focusedWindow === 'telemetry'}
          minimized={minimizedWindows.includes('telemetry')}
          zIndex={zIndexFor('telemetry')}
          left={telemetrySpawn.left}
          top={telemetrySpawn.top}
          width={telemetrySpawn.width}
          height={telemetrySpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          onFocus={() => focusWindow('telemetry')}
          onClose={() => closeWindow('telemetry')}
          onMinimize={() => minimizeWindow('telemetry')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'telemetry'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('telemetry', next)}
          onPrint={() => void handleUnifiedPrint('telemetry')}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <section className="xploreos-about-hero" data-testid="about-xploreos-card">
              <XploreLogo variant="lockup" visualTheme={visualTheme} width={220} />

              <div className="xploreos-about-meta-grid">
                <div className="xploreos-about-meta-cell">
                  <span className="xploreos-about-meta-label">OS Build</span>
                  <span className="xploreos-about-meta-val">
                    {telemetrySnapshot?.osVersion || 'XploreOS Atomic'}
                  </span>
                </div>
                <div className="xploreos-about-meta-cell">
                  <span className="xploreos-about-meta-label">Hardware</span>
                  <span className="xploreos-about-meta-val">
                    {telemetrySnapshot?.hardwareModel || 'XploreOS Workstation'}
                  </span>
                </div>
                <div className="xploreos-about-meta-cell">
                  <span className="xploreos-about-meta-label">Processor &amp; Display</span>
                  <span className="xploreos-about-meta-val">
                    {telemetrySnapshot
                      ? `${telemetrySnapshot.displayWidth} × ${telemetrySnapshot.displayHeight} @ ${telemetrySnapshot.displayScale}x${telemetrySnapshot.cpuModel ? ` · ${telemetrySnapshot.cpuModel}` : ''}`
                      : `${vpW} × ${vpH}`}
                  </span>
                </div>
                <div className="xploreos-about-meta-cell">
                  <span className="xploreos-about-meta-label">{aiDisplayName} Skill Pack</span>
                  <span
                    className="xploreos-about-meta-val"
                    data-testid="about-compass-skillpack"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <XploreLogo variant="compass" size={14} alt="" />
                    <span>
                      v{aiConfig?.activeSkillPackVersion || '1.0.0'} ·{' '}
                      {aiConfig?.enabledSkillModules?.length ?? COMPASS_DEFAULT_MODULE_IDS.length} modules
                    </span>
                  </span>
                </div>
              </div>

              <button
                type="button"
                data-testid="replay-console-intro-btn"
                className="xploreos-pill-btn xploreos-pill-green"
                style={{ padding: '7px 16px', fontSize: 13 }}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowSystemMenu(false);
                  closeWindow('telemetry');
                  setBootReady(true);
                  setBootReplay(true);
                  setShowBootSplash(true);
                }}
              >
                <Play size={13} fill="currentColor" />
                <span>Replay Console Intro</span>
              </button>
            </section>

            <Suspense fallback={<WindowLazyFallback />}>
              <SystemTelemetryPanel initialTelemetry={telemetrySnapshot} />
            </Suspense>
          </div>
        </MacWindow>
      )}

      {/* Walled-Garden Personalize Window (No Locks!) */}
      {openWindows.includes('personalize') && (
        <MacWindow
          windowId="personalize"
          title="Personalize XploreOS"
          focused={focusedWindow === 'personalize'}
          minimized={minimizedWindows.includes('personalize')}
          zIndex={zIndexFor('personalize')}
          left={personalizeSpawn.left}
          top={personalizeSpawn.top}
          width={personalizeSpawn.width}
          height={personalizeSpawn.height}
          safeLeftMin={safeLeftMin}
          safeRightGutter={safeRightGutter}
          onFocus={() => focusWindow('personalize')}
          onClose={() => closeWindow('personalize')}
          onMinimize={() => minimizeWindow('personalize')}
          onSnapOrMaximize={handleWindowSnapOrMaximize}
          fullscreen={fullscreenWindow === 'personalize'}
          onToggleFullscreen={(next) => toggleWindowFullscreen('personalize', next)}
          onPrint={() => void handleUnifiedPrint('personalize')}
        >
          <Suspense fallback={<WindowLazyFallback />}>
            <PersonalizePanel
              visualTheme={visualTheme}
              wallpaper={wallpaper}
              guideId={guideOverride ?? 'tumble'}
              theme={ageTheme}
              macKeyboardMode={macKeyboardMode}
              onChangeVisualTheme={handleChangeVisualTheme}
              onChangeWallpaper={handleChangeWallpaper}
              onChangeGuide={setGuideOverride}
              onChangeTheme={handleChangePersonalizeTheme}
              onChangeMacKeyboardMode={handleSetMacKeyboardMode}
              onNotify={handlePersonalizeNotify}
            />
          </Suspense>
        </MacWindow>
      )}

      {/* Desktop Right-Click Context Menu */}
      <ContextMenu menu={desktopContextMenu} onClose={() => setDesktopContextMenu(null)} />

      {/* Unified Cmd+Tab App Switcher */}
      <CmdTabSwitcher
        open={cmdTabOpen}
        entries={switcherEntries}
        activeIndex={cmdTabIndex}
        onSelect={confirmSwitcherEntry}
        onClose={() => setCmdTabOpen(false)}
      />

      {/* Theme-Aware Quick Find Spotlight (⌘ + Space) */}
      {showSpotlight && (
        <div
          data-testid="xplore-spotlight"
          onClick={(e) => e.stopPropagation()}
          className="xploreos-save-sheet"
          style={{
            position: 'absolute',
            top: 76,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 540,
            maxWidth: '92vw',
            maxHeight: '68vh',
            overflowY: 'auto',
            background: 'var(--xplore-surface-elevated)',
            color: 'var(--xplore-text-primary)',
            backdropFilter: 'blur(22px)',
            border: '1px solid var(--xplore-border-strong)',
            borderRadius: 16,
            padding: 16,
            boxShadow: visualTheme === 'toybox' ? '5px 5px 0 #1E293B' : '0 26px 64px rgba(0, 0, 0, 0.36)',
            zIndex: 92,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              paddingBottom: 12,
              borderBottom: '1px solid var(--xplore-border-hairline)',
              marginBottom: 12,
            }}
          >
            <Search size={18} color="var(--xplore-text-muted)" />
            <input
              data-testid="spotlight-input"
              autoFocus
              value={spotlightQuery}
              onChange={(e) => setSpotlightQuery(e.target.value)}
              placeholder="Search apps, stories, or drawings..."
              className="xploreos-story-input"
              style={{
                flex: 1,
                border: 'none',
                background: 'transparent',
                fontSize: 17,
                fontWeight: 500,
                outline: 'none',
                color: 'var(--xplore-text-primary)',
              }}
            />
            <button
              type="button"
              data-testid="spotlight-mic-btn"
              className={`xploreos-pill-btn ${spotlightDictating || dictation.status === 'listening' ? 'xploreos-pill-green' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                if (spotlightDictating) {
                  void stopSpotlightDictation();
                } else {
                  void startSpotlightDictation();
                }
              }}
              onPointerUp={() => {
                if (spotlightDictating && Date.now() - spotlightTalkStartedAtRef.current > 280) {
                  void stopSpotlightDictation();
                }
              }}
              onPointerCancel={() => {
                if (spotlightDictating) void stopSpotlightDictation();
              }}
              style={{ padding: '4px 9px', fontSize: 12, flexShrink: 0 }}
              title="Hold to dictate your search (or hold Right ⌘)"
            >
              <Mic size={13} />
              <span>{spotlightDictating || dictation.status === 'listening' ? 'Listening...' : 'Talk'}</span>
            </button>
            <span
              style={{
                fontSize: 11,
                fontFamily: 'var(--xplore-font-mono)',
                padding: '3px 7px',
                borderRadius: 6,
                background: 'var(--xplore-surface-tile)',
                border: '1px solid var(--xplore-border-hairline)',
                color: 'var(--xplore-text-muted)',
              }}
            >
              ⌘Space
            </span>
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--xplore-text-muted)', letterSpacing: '0.08em', marginBottom: 6 }}>
            APPS
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 14 }}>
            {(!spotlightQuery.trim() ||
              'education center school grades subjects practice'.includes(spotlightQuery.trim().toLowerCase())) && (
              <button
                type="button"
                className="xploreos-context-item"
                onClick={() => {
                  setShowSpotlight(false);
                  handleOpenEducationCenter({ refresh: true });
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <GraduationCap size={14} color="var(--xplore-semantic-ok)" />
                  Education Center
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--xplore-semantic-ok)' }}>School · Practice</span>
              </button>
            )}
            {(!spotlightQuery.trim() ||
              'reward store shop prizes toys shopping chuck e cheese coins'.includes(
                spotlightQuery.trim().toLowerCase()
              )) && (
              <button
                type="button"
                className="xploreos-context-item"
                onClick={() => {
                  setShowSpotlight(false);
                  openOrFocus('store');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <ShoppingBag size={14} color="var(--xplore-semantic-warn)" />
                  Reward Store
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--xplore-semantic-warn)' }}>
                  {coins} Coins · Shop
                </span>
              </button>
            )}
            {spotlightResults.matchedApps.map((g) => {
              const isLocked = g.economyTier === 'play' && !freeExploreMode && !unlockedSlugs.includes(g.slug);
              return (
                <button
                  key={g.slug}
                  type="button"
                  className="xploreos-context-item"
                  onClick={() => {
                    setShowSpotlight(false);
                    void launchApp(g);
                  }}
                >
                  <span>{g.title}</span>
                  <span style={{ fontSize: 11.5, color: isLocked ? 'var(--xplore-semantic-warn)' : 'var(--xplore-semantic-ok)' }}>
                    {isLocked ? `${g.unlockCostCoins || 20} Coins` : g.economyTier === 'learn' ? `+${g.earnCoinsPer15Min || 15} Coins` : 'Open'}
                  </span>
                </button>
              );
            })}
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--xplore-text-muted)', letterSpacing: '0.08em', marginBottom: 6 }}>
            FILES
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {spotlightResults.matchedFiles.map((file) => (
              <button
                key={`${file.folder}/${file.name}`}
                type="button"
                className="xploreos-context-item"
                onClick={async () => {
                  setShowSpotlight(false);
                  if (file.extension === '.PDF') {
                    handleOpenPdfInPreview(file);
                  } else if (file.extension === '.DOC') {
                    const content = await fetchDeskDocContent(file.folder, file.name, file.previewText, file.subpath);
                    handleOpenDocumentInWriter(file, content || file.previewText || '');
                  } else {
                    openFinderAt(file.folder, file.name);
                  }
                }}
              >
                <span>{file.name}</span>
                <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>{file.folder}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Sleep Curtain */}
      {sleepCurtain && (
        <div
          onClick={() => setSleepCurtain(false)}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'var(--xplore-canvas-bg)',
            color: 'var(--xplore-text-primary)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            zIndex: 150,
            cursor: 'pointer',
          }}
        >
          <Moon size={44} color="var(--xplore-semantic-warn)" />
          <div style={{ fontSize: 22, fontWeight: 600 }}>XploreOS is resting</div>
          <div style={{ fontSize: 13.5, color: 'var(--xplore-text-muted)' }}>Click anywhere or press Escape to wake</div>
        </div>
      )}

      {/* Unified Screen Time / Bedtime / SIGSTOP-Frozen Play Curtain (honors freeExploreMode & bedtimeOverrideUntilMs) */}
      {(effectiveTimeUp || effectiveBedtime || (frozenSession?.frozen && !frozenOverlayMinimized && !freeExploreMode)) && (
        <TimeUpOverlay
          visualTheme={visualTheme}
          screenTime={
            screenTime
              ? { ...screenTime, timeUp: effectiveTimeUp, bedtimeActive: effectiveBedtime }
              : {
                  profileId: activeChild.id,
                  limitMinutes: 90,
                  usedAwakeMinutes: 0,
                  extensionMinutes: 0,
                  remainingMinutes: 0,
                  bedtimeActive: effectiveBedtime,
                  timeUp: effectiveTimeUp,
                  bedtimeStart: '20:00',
                  bedtimeEnd: '07:00',
                  grants: [],
                }
          }
          mustChangePin={mustChangePin}
          coins={coins}
          unlockCost={frozenSession?.unlockCostCoins ?? 20}
          frozenSession={frozenSession}
          todayRemainingCount={Math.max(0, todaySummary.total - todaySummary.done)}
          profilesCount={Math.max(1, pickerProfiles.filter((p) => p.kind === 'child').length)}
          onSpendCoins={async () => {
            const res = await spendCoinsExtendTime({
              cost: frozenSession?.unlockCostCoins ?? 20,
              minutes: 15,
            });
            if (!res.ok) return { ok: false, error: res.error };
            if (typeof res.balance === 'number') setCoins(res.balance);
            if (res.screenTime) setScreenTime(res.screenTime);
            if (Array.isArray(res.unlockedSlugs)) setUnlockedSlugs(res.unlockedSlugs);
            setFrozenSession(null);
            setFrozenOverlayMinimized(false);
            uiSfx.coinMintFanfare();
            showToast('Unlocked +15m with Magic Coins!', 3400);
            return { ok: true };
          }}
          onEarnCoinsTasks={() => {
            if (frozenSession) setFrozenOverlayMinimized(true);
            setTodayCollapsed(false);
            setAppsFilter('learn');
            openOrFocus('apps');
          }}
          onResumeFrozenApp={async (token: string) => {
            const res = await resumeParentFrozenApp(token, 15);
            if (!res.ok) return { ok: false, error: res.error };
            setFrozenSession(null);
            setFrozenOverlayMinimized(false);
            if (Array.isArray(res.unlockedSlugs)) setUnlockedSlugs(res.unlockedSlugs);
            uiSfx.coinMintFanfare();
            showToast('Paused app resumed (+15m)', 3400);
            return { ok: true };
          }}
          onFirstPin={async (pin) => {
            const result = await setFirstParentPin(pin);
            if (!result.ok) return { ok: false, error: result.error };
            setMustChangePin(false);
            return { ok: true, token: result.token };
          }}
          onVerifyPin={async (pin) => {
            const unlocked = await unlockParent(pin);
            if (!unlocked.ok || !unlocked.token) {
              return { ok: false, error: unlocked.error ?? 'Incorrect Parent PIN' };
            }
            return { ok: true, token: unlocked.token };
          }}
          onGrant={async (kind: ScreenTimeGrantKind, pin: string, existingToken?: string) => {
            let token = existingToken;
            if (!token) {
              const unlocked = await unlockParent(pin);
              if (!unlocked.ok || !unlocked.token) {
                return { ok: false, error: unlocked.error ?? 'Incorrect Parent PIN' };
              }
              token = unlocked.token;
            }
            const grant = await extendChildTime(token, activeChild.id, kind, 'shell_override');
            if (grant.screenTime) setScreenTime(grant.screenTime);
            return { ok: grant.ok, error: grant.error };
          }}
          onEnableFreeExplore={async (token: string) => {
            const res = await setParentFreeExplore(token, true);
            if (!res.ok) return { ok: false, error: res.error ?? 'Could not enable Free Explore Mode' };
            setFreeExploreMode(true);
            setFrozenSession(null);
            setFrozenOverlayMinimized(false);
            setScreenTime((prev) => (prev ? { ...prev, timeUp: false, bedtimeActive: false } : prev));
            return { ok: true };
          }}
          onOpenParentMode={(token: string) => {
            setParentToken(token);
            setPhase('parent');
          }}
          onSwitchProfile={() => {
            setPhase('picker');
          }}
        />
      )}

      {/* Translucent Floating Bottom Dock (Mock 14 + Dynamic External Wayland Windows!) */}
      <nav
        data-testid="xploreos-dock"
        className="xploreos-dock"
        onClick={(e) => e.stopPropagation()}
        onFocus={(e) => {
          const testId = (e.target as HTMLElement)?.dataset?.testid;
          if (testId === 'dock-icon-finder' || testId === 'dock-icon-paint' || testId === 'dock-icon-trash') {
            preloadFinder();
          } else if (testId === 'dock-icon-education-center') {
            preloadEducationCenter();
          } else if (testId === 'dock-icon-launchpad') {
            preloadApps();
          } else if (testId === 'dock-icon-writer') {
            preloadWriter();
          } else if (testId === 'dock-icon-mail') {
            preloadMail();
          } else if (testId === 'dock-icon-ai-buddy') {
            preloadGrokbot();
          }
        }}
      >
        {dockItems.map((item, idx) => (
          <TactileDockIcon
            key={item.id}
            label={item.label}
            testId={item.testId}
            icon={item.icon}
            running={item.running}
            minimized={item.minimized}
            badgeCount={item.badgeCount}
            extraClassName={item.extraClassName}
            isNeighbor={hoveredDockIdx !== null && Math.abs(hoveredDockIdx - idx) === 1}
            onHoverChange={(h) => {
              if (h) item.onPreload?.();
              setHoveredDockIdx(h ? idx : null);
            }}
            onClick={item.onClick}
          />
        ))}

        {/* Dynamic Tiles for Live External Sway Wayland Windows */}
        {externalWindows.length > 0 && <div className="xploreos-dock-divider" />}
        {externalWindows.map((win, idx) => {
          const dockIdx = dockItems.length + idx;
          return (
            <TactileDockIcon
              key={`wayland-${win.id}`}
              label={win.title}
              testId={`dock-wayland-${win.slug}`}
              icon={
                win.iconUrl ? (
                  <img
                    src={resolveLoopbackUrl(win.iconUrl)}
                    alt={win.title}
                    width={48}
                    height={48}
                    decoding="async"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <AppWindow size={21} color="var(--xplore-accent-cyan)" />
                )
              }
              running={true}
              minimized={win.minimized}
              frozen={win.frozen}
              extraClassName="wayland-tile"
              isNeighbor={hoveredDockIdx !== null && Math.abs(hoveredDockIdx - dockIdx) === 1}
              onHoverChange={(h) => setHoveredDockIdx(h ? dockIdx : null)}
              onClick={() => void focusExternalWindow({ id: win.id, workspace: win.workspace, slug: win.slug })}
            />
          );
        })}

        <div className="xploreos-dock-divider" />

        <TactileDockIcon
          label="Trash"
          testId="dock-icon-trash"
          icon={
            <Trash2
              size={21}
              strokeWidth={1.75}
              color={trashDockDropActive ? 'var(--xplore-semantic-stop)' : 'currentColor'}
            />
          }
          running={openWindows.includes('finder') && finderFolder === 'Trash'}
          isDropTarget={trashDockDropActive}
          isNeighbor={hoveredDockIdx === dockItems.length + externalWindows.length - 1}
          onHoverChange={(h) => {
            if (h) preloadFinder();
            setHoveredDockIdx(h ? dockItems.length + externalWindows.length : null);
          }}
          onClick={() => openFinderAt('Trash')}
          onDragOver={(e) => {
            e.preventDefault();
            setTrashDockDropActive(true);
          }}
          onDragLeave={() => setTrashDockDropActive(false)}
          onDrop={handleDockTrashDrop}
        />
      </nav>

      {/* Non-Blocking Night Warmth Overlay */}
      {nightWarmth && (
        <div
          data-testid="cozy-warm-light-overlay"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 200,
            background: 'rgba(245, 158, 11, 0.14)',
            mixBlendMode: 'multiply',
          }}
        />
      )}
    </div>
    {bootSplashNode}
    </>
  );
};
