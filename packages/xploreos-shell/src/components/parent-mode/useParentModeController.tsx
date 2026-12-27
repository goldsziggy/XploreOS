import React, { useMemo, useRef, useState } from 'react';
import {
  GATEWAY_SEGMENT_CONFIG,
  MAX_GATEWAY_SEGMENTS_PER_TILE,
  VISUAL_THEME_META,
  adminUrlFor,
  normalizeGatewaySegment,
  toCanonicalTileKey,
  type CanonicalFollowUpMode,
  type CompassAiConfig,
  type GrokbotSessionStatus,
  type RewardRedemption,
  type RewardStoreItem,
  type SkillPackModuleSpec,
  type ThermalProfile,
  type WorksheetAdminDetail,
  type WorksheetAttemptSummary,
} from '@xploreos/shared';
import {
  ArrowLeft,
  BookOpenCheck,
  Clock,
  Coins,
  Fan,
  Gamepad2,
  Mail,
  Palette,
  Play,
  Send,
} from 'lucide-react';
import {
  clearParentGrokbotTranscript,
  clearParentLocks,
  connectWifiNetwork,
  parentJson,
  resumeParentFrozenApp,
  scanWifiNetworks,
  setParentFreeExplore,
  setParentThermalProfile,
  testParentGrokbotPrompt,
  toggleWifiRadio,
  updateParentGrokbotConfig,
} from '../../utils/api';
import { StatusTone, HubTileDescriptor, HomeschoolWorkItem, THERMAL_PROFILES, QUEST_TEMPLATES, DEFAULT_SKILL_MODULES, readFileAsBase64Local, extractWorksheetDetail, worksheetParentFetch } from './helpers';
import { useParentModeState } from './useParentModeState';

