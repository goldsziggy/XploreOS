import { useEffect } from 'react';
import type {
  PickerProfile,
  ShellWsEvent,
} from '@xploreos/shared';
import {
  SHELL_APP_SLUGS,
  isVisualTheme,
} from '@xploreos/shared';
import {
  Play,
} from 'lucide-react';
import {
  fetchKidMail,
  fetchPickerProfiles,
  normalizeDeviceControls,
  setShellProfileId,
  speakText,
} from '../utils/api';
import {
  uiSfx,
} from '../utils/sound-fx';
import { emitCompassStreamUpdate } from '../utils/compass-stream-bus';
import {
  rememberSession,
  writeStoredVisualTheme,
  readStoredWallpaper,
  writeStoredWallpaper,
  resolveThemeWallpaper,
} from '../components/shell-lazy';
import type { ShellCore } from './useShellCore';

export function useShellEventStream(
  ctx: ShellCore,
  syncBootstrap: (opts?: { force?: boolean }) => Promise<void>
) {
  const {
    transport,
    setCoins,
    setFreeExploreMode,
    setBedtimeOverrideUntilMs,
    setUnlockedSlugs,
    setFrozenSession,
    setFrozenOverlayMinimized,
    setUnreadMailCount,
    setExternalWindows,
    applyIncomingDictationState,
    prevDictationStatusRef,
    setChecklistRefreshNonce,
    setCurriculumRefreshNonce,
    setVisualTheme,
    visualThemeRef,
    setWallpaper,
    setGuideOverride,
    setMacKeyboardMode,
    setGrokbotDisplayName,
    setGrokbotRefreshNonce,
    setPreviewRefreshNonce,
    setEducationCenterRefreshNonce,
    setClassroomRefreshNonce,
    setPhase,
    activeChild,
    setActiveChild,
    setPickerProfiles,
    setMustChangePin,
    setScreenTime,
    setUnreadByChild,
    phaseRef,
    activeChildRef,
    shellAllowedRef,
    setDeviceControls,
    setGamepadsState,
    showControlCenterRef,
    osdTimerRef,
    setFilesRefreshNonce,
    setMailRefreshNonce,
    setStoreRefreshNonce,
    setActiveWritingPrompt,
    wsConnectedRef,
    pendingMilestoneTimerRef,
    recentLocalCoinSyncRef,
    lastFanfareAtRef,
    grokbotDisplayNameRef,
    routeMcpCommand,
    showToast,
    deliverDictatedTranscriptRef,
    triggerHardwareOsd,
    refreshDeskList,
    openOrFocus,
    notifyGameIframeTheme,
  } = ctx;

  // Live Auto-Reconnecting Event Stream via XploreTransport (HTTP/WS on appliance, BroadcastChannel in web-demo)
  useEffect(() => {
    const unsubscribe = transport.subscribe(
      'kid',
      (msg: ShellWsEvent) => {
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
            void syncBootstrap({ force: true });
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
            void syncBootstrap({ force: true });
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
            emitCompassStreamUpdate({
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
            applyIncomingDictationState(msg.dictation);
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
          case 'CLASSROOM_UPDATED': {
            const signedIn = activeChildRef.current;
            if (!msg.profileId || !signedIn || msg.profileId === signedIn.id) {
              setClassroomRefreshNonce((n) => n + 1);
              setChecklistRefreshNonce((n) => n + 1);
            }
            break;
          }
          case 'VOICE_CONFIG_UPDATED': {
            setClassroomRefreshNonce((n) => n + 1);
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
      },
      {
        profileId: activeChild?.id ?? null,
        onStatusChange: (isOpen) => {
          wsConnectedRef.current = isOpen;
          if (isOpen) void syncBootstrap();
        },
      }
    );

    return () => {
      if (osdTimerRef.current !== null) window.clearTimeout(osdTimerRef.current);
      unsubscribe();
    };
  }, [
    activeChild?.id,
    applyIncomingDictationState,
    notifyGameIframeTheme,
    openOrFocus,
    refreshDeskList,
    routeMcpCommand,
    showToast,
    syncBootstrap,
    transport,
    triggerHardwareOsd,
  ]);

}
