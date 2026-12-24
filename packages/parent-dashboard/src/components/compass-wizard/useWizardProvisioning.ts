import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COMPASS_DEFAULT_ALIAS,
  COMPASS_DEFAULT_MODULE_IDS,
  type BotProvisionMode,
  type BotProvisionResult,
  type GrokbotRemoteAgent,
  type GrokbotSessionStatus,
  type SkillPackManifest,
  type SkillPackTestResult,
} from '@xploreos/shared';
import {
  FALLBACK_COMPASS_SKILL_PACK_MANIFEST,
  fetchCompassSkillPack,
  fetchGrokbotSessionStatus,
  fetchParentGrokbotAgents,
  provisionCompassBot,
  stopGrokbotAuth,
  testCompassSkillPack,
  updateGrokbotConfig,
  type GrokbotOverviewSummary,
} from '../../api';
import type { ToastSender } from '../PiggyBankCard';
import {
  buildCompassProvisionRequest,
  COMPASS_TRAP_PROMPT,
  evaluateTestDriveBadges,
  isWizardSessionAuthenticated,
  saveGrokbotOnboardingSkipped,
  toggleSkillModuleSelection,
  type WizardStep,
} from './wizard-logic';

export interface UseWizardProvisioningOptions {
  step: WizardStep;
  terminalOpen: boolean;
  connected: boolean;
  profileId: string;
  grokbot: GrokbotOverviewSummary;
  localSession: GrokbotSessionStatus;
  sessionRef: React.MutableRefObject<GrokbotSessionStatus>;
  isAuthenticated: boolean;
  applySessionUpdate: (next: GrokbotSessionStatus) => void;
  goToStep: (next: WizardStep, options?: { revisitedStep1?: boolean }) => void;
  onComplete: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export function useWizardProvisioning({
  step,
  terminalOpen,
  connected,
  profileId,
  grokbot,
  localSession,
  sessionRef,
  isAuthenticated,
  applySessionUpdate,
  goToStep,
  onComplete,
  onRefresh,
  onToast,
}: UseWizardProvisioningOptions) {
  // Step 3 (Create "Compass" or Reuse Existing Bot) state
  const [liveAgents, setLiveAgents] = useState<GrokbotRemoteAgent[]>([]);
  const [agentsMode, setAgentsMode] = useState<'live' | 'mock'>(grokbot.config.mode);
  const [botsLoading, setBotsLoading] = useState(false);
  const [botsLoaded, setBotsLoaded] = useState(false);
  const [botsError, setBotsError] = useState<string | null>(null);

  const [provisionMode, setProvisionMode] = useState<BotProvisionMode>('create');
  const [createBotName, setCreateBotName] = useState<string>(COMPASS_DEFAULT_ALIAS);
  const [selectedExistingBotId, setSelectedExistingBotId] = useState<string>(
    localSession.activeBotId || ''
  );
  const [selectedExistingBotName, setSelectedExistingBotName] = useState<string>('');
  const [aliasAsCompass, setAliasAsCompass] = useState<boolean>(true);
  const [backupOriginal, setBackupOriginal] = useState<boolean>(true);

  // Step 4 (Inject xploreos-compass Skill Pack) state
  const [skillManifest, setSkillManifest] = useState<SkillPackManifest>(
    FALLBACK_COMPASS_SKILL_PACK_MANIFEST
  );
  const [skillPackLoading, setSkillPackLoading] = useState(false);
  const [enabledModules, setEnabledModules] = useState<string[]>([...COMPASS_DEFAULT_MODULE_IDS]);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [familyRules, setFamilyRules] = useState<string[]>([]);
  const [newRuleText, setNewRuleText] = useState('');
  const [provisionBusy, setProvisionBusy] = useState(false);
  const [provisionResult, setProvisionResult] = useState<BotProvisionResult | null>(null);

  // Step 5 (Live Socratic & MCP Test Drive + Tuck to Background) state
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<SkillPackTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [finalizingFinish, setFinalizingFinish] = useState(false);
  const step5AutoTestedRef = useRef(false);

  useEffect(() => {
    if (step !== 5) {
      step5AutoTestedRef.current = false;
    }
  }, [step]);

  // Step 3: Load discovered & live bots
  const loadStep3Bots = useCallback(
    async (silent = true) => {
      setBotsLoading(true);
      setBotsError(null);
      try {
        const [freshSession, agentsRes] = await Promise.all([
          fetchGrokbotSessionStatus(true).catch(() => sessionRef.current),
          fetchParentGrokbotAgents(profileId || undefined),
        ]);
        applySessionUpdate(freshSession);
        setLiveAgents(agentsRes.agents);
        setAgentsMode(agentsRes.mode);
        setBotsLoaded(true);
        if (agentsRes.error) {
          setBotsError(agentsRes.error);
          if (!silent) onToast('error', agentsRes.error);
        } else if (!silent) {
          onToast('info', `Refreshed bot list (${agentsRes.agents.length} found).`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to fetch GrokBot list';
        setBotsError(msg);
        setBotsLoaded(true);
        if (!silent) onToast('error', msg);
      } finally {
        setBotsLoading(false);
      }
    },
    [profileId, sessionRef, applySessionUpdate, onToast]
  );

  useEffect(() => {
    if (step === 3 && connected && !terminalOpen) {
      void loadStep3Bots(true);
    }
  }, [step, connected, terminalOpen, loadStep3Bots]);

  // Step 4: Load xploreos-compass skill pack manifest & saved family rules
  useEffect(() => {
    if (step !== 4 || !connected || terminalOpen) return;
    let cancelled = false;
    setSkillPackLoading(true);
    void fetchCompassSkillPack()
      .then((res) => {
        if (cancelled) return;
        setSkillManifest(res.manifest);
        setEnabledModules(
          toggleSkillModuleSelection(
            res.config.enabledSkillModules,
            '00-core-identity-and-rails',
            res.manifest
          )
        );
        if (res.config.customFamilyRules.length > 0 && familyRules.length === 0) {
          setFamilyRules(res.config.customFamilyRules);
        }
      })
      .catch(() => {
        // Fallback manifest remains ready so parent can continue smoothly
      })
      .finally(() => {
        if (!cancelled) setSkillPackLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, connected, terminalOpen]);

  // Merge session.discoveredBots + live agents safely
  const visibleBots: GrokbotRemoteAgent[] = useMemo(() => {
    const discoveredAsAgents: GrokbotRemoteAgent[] = localSession.discoveredBots.map((b) => ({
      agentId: b.id,
      name: b.name,
      title: b.title,
      description: b.description ?? '',
      status: b.status,
      avatarColor: b.avatarColor,
      avatarShape: b.avatarShape,
      source: 'live',
    }));

    if (agentsMode === 'live' && liveAgents.length > 0) {
      const seen = new Set(liveAgents.map((a) => a.agentId));
      return [...liveAgents, ...discoveredAsAgents.filter((d) => !seen.has(d.agentId))];
    }
    if (discoveredAsAgents.length > 0) return discoveredAsAgents;
    if (isAuthenticated && agentsMode === 'mock') return [];
    return liveAgents;
  }, [agentsMode, liveAgents, localSession.discoveredBots, isAuthenticated]);

  const activeProvisionedAlias =
    provisionResult?.displayAlias ||
    (provisionMode === 'reuse'
      ? aliasAsCompass
        ? COMPASS_DEFAULT_ALIAS
        : selectedExistingBotName || COMPASS_DEFAULT_ALIAS
      : createBotName.trim() || COMPASS_DEFAULT_ALIAS);

  const activeProvisionedBotId =
    provisionResult?.botId ||
    (provisionMode === 'reuse' ? selectedExistingBotId : '') ||
    grokbot.config.allowedAgentId;

  // Step 5: Run Socratic & MCP Test Drive
  const handleRunTestDrive = useCallback(async () => {
    setTestBusy(true);
    setTestError(null);
    try {
      const res = await testCompassSkillPack({
        prompt: COMPASS_TRAP_PROMPT,
        botId: provisionResult?.botId || selectedExistingBotId || undefined,
      });
      if (!res.ok || res.error) {
        setTestResult(null);
        setTestError(res.error || 'Compass returned an error during the Socratic & MCP test drive.');
      } else {
        setTestResult(res);
      }
    } catch (err) {
      setTestResult(null);
      setTestError(err instanceof Error ? err.message : 'Socratic & MCP test drive failed');
    } finally {
      setTestBusy(false);
    }
  }, [provisionResult?.botId, selectedExistingBotId]);

  useEffect(() => {
    if (step !== 5 || terminalOpen || !connected || step5AutoTestedRef.current) return;
    step5AutoTestedRef.current = true;
    void handleRunTestDrive();
  }, [step, terminalOpen, connected, handleRunTestDrive]);

  const handleAddFamilyRule = (ev?: React.FormEvent) => {
    ev?.preventDefault();
    const trimmed = newRuleText.trim();
    if (!trimmed) return;
    if (!familyRules.some((r) => r.toLowerCase() === trimmed.toLowerCase())) {
      setFamilyRules((prev) => [...prev, trimmed]);
    }
    setNewRuleText('');
  };

  const handleInjectSkillPack = async () => {
    setProvisionBusy(true);
    try {
      const req = buildCompassProvisionRequest({
        mode: provisionMode,
        createBotName,
        existingBotId: selectedExistingBotId,
        existingBotName: selectedExistingBotName,
        aliasAsCompass,
        backupOriginal,
        enabledSkillModules: enabledModules,
        customFamilyRules: familyRules,
        profileId: profileId || undefined,
      });

      const res = await provisionCompassBot(req);
      if (!res.ok) {
        throw new Error(res.error || 'Could not provision Compass bot and inject skill pack.');
      }
      setProvisionResult(res);
      setTestResult(null);
      setTestError(null);
      step5AutoTestedRef.current = false;
      await onRefresh();
      onToast(
        'success',
        res.mode === 'reuse' && res.hasBackup
          ? `Backed up "${res.botName}" and injected xploreos-compass (${res.injectedModules.length} modules)!`
          : `Provisioned "${res.displayAlias}" and connected MCP (${res.injectedModules.length} modules)!`
      );
      goToStep(5);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Failed to inject xploreos-compass skill pack'
      );
    } finally {
      setProvisionBusy(false);
    }
  };

  const handleFinishAndTuck = async () => {
    if (finalizingFinish) return;
    setFinalizingFinish(true);
    try {
      saveGrokbotOnboardingSkipped(false);
      let latest = sessionRef.current;
      if (connected && latest.activeAuthMode !== 'none') {
        const stopped = await stopGrokbotAuth().catch(() => null);
        if (stopped?.session) {
          latest = stopped.session;
          applySessionUpdate(stopped.session);
        }
      }
      if (connected) {
        await updateGrokbotConfig({
          enabled: true,
          ...(isWizardSessionAuthenticated(latest)
            ? { mode: 'live', engine: 'grok-bot-cli' }
            : {}),
        }).catch(() => undefined);
        await onRefresh();
      }
      onComplete();
    } finally {
      setFinalizingFinish(false);
    }
  };

  const enabledSet = useMemo(() => new Set(enabledModules), [enabledModules]);
  const badges = useMemo(() => evaluateTestDriveBadges(testResult), [testResult]);
  const step3Ready =
    provisionMode === 'create'
      ? createBotName.trim().length > 0
      : selectedExistingBotId.trim().length > 0;

  return {
    provisionMode,
    setProvisionMode,
    createBotName,
    setCreateBotName,
    selectedExistingBotId,
    setSelectedExistingBotId,
    selectedExistingBotName,
    setSelectedExistingBotName,
    aliasAsCompass,
    setAliasAsCompass,
    backupOriginal,
    setBackupOriginal,
    visibleBots,
    botsLoading,
    botsLoaded,
    botsError,
    step3Ready,
    loadStep3Bots,
    skillManifest,
    skillPackLoading,
    enabledModules,
    setEnabledModules,
    enabledSet,
    expandedModules,
    setExpandedModules,
    familyRules,
    setFamilyRules,
    newRuleText,
    setNewRuleText,
    provisionBusy,
    provisionResult,
    activeProvisionedAlias,
    activeProvisionedBotId,
    testBusy,
    testResult,
    testError,
    badges,
    finalizingFinish,
    handleAddFamilyRule,
    handleInjectSkillPack,
    handleRunTestDrive,
    handleFinishAndTuck,
  };
}
