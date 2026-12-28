import React, { Suspense, useCallback, useMemo } from 'react';
import type {
  AppManifest,
  DeskFileEntry,
  DeskFolder,
  PickerProfile,
} from '@xploreos/shared';
import {
  DEFAULT_VISUAL_THEME,
  SHELL_APP_SLUGS,
  resolveVisualTheme,
} from '@xploreos/shared';
import {
  BookOpen,
  Camera,
  Clock,
  Compass,
  FileText,
  Folder,
  FolderPlus,
  Gamepad2,
  LayoutGrid,
  Magnet,
  Mail,
  Monitor,
  Palette,
  PenLine,
  ShoppingBag,
} from 'lucide-react';
import { MacWindow } from '../components/MacWindow';
import type { DesktopIconKind } from '../components/TactileIcon';
import { XploreLogo } from '../components/XploreLogo';
import type { SwitcherEntry } from '../components/CmdTabSwitcher';
import { parseSlideDeckJson } from '../utils/slide-deck';
import {
  createDeskFolder,
  focusExternalWindow,
  resolveAppEntryUrl,
  setShellProfileId,
  trashDeskFile,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import {
  BUILTIN_CURRICULUM_APP_SLUGS,
  isBuiltinCurriculumAppSlug,
} from '../utils/curriculum-api';
import {
  type CurriculumWindowId,
  type AppWindowId,
  CURRICULUM_WINDOWS,
  preloadFinder,
  preloadEducationCenter,
  preloadClassroom,
  preloadWriter,
  preloadSlideStudio,
  preloadSketch,
  preloadClock,
  preloadPreview,
  preloadMail,
  preloadGrokbot,
  preloadApps,
  preloadGames,
  preloadStore,
  WindowLazyFallback,
  rememberSession,
  readStoredVisualTheme,
  writeStoredVisualTheme,
  readStoredWallpaper,
  writeStoredWallpaper,
  resolveThemeWallpaper,
  FinderDockSvg,
  EducationCenterDockSvg,
} from '../components/shell-lazy';
import { usePerfProbe } from './usePerfProbe';
import { useShellBootstrap } from './useShellBootstrap';
import { useGlobalShortcuts } from './useGlobalShortcuts';
import { useOsFeatures } from './useOsFeatures';
import { useShellCore } from './useShellCore';
import type { SpotlightQuickAction } from '../utils/spotlight-engine';
import { startStudyTimer } from '../utils/study-timer';

export function useShellController() {
  const core = useShellCore();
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
    classroomRefreshNonce,
    setEducationCenterRefreshNonce,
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
  } = core;

  usePerfProbe(desktopMarqueeRafRef);

  const osFeatures = useOsFeatures({
    openWindows,
    minimizedWindows,
    windowOrder,
    setMinimizedWindows,
    setFullscreenWindow,
    openOrFocus,
    showToast,
  });
  notificationSinkRef.current = osFeatures.recordNotification;
  studyFocusSuppressRef.current = osFeatures.studyFocusMode;

  const boot = useShellBootstrap(core);
  bootstrapRef.current.syncBootstrap = boot.syncBootstrap;
  const { emitKidActivityHeartbeat, emitKidActivityHeartbeatRef } = boot;

  // Unified Cmd+Tab Switcher Entries (Built-in MacWindows + External Sway Wayland Windows)
  const switcherEntries: SwitcherEntry[] = useMemo(() => {
    const labelFor = (id: AppWindowId): string => {
      if (id === 'finder') return `Finder`;
      if (id === 'education-center') return 'Education Center';
      if (id === 'classroom') return `${aiDisplayName} Classroom`;
      if (id === 'apps') return 'Apps';
      if (id === 'games') return 'Games';
      if (id === 'store') return 'Reward Store';
      if (id === 'writer') return 'Xplore Docs';
      if (id === 'slides') return 'Slide Studio';
      if (id === 'sketch') return 'Xplore Sketch';
      if (id === 'clock') return 'Xplore Clock';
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
    osFeatures.setShowWindowMenu(false);
    osFeatures.setShowNotifications(false);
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
    if (tuxPaint && tuxPaint.runner === 'flatpak' && capabilities.hasNativeFlatpak) {
      void launchApp(tuxPaint);
      return;
    }
    preloadSketch();
    handleDockToggle('sketch', SHELL_APP_SLUGS.paint);
  };

  const handleSpotlightQuickAction = useCallback(
    (action: SpotlightQuickAction) => {
      switch (action.id) {
        case 'open-sketch':
          preloadSketch();
          openOrFocus('sketch');
          break;
        case 'open-clock':
          preloadClock();
          openOrFocus('clock');
          break;
        case 'start-timer':
          preloadClock();
          startStudyTimer(action.minutes ?? 10, `${action.minutes ?? 10}m Study Timer`);
          openOrFocus('clock');
          showToast(`Started ${action.minutes ?? 10}-minute study timer!`);
          break;
        case 'mission-control':
          osFeatures.setShowMissionControl(true);
          break;
        case 'screenshot':
          osFeatures.setShowScreenSnap(true);
          break;
        case 'new-story':
          preloadWriter();
          openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
          setWriterFileAction({ action: 'new', nonce: Date.now() });
          break;
        case 'new-slides':
          preloadSlideStudio();
          openOrFocus('slides');
          setSlidesFileAction({ action: 'new', nonce: Date.now() });
          break;
        case 'tile-left':
          if (focusedWindowRef.current) osFeatures.dispatchWindowLayout(focusedWindowRef.current, 'left');
          break;
        case 'tile-right':
          if (focusedWindowRef.current) osFeatures.dispatchWindowLayout(focusedWindowRef.current, 'right');
          break;
        case 'toggle-warm-light':
          handleToggleNightWarmth();
          break;
        case 'toggle-notifications':
          osFeatures.toggleNotifications();
          break;
        case 'ask-compass':
          preloadGrokbot();
          openOrFocus('grokbot');
          if (action.prompt) showToast(`Ask ${aiDisplayName}: ${action.prompt}`);
          break;
      }
    },
    [
      aiDisplayName,
      focusedWindowRef,
      handleToggleNightWarmth,
      openOrFocus,
      openShellApp,
      osFeatures,
      setSlidesFileAction,
      setWriterFileAction,
      showToast,
    ]
  );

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
      id: 'classroom',
      label: 'Classroom',
      testId: 'dock-icon-classroom',
      icon: (
        <BookOpen
          size={21}
          strokeWidth={1.85}
          color={visualTheme === 'obsidian' || visualTheme === 'xplore' ? '#10B981' : 'currentColor'}
        />
      ),
      running: openWindows.includes('classroom'),
      minimized: minimizedWindows.includes('classroom'),
      onPreload: preloadClassroom,
      onClick: () => handleDockToggle('classroom'),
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
      icon: (
        <Gamepad2
          size={22}
          strokeWidth={1.75}
          color={visualTheme === 'obsidian' || visualTheme === 'xplore' ? '#38BDF8' : 'currentColor'}
        />
      ),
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
      icon: (
        <ShoppingBag
          size={21}
          strokeWidth={1.75}
          color={visualTheme === 'xplore' ? '#F97316' : visualTheme === 'obsidian' ? '#F59E0B' : 'currentColor'}
        />
      ),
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
      icon: (
        <PenLine
          size={21}
          strokeWidth={1.75}
          color={visualTheme === 'xplore' ? '#38BDF8' : visualTheme === 'obsidian' ? '#E5C07B' : 'currentColor'}
        />
      ),
      running: openWindows.includes('writer'),
      minimized: minimizedWindows.includes('writer'),
      onPreload: preloadWriter,
      onClick: () => handleDockToggle('writer', SHELL_APP_SLUGS.storyWriter),
      allowed: shellAllowed(SHELL_APP_SLUGS.storyWriter),
    },
    {
      id: 'paint',
      label: 'Sketch',
      testId: 'dock-icon-paint',
      icon: (
        <Palette
          size={21}
          strokeWidth={1.75}
          color={visualTheme === 'xplore' ? '#F97316' : visualTheme === 'obsidian' ? '#E5C07B' : 'currentColor'}
        />
      ),
      running: openWindows.includes('sketch'),
      minimized: minimizedWindows.includes('sketch'),
      onPreload: preloadSketch,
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

  if (openWindows.includes('clock')) {
    dockItems.push({
      id: 'clock',
      label: 'Clock',
      testId: 'dock-icon-clock',
      icon: (
        <Clock
          size={21}
          strokeWidth={1.75}
          color={visualTheme === 'obsidian' || visualTheme === 'xplore' ? '#38BDF8' : 'currentColor'}
        />
      ),
      running: true,
      minimized: minimizedWindows.includes('clock'),
      onPreload: preloadClock,
      onClick: () => handleDockToggle('clock'),
      allowed: true,
    });
  }

  if (openWindows.includes('xplore-preview')) {
    dockItems.push({
      id: 'xplore-preview',
      label: 'XplorePreview',
      testId: 'dock-icon-xplore-preview',
      icon: (
        <FileText
          size={21}
          strokeWidth={1.75}
          color={visualTheme === 'obsidian' || visualTheme === 'xplore' ? '#38BDF8' : 'currentColor'}
        />
      ),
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
      : focusedWindow === 'classroom'
        ? `${aiDisplayName} Classroom`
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
              : focusedWindow === 'sketch'
                ? 'Xplore Sketch'
                : focusedWindow === 'clock'
                  ? 'Xplore Clock'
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
    })();
  };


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

  const softwareDimOpacity =
    deviceControls.mode === 'linux' || deviceControls.brightnessPercent >= 99
      ? 0
      : Number((0.45 * (1 - (Math.max(15, deviceControls.brightnessPercent) - 15) / 85)).toFixed(3));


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
        persistProfileId={activeChild?.id}
        layoutCommand={osFeatures.windowLayoutCommands[id] ?? null}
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
            profileId={activeChild?.id ?? ""}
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


  useGlobalShortcuts({
    isWebDemo: capabilities.isWebDemo,
    phase,
    phaseRef,
    screenTime,
    screenTimeBlockedRef,
    freeExploreMode,
    showSpotlight,
    showSpotlightRef,
    cmdTabOpen,
    cmdTabIndex,
    switcherEntries,
    focusedWindow,
    focusedWindowRef,
    desktopIcons,
    selectedDesktopIcons,
    setBrowserGamepadNames,
    setShowSpotlight,
    setShowControlCenter,
    setShowSystemMenu,
    setShowFileMenu,
    setActivePreviewMenu,
    setActiveEducationMenu,
    setDesktopContextMenu,
    setSelectedDesktopIcons,
    setCmdTabOpen,
    setCmdTabIndex,
    setSleepCurtain,
    setFullscreenWindow,
    setShowWindowMenu: osFeatures.setShowWindowMenu,
    setShowMissionControl: osFeatures.setShowMissionControl,
    setShowNotifications: osFeatures.setShowNotifications,
    setShowScreenSnap: osFeatures.setShowScreenSnap,
    dispatchWindowLayout: osFeatures.dispatchWindowLayout,
    closeWindow,
    minimizeWindow,
    confirmSwitcherEntry,
    toggleWindowFullscreen,
    handleUnifiedPrint,
    showToast,
  });

  return {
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
    openWindows,
    setOpenWindows,
    minimizedWindows,
    setMinimizedWindows,
    windowOrder,
    setWindowOrder,
    focusedWindow,
    externalWindows,
    setExternalWindows,
    dictation,
    setDictation,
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
    focusedWindowRef,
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
    classroomRefreshNonce,
    setEducationCenterRefreshNonce,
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
    focusWindow,
    openOrFocus,
    handleInsertUninsertedToCompass,
    handleWindowSnapOrMaximize,
    fullscreenWindow,
    setFullscreenWindow,
    toggleWindowFullscreen,
    minimizeWindow,
    closeWindow,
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
    syncBootstrap,
    emitKidActivityHeartbeat,
    emitKidActivityHeartbeatRef,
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
    switcherEntries,
    confirmSwitcherEntry,
    desktopIcons,
    handleDesktopPointerDown,
    handleDesktopPointerMove,
    handleDesktopPointerUp,
    handleDesktopContextMenu,
    handleOpenDocumentInWriter,
    handleOpenPdfInPreview,
    handleSendToStoryWriter,
    handleDockTrashDrop,
    visibleCatalogApps,
    spotlightResults,
    handleDockToggle,
    handlePaintDockClick,
    dockItems,
    curriculumDockIcons,
    activeMenuTitle,
    zIndexFor,
    enterChild,
    activeGameEntryUrl,
    remainingMin,
    battPct,
    battCharging,
    battLow,
    softwareDimOpacity,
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
    vpW,
    vpH,
    safeLeftMin,
    safeRightGutter,
    educationCenterSafeLeft,
    curriculumSpawns,
    ...osFeatures,
    handleSpotlightQuickAction,
    renderCurriculumWindow,
  };
}

export type ShellController = ReturnType<typeof useShellController>;

