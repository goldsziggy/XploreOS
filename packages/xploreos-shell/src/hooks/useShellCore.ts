import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivePlaySession,
  AgeTheme,
  AppManifest,
  CanvasMcpCommand,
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
  ScreenTimeStatus,
  SystemTelemetry,
  UnifiedWindowEntry,
  VisualTheme,
  WorksheetDocument,
} from '@xploreos/shared';
import {
  DEFAULT_VISUAL_THEME,
  SHELL_APP_SLUGS,
  resolveVisualTheme,
  themeCssVars,
} from '@xploreos/shared';
import { shouldShowColdBootSplash } from '../components/BootSplashOverlay';
import type { CheckItem } from '../components/DailyChecklist';
import { resolveChecklistLaunchTarget } from '../utils/checklist-launch';
import type { ContextMenuState } from '../components/ContextMenu';
import { publishDictationLevel } from '../components/DictationHud';
import type { AppsFilter, OfficeAppId } from '../components/AppsLauncher';
import type { GameLaunchOptions } from '../apps/GameOpenBox';
import type {
  ActiveWritingPrompt,
  ExternalStoryDoc,
  OfficeFileActionCommand,
} from '../apps/StoryWriter';
import type { ExternalSlideDeck } from '../utils/slide-deck';
import type {
  PreviewDictationEvent,
  PreviewMenuCommand,
  XplorePreviewTarget,
} from '../apps/XplorePreview';
import type {
  EducationCenterDictationEvent,
  EducationCenterMenuCommand,
  EducationCenterNavState,
} from '../apps/EducationCenter';
import { useCapabilities, useTransport } from '../context/TransportContext';
import {
  AGENT_HTTP,
  DEFAULT_DICTATION_STATE,
  FALLBACK_APPS,
  FALLBACK_DESK_FILES,
  FALLBACK_DEVICE_CONTROLS,
  FALLBACK_GAMEPADS_STATE,
  agentFetch,
  fetchDeskFiles,
  fetchKidPrinterStatus,
  insertTextIntoActiveElement,
  isEditableElement,
  launchExternalWindow,
  postPresence,
  printKidWorksheet,
  saveKidDeck,
  saveKidStory,
  setSpeechAudioState,
  startDictation,
  stopDictation,
  updateProfilePreferences,
} from '../utils/api';
import { installShellMacKeymap } from '../utils/mac-keymap';
import { uiSfx } from '../utils/sound-fx';
import {
  collectBrowserGlassSignals,
  getCachedWebGlRenderer,
  isLowSpecForGlass,
  probeWebGlRendererOnce,
  readStoredGlassBlurMode,
  writeStoredGlassBlurMode,
  type GlassBlurMode,
} from '../utils/glass-capability';
import type { ActiveWorksheetInfo } from '../utils/activity-heartbeat';
import {
  CURRICULUM_APP_TITLES,
  isBuiltinCurriculumAppSlug,
  type KidCurriculumToday,
} from '../utils/curriculum-api';
import {
  type AppWindowId,
  type ShellPhase,
  CURRICULUM_WINDOWS,
  preloadEducationCenter,
  preloadWriter,
  preloadSlideStudio,
  preloadPreview,
  OFFLINE_PROFILES,
  readStoredSession,
  rememberSession,
  readStoredVisualTheme,
  writeStoredVisualTheme,
  readStoredWallpaper,
  writeStoredWallpaper,
  resolveThemeWallpaper,
} from '../components/shell-lazy';
import { useWindowManager } from './useWindowManager';


