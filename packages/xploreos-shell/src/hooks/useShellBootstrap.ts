import { useCallback, useEffect, useRef } from 'react';
import type {
  AgeTheme,
  PickerProfile,
  VisualTheme,
} from '@xploreos/shared';
import {
  DEFAULT_VISUAL_THEME,
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  resolveVisualTheme,
  themeCssVars,
} from '@xploreos/shared';
import {
  fetchBootstrap,
  fetchPickerProfiles,
  normalizeDeviceControls,
  postPresence,
  selectChildSession,
  sendKidActivityHeartbeat,
  setShellProfileId,
} from '../utils/api';
import {
  uiSfx,
} from '../utils/sound-fx';
import {
  buildKidActivityHeartbeat,
  type ActiveWorksheetInfo,
} from '../utils/activity-heartbeat';
import {
  CURRICULUM_APP_TITLES,
} from '../utils/curriculum-api';
import { rememberSession, readStoredVisualTheme, writeStoredVisualTheme, readStoredWallpaper, writeStoredWallpaper, resolveThemeWallpaper } from '../components/shell-lazy';

import type { ShellCore } from './useShellCore';

import { useShellEventStream } from './useShellEventStream';
import { useShellGameBridge } from './useShellGameBridge';

export function useShellBootstrap(ctx: ShellCore) {
  const {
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
    setFrozenOverlayMinimized,
    unreadMailCount,
    setUnreadMailCount,
    openWindows,
    focusedWindow,
    fullscreenWindow,
    setExternalWindows,
    applyIncomingDictationState,
    setTelemetrySnapshot,
    visualTheme,
    setVisualTheme,
    setWallpaper,
    setMacKeyboardMode,
    reducedTransparency,
    setBootReady,
    setAiConfig,
    setGrokbotDisplayName,
    aiDisplayName,
    activeGame,
    setGameProgress,
    gamesWindowTitle,
    writerWindowTitle,
    slidesWindowTitle,
    previewTarget,
    activePreviewWorksheet,
    activePreviewWorksheetRef,
    lastInteractionAtRef,
    previewWindowTitle,
    educationCenterNavState,
    phase,
    activeChild,
    setActiveChild,
    setPickerProfiles,
    setMustChangePin,
    setScreenTime,
    setChildAccess,
    setUnreadByChild,
    phaseRef,
    activeChildRef,
    ageTheme,
    setDeviceControls,
    setGamepadsState,
    finderFolder,
    grokbotDisplayNameRef,
    refreshDeskList,
    screenTimeBlockedRef,
  } = ctx;

  const bootstrapInFlightRef = useRef<{ key: string; promise: Promise<void> } | null>(null);
  const lastBootstrapAtRef = useRef<number>(0);
  const lastBootstrapKeyRef = useRef<string>('');

  const syncBootstrap = useCallback(async (opts?: { force?: boolean }) => {
    const profileKey = `${phaseRef.current}:${activeChildRef.current?.id ?? ''}`;
    if (bootstrapInFlightRef.current && bootstrapInFlightRef.current.key === profileKey) {
      return bootstrapInFlightRef.current.promise;
    }
    if (
      !opts?.force &&
      lastBootstrapKeyRef.current === profileKey &&
      Date.now() - lastBootstrapAtRef.current < 1500
    ) {
      return;
    }

    const entry: { key: string; promise: Promise<void> } = {
      key: profileKey,
      promise: Promise.resolve(),
    };
    const run = (async () => {
      try {
        const data = await fetchBootstrap();
        if (!data) return;
        lastBootstrapAtRef.current = Date.now();
        lastBootstrapKeyRef.current = profileKey;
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
        if (data.dictation) applyIncomingDictationState(data.dictation);
        if (data.telemetry) setTelemetrySnapshot(data.telemetry);
        setBootReady(true);
      } finally {
        if (bootstrapInFlightRef.current === entry) {
          bootstrapInFlightRef.current = null;
        }
      }
    })();

    entry.promise = run;
    bootstrapInFlightRef.current = entry;
    return run;
  }, [applyIncomingDictationState]);

  // Picker profiles & initial cold-boot readiness signal (only fetch profiles when in picker phase)
  useEffect(() => {
    const fallbackTimer = window.setTimeout(() => setBootReady(true), 500);
    if (phase === 'picker') {
      void fetchPickerProfiles().then((res) => {
        if (!res.offline && res.profiles.length > 0) setPickerProfiles(res.profiles);
        setMustChangePin(res.mustChangePin);
        if (!res.offline) setUnreadByChild(res.unreadByChild);
        setBootReady(true);
      });
    }
    return () => window.clearTimeout(fallbackTimer);
  }, [phase]);

  // Sync reducedTransparency & fullscreen dataset attributes to root <html>
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.reducedTransparency = reducedTransparency ? 'true' : 'false';
  }, [reducedTransparency]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.hasFullscreen =
      phase === 'desk' && fullscreenWindow ? 'true' : 'false';
  }, [fullscreenWindow, phase]);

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

  // Active child hydration (single selectChildSession + deduped syncBootstrap + deferred desk VFS list)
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

    let cancelDeskIdle: (() => void) | null = null;
    const winWithIdle = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof winWithIdle.requestIdleCallback === 'function') {
      const idleId = winWithIdle.requestIdleCallback(() => void refreshDeskList(), { timeout: 400 });
      cancelDeskIdle = () => winWithIdle.cancelIdleCallback?.(idleId);
    } else {
      const timerId = window.setTimeout(() => void refreshDeskList(), 250);
      cancelDeskIdle = () => window.clearTimeout(timerId);
    }

    const presenceId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (screenTimeBlockedRef.current) return;
      void postPresence(true).then((next) => {
        if (next) setScreenTime(next);
      });
    }, 45_000);
    return () => {
      cancelDeskIdle?.();
      window.clearInterval(presenceId);
    };
  }, [phase, activeChild?.id, refreshDeskList, syncBootstrap]);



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
    const curWs = activePreviewWorksheetRef.current;
    const wsInfo: ActiveWorksheetInfo | null =
      curWs.id || curWs.title
        ? curWs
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
    activePreviewWorksheetRef,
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


  useShellEventStream(ctx, syncBootstrap);
  useShellGameBridge(ctx);

  return {
    syncBootstrap,
    emitKidActivityHeartbeat,
    emitKidActivityHeartbeatRef,
  };
}
