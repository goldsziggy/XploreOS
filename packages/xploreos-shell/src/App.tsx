import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivePlaySession,
  AgeTheme,
  AppManifest,
  DeskFileEntry,
  DeskFolder,
  DeviceControlsState,
  HardwareOsdKind,
  PickerProfile,
  ScreenTimeGrantKind,
  ScreenTimeStatus,
  ShellWsEvent,
  SystemPolicies,
} from '@xploreos/shared';
import { SHELL_APP_SLUGS, THEME_TOKENS, themeCssVars } from '@xploreos/shared';
import './styles/tactile.css';
import './styles/themes.css';
import { MacWindow } from './components/MacWindow';
import { TactileDesktopIcon, TactileDockIcon } from './components/TactileIcon';
import { ControlCenter } from './components/ControlCenter';
import { ParentMode } from './components/ParentMode';
import { PictureMap, type MapPlace } from './components/PictureMap';
import { DailyChecklist } from './components/DailyChecklist';
import { ProfilePicker } from './components/ProfilePicker';
import { TimeUpOverlay } from './components/TimeUpOverlay';
import { StoryWriter, type ActiveWritingPrompt, type ExternalStoryDoc } from './apps/StoryWriter';
import { XploreFinder } from './apps/XploreFinder';
import { ClubhouseMail } from './apps/ClubhouseMail';
import { GrokbotPal } from './apps/GrokbotPal';
import {
  AGENT_HTTP,
  AGENT_WS,
  DEFAULT_POLICIES,
  FALLBACK_APPS,
  FALLBACK_DESK_FILES,
  FALLBACK_DEVICE_CONTROLS,
  agentFetch,
  extendChildTime,
  fetchBootstrap,
  fetchDeskDocContent,
  fetchDeskFiles,
  fetchDeviceControls,
  fetchKidMail,
  fetchPickerProfiles,
  normalizeDeviceControls,
  postPresence,
  selectChildSession,
  setFirstParentPin,
  setShellProfileId,
  unlockParent,
  postTts,
  resolveAppEntryUrl,
  resolveLoopbackUrl,
  saveKidStory,
  speakBrowserTts,
  trashDeskFile,
} from './utils/api';
import { uiSfx } from './utils/sound-fx';

type AppWindowId = 'finder' | 'writer' | 'mail' | 'grokbot' | 'active-game';
type LaunchpadFilter = 'all' | 'learn' | 'create' | 'play';
type ShellPhase = 'picker' | 'desk' | 'parent';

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
    // A broken session falls back to the picker.
  }
  return { phase: 'picker', child: null };
}

function rememberSession(phase: ShellPhase, child: PickerProfile | null): void {
  sessionStorage.setItem('xploreos.session', JSON.stringify({ phase, child }));
}

function tierAccentBg(tier: AppManifest['economyTier']): string {
  if (tier === 'learn') return '#1F9E59';
  if (tier === 'create') return '#2378D8';
  return '#6D39CC';
}