export function useShellCore() {

  const transport = useTransport();
  const capabilities = useCapabilities();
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
  const [glassBlurMode, setGlassBlurMode] = useState<GlassBlurMode>(() => readStoredGlassBlurMode());
  const [webglRenderer, setWebglRenderer] = useState<string | null>(() => getCachedWebGlRenderer());
  const handleChangeGlassBlurMode = useCallback((next: GlassBlurMode) => {
    setGlassBlurMode(next);
    writeStoredGlassBlurMode(next);
  }, []);
  const autoLowSpecGlass = useMemo(
    () =>
      isLowSpecForGlass(
        collectBrowserGlassSignals(telemetrySnapshot, {
          allowWebGlProbe: false,
          rendererOverride: webglRenderer,
        })
      ),
    [
      webglRenderer,
      telemetrySnapshot?.cpuModel,
      telemetrySnapshot?.memoryTotalMb,
      telemetrySnapshot?.displayScale,
      telemetrySnapshot?.cpuTempC,
      telemetrySnapshot?.thermal?.cpuTempC,
    ]
  );
  useEffect(() => {
    if (glassBlurMode !== 'auto' || autoLowSpecGlass || webglRenderer !== null) return;
    let cancelled = false;
    const runProbe = () => {
      if (cancelled) return;
      setWebglRenderer(probeWebGlRendererOnce());
    };
    const win =
      typeof window !== 'undefined'
        ? (window as Window & {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
            cancelIdleCallback?: (id: number) => void;
          })
        : null;
    if (!win) return;
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(runProbe, { timeout: 1200 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(idleId);
      };
    }
    const timer = win.setTimeout(runProbe, 600);
    return () => {
      cancelled = true;
      win.clearTimeout(timer);
    };
  }, [glassBlurMode, autoLowSpecGlass, webglRenderer]);
  const reducedTransparency =
    glassBlurMode === 'off' ? true : glassBlurMode === 'on' ? false : autoLowSpecGlass;

  // Cold-Boot Console Splash & Replay State
  const [showBootSplash, setShowBootSplash] = useState<boolean>(() => shouldShowColdBootSplash());
  const [bootReplay, setBootReplay] = useState<boolean>(false);
  const [bootReady, setBootReady] = useState<boolean>(false);

  // Ask Compass & Streaming State
  const [aiConfig, setAiConfig] = useState<CompassAiConfig | null>(null);
  const [grokbotDisplayName, setGrokbotDisplayName] = useState<string>('Compass');
  const [grokbotRefreshNonce, setGrokbotRefreshNonce] = useState<number>(0);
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

  // System Menus & Spotlight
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
  const [classroomRefreshNonce, setClassroomRefreshNonce] = useState<number>(0);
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
  const [classroomDictationEvent, setClassroomDictationEvent] =
    useState<EducationCenterDictationEvent | null>(null);
  const [classroomLaunchTemplate, setClassroomLaunchTemplate] = useState<{
    templateId: string;
    funTwist?: string;
    nonce: number;
  } | null>(null);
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

  const notificationSinkRef = useRef<((msg: string) => void) | null>(null);
  const studyFocusSuppressRef = useRef<boolean>(false);

  const showToast = useCallback((message: string, durationMs = 3400) => {
    notificationSinkRef.current?.(message);
    if (studyFocusSuppressRef.current && durationMs < 4800) {
      return;
    }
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
    if (last && !last.isConnected) {
      lastFocusedEditableRef.current = null;
    } else if (isEditableElement(last)) {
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
      classroom: '[data-testid="classroom-answer-input"]',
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

      // Route Right Cmd voice dictation into Compass Classroom directly as spoken child answer
      if (
        !showSpotlightRef.current &&
        focusedWindowRef.current === 'classroom' &&
        (!preferredTarget || Boolean(preferredTarget.closest('[data-window-id="classroom"]'))) &&
        (!activeOuterEl ||
          !isEditableElement(activeOuterEl) ||
          Boolean(activeOuterEl.closest('[data-window-id="classroom"]')))
      ) {
        setClassroomDictationEvent({ text: clean, transcriptId, nonce: Date.now() });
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


  const onBeforeOpenWindow = useCallback(() => {
    setShowSpotlight(false);
    setShowSystemMenu(false);
    setShowControlCenter(false);
    setDesktopContextMenu(null);
  }, []);

  const wm = useWindowManager({
    ageTheme,
    todayCollapsed,
    activeChildRef,
    gameFrameRef,
    setTodayCollapsed,
    onBeforeOpenWindow,
  });
  const {
    openWindows,
    setOpenWindows,
    minimizedWindows,
    setMinimizedWindows,
    windowOrder,
    setWindowOrder,
    fullscreenWindow,
    setFullscreenWindow,
    focusedWindow,
    focusedWindowRef,
    focusWindow,
    openOrFocus,
    toggleWindowFullscreen,
    minimizeWindow,
    closeWindow: rawCloseWindow,
    zIndexFor,
    handleWindowSnapOrMaximize,
    vpW,
    vpH,
    safeLeftMin,
    safeRightGutter,
    educationCenterSafeLeft,
    appsSpawn,
    gamesSpawn,
    grokbotSpawn,
    writerSpawn,
    slidesSpawn,
    sketchSpawn,
    classroomSpawn,
    clockSpawn,
    educationCenterSpawn,
    previewSpawn,
    finderSpawn,
    mailSpawn,
    gameSpawn,
    storeSpawn,
    telemetrySpawn,
    personalizeSpawn,
    curriculumSpawns,
  } = wm;

  const openWindowsRef = useRef<AppWindowId[]>(openWindows);
  openWindowsRef.current = openWindows;

  useEffect(() => {
    if (lastFocusedEditableRef.current && !lastFocusedEditableRef.current.isConnected) {
      lastFocusedEditableRef.current = null;
    }
  }, [openWindows]);

  const applyIncomingDictationState = useCallback((next: DictationState) => {
    publishDictationLevel(next.status === 'listening' ? next.level : 0);
    setDictation((prev) => {
      const sameNonLevel =
        prev.status === next.status &&
        prev.partialText === next.partialText &&
        prev.lastTranscript === next.lastTranscript &&
        prev.error === next.error &&
        prev.silentWarning === next.silentWarning &&
        prev.hotkey === next.hotkey &&
        prev.latched === next.latched;
      if (sameNonLevel) {
        if (!openWindowsRef.current.includes('ancient-chronicle')) return prev;
        if (Math.abs((prev.level ?? 0) - (next.level ?? 0)) < 0.08) return prev;
      }
      return next;
    });
  }, []);

  const closeWindow = useCallback(
    (id: AppWindowId) => {
      const last = lastFocusedEditableRef.current;
      if (last && (!last.isConnected || last.closest(`[data-window-id="${id}"]`))) {
        lastFocusedEditableRef.current = null;
      }
      if (id === 'active-game') {
        const frameEl = gameFrameRef.current;
        try {
          frameEl?.contentWindow?.postMessage({ type: 'XPLOREOS_FLUSH' }, '*');
        } catch {}
        if (frameEl) {
          try {
            frameEl.src = 'about:blank';
          } catch {}
        }
        rawCloseWindow('active-game');
        setActiveGame(null);
        setActiveGameLaunchOpts({});
        return;
      }
      rawCloseWindow(id);
    },
    [rawCloseWindow]
  );

  const isActiveGameOpen = openWindows.includes('active-game');
  const isActiveGameMinimized = isActiveGameOpen && minimizedWindows.includes('active-game');
  const prevGameMinimizedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isActiveGameOpen) {
      prevGameMinimizedRef.current = false;
      return;
    }
    if (prevGameMinimizedRef.current === isActiveGameMinimized) return;
    prevGameMinimizedRef.current = isActiveGameMinimized;
    try {
      gameFrameRef.current?.contentWindow?.postMessage(
        { type: 'XPLOREOS_PAUSE', paused: isActiveGameMinimized },
        '*'
      );
    } catch {}
  }, [isActiveGameMinimized, isActiveGameOpen]);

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

  const handleOpenClassroom = useCallback(
    (opts?: { templateId?: string; funTwist?: string }) => {
      setClassroomRefreshNonce((n) => n + 1);
      if (opts?.templateId) {
        setClassroomLaunchTemplate({
          templateId: opts.templateId,
          funTwist: opts.funTwist,
          nonce: Date.now(),
        });
      }
      openOrFocus('classroom');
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

  const handleOpenCompassPdf = useCallback(
    (att: { worksheetId?: string; deskPath?: string; caption?: string; filename: string }) => {
      preloadPreview();
      setPreviewTarget({
        ...(att.worksheetId ? { worksheetId: att.worksheetId } : {}),
        ...(att.deskPath ? { deskPath: att.deskPath } : {}),
        title: att.caption || att.filename,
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


  const bootstrapRef = useRef<{ syncBootstrap: (opts?: { force?: boolean }) => Promise<void> }>({
    syncBootstrap: async () => undefined,
  });
  const syncBootstrap = useCallback(
    (opts?: { force?: boolean }) => bootstrapRef.current.syncBootstrap(opts),
    []
  );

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



  return {
    wm,
    openWindows,
    setOpenWindows,
    minimizedWindows,
    setMinimizedWindows,
    windowOrder,
    setWindowOrder,
    fullscreenWindow,
    setFullscreenWindow,
    focusedWindow,
    focusedWindowRef,
    focusWindow,
    openOrFocus,
    toggleWindowFullscreen,
    minimizeWindow,
    closeWindow,
    zIndexFor,
    handleWindowSnapOrMaximize,
    vpW,
    vpH,
    safeLeftMin,
    safeRightGutter,
    educationCenterSafeLeft,
    appsSpawn,
    gamesSpawn,
    grokbotSpawn,
    writerSpawn,
    slidesSpawn,
    sketchSpawn,
    classroomSpawn,
    clockSpawn,
    educationCenterSpawn,
    previewSpawn,
    finderSpawn,
    mailSpawn,
    gameSpawn,
    storeSpawn,
    telemetrySpawn,
    personalizeSpawn,
    curriculumSpawns,
    bootstrapRef,
    syncBootstrap,
    transport,
    capabilities,
    coins,
    setCoins,
    apps,
    setApps,
    freeExploreMode,
    setFreeExploreMode,
    bedtimeOverrideUntilMs,
    setBedtimeOverrideUntilMs,
    unlockedSlugs,
    setUnlockedSlugs,
    frozenSession,
    setFrozenSession,
    frozenOverlayMinimized,
    setFrozenOverlayMinimized,
    unreadMailCount,
    setUnreadMailCount,
    deskFiles,
    setDeskFiles,
    externalWindows,
    setExternalWindows,
    dictation,
    setDictation,
    applyIncomingDictationState,
    uninsertedTranscript,
    setUninsertedTranscript,
    spotlightDictating,
    setSpotlightDictating,
    telemetrySnapshot,
    setTelemetrySnapshot,
    prevDictationStatusRef,
    lastFocusedEditableRef,
    lastHandledTranscriptRef,
    uninsertedTimerRef,
    spotlightTalkStartedAtRef,
    showSpotlightRef,
    todayCollapsed,
    setTodayCollapsed,
    todaySummary,
    setTodaySummary,
    checklistRefreshNonce,
    setChecklistRefreshNonce,
    curriculumRefreshNonce,
    setCurriculumRefreshNonce,
    curriculumToday,
    setCurriculumToday,
    curriculumEnrollments,
    setCurriculumEnrollments,
    mcpCommands,
    setMcpCommands,
    seenMcpCommandIdsRef,
    mcpLive,
    enrollmentForSlug,
    enrollmentForSlugRef,
    visualTheme,
    setVisualTheme,
    visualThemeRef,
    wallpaper,
    setWallpaper,
    guideOverride,
    setGuideOverride,
    macKeyboardMode,
    setMacKeyboardMode,
    macKeyboardModeRef,
    glassBlurMode,
    handleChangeGlassBlurMode,
    autoLowSpecGlass,
    reducedTransparency,
    showBootSplash,
    setShowBootSplash,
    bootReplay,
    setBootReplay,
    bootReady,
    setBootReady,
    aiConfig,
    setAiConfig,
    grokbotDisplayName,
    setGrokbotDisplayName,
    grokbotRefreshNonce,
    setGrokbotRefreshNonce,
    aiDisplayName,
    appsFilter,
    setAppsFilter,
    activeGame,
    setActiveGame,
    activeGameLaunchOpts,
    setActiveGameLaunchOpts,
    gameProgress,
    setGameProgress,
    gamesWindowTitle,
    setGamesWindowTitle,
    writerWindowTitle,
    setWriterWindowTitle,
    slidesWindowTitle,
    setSlidesWindowTitle,
    rattlingSlug,
    setRattlingSlug,
    toastBanner,
    setToastBanner,
    selectedDesktopIcons,
    setSelectedDesktopIcons,
    desktopContextMenu,
    setDesktopContextMenu,
    desktopRootRef,
    desktopIconRefs,
    desktopMarquee,
    setDesktopMarquee,
    desktopMarqueeOriginRef,
    desktopMarqueeRafRef,
    desktopMarqueePointRef,
    showSpotlight,
    setShowSpotlight,
    spotlightQuery,
    setSpotlightQuery,
    showSystemMenu,
    setShowSystemMenu,
    showFileMenu,
    setShowFileMenu,
    activePreviewMenu,
    setActivePreviewMenu,
    activeEducationMenu,
    setActiveEducationMenu,
    writerFileAction,
    setWriterFileAction,
    slidesFileAction,
    setSlidesFileAction,
    previewTarget,
    setPreviewTarget,
    previewTargetRef,
    activePreviewWorksheet,
    setActivePreviewWorksheet,
    activePreviewWorksheetRef,
    lastInteractionAtRef,
    previewWindowTitle,
    setPreviewWindowTitle,
    previewMenuCommand,
    setPreviewMenuCommand,
    previewDictationEvent,
    setPreviewDictationEvent,
    previewRefreshNonce,
    setPreviewRefreshNonce,
    educationCenterRefreshNonce,
    setEducationCenterRefreshNonce,
    classroomRefreshNonce,
    setClassroomRefreshNonce,
    educationCenterWindowTitle,
    setEducationCenterWindowTitle,
    educationCenterMenuCommand,
    setEducationCenterMenuCommand,
    educationCenterNavState,
    setEducationCenterNavState,
    educationCenterDictationEvent,
    setEducationCenterDictationEvent,
    classroomDictationEvent,
    classroomLaunchTemplate,
    sleepCurtain,
    setSleepCurtain,
    cmdTabOpen,
    setCmdTabOpen,
    cmdTabIndex,
    setCmdTabIndex,
    phase,
    setPhase,
    activeChild,
    setActiveChild,
    pickerProfiles,
    setPickerProfiles,
    mustChangePin,
    setMustChangePin,
    pinError,
    setPinError,
    parentToken,
    setParentToken,
    screenTime,
    setScreenTime,
    childAccess,
    setChildAccess,
    unreadByChild,
    setUnreadByChild,
    phaseRef,
    activeChildRef,
    shellAllowedRef,
    ageTheme,
    deviceControls,
    setDeviceControls,
    deviceControlsRef,
    showControlCenter,
    setShowControlCenter,
    controlCenterMounted,
    setControlCenterMounted,
    controlCenterSection,
    setControlCenterSection,
    gamepadsState,
    setGamepadsState,
    browserGamepadNames,
    setBrowserGamepadNames,
    controlCenterNonce,
    setControlCenterNonce,
    nightWarmth,
    setNightWarmth,
    readAloudEnabled,
    setReadAloudEnabled,
    hardwareOsd,
    setHardwareOsd,
    quickSettingsTriggerRef,
    showControlCenterRef,
    osdTimerRef,
    finderFolder,
    setFinderFolder,
    finderFolderNonce,
    setFinderFolderNonce,
    finderPreselect,
    setFinderPreselect,
    filesRefreshNonce,
    setFilesRefreshNonce,
    mailRefreshNonce,
    setMailRefreshNonce,
    storeRefreshNonce,
    setStoreRefreshNonce,
    externalStoryDoc,
    setExternalStoryDoc,
    externalSlideDeck,
    setExternalSlideDeck,
    activeWritingPrompt,
    setActiveWritingPrompt,
    wsConnectedRef,
    toastTimerRef,
    pendingMilestoneTimerRef,
    recentLocalCoinSyncRef,
    lastFanfareAtRef,
    grokbotDisplayNameRef,
    gameFrameRef,
    activeGameRef,
    routeMcpCommand,
    showToast,
    notificationSinkRef,
    studyFocusSuppressRef,
    resolveDictationTarget,
    deliverDictatedTranscript,
    deliverDictatedTranscriptRef,
    dismissUninsertedTranscript,
    stopSpotlightDictation,
    startSpotlightDictation,
    triggerHardwareOsd,
    refreshDeskList,
    onBeforeOpenWindow,
    handleInsertUninsertedToCompass,
    handleTodaySummaryChange,
    handleToggleTodayCollapse,
    handleOpenTelemetry,
    handleOpenGamesLibrary,
    handleOpenEducationCenter,
    handleOpenClassroom,
    handleOpenEducationWorksheet,
    handleOpenEducationWorksheetById,
    handleOpenCompassPdf,
    handleSlideDeckSave,
    handleGamesViewChange,
    handleCoinsSynced,
    handleFilesMutated,
    handleStorySave,
    handleGrokbotNotify,
    handleStoryNotify,
    handleFinderNotify,
    handlePersonalizeNotify,
    handleControlCenterNotify,
    handleCloseControlCenter,
    handleToggleNightWarmth,
    handleToggleReadAloud,
    handleSetMacKeyboardMode,
    handleToggleMacKeyboardMode,
    notifyGameIframeTheme,
    handleChangePersonalizeTheme,
    handleChangeVisualTheme,
    handleChangeWallpaper,
    handleBuddyInfoChange,
    handleUnifiedPrint,
    bedtimeOverridden,
    effectiveTimeUp,
    effectiveBedtime,
    screenTimeBlockedRef,
    shellAllowed,
    openShellApp,
    openFinderAt,
    openControlCenter,
    handleOpenControllers,
    toggleControlCenter,
    launchApp,
    handleOpenOfficeApp,
    handleCurriculumChange,
    handleCurriculumUpdated,
    handleCurriculumCoins,
    openCurriculumTarget,
    handleLaunchAssignment,
    handleLaunchChecklistItem,
    handleCurriculumOpenApp,
  };
}

export type ShellCore = ReturnType<typeof useShellCore>;
