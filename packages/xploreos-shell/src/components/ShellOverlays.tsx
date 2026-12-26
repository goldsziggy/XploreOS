import React from 'react';
import type {
  ScreenTimeGrantKind,
} from '@xploreos/shared';
import {
  GraduationCap,
  Mic,
  Moon,
  Play,
  Search,
  ShoppingBag,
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
  } = useShell();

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
            background:
              visualTheme === 'xplore' || visualTheme === 'obsidian'
                ? 'rgba(16, 22, 31, 0.96)'
                : 'var(--xplore-surface-elevated)',
            color: 'var(--xplore-text-primary)',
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