function appBadgeText(app: AppManifest): string {
  if (app.slug === 'grokbot-pal') return '✨ AI BUDDY';
  if (app.economyTier === 'play') return `${app.unlockCostCoins || 20} COINS`;
  if (app.economyTier === 'learn') return `+${app.earnCoinsPer15Min || 15} COINS`;
  return 'CREATE';
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatBuddyTitle(name: string): string {
  const clean = (name || 'Sparky').trim();
  return /ai\s*buddy/i.test(clean) ? clean : `${clean} AI Buddy`;
}

export const App: React.FC = () => {
  // Authoritative Piggy Bank & System State
  const [coins, setCoins] = useState<number>(45);
  const [level, setLevel] = useState<number>(4);
  const [xpProgress, setXpProgress] = useState<number>(62);
  const [apps, setApps] = useState<AppManifest[]>(FALLBACK_APPS);
  const [policies, setPolicies] = useState<SystemPolicies>(DEFAULT_POLICIES);
  const [unlockedSlugs, setUnlockedSlugs] = useState<string[]>([]);
  const [frozenSession, setFrozenSession] = useState<ActivePlaySession | null>(null);
  const [frozenOverlayMinimized, setFrozenOverlayMinimized] = useState<boolean>(false);
  const [unreadMailCount, setUnreadMailCount] = useState<number>(1);
  const [deskFiles, setDeskFiles] = useState<DeskFileEntry[]>(FALLBACK_DESK_FILES);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [clockText, setClockText] = useState<string>(() => formatClock(new Date()));

  // Window & UI State (Sparky AI Buddy center-stage with Story Writer & Finder ready beside it)
  const [openWindows, setOpenWindows] = useState<AppWindowId[]>([]);
  const [focusedWindow, setFocusedWindow] = useState<AppWindowId>('grokbot');
  const [grokbotDisplayName, setGrokbotDisplayName] = useState<string>('Sparky');
  const [grokbotEnabled, setGrokbotEnabled] = useState<boolean>(true);
  const [grokbotRefreshNonce, setGrokbotRefreshNonce] = useState<number>(0);
  const [grokbotCelebrationNonce, setGrokbotCelebrationNonce] = useState<number>(0);
  const [activeGame, setActiveGame] = useState<AppManifest | null>(null);
  const [rattlingSlug, setRattlingSlug] = useState<string | null>(null);
  const [toastBanner, setToastBanner] = useState<string | null>(null);
  const [selectedDesktopIcon, setSelectedDesktopIcon] = useState<string | null>(null);
  const [hoveredDockIdx, setHoveredDockIdx] = useState<number | null>(null);
  const [trashDockDropActive, setTrashDockDropActive] = useState<boolean>(false);

  // Overlays & System Menus
  const [showLaunchpad, setShowLaunchpad] = useState<boolean>(false);
  const [launchpadFilter, setLaunchpadFilter] = useState<LaunchpadFilter>('all');
  const [showSpotlight, setShowSpotlight] = useState<boolean>(false);
  const [spotlightQuery, setSpotlightQuery] = useState<string>('');
  const [showStarMenu, setShowStarMenu] = useState<boolean>(false);
  const [activeSystemModal, setActiveSystemModal] = useState<'about' | 'sleep' | 'parent-lock' | null>(null);
  const [phase, setPhase] = useState<ShellPhase>(() => readStoredSession().phase);
  const [activeChild, setActiveChild] = useState<PickerProfile | null>(() => readStoredSession().child);
  const [pickerProfiles, setPickerProfiles] = useState<PickerProfile[]>(OFFLINE_PROFILES);
  const [mustChangePin, setMustChangePin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [parentToken, setParentToken] = useState<string | null>(null);
  const [screenTime, setScreenTime] = useState<ScreenTimeStatus | null>(null);
  const [childAccess, setChildAccess] = useState<{ restricted: boolean; slugs: string[] } | null>(null);
  const [unreadByChild, setUnreadByChild] = useState<Record<string, number>>({});
  const [showMap, setShowMap] = useState(false);
  const phaseRef = useRef<ShellPhase>(phase);
  phaseRef.current = phase;
  const activeChildRef = useRef<PickerProfile | null>(activeChild);
  activeChildRef.current = activeChild;
  const shellAllowedRef = useRef<(slug: string) => boolean>(() => true);
  const ageTheme: AgeTheme = activeChild?.theme ?? 'explorers';

  // Quick Settings & Device Controls State
  const [deviceControls, setDeviceControls] = useState<DeviceControlsState>(FALLBACK_DEVICE_CONTROLS);
  const deviceControlsRef = useRef(deviceControls);
  deviceControlsRef.current = deviceControls;
  const [showControlCenter, setShowControlCenter] = useState<boolean>(false);
  const [controlCenterSection, setControlCenterSection] = useState<'default' | 'wifi'>('default');
  const [controlCenterNonce, setControlCenterNonce] = useState<number>(0);
  const [cozyWarmLight, setCozyWarmLight] = useState<boolean>(false);
  const [hardwareOsd, setHardwareOsd] = useState<{
    kind: HardwareOsdKind;
    controls: DeviceControlsState;
  } | null>(null);
  const quickSettingsTriggerRef = useRef<HTMLDivElement | null>(null);
  const showControlCenterRef = useRef<boolean>(false);
  showControlCenterRef.current = showControlCenter;
  const osdTimerRef = useRef<number | null>(null);

  // Cross-app coordination state
  const [finderFolder, setFinderFolder] = useState<DeskFolder>('My Stories');
  const [finderFolderNonce, setFinderFolderNonce] = useState<number>(0);
  const [finderPreselect, setFinderPreselect] = useState<string | null>(null);
  const [filesRefreshNonce, setFilesRefreshNonce] = useState<number>(0);
  const [mailRefreshNonce, setMailRefreshNonce] = useState<number>(0);
  const [externalStoryDoc, setExternalStoryDoc] = useState<ExternalStoryDoc | null>(null);
  const [activeWritingPrompt, setActiveWritingPrompt] = useState<ActiveWritingPrompt | null>(null);

  // Refs for WebSocket & milestone deduplication
  const wsConnectedRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);
  const pendingMilestoneTimerRef = useRef<number | null>(null);
  const recentLocalCoinSyncRef = useRef<{ balance: number; at: number } | null>(null);
  const lastFanfareAtRef = useRef<number>(0);
  const grokbotDisplayNameRef = useRef<string>('Sparky');

  const showToast = useCallback((message: string, durationMs = 3600) => {
    setToastBanner(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastBanner(null), durationMs);
  }, []);

  const triggerHardwareOsd = useCallback((kind: HardwareOsdKind, controls: DeviceControlsState) => {
    setHardwareOsd({ kind, controls });
    if (osdTimerRef.current !== null) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => {
      osdTimerRef.current = null;
      setHardwareOsd(null);
    }, 1700);
  }, []);

  const refreshDeskList = useCallback(async () => {
    const { files } = await fetchDeskFiles();
    setDeskFiles(files);
  }, []);

  const syncBootstrap = useCallback(async () => {
    const data = await fetchBootstrap();
    if (!data) return;
    setCoins(data.balance);
    if (data.piggyBank) {
      setLevel(data.piggyBank.level);
      setXpProgress(data.piggyBank.xpProgress);
    }
    if (Array.isArray(data.apps)) {
      setApps(data.apps);
    }
    if (data.policies) setPolicies(data.policies);
    if (data.screenTime) setScreenTime(data.screenTime);
    if (typeof data.mustChangePin === 'boolean') setMustChangePin(data.mustChangePin);
    if (data.profile) {
      setChildAccess({
        restricted: Boolean(data.profile.appsRestricted),
        slugs: data.profile.allowedAppSlugs ?? [],
      });
      setActiveChild((prev) =>
        prev
          ? {
              ...prev,
              displayName: data.profile?.displayName ?? prev.displayName,
              avatarUrl: data.profile?.avatarUrl ?? prev.avatarUrl,
              theme: data.profile?.theme ?? prev.theme,
            }
          : prev
      );
    }
    setFrozenSession(data.frozenSession ?? null);
    if (data.frozenSession) setFrozenOverlayMinimized(false);
    setUnlockedSlugs(Array.isArray(data.unlockedSlugs) ? data.unlockedSlugs : []);
    if (typeof data.unreadMailCount === 'number') setUnreadMailCount(data.unreadMailCount);
    if (data.grokbot) {
      setGrokbotEnabled(data.grokbot.enabled);
      if (data.grokbot.displayName) {
        setGrokbotDisplayName(data.grokbot.displayName);
        grokbotDisplayNameRef.current = data.grokbot.displayName;
      }
    }
    if (data.deviceControls) {
      setDeviceControls(normalizeDeviceControls(data.deviceControls));
    }
  }, []);

  // Initial bootstrap + clock timer. A fresh browser session starts at the picker.
  useEffect(() => {
    const clockId = window.setInterval(() => setClockText(formatClock(new Date())), 15000);
    return () => window.clearInterval(clockId);
  }, []);

  useEffect(() => {
    void fetchPickerProfiles().then((result) => {
      if (!result.offline && result.profiles.length > 0) setPickerProfiles(result.profiles);
      setMustChangePin(result.mustChangePin);
      if (!result.offline) setUnreadByChild(result.unreadByChild);
    });
  }, [phase]);

  useEffect(() => {
    const theme = phase === 'desk' ? ageTheme : 'explorers';
    const root = document.documentElement;
    root.dataset.ageTheme = theme;
    for (const [key, value] of Object.entries(themeCssVars(theme))) {
      root.style.setProperty(key, value);
    }
  }, [ageTheme, phase]);

  useEffect(() => {
    if (phase !== 'desk' || !activeChild) return;
    setShellProfileId(activeChild.id);
    void selectChildSession(activeChild.id).then((result) => {
      if (result.screenTime) setScreenTime(result.screenTime);
    });
    void syncBootstrap();
    void refreshDeskList();
    void fetchKidMail().then((mail) => setUnreadMailCount(mail.unreadCount));
    void fetchDeviceControls().then(({ controls, offline }) => {
      if (!offline) setDeviceControls(controls);
    });
    const presenceId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void postPresence(true).then((next) => {
        if (next) setScreenTime(next);
      });
    }, 20000);
    return () => window.clearInterval(presenceId);
  }, [phase, activeChild?.id, syncBootstrap, refreshDeskList]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void postPresence(false);
        return;
      }
      // Wake returns to the same child. Parent Mode asks for the PIN again.
      if (phaseRef.current === 'parent') setParentToken(null);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const openControlCenter = useCallback((section: 'default' | 'wifi' = 'default') => {
    setShowLaunchpad(false);
    setShowSpotlight(false);
    setShowStarMenu(false);
    setControlCenterSection(section);
    setControlCenterNonce((n) => n + 1);
    setShowControlCenter(true);
  }, []);

  const toggleControlCenter = useCallback(() => {
    setShowStarMenu(false);
    setShowSpotlight(false);
    setControlCenterSection('default');
    setControlCenterNonce((n) => n + 1);
    setShowControlCenter((prev) => !prev);
  }, []);

  const shellAllowed = useCallback((slug: string) => {
    if (!childAccess?.restricted) return true;
    return childAccess.slugs.includes(slug);
  }, [childAccess]);
  shellAllowedRef.current = shellAllowed;

  const openOrFocus = useCallback((id: AppWindowId) => {
    setShowLaunchpad(false);
    setShowSpotlight(false);
    setShowStarMenu(false);
    setShowControlCenter(false);
    setOpenWindows((prev) => (prev.includes(id) ? prev : [...prev, id]));
    setFocusedWindow(id);
  }, []);

  const openShellApp = useCallback(
    (slug: string, id: AppWindowId, before?: () => void) => {
      if (screenTime?.timeUp || screenTime?.bedtimeActive) return;
      if (!shellAllowed(slug)) {
        uiSfx.lockedRattle();
        showToast('A grown-up turned this off.');
        return;
      }
      before?.();
      openOrFocus(id);
    },
    [openOrFocus, screenTime?.bedtimeActive, screenTime?.timeUp, shellAllowed, showToast]
  );

  useEffect(() => {
    if (!childAccess?.restricted) return;
    setOpenWindows((prev) =>
      prev.filter((id) => {
        if (id === 'finder') {
          const finderOn = childAccess.slugs.includes(SHELL_APP_SLUGS.finder);
          const paintOn = childAccess.slugs.includes(SHELL_APP_SLUGS.paint) && finderFolder === 'My Art';
          return finderOn || paintOn;
        }
        const slug = id === 'writer' ? SHELL_APP_SLUGS.storyWriter : id === 'mail' ? SHELL_APP_SLUGS.mail : null;
        return !slug || childAccess.slugs.includes(slug);
      })
    );
  }, [childAccess, finderFolder]);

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

  // Live Auto-Reconnecting WebSocket to ws://127.0.0.1:4000/ws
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
        setWsConnected(true);
        syncBootstrap();
      };

      ws.onclose = () => {
        wsConnectedRef.current = false;
        setWsConnected(false);
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2200);
        }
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
            // Cancel pending XPLOREOS_MILESTONE fallback POST since backend already minted & broadcast!
            if (pendingMilestoneTimerRef.current !== null) {
              window.clearTimeout(pendingMilestoneTimerRef.current);
              pendingMilestoneTimerRef.current = null;
            }
            setCoins(msg.balance);
            const computedLevel = Math.max(1, Math.floor(msg.balance / 25) + 1);
            setLevel(computedLevel);
            setXpProgress(Math.min(100, Math.max(8, (msg.balance % 25) * 4)));

            const recent = recentLocalCoinSyncRef.current;
            const isDuplicateLocal = recent && recent.balance === msg.balance && Date.now() - recent.at < 1200;
            if (!isDuplicateLocal) {
              if (msg.delta > 0) {
                lastFanfareAtRef.current = Date.now();
                uiSfx.coinMintFanfare();
                const bannerText = `🎉 +${msg.delta} Magic Coins! ${msg.note ?? 'Great job!'}`;
                showToast(bannerText, 4000);
                if (msg.announceTts) {
                  speakBrowserTts(`Awesome! You earned ${msg.delta} Magic Coins! ${msg.note ?? ''}`);
                }
              } else if (msg.delta < 0) {
                const bannerText = `🪙 ${msg.delta} Coins (${msg.note ?? 'Piggy Bank updated'})`;
                showToast(bannerText, 3500);
                if (msg.announceTts) {
                  speakBrowserTts(msg.note ?? `Your piggy bank now has ${msg.balance} coins.`);
                }
              }
            }
            break;
          }
          case 'CATALOG_UPDATED': {
            syncBootstrap();
            showToast('✨ Launchpad apps updated!', 2600);
            break;
          }
          case 'MAIL_UPDATED': {
            const signedIn = activeChildRef.current?.id;
            if (typeof msg.unreadCount === 'number' && (!msg.profileId || msg.profileId === signedIn)) {
              setUnreadMailCount(msg.unreadCount);
            } else if (!msg.profileId) {
              fetchKidMail().then((m) => setUnreadMailCount(m.unreadCount));
            }
            if (msg.unreadByChild) setUnreadByChild(msg.unreadByChild);
            else {
              void fetchPickerProfiles().then((result) => {
                if (!result.offline) setUnreadByChild(result.unreadByChild);
              });
            }
            setMailRefreshNonce((n) => n + 1);
            break;
          }
          case 'PLAY_FROZEN': {
            setFrozenSession(msg.session);
            setFrozenOverlayMinimized(false);
            uiSfx.lockedRattle();
            showToast(`⏸️ ${msg.session.appTitle} is safely paused in memory!`, 4500);
            break;
          }
          case 'PLAY_RESUMED': {
            setFrozenSession(null);
            setFrozenOverlayMinimized(false);
            uiSfx.coinMintFanfare();
            showToast('🎉 Play time resumed! Your game is right where you left it!', 4500);
            syncBootstrap();
            break;
          }
          case 'SCREEN_BANNER': {
            uiSfx.coinMintFanfare();
            showToast(`📣 ${msg.message}`, 5500);
            if (msg.speakTts) {
              speakBrowserTts(msg.message);
            }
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
            showToast(`📝 New Story Quest: ${msg.title} (+${msg.rewardCoins} Coins!)`, 4500);
            break;
          }
          case 'FILES_UPDATED': {
            setFilesRefreshNonce((n) => n + 1);
            refreshDeskList();
            break;
          }
          case 'POLICIES_UPDATED': {
            setPolicies(msg.policies);
            setDeviceControls((prev) => ({
              ...prev,
              maxVolumePercent: msg.policies.maxVolumePercent,
              volumePercent: Math.min(prev.volumePercent, msg.policies.maxVolumePercent),
            }));
            showToast('🛡️ Parent updated bedtime & volume settings.', 3000);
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
              setPolicies((prev) =>
                prev.maxVolumePercent === nextControls.maxVolumePercent
                  ? prev
                  : { ...prev, maxVolumePercent: nextControls.maxVolumePercent }
              );
              if (msg.osd && (!showControlCenterRef.current || msg.osd === 'power')) {
                triggerHardwareOsd(msg.osd, nextControls);
                if (msg.osd === 'volume' && !nextControls.muted) {
                  uiSfx.hoverPop();
                } else if (msg.osd === 'power' && nextControls.acConnected) {
                  uiSfx.hoverPop();
                }
              }
            }
            break;
          }
          case 'GROKBOT_UPDATED': {
            setGrokbotRefreshNonce((n) => n + 1);
            if (typeof msg.coinsAwarded === 'number' && msg.coinsAwarded > 0) {
              setGrokbotCelebrationNonce((n) => n + 1);
              if (Date.now() - lastFanfareAtRef.current > 900) {
                lastFanfareAtRef.current = Date.now();
                uiSfx.coinMintFanfare();
                showToast(
                  `✨ +${msg.coinsAwarded} Magic Coins! Curiosity Bonus with ${grokbotDisplayNameRef.current}!`,
                  3800
                );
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
  }, [openOrFocus, refreshDeskList, showToast, syncBootstrap, triggerHardwareOsd]);

  // Starter game XPLOREOS_MILESTONE postMessage listener (zero double-mint / zero double-count!)
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'XPLOREOS_MILESTONE') return;
      const slug = String(e.data.slug ?? activeGame?.slug ?? 'starter-game');
      const earned = Math.max(1, Number(e.data.coins) || 15);
      const label = String(e.data.label ?? 'Awesome job!');

      const forwardToBackend = async () => {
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
              const awardedCoins = typeof json.awarded === 'number' ? json.awarded : earned;
              uiSfx.coinMintFanfare();
              showToast(`🎉 +${awardedCoins} Magic Coins! ${label}`, 3800);
            }
            return;
          }
        } catch {
          // agent offline fallback
        }
        uiSfx.coinMintFanfare();
        setCoins((c) => c + earned);
        showToast(`🎉 +${earned} Magic Coins! ${label}`, 3800);
      };

      // If WS is live, starter games already POST /api/kid/milestone themselves;
      // wait 600ms so if COINS_UPDATED arrives from the iframe's own fetch we don't double-mint!
      if (pendingMilestoneTimerRef.current !== null) {
        window.clearTimeout(pendingMilestoneTimerRef.current);
      }
      if (wsConnectedRef.current) {
        pendingMilestoneTimerRef.current = window.setTimeout(forwardToBackend, 600);
      } else {
        forwardToBackend();
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pendingMilestoneTimerRef.current !== null) {
        window.clearTimeout(pendingMilestoneTimerRef.current);
      }
    };
  }, [activeGame, showToast]);

  // Global keyboard shortcuts: Cmd/Ctrl+Space (Xplore Spotlight), Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const gameFocused = document.activeElement instanceof HTMLIFrameElement;
      const macChord = (e.metaKey || e.ctrlKey) && !e.altKey && ['c', 'v', 'z', 's'].includes(e.key.toLowerCase());
      if (gameFocused && (macChord || e.key === 'Tab' || e.key.startsWith('Arrow'))) return;
      if ((e.metaKey || e.ctrlKey) && e.code === 'Space') {
        e.preventDefault();
        uiSfx.clickThunk();
        setShowStarMenu(false);
        setShowControlCenter(false);
        setShowSpotlight((s) => !s);
      } else if (e.key === 'Escape') {
        setShowSpotlight(false);
        setShowLaunchpad(false);
        setShowStarMenu(false);
        setShowControlCenter(false);
        setActiveSystemModal(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const launchApp = useCallback(
    async (app: AppManifest) => {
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

      if (frozenSession && frozenSession.appSlug === app.slug) {
        setFrozenOverlayMinimized(false);
        setActiveGame(app);
        openOrFocus('active-game');
        return;
      }

      const cost = app.unlockCostCoins || (app.economyTier === 'play' ? 20 : 0);
      const isLocked = app.economyTier === 'play' && !unlockedSlugs.includes(app.slug);

      if (isLocked) {
        if (coins < cost) {
          uiSfx.lockedRattle();
          setRattlingSlug(app.slug);
          setTimeout(() => setRattlingSlug(null), 420);
          showToast(`🔒 Need ${cost - coins} more coins! Play a green LEARN game first!`, 3200);
          return;
        }

        // Authoritative SQLite coin deduction via POST /api/kid/play/unlock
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
            if (Array.isArray(json.unlockedSlugs)) {
              setUnlockedSlugs(json.unlockedSlugs);
            } else {
              setUnlockedSlugs((prev) => (prev.includes(app.slug) ? prev : [...prev, app.slug]));
            }
            uiSfx.coinMintFanfare();
            showToast(`🔓 Unlocked ${app.title} for ${app.sessionBlockMinutes || 15} minutes! (-${cost} Coins)`, 3400);
          } else {
            const errJson = await res.json().catch(() => ({}));
            if (typeof errJson.balance === 'number') setCoins(errJson.balance);
            uiSfx.lockedRattle();
            setRattlingSlug(app.slug);
            setTimeout(() => setRattlingSlug(null), 420);
            showToast(errJson.error ?? `🔒 Need ${cost} coins to unlock ${app.title}!`, 3200);
            return;
          }
        } catch {
          // Graceful offline fallback
          uiSfx.coinMintFanfare();
          setCoins((c) => Math.max(0, c - cost));
          setUnlockedSlugs((prev) => (prev.includes(app.slug) ? prev : [...prev, app.slug]));
          showToast(`🔓 Unlocked ${app.title} for 15 minutes! (-${cost} Coins)`, 3200);
        }
      } else {
        uiSfx.clickThunk();
      }

      setActiveGame(app);
      openOrFocus('active-game');
    },
    [coins, frozenSession, openFinderAt, openOrFocus, openShellApp, showToast, unlockedSlugs]
  );

  const gameFrameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    const reply = (source: MessageEventSource | null, message: unknown) => {
      if (source && 'postMessage' in source) source.postMessage(message, { targetOrigin: '*' });
    };
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; requestId?: string; round?: { game?: string }; key?: string; value?: unknown; slug?: string; guideId?: string; verseId?: string; text?: string; game?: string } | null;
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
      const fallbackContext = () => ({
        displayName: child?.displayName ?? 'Explorer',
        theme: child?.theme ?? 'explorers',
        tokens: THEME_TOKENS[child?.theme ?? 'explorers'],
        gradeBySubject: { math: 'K', reading: 'K', writing: 'K', bible: 'K', science: 'K', logic: 'K', typing: 'K' },
        readAloud: true,
        reducedMotion: false,
        showWpm: 'off',
        guideId: 'tumble',
        stageStart: 'K0',
        coins,
        minutesLeft: screenTime?.remainingMinutes ?? 30,
        verses: [],
        earnedStickers: [],
        audio: gameAudio(),
      });
      if (data.type === 'XPLOREOS_READY') {
        void agentFetch(`${AGENT_HTTP}/api/kid/context`)
          .then(async (res) => {
            const json = res.ok ? await res.json() : null;
            const context = json?.context ?? fallbackContext();
            context.audio = gameAudio();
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
              showToast(`+${json.awarded} Magic Coins`, 2800);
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
        if (audio.muted) return;
        void postTts(text);
        speakBrowserTts(text, audio.osApplied ? 1 : audio.volumePercent / 100);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [apps, coins, launchApp, screenTime?.remainingMinutes, showToast]);

  useEffect(() => {
    const frame = gameFrameRef.current?.contentWindow;
    if (!frame) return;
    const controls = deviceControls;
    frame.postMessage({
      type: 'XPLOREOS_AUDIO',
      audio: {
        volumePercent: controls.volumePercent,
        muted: Boolean(controls.muted) || controls.volumePercent === 0,
        osApplied: controls.mode === 'linux',
      },
    }, '*');
  }, [deviceControls]);

  const handleOpenDocumentInWriter = useCallback(
    (entry: DeskFileEntry, fullContent: string) => {
      const lines = fullContent.split(/\r?\n/);
      const firstLine = (lines[0] ?? '').trim();
      const hasTitleHeader = lines.length >= 2 && lines[1].trim() === '' && firstLine.length > 0 && firstLine.length <= 60;
      const docTitle = hasTitleHeader ? firstLine : entry.name.replace(/\.doc$/i, '');
      const docBody = hasTitleHeader ? lines.slice(2).join('\n') : fullContent;
      const targetFolder: 'My Stories' | 'School' = entry.folder === 'School' ? 'School' : 'My Stories';

      setExternalStoryDoc({
        filename: entry.name,
        folder: targetFolder,
        title: docTitle,
        body: docBody,
        nonce: Date.now(),
      });
      openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
    },
    [openShellApp]
  );

  const handleBuddyInfoChange = useCallback(
    (info: { enabled: boolean; displayName: string; avatarUrl: string; bedtimeLocked: boolean }) => {
      setGrokbotEnabled(info.enabled && !info.bedtimeLocked);
      if (info.displayName) {
        setGrokbotDisplayName(info.displayName);
        grokbotDisplayNameRef.current = info.displayName;
      }
    },
    []
  );

  const handleSendToStoryWriter = useCallback(
    (draftText: string, suggestedTitle: string) => {
      const cleanTitle = (suggestedTitle || `${grokbotDisplayNameRef.current.toUpperCase()}'S STORY`).trim();
      const safeSlug =
        cleanTitle
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 28) || 'SPARKY_STORY';

      setExternalStoryDoc({
        filename: `${safeSlug}.DOC`,
        folder: 'My Stories',
        title: cleanTitle,
        body: draftText,
        nonce: Date.now(),
      });
      setActiveWritingPrompt({
        title: cleanTitle,
        prompt: `Inspired by ${grokbotDisplayNameRef.current}! Add your own sentences and press ⌘+S to earn +10 Magic Coins!`,
        rewardCoins: 10,
        nonce: Date.now(),
      });
      openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
      showToast(
        `📖 Sent ${grokbotDisplayNameRef.current}'s idea to Story Writer! Finish the story & press ⌘+S for +10 Coins!`,
        4500
      );
    },
    [openShellApp, showToast]
  );

  const handleDockTrashDrop = async (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setTrashDockDropActive(false);
    const raw = e.dataTransfer.getData('application/x-xploreos-file');
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { folder: DeskFolder; name: string };
      if (!parsed.name || parsed.folder === 'Trash') return;
      uiSfx.clickThunk();
      const res = await trashDeskFile(parsed.folder, parsed.name);
      if (res.ok) {
        setFilesRefreshNonce((n) => n + 1);
        refreshDeskList();
      }
      showToast(`🗑️ Moved ${parsed.name} to Trash (30-day safe backup kept!)`, 3400);
    } catch {
      // ignore invalid drag payload
    }
  };

  const visibleCatalogApps = useMemo(() => {
    const visible = apps.filter((a) => a.visible !== false);
    if (visible.some((a) => a.slug === 'grokbot-pal')) return visible;
    return [
      {
        slug: 'grokbot-pal',
        title: `${grokbotDisplayName.toUpperCase()} AI BUDDY`,
        subtitle: 'Your Safe Explorer Helper',
        runner: 'builtin' as const,
        economyTier: 'learn' as const,
        iconUrl: '/assets/card-grokbot-pal.jpg',
        visible: true,
        earnCoinsPer15Min: 15,
        dailyEarnCap: 60,
        maxMilestoneCoinsPerHour: 30,
        unlockCostCoins: 0,
        sessionBlockMinutes: 15,
      },
      ...visible,
    ];
  }, [apps, grokbotDisplayName]);

  const spotlightResults = useMemo(() => {
    const q = spotlightQuery.trim().toLowerCase();
    const buddyKeywords = ['sparky', 'ai', 'buddy', 'grok', 'bot', grokbotDisplayName.toLowerCase()];
    const matchesBuddyQuery = Boolean(q) && buddyKeywords.some((kw) => kw.includes(q) || q.includes(kw));

    const matchedApps = visibleCatalogApps.filter((a) => {
      if (!q) return true;
      if (a.slug === 'grokbot-pal' && matchesBuddyQuery) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q)
      );
    });

    if (matchesBuddyQuery) {
      matchedApps.sort((a, b) => (a.slug === 'grokbot-pal' ? -1 : b.slug === 'grokbot-pal' ? 1 : 0));
    }

    const matchedFiles = deskFiles
      .filter((f) => f.folder !== 'Trash')
      .filter(
        (f) =>
          !q ||
          f.name.toLowerCase().includes(q) ||
          f.folder.toLowerCase().includes(q) ||
          (f.previewText ?? '').toLowerCase().includes(q)
      );
    return { matchedApps, matchedFiles };
  }, [visibleCatalogApps, deskFiles, spotlightQuery, grokbotDisplayName]);

  const dockItems: Array<{
    label: string;
    img: string;
    active: boolean;
    badgeCount?: number;
    extraClassName?: string;
    onClick: () => void;
  }> = [
    {
      label: 'FINDER',
      img: '/assets/icon-finder.png',
      active: openWindows.includes('finder'),
      onClick: () => openShellApp(SHELL_APP_SLUGS.finder, 'finder'),
    },
    {
      label: 'LAUNCHPAD',
      img: '/assets/icon-launchpad.jpg',
      active: showLaunchpad || openWindows.includes('active-game'),
      onClick: () => {
        setShowSpotlight(false);
        setShowStarMenu(false);
        setShowControlCenter(false);
        setShowLaunchpad((s) => !s);
      },
    },
    ...(ageTheme === 'explorers'
      ? [
          {
            label: 'MAP',
            img: '/assets/icon-map.svg',
            active: showMap,
            onClick: () => {
              setShowLaunchpad(false);
              setShowMap((open) => !open);
            },
          },
        ]
      : []),
    {
      label: 'AI BUDDY',
      img: '/assets/icon-grokbot-pal.png',
      active: openWindows.includes('grokbot'),
      extraClassName: grokbotEnabled ? 'xploreos-dock-buddy-glow' : undefined,
      onClick: () => openOrFocus('grokbot'),
    },
    {
      label: 'WRITER',
      img: '/assets/icon-story-writer.png',
      active: openWindows.includes('writer'),
      onClick: () => openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer'),
    },
    {
      label: 'PAINT',
      img: '/assets/icon-paint.jpg',
      active: openWindows.includes('finder') && finderFolder === 'My Art',
      onClick: () => openFinderAt('My Art'),
    },
    {
      label: 'MAIL',
      img: '/assets/icon-clubhouse-mail.png',
      active: openWindows.includes('mail'),
      badgeCount: unreadMailCount,
      onClick: () => openShellApp(SHELL_APP_SLUGS.mail, 'mail'),
    },
  ].filter((item) => {
    if (item.label === 'FINDER') return shellAllowed(SHELL_APP_SLUGS.finder);
    if (item.label === 'WRITER') return shellAllowed(SHELL_APP_SLUGS.storyWriter);
    if (item.label === 'PAINT') return shellAllowed(SHELL_APP_SLUGS.paint);
    if (item.label === 'MAIL') return shellAllowed(SHELL_APP_SLUGS.mail);
    return true;
  });

  const activeMenuTitle = showLaunchpad
    ? 'Launchpad'
    : focusedWindow === 'active-game' && activeGame
      ? activeGame.title
      : focusedWindow === 'grokbot'
        ? formatBuddyTitle(grokbotDisplayName)
        : focusedWindow === 'writer'
          ? 'Story Writer'
          : focusedWindow === 'mail'
            ? 'Clubhouse Mail'
            : 'Finder';

  const contextMenuItems =
    focusedWindow === 'writer'
      ? ['File', 'Edit', 'Read Aloud', 'Help']
      : focusedWindow === 'grokbot'
        ? ['File', 'Read Aloud', 'Games', 'Help']
        : focusedWindow === 'mail'
          ? ['File', 'Postcards', 'Games', 'Help']
          : ['File', 'Edit', 'View', 'Games', 'Help'];

  const activeGameEntryUrl = (() => {
    const raw = activeGame ? resolveAppEntryUrl(activeGame) : null;
    if (!raw) return null;
    const join = raw.includes('?') ? '&' : '?';
    return `${raw}${join}theme=${ageTheme}`;
  })();

  const visualBrightnessFilter = useMemo(() => {
    if (deviceControls.mode === 'linux') return undefined;
    const clamped = Math.max(15, Math.min(100, deviceControls.brightnessPercent));
    const factor = Number((0.58 + ((clamped - 15) / 85) * 0.42).toFixed(3));
    return factor >= 0.995 ? undefined : `brightness(${factor})`;
  }, [deviceControls.brightnessPercent, deviceControls.mode]);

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
    setActiveChild(profile);
    setPhase('desk');
    setParentToken(null);
    setPinError(null);
    rememberSession('desk', profile);
    setOpenWindows([]);
    setShowMap(false);
    void selectChildSession(profile.id);
    })();
  };

  const mapPlaces: MapPlace[] = [
    { id: 'stories', label: 'Stories', emoji: '📖', x: '22%', y: '42%', onOpen: () => openFinderAt('My Stories') },
    { id: 'art', label: 'Art', emoji: '🎨', x: '48%', y: '34%', onOpen: () => openFinderAt('My Art') },
    { id: 'games', label: 'Games', emoji: '🎮', x: '74%', y: '46%', onOpen: () => setShowLaunchpad(true) },
    { id: 'mail', label: 'Mail', emoji: '✉️', x: '30%', y: '72%', onOpen: () => openShellApp(SHELL_APP_SLUGS.mail, 'mail') },
    { id: 'buddy', label: 'Buddy', emoji: '✨', x: '62%', y: '70%', onOpen: () => openOrFocus('grokbot') },
  ].filter((place) => {
    if (place.id === 'stories') return shellAllowed(SHELL_APP_SLUGS.finder);
    if (place.id === 'art') return shellAllowed(SHELL_APP_SLUGS.paint);
    if (place.id === 'mail') return shellAllowed(SHELL_APP_SLUGS.mail);
    return true;
  });

  if (phase === 'parent' && parentToken) {
    return (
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
    );
  }

  if (phase !== 'desk' || !activeChild) {
    return (
      <ProfilePicker
        profiles={pickerProfiles}
        unreadByChild={unreadByChild}
        mustChangePin={mustChangePin}
        pinError={pinError}
        showParentPin={phase === 'parent'}
        onPickChild={enterChild}
        onPickParent={() => {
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
    );
  }

  const deskBackground =
    ageTheme === 'adventurers'
      ? 'linear-gradient(180deg, #1B2440 0%, #141A30 55%, #2A2140 100%)'
      : ageTheme === 'little'
        ? 'linear-gradient(180deg, #8FD3F5 0%, #B6E37A 100%)'
        : 'url(/assets/wallpaper-parchment-desk.jpg)';

  return (
    <div
      data-testid="xploreos-desktop-root"
      onClick={() => {
        setSelectedDesktopIcon(null);
        setShowStarMenu(false);
        setShowControlCenter(false);
      }}
      style={{
        width: '100vw',
        height: '100vh',
        background:
          ageTheme === 'explorers'
            ? 'url(/assets/wallpaper-parchment-desk.jpg) center / cover no-repeat'
            : deskBackground,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        position: 'relative',
        overflow: 'hidden',
        filter: visualBrightnessFilter,
        transition: 'filter 140ms ease',
      }}
    >
      {/* Context-Aware Kids-macOS Top Menu Bar */}
      <header
        onClick={(e) => e.stopPropagation()}
        className="kid-chrome"
        style={{
          height: 44,
          background: 'linear-gradient(180deg, rgba(254,246,222,0.97), rgba(242,222,175,0.97))',
          borderBottom: '3px solid #C8963E',
          display: 'flex',
          alignItems: 'center',
          padding: '0 16px',
          gap: 6,
          fontWeight: 800,
          color: '#4F2E0D',
          zIndex: 80,
          position: 'relative',
        }}
      >
        {/* Golden Star System Menu Button */}
        <div style={{ position: 'relative' }}>
          <button
            data-testid="golden-star-menu-btn"
            className="xploreos-menu-item"
            aria-label="XploreOS System Menu"
            aria-expanded={showStarMenu}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              setShowControlCenter(false);
              setShowStarMenu((s) => !s);
            }}
            style={{
              fontSize: 20,
              background: showStarMenu ? 'rgba(217, 158, 56, 0.36)' : undefined,
            }}
          >
            ⭐
          </button>

          {showStarMenu && (
            <div
              data-testid="golden-star-dropdown"
              className="xploreos-save-sheet"
              style={{
                position: 'absolute',
                top: 40,
                left: 0,
                width: 210,
                background: '#FFFDF6',
                border: '3px solid #C8963E',
                borderRadius: 14,
                padding: 6,
                boxShadow: '0 16px 36px rgba(45, 25, 5, 0.35)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                zIndex: 110,
              }}
            >
              <button
                className="xploreos-menu-item"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowStarMenu(false);
                  setActiveSystemModal('about');
                }}
                style={{ textAlign: 'left', padding: '8px 12px', display: 'flex', gap: 8, alignItems: 'center' }}
              >
                <span>⭐</span>
                <span>About XploreOS</span>
              </button>
              <button
                className="xploreos-menu-item"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowStarMenu(false);
                  setActiveSystemModal('sleep');
                }}
                style={{ textAlign: 'left', padding: '8px 12px', display: 'flex', gap: 8, alignItems: 'center' }}
              >
                <span>🌙</span>
                <span>Sleep</span>
              </button>
              <div style={{ height: 1, background: '#E5CFA0', margin: '2px 8px' }} />
              <button
                data-testid="star-menu-wifi-setup"
                className="xploreos-menu-item"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  openControlCenter('wifi');
                }}
                style={{ textAlign: 'left', padding: '8px 12px', display: 'flex', gap: 8, alignItems: 'center' }}
              >
                <span>📶</span>
                <span>Wi-Fi Setup</span>
              </button>
              <button
                data-testid="star-menu-switch-profile"
                className="xploreos-menu-item"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowStarMenu(false);
                  setPhase('picker');
                  rememberSession('picker', null);
                }}
                style={{ textAlign: 'left', padding: '8px 12px', display: 'flex', gap: 8, alignItems: 'center' }}
              >
                <span>👋</span>
                <span>Switch</span>
              </button>
              <button
                data-testid="star-menu-parent-lock"
                className="xploreos-menu-item"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowStarMenu(false);
                  setPinError(null);
                  setParentToken(null);
                  setPhase('parent');
                  rememberSession('parent', null);
                }}
                style={{ textAlign: 'left', padding: '8px 12px', display: 'flex', gap: 8, alignItems: 'center' }}
              >
                <span>🔒</span>
                <span>Parent Lock</span>
              </button>
            </div>
          )}
        </div>

        <span style={{ fontWeight: 900, padding: '0 6px', whiteSpace: 'nowrap', flexShrink: 0 }}>{activeMenuTitle}</span>
        {contextMenuItems.map((m) => (
          <button
            key={m}
            className="xploreos-menu-item"
            style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              if (m === 'Games') setShowLaunchpad(true);
              else if (m === 'Postcards') openShellApp(SHELL_APP_SLUGS.mail, 'mail');
              else if (m === 'File') {
                if (focusedWindow === 'writer') openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
                else openShellApp(SHELL_APP_SLUGS.finder, 'finder');
              }
              else if (m === 'Read Aloud') {
                const msg =
                  'Tip: Click READ TO ME on Sparky replies, Read Aloud in Story Writer, or press Spacebar in Finder!';
                showToast(`🔊 ${msg}`, 3600);
                speakBrowserTts(msg);
              } else if (m === 'Help') {
                showToast('💡 Shortcuts: ⌘+Space Quick Find • ⌘+S Save Story • Space Quick Look!', 4200);
              }
            }}
          >
            {m}
          </button>
        ))}

        {/* Right Status Pills */}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, whiteSpace: 'nowrap' }}>
          {frozenSession && frozenOverlayMinimized && (
            <button
              className="xploreos-pill-btn xploreos-pill-orange"
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                setFrozenOverlayMinimized(false);
              }}
              style={{ padding: '2px 10px', fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              ⏸️ {frozenSession.appTitle} Paused
            </button>
          )}

          <button
            data-testid="topbar-ai-buddy-pill"
            className="xploreos-pill-btn xploreos-topbar-buddy-pill"
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              openOrFocus('grokbot');
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
            title={`Open ${grokbotDisplayName} AI Buddy`}
          >
            <span>✨ AI Buddy</span>
          </button>

          <button
            data-testid="piggy-bank-pill"
            className="xploreos-pill-btn"
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              setShowLaunchpad(true);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              borderRadius: 999,
              padding: '2px 12px 2px 6px',
              background: 'linear-gradient(180deg, #FFE18D, #EAB340)',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <img src="/assets/hud-piggy-coin.png" alt="Piggy Bank" style={{ height: 24, width: 24, objectFit: 'contain' }} />
            <span data-testid="piggy-bank-balance" style={{ fontWeight: 900 }}>
              {coins}
            </span>
          </button>

          <div
            title={`XP Progress: ${xpProgress}%`}
            style={{
              background: 'linear-gradient(180deg, #4CA7FF, #2877D6)',
              color: '#fff',
              borderRadius: 999,
              padding: '3px 11px',
              border: '2px solid #205DA8',
              fontSize: 12,
              fontWeight: 900,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <span>★ LVL {level}</span>
            <span
              style={{
                width: 34,
                height: 7,
                borderRadius: 999,
                background: 'rgba(12, 34, 68, 0.35)',
                overflow: 'hidden',
                display: 'inline-block',
              }}
            >
              <span
                style={{
                  display: 'block',
                  height: '100%',
                  width: `${xpProgress}%`,
                  background: '#FFE066',
                  borderRadius: 999,
                }}
              />
            </span>
          </div>

          {/* Interactive Quick Settings Cluster (Volume, Brightness, Wi-Fi / Control Center) */}
          <div
            ref={quickSettingsTriggerRef}
            className="xploreos-qs-cluster"
            data-testid="menubar-quick-settings"
          >
            <button
              type="button"
              data-testid="menubar-volume-btn"
              className={`xploreos-qs-btn ${showControlCenter ? 'open' : ''}`}
              aria-label="Volume Quick Settings"
              aria-expanded={showControlCenter}
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                toggleControlCenter();
              }}
              title={`Volume ${deviceControls.muted ? 'Muted' : `${deviceControls.volumePercent}%`} (Max ${deviceControls.maxVolumePercent}% set by Parent)`}
            >
              {deviceControls.muted || deviceControls.volumePercent === 0
                ? '🔇'
                : `🔊 ${deviceControls.volumePercent}%`}
            </button>

            <button
              type="button"
              data-testid="menubar-brightness-btn"
              className={`xploreos-qs-btn ${showControlCenter ? 'open' : ''} ${cozyWarmLight ? 'warm-active' : ''}`}
              aria-label="Brightness Quick Settings"
              aria-expanded={showControlCenter}
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                toggleControlCenter();
              }}
              title={`Display Brightness ${deviceControls.brightnessPercent}%${cozyWarmLight ? ' · Cozy Warm Light ON' : ''}`}
            >
              ☀️ {deviceControls.brightnessPercent}%
            </button>

            {(deviceControls.batteryPresent || deviceControls.acConnected) && (() => {
              const pct = deviceControls.batteryPercent;
              const isCharging =
                deviceControls.acConnected ||
                deviceControls.batteryStatus === 'charging' ||
                deviceControls.batteryStatus === 'full';
              const isLow =
                deviceControls.batteryPresent && !isCharging && pct !== null && pct <= 20;
              const eta =
                deviceControls.batteryTimeRemainingMinutes && deviceControls.batteryTimeRemainingMinutes > 0
                  ? deviceControls.batteryTimeRemainingMinutes >= 60
                    ? `~${Math.floor(deviceControls.batteryTimeRemainingMinutes / 60)}h ${deviceControls.batteryTimeRemainingMinutes % 60}m`
                    : `~${deviceControls.batteryTimeRemainingMinutes}m`
                  : null;
              const titleText = !deviceControls.batteryPresent
                ? 'MagSafe AC Power Connected'
                : isCharging
                  ? `Battery ${pct ?? 100}% · ${deviceControls.batteryStatus === 'full' ? 'Fully Charged' : 'Charging (Plugged In)'}${eta && deviceControls.batteryStatus === 'charging' ? ` · ${eta} to full` : ''}`
                  : `Battery ${pct ?? 0}% · On Battery${eta ? ` · ${eta} left` : ''}`;
              return (
                <button
                  type="button"
                  data-testid="menubar-battery-btn"
                  className={`xploreos-qs-btn ${showControlCenter ? 'open' : ''} ${isLow ? 'battery-low' : isCharging ? 'battery-charging' : ''}`}
                  aria-label="Battery and Charger Status"
                  aria-expanded={showControlCenter}
                  onMouseEnter={() => uiSfx.hoverPop()}
                  onClick={() => {
                    uiSfx.clickThunk();
                    toggleControlCenter();
                  }}
                  title={titleText}
                >
                  <span>{isCharging ? '⚡' : '🔋'}</span>
                  {pct !== null ? <span>{pct}%</span> : <span>AC</span>}
                </button>
              );
            })()}

            <button
              type="button"
              data-testid="menubar-wifi-btn"
              className={`xploreos-qs-btn ${showControlCenter ? 'open' : ''}`}
              aria-label="Wi-Fi and Control Center"
              aria-expanded={showControlCenter}
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                toggleControlCenter();
              }}
              title={
                deviceControls.wifiEnabled && deviceControls.wifiConnected && deviceControls.wifiSsid
                  ? `Wi-Fi Connected: ${deviceControls.wifiSsid} (${deviceControls.wifiSignal}%)`
                  : deviceControls.wifiEnabled
                    ? 'Wi-Fi On · Not Connected'
                    : 'Wi-Fi Off'
              }
              style={{ position: 'relative', paddingRight: 10 }}
            >
              <span style={{ opacity: deviceControls.wifiEnabled ? 1 : 0.5 }}>📶</span>
              <span
                data-testid="menubar-wifi-dot"
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background:
                    deviceControls.wifiEnabled && deviceControls.wifiConnected
                      ? '#22C55E'
                      : deviceControls.wifiEnabled
                        ? '#F59E0B'
                        : '#9CA3AF',
                  boxShadow:
                    deviceControls.wifiEnabled && deviceControls.wifiConnected
                      ? '0 0 6px rgba(34, 197, 94, 0.85)'
                      : undefined,
                }}
              />
            </button>
          </div>

          <button
            data-testid="spotlight-trigger-btn"
            className="xploreos-menu-item"
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              setShowControlCenter(false);
              setShowSpotlight((s) => !s);
            }}
            title="Xplore Spotlight Quick Find (⌘ + Space)"
            style={{ fontSize: 17 }}
          >
            🔍
          </button>

          <span style={{ fontSize: 13, fontWeight: 900, minWidth: 66, textAlign: 'right', whiteSpace: 'nowrap', flexShrink: 0 }}>{clockText}</span>
        </div>
      </header>

      {/* Tactile Quick Settings & Control Center Popover */}
      <ControlCenter
        open={showControlCenter}
        controls={deviceControls}
        warmLightEnabled={cozyWarmLight}
        initialSection={controlCenterSection}
        openNonce={controlCenterNonce}
        triggerContainerRef={quickSettingsTriggerRef}
        onControlsChange={setDeviceControls}
        onToggleWarmLight={() => setCozyWarmLight((prev) => !prev)}
        onClose={() => setShowControlCenter(false)}
        onNotify={(msg) => showToast(msg, 3600)}
      />

      {/* macOS-Style Floating Hardware Hotkey OSD (Volume / Brightness / Keyboard Glow / Charger) */}
      {hardwareOsd && (() => {
        const c = hardwareOsd.controls;
        let icon = '🔊';
        let label = 'Volume';
        let valuePct = c.muted ? 0 : Math.min(c.volumePercent, c.maxVolumePercent);
        let subtitle: string | null = c.muted
          ? 'Muted'
          : `Max ${c.maxVolumePercent}% set by Parent`;
        let fillHex = c.muted ? '#DC2626' : '#229B53';

        if (hardwareOsd.kind === 'volume') {
          icon = c.muted || valuePct === 0 ? '🔇' : '🔊';
          label = c.muted ? 'Sound Muted' : `Volume · ${valuePct}%`;
        } else if (hardwareOsd.kind === 'brightness') {
          icon = '☀️';
          valuePct = c.brightnessPercent;
          label = `Brightness · ${valuePct}%`;
          subtitle = null;
          fillHex = '#F59E0B';
        } else if (hardwareOsd.kind === 'keyboard') {
          icon = '⌨️';
          valuePct = c.keyboardBacklightPercent;
          label = `Keyboard Light · ${valuePct}%`;
          subtitle = null;
          fillHex = '#2563EB';
        } else if (hardwareOsd.kind === 'power') {
          icon = c.acConnected ? '⚡' : '🔋';
          valuePct = c.batteryPercent ?? 100;
          label = c.acConnected ? 'Charger Plugged In' : 'On Battery';
          subtitle = c.batteryPresent && c.batteryPercent !== null ? `Battery ${c.batteryPercent}%` : 'AC Power';
          fillHex = c.acConnected ? '#16A34A' : valuePct <= 20 ? '#DC2626' : '#D97706';
        }

        const totalPips = 16;
        const litPips = Math.round((Math.max(0, Math.min(100, valuePct)) / 100) * totalPips);

        return (
          <div
            data-testid="hardware-hotkey-osd"
            className="xploreos-hw-osd"
            role="status"
            aria-live="polite"
          >
            <div style={{ fontSize: 38, lineHeight: 1 }}>{icon}</div>
            <div style={{ fontSize: 15, fontWeight: 900, color: '#4A2B0B' }}>{label}</div>
            <div className="xploreos-hw-osd-pips" aria-hidden="true">
              {Array.from({ length: totalPips }, (_, idx) => (
                <span
                  key={idx}
                  className="xploreos-hw-osd-pip"
                  style={{
                    background: idx < litPips ? fillHex : 'rgba(182, 130, 45, 0.24)',
                  }}
                />
              ))}
            </div>
            {subtitle && (
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#7D4E15' }}>{subtitle}</div>
            )}
          </div>
        );
      })()}

      {/* Screen Toast Banner */}
      {toastBanner && (
        <div
          data-testid="screen-toast-banner"
          style={{
            position: 'absolute',
            top: 56,
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#FFFDF7',
            border: '4px solid #E5A93B',
            borderRadius: 999,
            padding: '10px 24px',
            fontWeight: 900,
            fontSize: 16,
            color: '#4A2B0A',
            boxShadow: '0 14px 32px rgba(45, 25, 5, 0.3)',
            zIndex: 95,
            maxWidth: '82vw',
            textAlign: 'center',
          }}
        >
          {toastBanner}
        </div>
      )}

      <DailyChecklist theme={ageTheme} childName={activeChild.displayName} />
      {ageTheme === 'little' ? <PictureMap places={mapPlaces} title={`${activeChild.displayName}'s map`} /> : null}
      {showMap && ageTheme !== 'little' ? <PictureMap places={mapPlaces} title="Explorer map" /> : null}

      {/* Right-Aligned Desktop Icons */}
      {ageTheme === 'little' ? null : (
      <aside
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          right: 18,
          top: 60,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          alignItems: 'center',
          zIndex: 10,
        }}
      >
        {(
          [
            { label: 'XploreOS', img: '/assets/icon-finder.png', action: () => openFinderAt('Desktop'), slug: SHELL_APP_SLUGS.finder },
            { label: 'AI BUDDY', img: '/assets/icon-grokbot-pal.png', action: () => openOrFocus('grokbot') },
            { label: 'MY STORIES', img: '/assets/icon-finder.png', action: () => openFinderAt('My Stories'), slug: SHELL_APP_SLUGS.finder },
            { label: 'MY ART', img: '/assets/icon-paint.jpg', action: () => openFinderAt('My Art'), slug: SHELL_APP_SLUGS.paint },
            { label: 'JUMPSTART', img: '/assets/icon-launchpad.jpg', action: () => setShowLaunchpad(true) },
          ] as const
        )
          .filter((item) => !('slug' in item) || shellAllowed(item.slug))
          .map((item) => (
          <TactileDesktopIcon
            key={item.label}
            label={item.label}
            img={item.img}
            selected={selectedDesktopIcon === item.label}
            onSelect={() => setSelectedDesktopIcon(item.label)}
            onOpen={item.action}
          />
        ))}
      </aside>
      )}

      {/* Active Game Window */}
      {openWindows.includes('active-game') && activeGame && (
        <MacWindow
          windowId="active-game"
          title={`${activeGame.title}${activeGame.subtitle ? ` — ${activeGame.subtitle}` : ''}`}
          focused={focusedWindow === 'active-game'}
          left={70}
          top={56}
          width={880}
          height={530}
          noPadding
          onFocus={() => setFocusedWindow('active-game')}
          onClose={() => setOpenWindows((w) => w.filter((x) => x !== 'active-game'))}
          onMinimize={() => setOpenWindows((w) => w.filter((x) => x !== 'active-game'))}
        >
          {activeGameEntryUrl ? (
            <iframe
              ref={gameFrameRef}
              src={activeGameEntryUrl}
              title={activeGame.title}
              style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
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
                color: '#4A2B0B',
              }}
            >
              <img
                src={resolveLoopbackUrl(activeGame.iconUrl || '/assets/icon-launchpad.jpg')}
                alt={activeGame.title}
                style={{ width: 120, height: 120, borderRadius: 20, objectFit: 'cover', border: '4px solid #C8963E' }}
              />
              <h2 style={{ margin: 0, fontSize: 24 }}>{activeGame.title}</h2>
              <p style={{ margin: 0, maxWidth: 460, fontWeight: 700, fontSize: 15 }}>
                {activeGame.runner === 'retro'
                  ? `Classic JumpStart / Retro runner (${activeGame.retro?.engine ?? 'dosbox-x-win95'}) launches natively inside full-screen gamescope on your XploreOS MacBook Pro!`
                  : activeGame.webapp?.mode === 'remote-allowlist'
                    ? 'Allowlisted learning WebApp launches inside locked Chromium Kiosk mode backed by /etc/chromium/policies/managed/xploreos.json.'
                    : 'This app is registered in your XploreOS catalog and launches natively on Fedora Atomic Sway.'}
              </p>
              <button
                className="xploreos-pill-btn xploreos-pill-green"
                onClick={() => setShowLaunchpad(true)}
              >
                ⭐ Back to Launchpad
              </button>
            </div>
          )}
        </MacWindow>
      )}

      {/* Story Writer Window */}
      {openWindows.includes('writer') && (
        <MacWindow
          windowId="writer"
          title="STORY WRITER"
          focused={focusedWindow === 'writer'}
          left={34}
          top={62}
          width={680}
          height={475}
          onFocus={() => setFocusedWindow('writer')}
          onClose={() => setOpenWindows((w) => w.filter((x) => x !== 'writer'))}
          onMinimize={() => setOpenWindows((w) => w.filter((x) => x !== 'writer'))}
        >
          <StoryWriter
            theme={ageTheme}
            focused={focusedWindow === 'writer' && !showSpotlight && !showLaunchpad}
            externalDocument={externalStoryDoc}
            activePrompt={activeWritingPrompt}
            artRefreshNonce={filesRefreshNonce}
            onSave={async (folder, filename, content) => {
              const result = await saveKidStory(folder, filename, content);
              if (typeof result.balance === 'number') {
                recentLocalCoinSyncRef.current = { balance: result.balance, at: Date.now() };
                setCoins(result.balance);
              }
              setFilesRefreshNonce((n) => n + 1);
              refreshDeskList();
              return result;
            }}
            onReadAloud={(text) => {
              postTts(text);
            }}
            onNotify={(msg) => showToast(msg, 4200)}
          />
        </MacWindow>
      )}

      {/* Chrooted Xplore Finder Window */}
      {openWindows.includes('finder') && (
        <MacWindow
          windowId="finder"
          title={`${finderFolder.toUpperCase()} — XPLORE FINDER`}
          focused={focusedWindow === 'finder'}
          left={500}
          top={86}
          width={640}
          height={455}
          noPadding
          onFocus={() => setFocusedWindow('finder')}
          onClose={() => setOpenWindows((w) => w.filter((x) => x !== 'finder'))}
          onMinimize={() => setOpenWindows((w) => w.filter((x) => x !== 'finder'))}
        >
          <XploreFinder
            initialFolder={finderFolder}
            folderRequestNonce={finderFolderNonce}
            preselectFileName={finderPreselect}
            focused={focusedWindow === 'finder' && !showSpotlight && !showLaunchpad}
            refreshNonce={filesRefreshNonce}
            onFolderChange={setFinderFolder}
            onOpenDocument={handleOpenDocumentInWriter}
            onFilesMutated={() => {
              setFilesRefreshNonce((n) => n + 1);
              refreshDeskList();
            }}
            onNotify={(msg) => showToast(msg, 3400)}
          />
        </MacWindow>
      )}

      {/* Sparky AI Buddy Center-Stage Window */}
      {openWindows.includes('grokbot') && (
        <MacWindow
          windowId="grokbot"
          title={`✨ ${formatBuddyTitle(grokbotDisplayName).toUpperCase()}`}
          focused={focusedWindow === 'grokbot'}
          left={210}
          top={52}
          width={760}
          height={555}
          noPadding
          onFocus={() => setFocusedWindow('grokbot')}
          onClose={() => setOpenWindows((w) => w.filter((x) => x !== 'grokbot'))}
          onMinimize={() => setOpenWindows((w) => w.filter((x) => x !== 'grokbot'))}
        >
          <GrokbotPal
            refreshNonce={grokbotRefreshNonce}
            celebrationNonce={grokbotCelebrationNonce}
            focused={focusedWindow === 'grokbot' && !showSpotlight && !showLaunchpad}
            artRefreshNonce={filesRefreshNonce}
            onBuddyInfoChange={handleBuddyInfoChange}
            onCoinsUpdated={(newBalance) => {
              recentLocalCoinSyncRef.current = { balance: newBalance, at: Date.now() };
              lastFanfareAtRef.current = Date.now();
              setCoins(newBalance);
            }}
            onSendToStoryWriter={handleSendToStoryWriter}
            onNotify={(msg) => showToast(msg, 4200)}
          />
        </MacWindow>
      )}

      {/* Clubhouse Mail Kid Window */}
      {openWindows.includes('mail') && (
        <MacWindow
          windowId="mail"
          title="CLUBHOUSE MAIL"
          focused={focusedWindow === 'mail'}
          left={140}
          top={60}
          width={830}
          height={520}
          noPadding
          onFocus={() => setFocusedWindow('mail')}
          onClose={() => setOpenWindows((w) => w.filter((x) => x !== 'mail'))}
          onMinimize={() => setOpenWindows((w) => w.filter((x) => x !== 'mail'))}
        >
          <ClubhouseMail
            refreshNonce={mailRefreshNonce}
            onUnreadCountChange={setUnreadMailCount}
            onCoinsUpdated={(newBalance) => {
              recentLocalCoinSyncRef.current = { balance: newBalance, at: Date.now() };
              setCoins(newBalance);
            }}
            onNotify={(msg) => showToast(msg, 4000)}
          />
        </MacWindow>
      )}

      {/* Xplore Spotlight (⌘ + Space) */}
      {showSpotlight && (
        <div
          data-testid="xplore-spotlight"
          onClick={(e) => e.stopPropagation()}
          className="xploreos-save-sheet"
          style={{
            position: 'absolute',
            top: 84,
            left: '50%',
            transform: 'translateX(-50%)',
            width: 580,
            maxHeight: '72vh',
            overflow: 'auto',
            background: '#FDF6E2',
            border: '4px solid #C8963E',
            borderRadius: 22,
            padding: 18,
            boxShadow: '0 26px 60px rgba(36, 20, 4, 0.48)',
            zIndex: 92,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <span style={{ fontSize: 22 }}>🔍</span>
            <input
              autoFocus
              value={spotlightQuery}
              onChange={(e) => setSpotlightQuery(e.target.value)}
              placeholder="Quick Find Sparky AI Buddy, stories, art, or JumpStart games..."
              className="xploreos-story-input"
              style={{
                flex: 1,
                border: 'none',
                background: 'transparent',
                fontSize: 20,
                fontWeight: 800,
                outline: 'none',
                color: '#3B220A',
              }}
            />
            <span
              style={{
                fontSize: 12,
                fontWeight: 900,
                padding: '4px 8px',
                borderRadius: 8,
                background: '#EAD096',
                color: '#5B3710',
              }}
            >
              ⌘ + SPACE
            </span>
          </div>

          {/* Catalog Games Section */}
          <div style={{ fontSize: 11, fontWeight: 900, color: '#8A5D20', marginBottom: 6 }}>
            🎮 APPS & GAMES
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 14 }}>
            {spotlightResults.matchedApps.length === 0 ? (
              <div style={{ fontSize: 13, fontWeight: 700, color: '#8A5D20', padding: '4px 8px' }}>
                No matching games.
              </div>
            ) : (
              spotlightResults.matchedApps.map((g) => {
                const isLocked = g.economyTier === 'play' && !unlockedSlugs.includes(g.slug);
                return (
                  <button
                    key={g.slug}
                    className={`xploreos-pill-btn ${rattlingSlug === g.slug ? 'xploreos-card-rattle' : ''}`}
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => launchApp(g)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      textAlign: 'left',
                    }}
                  >
                    <span>
                      {g.slug === 'grokbot-pal' ? '✨' : '🎮'} {g.title}
                      {g.subtitle ? ` — ${g.subtitle}` : ''}
                    </span>
                    <span
                      style={{
                        background: isLocked ? '#F59E0B' : '#22C55E',
                        color: '#fff',
                        padding: '2px 9px',
                        borderRadius: 999,
                        fontSize: 11,
                      }}
                    >
                      {isLocked ? `🔒 ${g.unlockCostCoins || 20} 🪙` : appBadgeText(g)}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Chrooted My Desk Stories & Artwork Section */}
          <div style={{ fontSize: 11, fontWeight: 900, color: '#8A5D20', marginBottom: 6 }}>
            📁 MY DESK (STORIES & ARTWORK)
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {spotlightResults.matchedFiles.length === 0 ? (
              <div style={{ fontSize: 13, fontWeight: 700, color: '#8A5D20', padding: '4px 8px' }}>
                No matching stories or drawings.
              </div>
            ) : (
              spotlightResults.matchedFiles.map((file) => (
                <button
                  key={`${file.folder}/${file.name}`}
                  className="xploreos-pill-btn"
                  onMouseEnter={() => uiSfx.hoverPop()}
                  onClick={async () => {
                    uiSfx.clickThunk();
                    setShowSpotlight(false);
                    if (file.extension === '.DOC') {
                      const content = await fetchDeskDocContent(file.folder, file.name, file.previewText);
                      handleOpenDocumentInWriter(file, content || file.previewText || '');
                    } else {
                      openFinderAt(file.folder, file.name);
                    }
                  }}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    textAlign: 'left',
                    background: '#FFFDF7',
                  }}
                >
                  <span>
                    {file.extension === '.DOC' ? '📖' : '🎨'} {file.name}
                  </span>
                  <span style={{ fontSize: 12, color: '#7D511B' }}>{file.folder}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* macOS Launchpad Holographic Card Grid */}
      {showLaunchpad && (
        <div
          data-testid="xplore-launchpad"
          onClick={() => setShowLaunchpad(false)}
          style={{
            position: 'absolute',
            inset: '44px 0 98px 0',
            backdropFilter: 'blur(9px)',
            background: 'rgba(58, 35, 10, 0.44)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 18,
            padding: 20,
            zIndex: 75,
          }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {(
              [
                { id: 'all', label: '⭐ ALL APPS' },
                { id: 'learn', label: '📗 LEARN (+15 🪙)' },
                { id: 'create', label: '🎨 CREATE' },
                { id: 'play', label: '🕹️ PLAY (20 🪙)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                className="xploreos-pill-btn"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  setLaunchpadFilter(tab.id);
                }}
                style={{
                  padding: '8px 18px',
                  background: launchpadFilter === tab.id ? '#FFE082' : '#FFF8E5',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(280px, 340px))',
              gap: 20,
              maxHeight: '72vh',
              overflowY: 'auto',
              padding: 8,
            }}
          >
            {visibleCatalogApps
              .filter((g) => launchpadFilter === 'all' || g.economyTier === launchpadFilter)
              .map((card) => {
                const isLocked = card.economyTier === 'play' && !unlockedSlugs.includes(card.slug);
                const coverSrc = resolveLoopbackUrl(card.iconUrl || '/assets/icon-launchpad.jpg');
                return (
                  <button
                    key={card.slug}
                    data-testid={`launchpad-card-${card.slug}`}
                    className={`xploreos-holo-card ${rattlingSlug === card.slug ? 'xploreos-card-rattle' : ''}`}
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => launchApp(card)}
                    style={{
                      height: 192,
                      background: tierAccentBg(card.economyTier),
                      padding: 0,
                      textAlign: 'left',
                      color: '#fff',
                    }}
                  >
                    <img
                      src={coverSrc}
                      alt={card.title}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        filter: isLocked ? 'brightness(0.76)' : 'none',
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        bottom: 0,
                        padding: '10px 14px',
                        background: 'linear-gradient(180deg, transparent, rgba(20,10,2,0.88))',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-end',
                        gap: 8,
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 18, fontWeight: 900 }}>{card.title}</div>
                        <div style={{ fontSize: 12, opacity: 0.92 }}>{card.subtitle || card.runner.toUpperCase()}</div>
                      </div>
                      <span
                        style={{
                          background: isLocked ? '#F59E0B' : card.economyTier === 'create' ? '#3B82F6' : '#22C55E',
                          padding: '4px 10px',
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 900,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isLocked ? `🔒 ${card.unlockCostCoins || 20} 🪙` : appBadgeText(card)}
                      </span>
                    </div>
                    {isLocked && (
                      <img
                        src="/assets/overlay-arcade-lock.png"
                        alt="Locked"
                        style={{ position: 'absolute', right: 12, top: 10, width: 62, height: 62 }}
                      />
                    )}
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Meltdown-Free Frozen Play Overlay (SIGSTOP safe pause) */}
      {frozenSession && !frozenOverlayMinimized && (
        <div
          data-testid="frozen-play-overlay"
          style={{
            position: 'absolute',
            inset: '44px 0 0 0',
            background: 'rgba(38, 22, 6, 0.62)',
            backdropFilter: 'blur(7px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 96,
            padding: 20,
          }}
        >
          <div
            className="xploreos-save-sheet"
            style={{
              width: 500,
              maxWidth: '92vw',
              background: 'linear-gradient(180deg, #FFFDF6 0%, #F9EAC3 100%)',
              border: '5px solid #D5A243',
              borderRadius: 24,
              padding: 26,
              textAlign: 'center',
              color: '#4A2B0B',
              boxShadow: '0 26px 60px rgba(24, 12, 2, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <img
              src="/assets/overlay-arcade-lock.png"
              alt="Game Safely Paused"
              style={{ width: 92, height: 92, objectFit: 'contain' }}
            />
            <h2 style={{ margin: 0, fontSize: 23, fontWeight: 900 }}>
              ✨ {frozenSession.appTitle} is Safely Paused!
            </h2>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 700, lineHeight: 1.5, color: '#6E4615' }}>
              Don&apos;t worry — your game is tucked safely in memory so you won&apos;t lose a single point! Earn more
              Magic Coins in green Learn Games, or ask a Parent for bonus play time to jump right back in!
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                className="xploreos-pill-btn xploreos-pill-green"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  setFrozenOverlayMinimized(true);
                  setLaunchpadFilter('learn');
                  setShowLaunchpad(true);
                }}
                style={{ fontSize: 15, padding: '10px 18px' }}
              >
                📗 Earn More Coins in Learn Games
              </button>
              <button
                className="xploreos-pill-btn"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  setFrozenOverlayMinimized(true);
                }}
                style={{ fontSize: 14, padding: '10px 14px' }}
              >
                Back to Desk
              </button>
            </div>
            <div style={{ fontSize: 12, fontWeight: 800, color: '#8A5D20' }}>
              ⏳ Waiting for PLAY_RESUMED from Piggy Bank or Parent Control Plane...
            </div>
          </div>
        </div>
      )}

      {/* Golden Star System Modals: About XploreOS / Sleep / Parent Lock */}
      {activeSystemModal === 'about' && (
        <div
          onClick={() => setActiveSystemModal(null)}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(42, 24, 6, 0.45)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 105,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="xploreos-save-sheet"
            style={{
              width: 420,
              background: '#FFFDF6',
              border: '4px solid #C8963E',
              borderRadius: 22,
              padding: 22,
              textAlign: 'center',
              color: '#4A2B0B',
              boxShadow: '0 22px 50px rgba(36, 18, 4, 0.42)',
            }}
          >
            <div style={{ fontSize: 44 }}>⭐</div>
            <h2 style={{ margin: '6px 0 4px', fontSize: 22 }}>XploreOS — Kids macOS</h2>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#8A5D20', marginBottom: 14 }}>
              Safe Explorer Appliance • Loopback Air-Gap Active
            </div>
            <div
              style={{
                background: '#FAF0D4',
                border: '2px solid #DFC285',
                borderRadius: 14,
                padding: 12,
                textAlign: 'left',
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div>🪙 Magic Coins: {coins} (Level {level})</div>
              <div>🌙 Bedtime Window: {policies.bedtimeStart} – {policies.bedtimeEnd}</div>
              <div>
                ⏱️ Today: {screenTime ? `${screenTime.remainingMinutes} min left` : 'minutes follow this explorer'}
              </div>
              <div>🔊 Max Volume Ceiling: {policies.maxVolumePercent}%</div>
              <div>🛡️ Agent Link: {wsConnected ? 'Connected (127.0.0.1:4000)' : 'Local Preview'}</div>
            </div>
            <button
              className="xploreos-pill-btn xploreos-pill-green"
              onClick={() => {
                uiSfx.clickThunk();
                setActiveSystemModal(null);
              }}
              style={{ marginTop: 14 }}
            >
              Awesome!
            </button>
          </div>
        </div>
      )}

      {activeSystemModal === 'sleep' && (
        <div
          onClick={() => {
            uiSfx.clickThunk();
            setActiveSystemModal(null);
          }}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(circle at center, #1E294A 0%, #0D1326 100%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FEF3C7',
            zIndex: 115,
            cursor: 'pointer',
            gap: 14,
          }}
        >
          <div style={{ fontSize: 64 }}>🌙✨</div>
          <div style={{ fontSize: 28, fontWeight: 900 }}>XploreOS is resting...</div>
          <div style={{ fontSize: 15, opacity: 0.85 }}>Click anywhere or press Escape to wake up!</div>
        </div>
      )}

      {activeSystemModal === 'parent-lock' && (
        <div
          onClick={() => setActiveSystemModal(null)}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(42, 24, 6, 0.5)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 105,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="xploreos-save-sheet"
            style={{
              width: 430,
              background: '#FFFDF6',
              border: '4px solid #C8963E',
              borderRadius: 22,
              padding: 22,
              textAlign: 'center',
              color: '#4A2B0B',
              boxShadow: '0 22px 50px rgba(36, 18, 4, 0.45)',
            }}
          >
            <div style={{ fontSize: 44 }}>🔒</div>
            <h2 style={{ margin: '6px 0 6px', fontSize: 21 }}>Parent Lock Protected</h2>
            <p style={{ margin: '0 0 14px', fontSize: 14, fontWeight: 700, color: '#6E4615', lineHeight: 1.5 }}>
              Settings, app sideloading, family contacts, and Piggy Bank bonuses are managed safely from the Parent
              Control Plane on your family network (<strong>https://xploreos.local:8443</strong>).
            </p>
            <button
              className="xploreos-pill-btn"
              onClick={() => {
                uiSfx.clickThunk();
                setActiveSystemModal(null);
              }}
            >
              Back to My Desk
            </button>
          </div>
        </div>
      )}

      {ageTheme === 'adventurers' ? (
        <div
          data-testid="keyboard-hints"
          style={{
            position: 'absolute',
            bottom: 86,
            left: '50%',
            transform: 'translateX(-50%)',
            color: '#F6E7C1',
            background: 'rgba(20, 26, 48, 0.88)',
            border: '1px solid #E0B15A',
            borderRadius: 8,
            padding: '6px 12px',
            fontSize: 14,
            fontWeight: 700,
            zIndex: 84,
          }}
        >
          Cmd+Space Find · Cmd+S Save · Cmd+Z Undo · F12 Home
        </div>
      ) : null}

      {(screenTime?.timeUp || screenTime?.bedtimeActive) && (
        <TimeUpOverlay
          screenTime={screenTime}
          mustChangePin={mustChangePin}
          onFirstPin={async (pin) => {
            const result = await setFirstParentPin(pin);
            if (!result.ok) return { ok: false, error: result.error };
            setMustChangePin(false);
            return { ok: true };
          }}
          onGrant={async (kind: ScreenTimeGrantKind, pin: string) => {
            const unlocked = await unlockParent(pin);
            if (!unlocked.ok || !unlocked.token) return { ok: false, error: unlocked.error ?? 'Incorrect Parent PIN' };
            const grant = await extendChildTime(unlocked.token, activeChild.id, kind, 'shell_override');
            if (grant.screenTime) setScreenTime(grant.screenTime);
            return { ok: grant.ok, error: grant.error };
          }}
        />
      )}

      {/* Floating macOS Dock */}
      <nav
        data-testid="xploreos-dock"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          bottom: 14,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(253, 244, 218, 0.94)',
          border: '3px solid #C8963E',
          borderRadius: 24,
          padding: '8px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          boxShadow: '0 12px 30px rgba(59, 36, 12, 0.34)',
          zIndex: 85,
        }}
      >
        {dockItems.map((item, idx) => (
          <TactileDockIcon
            key={item.label}
            label={item.label}
            img={item.img}
            active={item.active}
            badgeCount={item.badgeCount}
            extraClassName={item.extraClassName}
            isNeighbor={hoveredDockIdx !== null && Math.abs(hoveredDockIdx - idx) === 1}
            onHoverChange={(h) => setHoveredDockIdx(h ? idx : null)}
            onClick={item.onClick}
          />
        ))}
        <div style={{ width: 2, height: 48, background: '#C8963E' }} />
        <TactileDockIcon
          label="TRASH"
          img="/assets/icon-trash.jpg"
          active={openWindows.includes('finder') && finderFolder === 'Trash'}
          isDropTarget={trashDockDropActive}
          isNeighbor={hoveredDockIdx === dockItems.length - 1}
          onHoverChange={(h) => setHoveredDockIdx(h ? dockItems.length : null)}
          onClick={() => openFinderAt('Trash')}
          onDragOver={(e) => {
            e.preventDefault();
            setTrashDockDropActive(true);
          }}
          onDragLeave={() => setTrashDockDropActive(false)}
          onDrop={handleDockTrashDrop}
        />
      </nav>

      {/* Non-Blocking Cozy Warm Light Overlay */}
      {cozyWarmLight && (
        <div
          data-testid="cozy-warm-light-overlay"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 200,
            background:
              'radial-gradient(circle at 50% 30%, rgba(255, 196, 102, 0.16) 0%, rgba(234, 145, 45, 0.25) 100%)',
            mixBlendMode: 'multiply',
            transition: 'opacity 220ms ease',
          }}
        />
      )}
    </div>
  );
};
