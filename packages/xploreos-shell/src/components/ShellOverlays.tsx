import React, { useCallback } from 'react';
import type {
  DeskFileEntry,
  ScreenTimeGrantKind,
} from '@xploreos/shared';
import {
  Moon,
} from 'lucide-react';
import {
  TimeUpOverlay,
} from '../components/TimeUpOverlay';
import {
  CmdTabSwitcher,
} from '../components/CmdTabSwitcher';
import {
  ContextMenu,
} from '../components/ContextMenu';
import { SpotlightOverlay } from './SpotlightOverlay';
import { MissionControlOverlay } from './MissionControlOverlay';
import { NotificationCenterDrawer } from './NotificationCenterDrawer';
import { ScreenSnapOverlay, ScreenSnapToast } from './ScreenSnapOverlay';
import { preloadClock, preloadSketch } from './shell-lazy';
import {
  extendChildTime,
  fetchDeskDocContent,
  resumeParentFrozenApp,
  setFirstParentPin,
  setParentFreeExplore,
  spendCoinsExtendTime,
  unlockParent,
} from '../utils/api';
import {
  uiSfx,
} from '../utils/sound-fx';


import { useShell } from '../context/ShellContext';

export const ShellOverlays: React.FC = () => {
  const {
    coins,
    setCoins,
    apps,
    freeExploreMode,
    setFreeExploreMode,
    bedtimeOverrideUntilMs,
    unlockedSlugs,
    setUnlockedSlugs,
    frozenSession,
    setFrozenSession,
    frozenOverlayMinimized,
    setFrozenOverlayMinimized,
    dictation,
    spotlightDictating,
    spotlightTalkStartedAtRef,
    setTodayCollapsed,
    todaySummary,
    visualTheme,
    setAppsFilter,
    desktopContextMenu,
    setDesktopContextMenu,
    showSpotlight,
    setShowSpotlight,
    spotlightQuery,
    setSpotlightQuery,
    sleepCurtain,
    setSleepCurtain,
    cmdTabOpen,
    setCmdTabOpen,
    cmdTabIndex,
    setPhase,
    activeChild,
    pickerProfiles,
    mustChangePin,
    setMustChangePin,
    setParentToken,
    screenTime,
    setScreenTime,
    nightWarmth,
    softwareDimOpacity,
    showToast,
    stopSpotlightDictation,
    startSpotlightDictation,
    openOrFocus,
    handleOpenEducationCenter,
    effectiveTimeUp,
    effectiveBedtime,
    openFinderAt,
    launchApp,
    switcherEntries,
    confirmSwitcherEntry,
    handleOpenDocumentInWriter,
    handleOpenPdfInPreview,
    spotlightResults,
    aiDisplayName,
    activeMenuTitle,
    desktopRootRef,
    focusedWindow,
    fullscreenWindow,
    closeWindow,
    showMissionControl,
    setShowMissionControl,
    showNotifications,
    setShowNotifications,
    notifications,
    clearNotifications,
    studyFocusMode,
    setStudyFocusMode,
    showScreenSnap,
    setShowScreenSnap,
    snapPreview,
    handleSnapSaved,
    dismissSnapPreview,
    setSketchInitialDataUrl,
    dispatchWindowLayout,
    tileTopTwoWindows,
    minimizeAllWindows,
    handleSpotlightQuickAction,
  } = useShell();

  const handleOpenSpotlightFile = useCallback(
    async (file: DeskFileEntry) => {
      if (file.extension === '.PDF') {
        handleOpenPdfInPreview(file);
      } else if (file.extension === '.DOC') {
        const content = await fetchDeskDocContent(file.folder, file.name, file.previewText, file.subpath);
        handleOpenDocumentInWriter(file, content || file.previewText || '');
      } else {
        openFinderAt(file.folder, file.name);
      }
    },
    [handleOpenDocumentInWriter, handleOpenPdfInPreview, openFinderAt]
  );

  if (!activeChild) return null;

  return (
    <>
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

      {/* Upgraded Spotlight (⌘ + Space): Keyboard Nav, Math, Units, Dictionary & Quick OS Commands */}
      {showSpotlight && (
        <SpotlightOverlay
          query={spotlightQuery}
          onQueryChange={setSpotlightQuery}
          visualTheme={visualTheme}
          aiDisplayName={aiDisplayName}
          coins={coins}
          freeExploreMode={freeExploreMode}
          unlockedSlugs={unlockedSlugs}
          matchedApps={spotlightResults.matchedApps}
          matchedFiles={spotlightResults.matchedFiles}
          dictation={dictation}
          spotlightDictating={spotlightDictating}
          spotlightTalkStartedAtRef={spotlightTalkStartedAtRef}
          onStartDictation={startSpotlightDictation}
          onStopDictation={stopSpotlightDictation}
          onClose={() => setShowSpotlight(false)}
          onOpenEducationCenter={() => handleOpenEducationCenter({ refresh: true })}
          onOpenRewardStore={() => openOrFocus('store')}
          onLaunchApp={(app) => void launchApp(app)}
          onOpenFile={handleOpenSpotlightFile}
          onQuickAction={handleSpotlightQuickAction}
          onNotify={showToast}
        />
      )}

      {/* Mission Control Window Overview (⌃↑) */}
      <MissionControlOverlay
        open={showMissionControl}
        entries={switcherEntries}
        focusedWindow={focusedWindow}
        fullscreenWindow={fullscreenWindow}
        onFocusEntry={confirmSwitcherEntry}
        onCloseBuiltin={closeWindow}
        onTileBuiltin={dispatchWindowLayout}
        onTileSideBySide={tileTopTwoWindows}
        onMinimizeAll={minimizeAllWindows}
        onClose={() => setShowMissionControl(false)}
      />

      {/* Persistent Notification Center & Study Focus Drawer */}
      <NotificationCenterDrawer
        open={showNotifications}
        notifications={notifications}
        studyFocusMode={studyFocusMode}
        onToggleStudyFocus={() => setStudyFocusMode((v) => !v)}
        onClearAll={clearNotifications}
        onOpenClock={() => {
          preloadClock();
          openOrFocus('clock');
        }}
        onClose={() => setShowNotifications(false)}
      />

      {/* Xplore Snap Screenshot Overlay (⌘⇧4) & Quick Preview Toast */}
      <ScreenSnapOverlay
        open={showScreenSnap}
        desktopRootRef={desktopRootRef}
        childName={activeChild.displayName}
        focusedTitle={activeMenuTitle}
        visualTheme={visualTheme}
        onClose={() => setShowScreenSnap(false)}
        onSaved={handleSnapSaved}
      />
      <ScreenSnapToast
        preview={snapPreview}
        onOpenFinder={() => {
          const file = snapPreview?.filename;
          dismissSnapPreview();
          openFinderAt('My Art', file ?? null);
        }}
        onOpenSketch={() => {
          const url = snapPreview?.dataUrl ?? null;
          dismissSnapPreview();
          setSketchInitialDataUrl(url);
          preloadSketch();
          openOrFocus('sketch');
        }}
        onDismiss={dismissSnapPreview}
      />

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
      {/* Software Dim Overlay (mock/non-Linux only; zero full-viewport CSS filter) */}
      {softwareDimOpacity > 0 && (
        <div
          data-testid="software-brightness-overlay"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 199,
            background: `rgba(0, 0, 0, ${softwareDimOpacity})`,
          }}
        />
      )}
      {/* Non-Blocking Night Warmth Overlay (plain alpha — avoids full-viewport mix-blend-mode readback) */}
      {nightWarmth && (
        <div
          data-testid="cozy-warm-light-overlay"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 200,
            background: 'rgba(245, 158, 11, 0.11)',
          }}
        />
      )}
    </>
  );
};