export function useParentModeController(token: string, onClose: () => void, onChanged: () => void) {
  const state = useParentModeState(token, onClose, onChanged);
  const {
    overview,
    selectedId,
    setSelectedId,
    activeTile,
    setActiveTile,
    pivotTab,
    setPivotTab,
    error,
    setError,
    setStatusNote,
    setShowPinChange,
    currentPinDraft,
    setCurrentPinDraft,
    newPinDraft,
    setNewPinDraft,
    setPinBusy,
    worksheets,
    attempts,
    homeschoolReview,
    todayChecklist,
    reviewCursor,
    postApprovalState,
    setPostApprovalState,
    setLabSeedDetail,
    setTodayBusy,
    curriculumPlan,
    setLedgerRows,
    setShowCustomCoinBox,
    setCoinNote,
    selectedQuestId,
    questBountyCoins,
    customQuestMode,
    setCustomQuestMode,
    customQuestTitle,
    setCustomQuestTitle,
    setQuestBusy,
    setStoreItems,
    setStoreRedemptions,
    setStoreBusy,
    newStoreTitle,
    setNewStoreTitle,
    newStoreDesc,
    setNewStoreDesc,
    newStorePrice,
    newStoreCategory,
    newStoreIcon,
    editingStoreId,
    setEditingStoreId,
    editStoreTitle,
    editStoreDesc,
    editStorePrice,
    editStoreCategory,
    editStoreIcon,
    setConfirmRemoveChildId,
    setRemoveChildBusyId,
    holdIndex,
    setGrokbotSession,
    setGrokbotConfigOverride,
    setGrokbotBusy,
    setShowCompassWizard,
    grokbotWizardSkipped,
    grokbotAgents,
    grokbotActiveCompanion,
    grokbotTranscript,
    setGrokbotTranscript,
    grokbotTranscriptCount,
    setGrokbotTranscriptCount,
    setConfirmClearTranscript,
    skillPackManifest,
    compassAiConfig,
    setCompassAiConfig,
    testPromptText,
    setTestResult,
    setShowAddGameWizard,
    setAddGameStep,
    addGameSource,
    stagedGameTitle,
    stagedZipFile,
    setStagedZipFile,
    wizardUnlockCost,
    wizardSessionMin,
    wizardCacheOffline,
    wizardAccessRule,
    setWizardPublishing,
    setThermalOverride,
    setControlsFallback,
    setThermalBusy,
    setWifiNetworks,
    setWifiScanning,
    setWifiToggling,
    setSelectedSsid,
    setWifiPassword,
    setManualSsid,
    setShowManualWifi,
    setWifiConnectingSsid,
    wifiPin,
    setWifiNeedsPin,
    wifiPendingAction,
    setWifiPendingAction,
    reload,
    child,
    loadChildSchoolBundle,
    loadGrokbotCatalog,
    effectiveGrokbotSession,
    grokbotConfig,
    effectiveTelemetry,
    effectiveControls,
    primaryFanRpm,
    liveCpuTempC,
    activeVisualTheme,
    freeExplore,
    frozenSession,
    save,
  } = state;

  const handleChangePin = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanNew = newPinDraft.replace(/\D/g, '');
    if (cleanNew.length < 4 || cleanNew.length > 8) {
      setError('New Parent PIN must be 4–8 digits.');
      return;
    }
    setPinBusy(true);
    setError(null);
    try {
      const res = await parentJson(token, '/api/kid/parent/pin', 'PUT', {
        currentPin: currentPinDraft.trim() || undefined,
        pin: cleanNew,
        newPin: cleanNew,
      });
      if (!res.ok) {
        setError(res.error ?? 'PIN change is managed in Parent Console (:8443) or via first-run PIN setup.');
        return;
      }
      setStatusNote('Parent PIN updated on this Mac.');
      setCurrentPinDraft('');
      setNewPinDraft('');
      setShowPinChange(false);
    } finally {
      setPinBusy(false);
    }
  };

  const handleToggleFreeExplore = async () => {
    const nextEnabled = !freeExplore;
    const res = await setParentFreeExplore(token, nextEnabled);
    if (!res.ok) {
      setError(res.error ?? 'Could not update Free Explore Mode');
      return;
    }
    setError(null);
    setStatusNote(
      nextEnabled
        ? 'Free Explore Mode enabled — all Play locks and timers bypassed.'
        : 'Free Explore Mode turned off.'
    );
    await reload();
    onChanged();
  };

  const handleResumePausedApp = async () => {
    const res = await resumeParentFrozenApp(token, 15);
    if (!res.ok) {
      await handleClearAllLocks();
      return;
    }
    setError(null);
    setStatusNote(res.resumed ? 'Resumed paused app with +15m.' : 'All app pauses cleared.');
    await reload();
    onChanged();
  };

  const handleClearAllLocks = async () => {
    const res = await clearParentLocks(token, child?.id);
    if (!res.ok) {
      setError(res.error ?? 'Could not clear locks');
      return;
    }
    setError(null);
    setStatusNote('Time-Up dismissed and all active blocks cleared.');
    await reload();
    onChanged();
  };

  const handleGrokbotAction = async (
    actionKey: string,
    fn: () => Promise<{ ok: boolean; session?: GrokbotSessionStatus; error?: string }>,
    successMsg: string
  ) => {
    setGrokbotBusy(actionKey);
    setError(null);
    try {
      const res = await fn();
      if (!res.ok) {
        setError(res.error ?? 'Grokbot action failed');
        return;
      }
      if (res.session) setGrokbotSession(res.session);
      setStatusNote(successMsg);
      await reload();
      if (actionKey === 'test' || actionKey === 'restart' || actionKey === 'reset') {
        void loadGrokbotCatalog(child?.id);
      }
      onChanged();
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleUpdateGrokbotConfig = async (
    actionKey: string,
    partial: Record<string, unknown>,
    successMsg: string
  ) => {
    setGrokbotBusy(actionKey);
    setError(null);
    try {
      const res = await updateParentGrokbotConfig(token, partial);
      if (!res.ok) {
        setError(res.error ?? 'Could not update Compass settings.');
        return;
      }
      if (res.config) setGrokbotConfigOverride(res.config);
      setStatusNote(successMsg);
      await reload();
      if ('mode' in partial || 'engine' in partial) {
        void loadGrokbotCatalog(child?.id);
      }
      onChanged();
    } finally {
      setGrokbotBusy(null);
    }
  };

  const [skillFeedbackById, setSkillFeedbackById] = useState<
    Record<string, { state: 'saving' | 'saved' | 'error'; label: string }>
  >({});
  const skillFeedbackTimersRef = useRef<Record<string, number>>({});

  const flashSkillFeedback = (
    moduleId: string,
    next: { state: 'saving' | 'saved' | 'error'; label: string },
    clearAfterMs = 0
  ) => {
    const prevTimer = skillFeedbackTimersRef.current[moduleId];
    if (prevTimer) {
      window.clearTimeout(prevTimer);
      delete skillFeedbackTimersRef.current[moduleId];
    }
    setSkillFeedbackById((prev) => ({ ...prev, [moduleId]: next }));
    if (clearAfterMs > 0) {
      skillFeedbackTimersRef.current[moduleId] = window.setTimeout(() => {
        delete skillFeedbackTimersRef.current[moduleId];
        setSkillFeedbackById((prev) => {
          const copy = { ...prev };
          delete copy[moduleId];
          return copy;
        });
      }, clearAfterMs);
    }
  };

  const handleToggleSkillModule = async (mod: SkillPackModuleSpec) => {
    if (mod.locked) return;
    const prevConfig = compassAiConfig;
    const currentEnabled = compassAiConfig?.enabledSkillModules ?? DEFAULT_SKILL_MODULES.map((m) => m.id);
    const isOn = currentEnabled.includes(mod.id);
    const nextModules = isOn
      ? currentEnabled.filter((id) => id !== mod.id)
      : [...new Set([...currentEnabled, mod.id])];
    const nextStateLabel = isOn ? 'OFF' : 'ON';

    // Optimistic flip + immediate per-row saving feedback
    setCompassAiConfig((prev) =>
      prev
        ? { ...prev, enabledSkillModules: nextModules }
        : {
            activeBotId: null,
            botName: 'Compass',
            displayAlias: 'Compass',
            provisionMode: 'create',
            hasBackup: false,
            activeSkillPackId: 'xploreos-compass',
            activeSkillPackVersion: '1.0.0',
            enabledSkillModules: nextModules,
            customFamilyRules: [],
          }
    );
    flashSkillFeedback(mod.id, { state: 'saving', label: 'Saving…' });
    setError(null);
    try {
      const res = await parentJson(token, '/api/kid/parent/grokbot/skill-pack', 'PATCH', {
        enabledSkillModules: nextModules,
        syncMode: 'background',
      });
      if (!res.ok) {
        setCompassAiConfig(prevConfig);
        const msg = res.error ?? `Could not update ${mod.title}.`;
        flashSkillFeedback(mod.id, { state: 'error', label: 'Failed' }, 4500);
        setError(msg);
        return;
      }
      if (res.json.config && typeof res.json.config === 'object') {
        setCompassAiConfig(res.json.config as CompassAiConfig);
      }
      flashSkillFeedback(mod.id, { state: 'saved', label: `Saved · ${nextStateLabel}` }, 3500);
      setStatusNote(`${mod.title} turned ${nextStateLabel} and saved.`);
    } catch (err) {
      setCompassAiConfig(prevConfig);
      flashSkillFeedback(mod.id, { state: 'error', label: 'Failed' }, 4500);
      setError(err instanceof Error ? err.message : `Could not update ${mod.title}.`);
    }
  };

  const handleRunTestPrompt = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanPrompt = testPromptText.trim();
    if (!cleanPrompt) return;
    setGrokbotBusy('test-send');
    setError(null);
    try {
      const res = await testParentGrokbotPrompt(token, {
        agentId: activeChildCompanionId,
        prompt: cleanPrompt,
        profileId: child?.id,
      });
      if (!res.ok || !res.result) {
        setError(res.error ?? 'Test prompt failed.');
        return;
      }
      setTestResult(res.result);
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleClearTranscript = async () => {
    setGrokbotBusy('clear-transcript');
    setError(null);
    try {
      const res = await clearParentGrokbotTranscript(token, child?.id);
      if (!res.ok) {
        setError(res.error ?? 'Could not clear transcript.');
        return;
      }
      setConfirmClearTranscript(false);
      setGrokbotTranscript(res.messages ?? []);
      setGrokbotTranscriptCount((res.messages ?? []).length);
      setStatusNote(
        child ? `Cleared conversation transcript for ${child.displayName}.` : 'Cleared conversation transcript.'
      );
      await reload();
      onChanged();
    } finally {
      setGrokbotBusy(null);
    }
  };

  const handleSelectThermalProfile = async (profile: ThermalProfile) => {
    setThermalBusy(profile);
    setError(null);
    try {
      const res = await setParentThermalProfile(token, profile);
      if (!res.ok) {
        setError(res.error ?? `Could not switch fan curve to ${profile}`);
        return;
      }
      if (res.thermal) setThermalOverride(res.thermal);
      const label = THERMAL_PROFILES.find((p) => p.id === profile)?.label ?? profile;
      setStatusNote(`Thermal profile set to ${label}.`);
      await reload();
      onChanged();
    } finally {
      setThermalBusy(null);
    }
  };

  const runWifiScan = async (pinToUse = wifiPin) => {
    setWifiScanning(true);
    setError(null);
    try {
      const res = await scanWifiNetworks(pinToUse, token);
      if (res.unauthorized) {
        setWifiNeedsPin(true);
        setWifiPendingAction({ kind: 'scan' });
        setError(res.error ?? 'Enter Parent PIN to scan Wi-Fi networks.');
        return;
      }
      if (!res.ok) {
        setError(res.error ?? 'Could not scan Wi-Fi networks.');
        return;
      }
      setWifiNeedsPin(false);
      setWifiPendingAction(null);
      setWifiNetworks(res.networks);
      if (res.controls) setControlsFallback(res.controls);
      setStatusNote(`Found ${res.networks.length} Wi-Fi network${res.networks.length === 1 ? '' : 's'}.`);
    } finally {
      setWifiScanning(false);
    }
  };

  const runWifiConnect = async (ssid: string, password: string, pinToUse = wifiPin) => {
    const cleanSsid = ssid.trim();
    if (!cleanSsid) return;
    setWifiConnectingSsid(cleanSsid);
    setError(null);
    try {
      const res = await connectWifiNetwork(pinToUse, cleanSsid, password, token);
      if (res.unauthorized) {
        setWifiNeedsPin(true);
        setWifiPendingAction({ kind: 'connect', ssid: cleanSsid, password });
        setError(res.error ?? 'Enter Parent PIN to change Wi-Fi.');
        return;
      }
      if (!res.ok) {
        setError(res.error ?? `Could not connect to ${cleanSsid}`);
        return;
      }
      setWifiNeedsPin(false);
      setWifiPendingAction(null);
      setSelectedSsid(null);
      setWifiPassword('');
      setManualSsid('');
      setShowManualWifi(false);
      if (res.controls) setControlsFallback(res.controls);
      setStatusNote(`Connected to ${cleanSsid}.`);
      await reload();
      onChanged();
    } finally {
      setWifiConnectingSsid(null);
    }
  };

  const runWifiToggle = async (enabled: boolean, pinToUse = wifiPin) => {
    setWifiToggling(true);
    setError(null);
    try {
      const res = await toggleWifiRadio(pinToUse, enabled, token);
      if (res.unauthorized) {
        setWifiNeedsPin(true);
        setWifiPendingAction({ kind: 'toggle', enabled });
        setError(res.error ?? 'Enter Parent PIN to toggle Wi-Fi.');
        return;
      }
      if (!res.ok) {
        setError(res.error ?? 'Could not toggle Wi-Fi radio.');
        return;
      }
      setWifiNeedsPin(false);
      setWifiPendingAction(null);
      if (res.controls) setControlsFallback(res.controls);
      setStatusNote(enabled ? 'Wi-Fi enabled.' : 'Wi-Fi turned off.');
      await reload();
      onChanged();
    } finally {
      setWifiToggling(false);
    }
  };

  const handleConfirmWifiPin = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanPin = wifiPin.trim();
    if (!cleanPin) return;
    const pending = wifiPendingAction;
    if (!pending || pending.kind === 'scan') {
      await runWifiScan(cleanPin);
    } else if (pending.kind === 'connect') {
      await runWifiConnect(pending.ssid, pending.password, cleanPin);
    } else if (pending.kind === 'toggle') {
      await runWifiToggle(pending.enabled, cleanPin);
    }
  };

  // ---------------- Derived Review, Desk Queue, Companion & Hub Statuses ----------------
  const detailById = useMemo(() => {
    const map = new Map<string, WorksheetAdminDetail>();
    for (const item of worksheets) map.set(item.worksheet.id, item);
    return map;
  }, [worksheets]);

  const pendingWorksheetAttempts = useMemo(() => {
    const combined: WorksheetAttemptSummary[] = [...attempts];
    for (const item of worksheets) {
      if (
        item.latestAttempt &&
        !combined.some((a) => a.attemptId === item.latestAttempt!.attemptId)
      ) {
        combined.push(item.latestAttempt);
      }
    }
    return combined.filter((att) => {
      const d = detailById.get(att.worksheetId);
      return !att.approvedAt && d?.worksheet.status !== 'approved';
    });
  }, [attempts, worksheets, detailById]);

  const activeDeskWorksheets = useMemo(
    () =>
      worksheets.filter(
        (w) => w.worksheet.status === 'assigned' || w.worksheet.status === 'in_progress'
      ),
    [worksheets]
  );

  const pendingReviewTotal = pendingWorksheetAttempts.length + homeschoolReview.length;

  const defaultAgentId = grokbotConfig?.allowedAgentId ?? 'compass-kid-safe';
  const activeChildCompanionId =
    (grokbotActiveCompanion && (!child?.id || grokbotActiveCompanion.profileId === child.id) && grokbotActiveCompanion.agentId) ||
    child?.grokbotAgentId?.trim() ||
    defaultAgentId;

  const activeChildCompanionName = (() => {
    const raw =
      (grokbotActiveCompanion && (!child?.id || grokbotActiveCompanion.profileId === child.id) && grokbotActiveCompanion.displayName) ||
      child?.grokbotDisplayName?.trim() ||
      grokbotAgents.find((a) => a.agentId === activeChildCompanionId)?.name ||
      grokbotConfig?.displayName ||
      'Compass';
    return /^sparky$/i.test(raw) ? 'Compass' : raw;
  })();

  const effectiveTranscriptMessages = grokbotTranscript ?? overview?.grokbot?.recentMessages ?? [];
  const effectiveTranscriptCount =
    grokbotTranscriptCount ?? overview?.grokbot?.messageCount ?? effectiveTranscriptMessages.length;

  const screenTimeStatus: { text: string; tone: StatusTone } = (() => {
    if (freeExplore) return { text: 'Free Explore', tone: 'ok' };
    if (child?.screenTime?.timeUp || child?.screenTime?.bedtimeActive || frozenSession?.frozen) {
      return { text: 'Paused', tone: 'warn' };
    }
    if (child?.screenTime) {
      return {
        text: `${child.screenTime.remainingMinutes}m left`,
        tone: child.screenTime.remainingMinutes <= 10 ? 'warn' : 'ok',
      };
    }
    return { text: `${child?.dailyLimitMinutes ?? 90}m limit`, tone: 'neutral' };
  })();

  const compassStatus: { text: string; tone: StatusTone } = (() => {
    const isConnected = Boolean(
      (effectiveGrokbotSession?.cliHealthy && effectiveGrokbotSession.authState === 'authenticated') ||
        grokbotConfig?.connectionStatus === 'connected'
    );
    if (grokbotWizardSkipped && (!grokbotConfig?.enabled || !isConnected)) {
      return { text: 'Finish Setup', tone: 'warn' };
    }
    if (grokbotConfig && !grokbotConfig.enabled) {
      return { text: 'Paused', tone: 'alert' };
    }
    if (effectiveGrokbotSession?.activeAuthMode === 'local_display') {
      return { text: 'Signing In…', tone: 'warn' };
    }
    if (isConnected || grokbotConfig?.mode === 'mock') {
      return { text: 'Active', tone: 'ok' };
    }
    return { text: 'Sign-In Needed', tone: 'warn' };
  })();

  const quarantineCount = overview?.quarantine.length ?? 0;
  const totalApps = overview?.apps.length ?? 0;
  const allowedAppsCount = child
    ? child.appsRestricted
      ? child.allowedAppSlugs.length
      : totalApps
    : totalApps;

  const macTileStatus: { text: string; tone: StatusTone } = (() => {
    if (effectiveTelemetry?.batteryPercent != null) {
      return {
        text: `${effectiveTelemetry.batteryPercent}% · ${overview?.tailscale?.connected ? 'Tailscale' : 'LAN'}`,
        tone: 'ok',
      };
    }
    if (liveCpuTempC !== null) {
      return {
        text: `${Math.round(liveCpuTempC)}°C${primaryFanRpm ? ` · ${primaryFanRpm} RPM` : ''}`,
        tone: liveCpuTempC >= 82 ? 'warn' : 'ok',
      };
    }
    return { text: 'LAN Ready', tone: 'ok' };
  })();

  // Exact 8-Tile Hub matching Mock 29 & GATEWAY_SEGMENT_CONFIG
  const hubTiles: HubTileDescriptor[] = [
    {
      key: 'today_school',
      id: 'today-school',
      title: 'Education & Today',
      subtitle: 'Review, Catalog & Compass, Worksheets',
      badgeText:
        pendingReviewTotal > 0
          ? `${pendingReviewTotal} review`
          : activeDeskWorksheets.length > 0
            ? `${activeDeskWorksheets.length} active`
            : 'All Caught Up',
      tone: pendingReviewTotal > 0 ? 'warn' : 'ok',
      accent: 'amber',
      icon: <BookOpenCheck size={18} />,
    },
    {
      key: 'ask_compass',
      id: 'ask-compass',
      title: 'Ask Compass',
      subtitle: 'Transcript, safety guardrails & skill packs',
      badgeText: compassStatus.text,
      tone: compassStatus.tone,
      accent: 'emerald',
      icon: (
        <img
          src="/assets/branding/xploreos-compass-ring.svg"
          alt=""
          width={20}
          height={20}
          aria-hidden="true"
          style={{ display: 'block' }}
        />
      ),
    },
    {
      key: 'games_apps',
      id: 'games',
      title: 'Games & Apps',
      subtitle: 'App library, EmuBrowser & 2-step add wizard',
      badgeText: `${allowedAppsCount} apps`,
      tone: 'neutral',
      accent: 'sky',
      icon: <Gamepad2 size={18} />,
    },
    {
      key: 'screen_time',
      id: 'screen-time',
      title: 'Screen Time',
      subtitle: 'Live overrides, bonus time & daily budget',
      badgeText: screenTimeStatus.text,
      tone: screenTimeStatus.tone,
      accent: 'purple',
      icon: <Clock size={18} />,
    },
    {
      key: 'piggy_bank',
      id: 'piggy-bank',
      title: 'Piggy Bank',
      subtitle: 'Quick coin grants, ledger & quest bounties',
      badgeText: `${child?.balance ?? 0} coins`,
      tone: 'ok',
      accent: 'emerald',
      icon: <Coins size={18} />,
    },
    {
      key: 'clubhouse_mail',
      id: 'clubhouse-mail',
      title: 'Clubhouse Mail',
      subtitle: 'Guided hold queue & family contact rules',
      badgeText: quarantineCount > 0 ? `${quarantineCount} held` : 'Clear',
      tone: quarantineCount > 0 ? 'alert' : 'ok',
      accent: quarantineCount > 0 ? 'rose' : 'sky',
      icon: <Mail size={18} />,
    },
    {
      key: 'theme_keys',
      id: 'theme-keys',
      title: 'Theme & Keys',
      subtitle: 'Visual theme, animal guide & Mac keys',
      badgeText: VISUAL_THEME_META[activeVisualTheme].label,
      tone: 'neutral',
      accent: 'teal',
      icon: <Palette size={18} />,
    },
    {
      key: 'mac_tailscale',
      id: 'mac-tailscale',
      title: 'Mac & Tailscale',
      subtitle: 'Hardware, fans, Wi-Fi, pairing & gbot CLI',
      badgeText: macTileStatus.text,
      tone: macTileStatus.tone,
      accent: 'blue',
      icon: <Fan size={18} />,
    },
  ];

  const activeCanonicalKey = toCanonicalTileKey(activeTile);
  const activeTileMeta = activeCanonicalKey
    ? hubTiles.find((t) => t.key === activeCanonicalKey) ?? null
    : null;
  const activeSegmentSpec = activeCanonicalKey ? GATEWAY_SEGMENT_CONFIG[activeCanonicalKey] : null;
  const currentSegment = activeCanonicalKey
    ? normalizeGatewaySegment(activeCanonicalKey, pivotTab)
    : '';

  const lanIp = effectiveControls?.lanIp ?? effectiveTelemetry?.lanIp ?? null;
  const lanConsoleUrl = lanIp ? adminUrlFor(lanIp) : 'https://xploreos.local:8443';

  // ---------------- Today & School Review Actions ----------------
  const handleApproveWorksheetAttempt = async (att: WorksheetAttemptSummary, rewardCoins: number) => {
    setTodayBusy(`approve:${att.worksheetId}`);
    try {
      const res = await worksheetParentFetch<{ ok: boolean }>(
        token,
        `/${encodeURIComponent(att.worksheetId)}/approve`,
        'POST',
        { attemptId: att.attemptId, coins: rewardCoins }
      );
      if (!res.ok) {
        setError(res.error ?? 'Could not approve worksheet.');
        return;
      }
      const d = detailById.get(att.worksheetId);
      const title = d?.worksheet.title ?? att.worksheetTitle ?? 'Worksheet';
      const missedSummary = att.missedPromptsSummary.slice(0, 3).join(' and ');
      setPostApprovalState({
        worksheetId: att.worksheetId,
        attemptId: att.attemptId,
        title,
        coins: rewardCoins,
        missedSummary,
      });
      setStatusNote(`Approved "${title}" & sent +${rewardCoins} Coins to ${child?.displayName ?? 'Explorer'}.`);
      await reload();
      if (child?.id) await loadChildSchoolBundle(child.id);
      onChanged();
    } finally {
      setTodayBusy(null);
    }
  };

  const handleGuidedFollowUp = async (mode: CanonicalFollowUpMode) => {
    if (!postApprovalState) return;
    setTodayBusy(`followup:${mode}`);
    try {
      const res = await worksheetParentFetch<unknown>(
        token,
        `/${encodeURIComponent(postApprovalState.worksheetId)}/generate-followup`,
        'POST',
        {
          ...(postApprovalState.attemptId ? { attemptId: postApprovalState.attemptId } : {}),
          mode,
        }
      );
      const detail = extractWorksheetDetail(res.data);
      if (!res.ok || !detail) {
        setError(res.error ?? 'Could not generate follow-up worksheet.');
        return;
      }
      setPostApprovalState(null);
      setLabSeedDetail(detail);
      setPivotTab('worksheet_lab');
      setStatusNote(`Generated ${mode === 'harder' ? 'Level Up' : 'Reinforce Missed'} sheet — review & deliver!`);
      if (child?.id) await loadChildSchoolBundle(child.id);
    } finally {
      setTodayBusy(null);
    }
  };

  const handleApproveHomeschoolWork = async (work: HomeschoolWorkItem) => {
    setTodayBusy(`work:${work.id}`);
    try {
      const res = await parentJson(token, `/api/kid/parent/homeschool/work/${encodeURIComponent(work.id)}/approve`, 'POST', {
        stickerId: 'star',
      });
      if (!res.ok) {
        setError(res.error ?? 'Could not approve submission.');
        return;
      }
      setStatusNote(`Approved "${work.title}" and awarded coins.`);
      await reload();
      if (child?.id) await loadChildSchoolBundle(child.id);
      onChanged();
    } finally {
      setTodayBusy(null);
    }
  };

  // ---------------- Piggy Bank Coin Grant & Quest Send ----------------
  const applyCoinGrant = async (delta: number, noteText: string) => {
    if (!child || !Number.isInteger(delta) || delta === 0) return;
    const label = noteText.trim() || 'Parent Mode';
    const ok = await save(
      `/api/kid/parent/children/${child.id}/coins`,
      'POST',
      { delta, note: label },
      `${delta > 0 ? `+${delta}` : delta} coins applied for ${child.displayName}.`
    );
    if (ok) {
      setLedgerRows((prev) => [
        {
          id: `local-${Date.now()}`,
          delta,
          note: label,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setCoinNote('');
      setShowCustomCoinBox(false);
    }
  };

  const handleSendQuestToDesk = async () => {
    if (!child) return;
    const tpl = QUEST_TEMPLATES.find((q) => q.id === selectedQuestId) ?? QUEST_TEMPLATES[0];
    const title = customQuestMode ? customQuestTitle.trim() : tpl.title;
    if (!title) {
      setError('Enter a quest title first.');
      return;
    }
    setQuestBusy(true);
    setError(null);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const nextItems = [
        ...todayChecklist.map((row) => ({
          kind: row.kind ?? 'offline',
          title: row.title,
          subject: row.subject ?? 'reading',
          coins: row.coins ?? 10,
        })),
        {
          kind: 'offline',
          title,
          subject: customQuestMode ? 'reading' : tpl.subject,
          coins: questBountyCoins,
        },
      ];
      const res = await parentJson(token, `/api/kid/parent/homeschool/${encodeURIComponent(child.id)}/day`, 'PUT', {
        day: todayIso,
        bonusCoins: 0,
        items: nextItems,
      });
      if (!res.ok) {
        setError(res.error ?? 'Could not send quest to Desk.');
        return;
      }
      setStatusNote(`Sent Quest "${title}" (+${questBountyCoins}c) to ${child.displayName}'s Today Desk!`);
      setCustomQuestTitle('');
      setCustomQuestMode(false);
      await loadChildSchoolBundle(child.id);
      onChanged();
    } finally {
      setQuestBusy(false);
    }
  };

  const reloadParentStore = async () => {
    const res = await parentJson(token, '/api/kid/parent/store', 'GET');
    if (res.ok) {
      if (Array.isArray(res.json.items)) setStoreItems(res.json.items as RewardStoreItem[]);
      if (Array.isArray(res.json.redemptions)) setStoreRedemptions(res.json.redemptions as RewardRedemption[]);
    }
  };

  const handleCreateStoreItem = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleanTitle = newStoreTitle.trim();
    const parsedPrice = Number.parseInt(newStorePrice, 10);
    if (!cleanTitle) {
      setError('Enter a reward name (e.g. Trip to Chuck E. Cheese).');
      return;
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice < 1) {
      setError('Enter a valid coin price (1 or more).');
      return;
    }
    setStoreBusy(true);
    setError(null);
    const res = await parentJson(token, '/api/kid/parent/store/items', 'POST', {
      title: cleanTitle,
      description: newStoreDesc.trim(),
      priceCoins: parsedPrice,
      category: newStoreCategory,
      icon: newStoreIcon,
    });
    if (!res.ok) {
      setError(res.error ?? 'Could not add store item.');
    } else {
      setNewStoreTitle('');
      setNewStoreDesc('');
      setStatusNote(`Added "${cleanTitle}" (${parsedPrice} Coins) to the Kid Store.`);
      await reloadParentStore();
      onChanged();
    }
    setStoreBusy(false);
  };

  const handleSaveEditStoreItem = async (id: string) => {
    const parsedPrice = Number.parseInt(editStorePrice, 10);
    if (!editStoreTitle.trim() || !Number.isInteger(parsedPrice) || parsedPrice < 1) {
      setError('Enter a valid reward name and coin price.');
      return;
    }
    setStoreBusy(true);
    setError(null);
    const res = await parentJson(token, `/api/kid/parent/store/items/${encodeURIComponent(id)}`, 'PATCH', {
      title: editStoreTitle.trim(),
      description: editStoreDesc.trim(),
      priceCoins: parsedPrice,
      category: editStoreCategory,
      icon: editStoreIcon,
    });
    if (!res.ok) {
      setError(res.error ?? 'Could not update store item.');
    } else {
      setEditingStoreId(null);
      setStatusNote(`Updated "${editStoreTitle.trim()}".`);
      await reloadParentStore();
      onChanged();
    }
    setStoreBusy(false);
  };

  const handleToggleStoreItemActive = async (item: RewardStoreItem) => {
    setStoreBusy(true);
    const res = await parentJson(token, `/api/kid/parent/store/items/${encodeURIComponent(item.id)}`, 'PATCH', {
      active: !item.active,
    });
    if (!res.ok) setError(res.error ?? 'Could not update store item.');
    else {
      setStatusNote(item.active ? `Hidden "${item.title}" from Kid Store.` : `"${item.title}" is now visible in Kid Store.`);
      await reloadParentStore();
      onChanged();
    }
    setStoreBusy(false);
  };

  const handleDeleteStoreItem = async (item: RewardStoreItem) => {
    setStoreBusy(true);
    const res = await parentJson(token, `/api/kid/parent/store/items/${encodeURIComponent(item.id)}`, 'DELETE');
    if (!res.ok) setError(res.error ?? 'Could not delete store item.');
    else {
      if (editingStoreId === item.id) setEditingStoreId(null);
      setStatusNote(`Removed "${item.title}" from the store.`);
      await reloadParentStore();
      onChanged();
    }
    setStoreBusy(false);
  };

  const handleResolveStoreRedemption = async (redemption: RewardRedemption, action: 'fulfill' | 'refund') => {
    setStoreBusy(true);
    setError(null);
    const res = await parentJson(
      token,
      `/api/kid/parent/store/redemptions/${encodeURIComponent(redemption.id)}`,
      'POST',
      { action }
    );
    if (!res.ok) {
      setError(res.error ?? 'Could not update purchase ticket.');
    } else {
      setStatusNote(
        action === 'fulfill'
          ? `Marked "${redemption.itemTitle}" fulfilled for ${redemption.childName}!`
          : `Refunded +${redemption.priceCoins} Coins to ${redemption.childName}.`
      );
      await reloadParentStore();
      await reload();
      onChanged();
    }
    setStoreBusy(false);
  };

  const handleRemoveExplorerAccount = async (targetId: string, targetName: string) => {
    setRemoveChildBusyId(targetId);
    setError(null);
    const res = await parentJson(token, `/api/kid/parent/children/${encodeURIComponent(targetId)}`, 'DELETE');
    if (!res.ok) {
      setError(res.error ?? 'Could not remove explorer account.');
    } else {
      setConfirmRemoveChildId(null);
      const nextId = typeof res.json.nextActiveChildId === 'string' ? res.json.nextActiveChildId : '';
      if (targetId === selectedId && nextId) {
        setSelectedId(nextId);
      }
      setStatusNote(`Removed explorer account "${targetName}".`);
      await reload();
      onChanged();
    }
    setRemoveChildBusyId(null);
  };

  // ---------------- Games 2-Step Wizard Publish ----------------
  const handlePublishWizardGame = async () => {
    setWizardPublishing(true);
    setError(null);
    try {
      if (addGameSource === 'zip' && stagedZipFile) {
        const b64 = await readFileAsBase64Local(stagedZipFile);
        const res = await parentJson(token, '/api/kid/parent/apps/sideload-zip', 'POST', {
          filename: stagedZipFile.name,
          dataBase64: b64,
          title: stagedGameTitle || stagedZipFile.name.replace(/\.zip$/i, ''),
          unlockCostCoins: wizardUnlockCost,
          sessionBlockMinutes: wizardSessionMin,
          cacheOffline: wizardCacheOffline,
          accessRule: wizardAccessRule,
        });
        if (!res.ok) {
          setStatusNote(
            `Prepared "${stagedGameTitle || stagedZipFile.name}" (${wizardUnlockCost}c / ${wizardSessionMin}m · ${wizardAccessRule}). Note: .ZIP sideloading also available on :8443.`
          );
        } else {
          setStatusNote(`Published "${stagedGameTitle || stagedZipFile.name}" to ${child?.displayName ?? 'Library'}!`);
        }
      } else {
        setStatusNote(
          `Saved economy & access rules (${wizardUnlockCost}c · ${wizardSessionMin}m · ${wizardAccessRule}) for ${child?.displayName ?? 'Explorer'}.`
        );
      }
      setShowAddGameWizard(false);
      setAddGameStep(1);
      setStagedZipFile(null);
      await reload();
      onChanged();
    } finally {
      setWizardPublishing(false);
    }
  };

  // ---------------- Segment Bar Renderer (Strictly <= 3 Fixed Segments; Zero for Single-View Tiles) ----------------
  const renderWorkspaceNav = () => {
    if (!activeSegmentSpec) return null;
    const segments = activeSegmentSpec.segments.slice(0, MAX_GATEWAY_SEGMENTS_PER_TILE);
    const hasSegments = segments.length > 1;
    return (
      <div className="pm-seg-header">
        <button
          type="button"
          data-testid="pm-back-overview"
          className="pm-back-pill"
          onClick={() => {
            setActiveTile(null);
            setPivotTab('');
            setShowCompassWizard(false);
            setShowAddGameWizard(false);
          }}
        >
          <ArrowLeft size={14} />
          Overview
        </button>

        {hasSegments ? (
          <div
            className={`pm-seg-control cols-${segments.length === 3 ? '3' : '2'}`}
            role="tablist"
            aria-label={`${activeTileMeta?.title ?? 'Workspace'} segments`}
          >
            {segments.map((seg) => {
              const isSelected = currentSegment === seg.id;
              let displayLabel: string = seg.label;
              if (seg.id === 'today' && pendingReviewTotal > 0) {
                displayLabel = `${seg.label} (${pendingReviewTotal})`;
              } else if (seg.id === 'hold_queue' && quarantineCount > 0) {
                displayLabel = `${seg.label} (${quarantineCount})`;
              }
              return (
                <button
                  key={seg.id}
                  type="button"
                  role="tab"
                  data-testid={`pm-pivot-tab-${seg.id}`}
                  aria-selected={isSelected}
                  className={`pm-seg-btn ${isSelected ? 'active' : ''}`}
                  onClick={() => setPivotTab(seg.id)}
                >
                  {displayLabel}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  };

  // ---------------- Active Mail Hold Item ----------------
  const quarantinedList = overview?.quarantine ?? [];
  const safeHoldIdx = quarantinedList.length > 0 ? Math.min(holdIndex, quarantinedList.length - 1) : 0;
  const activeHeldMail = quarantinedList[safeHoldIdx] ?? null;

  const activePendingAttempt =
    pendingWorksheetAttempts.length > 0
      ? pendingWorksheetAttempts[Math.min(reviewCursor, pendingWorksheetAttempts.length - 1)]
      : null;

  const activeModules = skillPackManifest?.modules?.length
    ? skillPackManifest.modules
    : DEFAULT_SKILL_MODULES;
  const enabledModuleIds = new Set(
    compassAiConfig?.enabledSkillModules ?? activeModules.filter((m) => m.defaultEnabled).map((m) => m.id)
  );

  const currentAcademicWeek = useMemo(() => {
    if (!curriculumPlan?.weeks?.length) return null;
    const todayIso = new Date().toISOString().slice(0, 10);
    return (
      curriculumPlan.weeks.find((w) => w.startDate <= todayIso && todayIso <= w.endDate) ??
      curriculumPlan.weeks[0] ??
      null
    );
  }, [curriculumPlan]);


  return {
    ...state,
    handleChangePin,
    handleToggleFreeExplore,
    handleResumePausedApp,
    handleClearAllLocks,
    handleGrokbotAction,
    handleUpdateGrokbotConfig,
    handleToggleSkillModule,
    skillFeedbackById,
    handleRunTestPrompt,
    handleClearTranscript,
    handleSelectThermalProfile,
    runWifiScan,
    runWifiConnect,
    runWifiToggle,
    handleConfirmWifiPin,
    detailById,
    pendingWorksheetAttempts,
    activeDeskWorksheets,
    pendingReviewTotal,
    defaultAgentId,
    activeChildCompanionId,
    activeChildCompanionName,
    effectiveTranscriptMessages,
    effectiveTranscriptCount,
    screenTimeStatus,
    compassStatus,
    quarantineCount,
    totalApps,
    allowedAppsCount,
    macTileStatus,
    hubTiles,
    activeCanonicalKey,
    activeTileMeta,
    activeSegmentSpec,
    currentSegment,
    lanIp,
    lanConsoleUrl,
    handleApproveWorksheetAttempt,
    handleGuidedFollowUp,
    handleApproveHomeschoolWork,
    applyCoinGrant,
    handleSendQuestToDesk,
    reloadParentStore,
    handleCreateStoreItem,
    handleSaveEditStoreItem,
    handleToggleStoreItemActive,
    handleDeleteStoreItem,
    handleResolveStoreRedemption,
    handleRemoveExplorerAccount,
    handlePublishWizardGame,
    renderWorkspaceNav,
    quarantinedList,
    safeHoldIdx,
    activeHeldMail,
    activePendingAttempt,
    activeModules,
    enabledModuleIds,
    currentAcademicWeek,
  };
}

export type ParentModeController = ReturnType<typeof useParentModeController>;
