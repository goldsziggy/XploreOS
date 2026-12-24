import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GATEWAY_SEGMENT_CONFIG,
  THEME_TOKENS,
  normalizeGatewaySegment,
  resolveVisualTheme,
  toCanonicalTileKey,
  type AddGameWizardStep,
  type AdminEducationCenterState,
  type AgeTheme,
  type ChildAcademicPlan,
  type ChildActivityFeedResponse,
  type CompassAiConfig,
  type CompassQuickRuleId,
  type CompassSamplePreviewResult,
  type DeviceControlsState,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type GamepadsState,
  type GatewayTileId,
  type GrokbotChildAssignment,
  type GrokbotConfig,
  type GrokbotMessage,
  type GrokbotRemoteAgent,
  type GrokbotSessionStatus,
  type GrokbotTestPromptResult,
  type MailContact,
  type PrintersStatus,
  type RewardRedemption,
  type RewardStoreCategory,
  type RewardStoreItem,
  type SkillPackManifest,
  type SystemTelemetry,
  type ThermalProfile,
  type ThermalTelemetry,
  type VisualTheme,
  type WifiNetwork,
  type WorksheetAdminDetail,
  type WorksheetAttemptSummary,
} from '@xploreos/shared';
import {
  Activity,
  Mail,
} from 'lucide-react';
import type {
  ParentOverview,
} from '../../utils/api';
import {
  FALLBACK_CONTACTS,
  fetchDeviceControls,
  fetchGamepads,
  fetchParentGrokbotAgents,
  fetchParentGrokbotStatus,
  fetchParentGrokbotTranscript,
  fetchParentOverview,
  fetchSystemTelemetry,
  parentJson,
} from '../../utils/api';
import {
  fetchParentCurriculumPlan,
} from '../../utils/curriculum-api';
import {
  loadGrokbotOnboardingSkipped,
} from '../GrokbotOnboardingWizard';
import { HomeschoolWorkItem, ChecklistRow, LedgerRow, ContactRuleState, TypingSkillsSummary, QUEST_TEMPLATES, worksheetParentFetch, educationParentFetch } from './helpers';

export function useParentModeState(token: string, onClose: () => void, onChanged: () => void) {
  const [overview, setOverview] = useState<ParentOverview | null>(null);
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeTile, setActiveTile] = useState<GatewayTileId | null>(null);
  const [pivotTab, setPivotTab] = useState<string>('');

  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Add child inline popover
  const [showAddChild, setShowAddChild] = useState(false);
  const [newChildName, setNewChildName] = useState('');

  // Local on-Mac PIN change modal/inline form
  const [showPinChange, setShowPinChange] = useState(false);
  const [currentPinDraft, setCurrentPinDraft] = useState('');
  const [newPinDraft, setNewPinDraft] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  // Today & School state (worksheets, review queue, post-approval follow-up, checklist, pacing, typing)
  const [worksheets, setWorksheets] = useState<WorksheetAdminDetail[]>([]);
  const [attempts, setAttempts] = useState<WorksheetAttemptSummary[]>([]);
  const [homeschoolReview, setHomeschoolReview] = useState<HomeschoolWorkItem[]>([]);
  const [todayChecklist, setTodayChecklist] = useState<ChecklistRow[]>([]);
  const [reviewCursor, setReviewCursor] = useState(0);
  const [postApprovalState, setPostApprovalState] = useState<{
    worksheetId: string;
    attemptId?: string;
    title: string;
    coins: number;
    missedSummary: string;
  } | null>(null);
  const [labSeedDetail, setLabSeedDetail] = useState<WorksheetAdminDetail | null>(null);
  const [labSeedPrompt, setLabSeedPrompt] = useState('');
  const [todayBusy, setTodayBusy] = useState<string | null>(null);
  const [showHomeschoolEditor, setShowHomeschoolEditor] = useState(false);
  const [curriculumPlan, setCurriculumPlan] = useState<ChildAcademicPlan | null>(null);
  const [curriculumDrawerView, setCurriculumDrawerView] = useState<'closed' | 'store' | 'pacing'>('closed');
  const [typingSkills, setTypingSkills] = useState<TypingSkillsSummary>({
    weakKeys: [],
    accuracyPercent: null,
    wpm: null,
    sessionsCount: 0,
    grades: { math: '1', reading: '1', writing: '1', science: '1' },
  });
  const [showVerseDrawer, setShowVerseDrawer] = useState(false);

  // Education Center curation state (v0.9 Catalog & Compass)
  const [eduState, setEduState] = useState<AdminEducationCenterState | null>(null);
  const [eduSelectedGrade, setEduSelectedGrade] = useState<EducationGradeBand>('1');
  const [eduSelectedSubject, setEduSelectedSubject] = useState<EducationSubjectSlug>('math');
  const [eduQuickRulesDraft, setEduQuickRulesDraft] = useState<CompassQuickRuleId[]>([]);
  const [eduNoteDraft, setEduNoteDraft] = useState('');
  const [eduSamplePreview, setEduSamplePreview] = useState<CompassSamplePreviewResult | null>(null);
  const [eduBusy, setEduBusy] = useState<string | null>(null);
  const [showLegacyPlanRecords, setShowLegacyPlanRecords] = useState(false);

  // Screen Time slider draft
  const [dailyMinutesDraft, setDailyMinutesDraft] = useState<number | null>(null);
  const sliderSaveTimerRef = useRef<number | null>(null);

  // Piggy Bank unified coins + ledger + quest bounties
  const [ledgerRows, setLedgerRows] = useState<LedgerRow[]>([]);
  const [showCustomCoinBox, setShowCustomCoinBox] = useState(false);
  const [customCoinDelta, setCustomCoinDelta] = useState('10');
  const [coinNote, setCoinNote] = useState('');
  const [selectedQuestId, setSelectedQuestId] = useState<string>(QUEST_TEMPLATES[0].id);
  const [questBountyCoins, setQuestBountyCoins] = useState<number>(15);
  const [customQuestMode, setCustomQuestMode] = useState(false);
  const [customQuestTitle, setCustomQuestTitle] = useState('');
  const [questBusy, setQuestBusy] = useState(false);

  // Reward Store management (Piggy Bank -> reward_store segment)
  const [storeItems, setStoreItems] = useState<RewardStoreItem[]>([]);
  const [storeRedemptions, setStoreRedemptions] = useState<RewardRedemption[]>([]);
  const [storeBusy, setStoreBusy] = useState(false);
  const [newStoreTitle, setNewStoreTitle] = useState('');
  const [newStoreDesc, setNewStoreDesc] = useState('');
  const [newStorePrice, setNewStorePrice] = useState('100');
  const [newStoreCategory, setNewStoreCategory] = useState<RewardStoreCategory>('toy');
  const [newStoreIcon, setNewStoreIcon] = useState<string>('🧸');
  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [editStoreTitle, setEditStoreTitle] = useState('');
  const [editStoreDesc, setEditStoreDesc] = useState('');
  const [editStorePrice, setEditStorePrice] = useState('100');
  const [editStoreCategory, setEditStoreCategory] = useState<RewardStoreCategory>('toy');
  const [editStoreIcon, setEditStoreIcon] = useState<string>('🧸');

  // Account removal inline confirmation state
  const [confirmRemoveChildId, setConfirmRemoveChildId] = useState<string | null>(null);
  const [removeChildBusyId, setRemoveChildBusyId] = useState<string | null>(null);

  // Mail Hold Queue & Family Contacts
  const [mailChild, setMailChild] = useState<Record<string, string>>({});
  const [holdIndex, setHoldIndex] = useState(0);
  const [familyContacts, setFamilyContacts] = useState<MailContact[]>(FALLBACK_CONTACTS);
  const [contactRules, setContactRules] = useState<Record<string, ContactRuleState>>({});
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContactName, setNewContactName] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');

  // Ask Compass state (Transcript + Safety & Skills + Setup Wizard overlay + local Mac auth)
  const [grokbotSession, setGrokbotSession] = useState<GrokbotSessionStatus | null>(null);
  const [grokbotConfigOverride, setGrokbotConfigOverride] = useState<GrokbotConfig | null>(null);
  const [grokbotBusy, setGrokbotBusy] = useState<string | null>(null);
  const [confirmResetGrokbot, setConfirmResetGrokbot] = useState(false);
  const [showCompassWizard, setShowCompassWizard] = useState(false);
  const [grokbotWizardSkipped, setGrokbotWizardSkipped] = useState<boolean>(() =>
    loadGrokbotOnboardingSkipped()
  );
  const prevGrokbotConnectedRef = useRef<boolean>(false);
  const [grokbotAgents, setGrokbotAgents] = useState<GrokbotRemoteAgent[]>([]);
  const [grokbotActiveCompanion, setGrokbotActiveCompanion] = useState<GrokbotChildAssignment | null>(null);
  const [grokbotTranscript, setGrokbotTranscript] = useState<GrokbotMessage[] | null>(null);
  const [grokbotTranscriptCount, setGrokbotTranscriptCount] = useState<number | null>(null);
  const [confirmClearTranscript, setConfirmClearTranscript] = useState(false);
  const [skillPackManifest, setSkillPackManifest] = useState<SkillPackManifest | null>(null);
  const [compassAiConfig, setCompassAiConfig] = useState<CompassAiConfig | null>(null);
  const [socraticRung, setSocraticRung] = useState<number>(3);
  const [voiceHintsAuto, setVoiceHintsAuto] = useState<boolean>(true);
  const [testPromptText, setTestPromptText] = useState('');
  const [testResult, setTestResult] = useState<GrokbotTestPromptResult | null>(null);
  const grokbotLoadSeqRef = useRef(0);

  // Games & Apps 2-step Add Game Wizard
  const [showAddGameWizard, setShowAddGameWizard] = useState(false);
  const [addGameStep, setAddGameStep] = useState<AddGameWizardStep>(1);
  const [addGameSource, setAddGameSource] = useState<'zip' | 'emu'>('emu');
  const [stagedGameTitle, setStagedGameTitle] = useState('');
  const [stagedGameSystem, setStagedGameSystem] = useState('WebApp / Package');
  const [stagedZipFile, setStagedZipFile] = useState<File | null>(null);
  const [wizardUnlockCost, setWizardUnlockCost] = useState(20);
  const [wizardSessionMin, setWizardSessionMin] = useState(15);
  const [wizardCacheOffline, setWizardCacheOffline] = useState(true);
  const [wizardAccessRule, setWizardAccessRule] = useState('Daily After School');
  const [wizardPublishing, setWizardPublishing] = useState(false);
  const zipInputRef = useRef<HTMLInputElement | null>(null);

  // Theme & Keys (gamepads)
  const [gamepadsState, setGamepadsState] = useState<GamepadsState | null>(null);
  const [gamepadsBusy, setGamepadsBusy] = useState(false);

  // Mac & Tailscale: Thermal, Controls, Wi-Fi, Logs, Printers
  const [thermalOverride, setThermalOverride] = useState<ThermalTelemetry | null>(null);
  const [telemetryFallback, setTelemetryFallback] = useState<SystemTelemetry | null>(null);
  const [controlsFallback, setControlsFallback] = useState<DeviceControlsState | null>(null);
  const [thermalBusy, setThermalBusy] = useState<ThermalProfile | null>(null);
  const [systemLogs, setSystemLogs] = useState<Array<{ id: string; timestamp: string; source: string; level: string; message: string }>>([]);
  const [printersStatus, setPrintersStatus] = useState<PrintersStatus | null>(null);
  const [printersBusy, setPrintersBusy] = useState<string | null>(null);

  // Screen Time: Live "Right Now" + Chronological Activity Log
  const [activityFeed, setActivityFeed] = useState<ChildActivityFeedResponse | null>(null);
  const [activityFilter, setActivityFilter] = useState<
    'all' | 'apps_games' | 'school_practice' | 'compass' | 'desk_art' | 'coins_print'
  >('all');
  const [activityLoading, setActivityLoading] = useState(false);

  // Wi-Fi manager state
  const [wifiNetworks, setWifiNetworks] = useState<WifiNetwork[]>([]);
  const [wifiScanning, setWifiScanning] = useState(false);
  const [wifiToggling, setWifiToggling] = useState(false);
  const [selectedSsid, setSelectedSsid] = useState<string | null>(null);
  const [wifiPassword, setWifiPassword] = useState('');
  const [manualSsid, setManualSsid] = useState('');
  const [showManualWifi, setShowManualWifi] = useState(false);
  const [wifiConnectingSsid, setWifiConnectingSsid] = useState<string | null>(null);
  const [wifiPin, setWifiPin] = useState('');
  const [wifiNeedsPin, setWifiNeedsPin] = useState(false);
  const [wifiPendingAction, setWifiPendingAction] = useState<
    | { kind: 'scan' }
    | { kind: 'connect'; ssid: string; password: string }
    | { kind: 'toggle'; enabled: boolean }
    | null
  >(null);

  const reload = useCallback(async () => {
    const next = await fetchParentOverview(token);
    if (!next) return;
    setOverview(next);
    if (next.grokbotSession) setGrokbotSession(next.grokbotSession);
    if (next.grokbot?.config) setGrokbotConfigOverride(next.grokbot.config);
    if (next.grokbot?.activeCompanion) setGrokbotActiveCompanion(next.grokbot.activeCompanion);
    if (next.thermal) setThermalOverride(next.thermal);
    setSelectedId((prev) => {
      if (prev && next.children.some((c) => c.id === prev)) return prev;
      return next.children[0]?.id ?? '';
    });
  }, [token]);

  const child = overview?.children.find((item) => item.id === selectedId) ?? overview?.children[0];

  const loadChildSchoolBundle = useCallback(
    async (profileId: string) => {
      if (!profileId) return;
      const [wsRes, revRes, dayRes, skillRes, planRes, eduRes] = await Promise.all([
        worksheetParentFetch<{
          worksheets?: WorksheetAdminDetail[];
          attempts?: WorksheetAttemptSummary[];
        }>(token, `?profileId=${encodeURIComponent(profileId)}`, 'GET'),
        parentJson(token, `/api/kid/parent/homeschool/review?profileId=${encodeURIComponent(profileId)}`, 'GET'),
        parentJson(token, `/api/kid/parent/homeschool/${encodeURIComponent(profileId)}/day`, 'GET'),
        parentJson(token, `/api/kid/parent/skills/${encodeURIComponent(profileId)}`, 'GET'),
        fetchParentCurriculumPlan(token, profileId),
        educationParentFetch<AdminEducationCenterState & { state?: AdminEducationCenterState }>(
          token,
          `/${encodeURIComponent(profileId)}`,
          'GET'
        ),
      ]);

      if (eduRes.ok && eduRes.data) {
        const nextEdu = eduRes.data.state ?? eduRes.data;
        setEduState(nextEdu);
        const primary =
          nextEdu.grades?.find((g) => g.enabled && g.isPrimary)?.gradeBand ??
          nextEdu.grades?.find((g) => g.enabled)?.gradeBand;
        if (primary) {
          setEduSelectedGrade((prev) =>
            nextEdu.grades?.some((g) => g.gradeBand === prev && g.enabled) ? prev : primary
          );
        }
      }

      if (wsRes.ok) {
        setWorksheets(Array.isArray(wsRes.data?.worksheets) ? wsRes.data.worksheets : []);
        setAttempts(Array.isArray(wsRes.data?.attempts) ? wsRes.data.attempts : []);
      }
      if (revRes.ok) {
        setHomeschoolReview(Array.isArray(revRes.json.submissions) ? (revRes.json.submissions as HomeschoolWorkItem[]) : []);
      }
      if (dayRes.ok) {
        const cl = dayRes.json.checklist as { items?: ChecklistRow[] } | undefined;
        setTodayChecklist(Array.isArray(cl?.items) ? cl.items : []);
      }
      if (skillRes.ok) {
        const report = skillRes.json.report as Record<string, unknown> | undefined;
        if (report) {
          const typing = (report.typing as Record<string, unknown> | undefined) ?? report;
          const rawWeak = Array.isArray(typing.weakKeys)
            ? typing.weakKeys.map(String)
            : Array.isArray(report.weakKeys)
              ? report.weakKeys.map(String)
              : [];
          const rawGrades =
            report.grades && typeof report.grades === 'object'
              ? (report.grades as Record<string, string>)
              : { math: '1', reading: '1', writing: '1', science: '1' };
          setTypingSkills({
            guideId: typeof report.guideId === 'string' ? report.guideId : undefined,
            weakKeys: rawWeak,
            accuracyPercent:
              typeof typing.accuracyPercent === 'number'
                ? Math.round(typing.accuracyPercent)
                : typeof typing.accuracy === 'number'
                  ? Math.round(typing.accuracy)
                  : null,
            wpm: typeof typing.wpm === 'number' ? Math.round(typing.wpm) : null,
            sessionsCount: typeof typing.sessions === 'number' ? typing.sessions : 0,
            grades: rawGrades,
          });
        }
      }
      if (planRes.ok && planRes.plan) {
        setCurriculumPlan(planRes.plan);
      }
    },
    [token]
  );

  const loadGrokbotCatalog = useCallback(
    async (profileId?: string) => {
      const seq = ++grokbotLoadSeqRef.current;
      const [agentsRes, transcriptRes, packRes] = await Promise.all([
        fetchParentGrokbotAgents(token, profileId),
        fetchParentGrokbotTranscript(token, profileId, 40),
        parentJson(token, '/api/kid/parent/grokbot/skill-pack', 'GET'),
      ]);
      if (seq !== grokbotLoadSeqRef.current) return;
      if (agentsRes.ok) {
        setGrokbotAgents(agentsRes.agents);
        if (agentsRes.activeCompanion) setGrokbotActiveCompanion(agentsRes.activeCompanion);
      }
      if (transcriptRes.ok) {
        setGrokbotTranscript(transcriptRes.messages);
        setGrokbotTranscriptCount(transcriptRes.messageCount);
      }
      if (packRes.ok) {
        if (packRes.json.manifest && typeof packRes.json.manifest === 'object') {
          setSkillPackManifest(packRes.json.manifest as SkillPackManifest);
        }
        if (packRes.json.config && typeof packRes.json.config === 'object') {
          setCompassAiConfig(packRes.json.config as CompassAiConfig);
        }
      }
    },
    [token]
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (child?.id) {
      void loadChildSchoolBundle(child.id);
    }
  }, [child?.id, loadChildSchoolBundle]);

  // Hydrate telemetry, controls, grokbot status
  useEffect(() => {
    let active = true;
    const hydrateMissing = async () => {
      const [tel, ctrls, grok] = await Promise.all([
        fetchSystemTelemetry(),
        fetchDeviceControls(),
        fetchParentGrokbotStatus(token),
      ]);
      if (!active) return;
      setTelemetryFallback(tel.telemetry);
      setControlsFallback(ctrls.controls);
      if (grok.ok && grok.session) {
        setGrokbotSession((prev) => prev ?? grok.session ?? null);
      }
    };
    void hydrateMissing();
    return () => {
      active = false;
    };
  }, [token]);

  // Escape returns from workspace to 8-Tile Hub
  useEffect(() => {
    if (!activeTile) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setActiveTile(null);
        setPivotTab('');
        setShowCompassWizard(false);
        setShowAddGameWizard(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTile]);

  useEffect(() => {
    return () => {
      if (sliderSaveTimerRef.current !== null) {
        window.clearTimeout(sliderSaveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setDailyMinutesDraft(null);
  }, [child?.id, child?.dailyLimitMinutes]);

  const effectiveGrokbotSession = grokbotSession ?? overview?.grokbotSession ?? null;
  const grokbotConfig = grokbotConfigOverride ?? overview?.grokbot?.config ?? null;
  const effectiveTelemetry = overview?.systemTelemetry ?? telemetryFallback;
  const effectiveControls = overview?.deviceControls ?? controlsFallback;
  const effectiveThermal: ThermalTelemetry = thermalOverride ??
    overview?.thermal ??
    effectiveTelemetry?.thermal ?? {
      cpuTempC: effectiveTelemetry?.cpuTempC ?? null,
      fanRpms: effectiveTelemetry?.fanRpm != null ? [effectiveTelemetry.fanRpm] : [],
      fanMinRpm: null,
      fanMaxRpm: null,
      thermalProfile: 'balanced',
      fanControlActive: false,
      dgpuPoweredOff: false,
    };

  const primaryFanRpm = effectiveThermal.fanRpms[0] ?? effectiveTelemetry?.fanRpm ?? null;
  const liveCpuTempC = effectiveThermal.cpuTempC ?? effectiveTelemetry?.cpuTempC ?? null;

  const loadPrinters = useCallback(async () => {
    const res = await parentJson(token, '/api/kid/parent/printers', 'GET');
    if (res.ok) {
      const src =
        res.json.status && typeof res.json.status === 'object'
          ? (res.json.status as Record<string, unknown>)
          : res.json;
      setPrintersStatus({
        cupsActive: Boolean(src.cupsActive ?? false),
        defaultPrinter: typeof src.defaultPrinter === 'string' ? src.defaultPrinter : null,
        printers: Array.isArray(src.printers) ? (src.printers as PrintersStatus['printers']) : [],
        discovered: Array.isArray(src.discovered) ? (src.discovered as PrintersStatus['discovered']) : [],
        driversReady: Array.isArray(src.driversReady) ? (src.driversReady as string[]) : [],
        mode: src.mode === 'linux' ? 'linux' : 'mock',
        checkedAt: typeof src.checkedAt === 'string' ? src.checkedAt : new Date().toISOString(),
      });
    }
  }, [token]);

  const loadChildActivity = useCallback(
    async (childId?: string) => {
      if (!childId) return;
      setActivityLoading(true);
      try {
        const res = await parentJson(
          token,
          `/api/kid/parent/activity/log?childId=${encodeURIComponent(childId)}&limit=50`,
          'GET'
        );
        if (res.ok && res.json.live && typeof res.json.live === 'object') {
          setActivityFeed(res.json as unknown as ChildActivityFeedResponse);
        }
      } finally {
        setActivityLoading(false);
      }
    },
    [token]
  );

  // Load workspace-specific live data on entry
  useEffect(() => {
    if (activeTile === 'ask-compass' || activeTile === 'ask-sparky') {
      setConfirmClearTranscript(false);
      void loadGrokbotCatalog(child?.id);
    } else if (activeTile === 'screen-time' && child?.id) {
      void loadChildActivity(child.id);
    } else if (activeTile === 'theme-keys') {
      void fetchGamepads(false).then((res) => {
        if (res.ok && res.gamepads) setGamepadsState(res.gamepads);
      });
    } else if (activeTile === 'piggy-bank' && child?.id) {
      void parentJson(token, `/api/kid/parent/children/${encodeURIComponent(child.id)}/ledger`, 'GET').then((res) => {
        if (res.ok && Array.isArray(res.json.ledger)) {
          setLedgerRows(res.json.ledger as LedgerRow[]);
        }
      });
      void parentJson(token, '/api/kid/parent/store', 'GET').then((res) => {
        if (res.ok) {
          if (Array.isArray(res.json.items)) setStoreItems(res.json.items as RewardStoreItem[]);
          if (Array.isArray(res.json.redemptions)) setStoreRedemptions(res.json.redemptions as RewardRedemption[]);
        }
      });
    } else if (activeTile === 'clubhouse-mail') {
      void parentJson(token, '/api/kid/parent/contacts', 'GET').then((res) => {
        if (res.ok && Array.isArray(res.json.contacts) && res.json.contacts.length > 0) {
          setFamilyContacts(res.json.contacts as MailContact[]);
        }
      });
    } else if (activeTile === 'mac-tailscale') {
      void loadPrinters();
      void parentJson(token, '/api/kid/parent/logs', 'GET').then((res) => {
        if (res.ok && Array.isArray(res.json.logs)) {
          setSystemLogs(res.json.logs as typeof systemLogs);
        }
      });
    }
  }, [activeTile, child?.id, loadChildActivity, loadGrokbotCatalog, loadPrinters, token]);

  // Refresh live activity every 15s while viewing Screen Time
  useEffect(() => {
    if (activeTile !== 'screen-time' || !child?.id) return;
    const id = window.setInterval(() => {
      void loadChildActivity(child.id);
    }, 15_000);
    return () => window.clearInterval(id);
  }, [activeTile, child?.id, loadChildActivity]);

  // Poll Grokbot session every 3s while local_display sign-in is open on this Mac
  useEffect(() => {
    if (effectiveGrokbotSession?.activeAuthMode !== 'local_display') {
      prevGrokbotConnectedRef.current = Boolean(
        effectiveGrokbotSession?.cliHealthy && effectiveGrokbotSession?.authState === 'authenticated'
      );
      return;
    }
    let cancelled = false;
    const poll = async () => {
      const res = await fetchParentGrokbotStatus(token);
      if (cancelled || !res.ok || !res.session) return;
      setGrokbotSession(res.session);
      const nowConnected = res.session.cliHealthy && res.session.authState === 'authenticated';
      if (nowConnected && !prevGrokbotConnectedRef.current) {
        prevGrokbotConnectedRef.current = true;
        setStatusNote('Grokbot CLI Connected! Returning to quiet background mode.');
        setError(null);
        void reload();
        void loadGrokbotCatalog(child?.id);
        onChanged();
      }
    };
    const id = window.setInterval(() => void poll(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [effectiveGrokbotSession?.activeAuthMode, token, reload, loadGrokbotCatalog, child?.id, onChanged]);

  // Refresh live thermal/telemetry every 5s while viewing Mac & Tailscale
  useEffect(() => {
    if (activeTile !== 'mac-tailscale') return;
    const id = window.setInterval(() => {
      void reload();
      void fetchSystemTelemetry().then((tel) => {
        if (!tel.offline) setTelemetryFallback(tel.telemetry);
      });
    }, 5000);
    return () => window.clearInterval(id);
  }, [activeTile, reload]);

  const previewTheme: AgeTheme = child?.theme ?? 'explorers';
  const activeVisualTheme: VisualTheme = resolveVisualTheme(child?.visualTheme);
  const tokens = THEME_TOKENS[previewTheme];
  const freeExplore = Boolean(overview?.overrides?.freeExploreMode ?? overview?.policies?.freeExploreMode);
  const frozenSession = overview?.frozenSession ?? null;

  const openWorkspace = (tile: GatewayTileId, requestedSegment?: string) => {
    const key = toCanonicalTileKey(tile);
    const normalizedTile: GatewayTileId = key ? GATEWAY_SEGMENT_CONFIG[key].tileId : tile;
    const segment = normalizeGatewaySegment(normalizedTile, requestedSegment);
    setActiveTile(normalizedTile);
    setPivotTab(segment);
    setConfirmResetGrokbot(false);
    setConfirmClearTranscript(false);
    setShowCompassWizard(false);
    setShowAddGameWizard(false);
    if (normalizedTile === 'ask-compass') {
      void fetchParentGrokbotStatus(token).then((res) => {
        if (res.ok && res.session) setGrokbotSession(res.session);
      });
    }
  };

  const save = async (path: string, method: string, body: unknown, successMsg?: string) => {
    const result = await parentJson(token, path, method, body);
    if (!result.ok) {
      setError(result.error ?? 'Could not save');
      return false;
    }
    setError(null);
    if (successMsg) setStatusNote(successMsg);
    await reload();
    onChanged();
    return true;
  };


  return {
    token,
    onClose,
    onChanged,
    overview,
    setOverview,
    selectedId,
    setSelectedId,
    activeTile,
    setActiveTile,
    pivotTab,
    setPivotTab,
    error,
    setError,
    statusNote,
    setStatusNote,
    showAddChild,
    setShowAddChild,
    newChildName,
    setNewChildName,
    showPinChange,
    setShowPinChange,
    currentPinDraft,
    setCurrentPinDraft,
    newPinDraft,
    setNewPinDraft,
    pinBusy,
    setPinBusy,
    worksheets,
    setWorksheets,
    attempts,
    setAttempts,
    homeschoolReview,
    setHomeschoolReview,
    todayChecklist,
    setTodayChecklist,
    reviewCursor,
    setReviewCursor,
    postApprovalState,
    setPostApprovalState,
    labSeedDetail,
    setLabSeedDetail,
    labSeedPrompt,
    setLabSeedPrompt,
    todayBusy,
    setTodayBusy,
    showHomeschoolEditor,
    setShowHomeschoolEditor,
    curriculumPlan,
    setCurriculumPlan,
    curriculumDrawerView,
    setCurriculumDrawerView,
    typingSkills,
    setTypingSkills,
    showVerseDrawer,
    setShowVerseDrawer,
    eduState,
    setEduState,
    eduSelectedGrade,
    setEduSelectedGrade,
    eduSelectedSubject,
    setEduSelectedSubject,
    eduQuickRulesDraft,
    setEduQuickRulesDraft,
    eduNoteDraft,
    setEduNoteDraft,
    eduSamplePreview,
    setEduSamplePreview,
    eduBusy,
    setEduBusy,
    showLegacyPlanRecords,
    setShowLegacyPlanRecords,
    dailyMinutesDraft,
    setDailyMinutesDraft,
    sliderSaveTimerRef,
    ledgerRows,
    setLedgerRows,
    showCustomCoinBox,
    setShowCustomCoinBox,
    customCoinDelta,
    setCustomCoinDelta,
    coinNote,
    setCoinNote,
    selectedQuestId,
    setSelectedQuestId,
    questBountyCoins,
    setQuestBountyCoins,
    customQuestMode,
    setCustomQuestMode,
    customQuestTitle,
    setCustomQuestTitle,
    questBusy,
    setQuestBusy,
    storeItems,
    setStoreItems,
    storeRedemptions,
    setStoreRedemptions,
    storeBusy,
    setStoreBusy,
    newStoreTitle,
    setNewStoreTitle,
    newStoreDesc,
    setNewStoreDesc,
    newStorePrice,
    setNewStorePrice,
    newStoreCategory,
    setNewStoreCategory,
    newStoreIcon,
    setNewStoreIcon,
    editingStoreId,
    setEditingStoreId,
    editStoreTitle,
    setEditStoreTitle,
    editStoreDesc,
    setEditStoreDesc,
    editStorePrice,
    setEditStorePrice,
    editStoreCategory,
    setEditStoreCategory,
    editStoreIcon,
    setEditStoreIcon,
    confirmRemoveChildId,
    setConfirmRemoveChildId,
    removeChildBusyId,
    setRemoveChildBusyId,
    mailChild,
    setMailChild,
    holdIndex,
    setHoldIndex,
    familyContacts,
    setFamilyContacts,
    contactRules,
    setContactRules,
    showAddContact,
    setShowAddContact,
    newContactName,
    setNewContactName,
    newContactEmail,
    setNewContactEmail,
    grokbotSession,
    setGrokbotSession,
    grokbotConfigOverride,
    setGrokbotConfigOverride,
    grokbotBusy,
    setGrokbotBusy,
    confirmResetGrokbot,
    setConfirmResetGrokbot,
    showCompassWizard,
    setShowCompassWizard,
    grokbotWizardSkipped,
    setGrokbotWizardSkipped,
    prevGrokbotConnectedRef,
    grokbotAgents,
    setGrokbotAgents,
    grokbotActiveCompanion,
    setGrokbotActiveCompanion,
    grokbotTranscript,
    setGrokbotTranscript,
    grokbotTranscriptCount,
    setGrokbotTranscriptCount,
    confirmClearTranscript,
    setConfirmClearTranscript,
    skillPackManifest,
    setSkillPackManifest,
    compassAiConfig,
    setCompassAiConfig,
    socraticRung,
    setSocraticRung,
    voiceHintsAuto,
    setVoiceHintsAuto,
    testPromptText,
    setTestPromptText,
    testResult,
    setTestResult,
    grokbotLoadSeqRef,
    showAddGameWizard,
    setShowAddGameWizard,
    addGameStep,
    setAddGameStep,
    addGameSource,
    setAddGameSource,
    stagedGameTitle,
    setStagedGameTitle,
    stagedGameSystem,
    setStagedGameSystem,
    stagedZipFile,
    setStagedZipFile,
    wizardUnlockCost,
    setWizardUnlockCost,
    wizardSessionMin,
    setWizardSessionMin,
    wizardCacheOffline,
    setWizardCacheOffline,
    wizardAccessRule,
    setWizardAccessRule,
    wizardPublishing,
    setWizardPublishing,
    zipInputRef,
    gamepadsState,
    setGamepadsState,
    gamepadsBusy,
    setGamepadsBusy,
    thermalOverride,
    setThermalOverride,
    telemetryFallback,
    setTelemetryFallback,
    controlsFallback,
    setControlsFallback,
    thermalBusy,
    setThermalBusy,
    systemLogs,
    setSystemLogs,
    printersStatus,
    setPrintersStatus,
    printersBusy,
    setPrintersBusy,
    activityFeed,
    setActivityFeed,
    activityFilter,
    setActivityFilter,
    activityLoading,
    setActivityLoading,
    wifiNetworks,
    setWifiNetworks,
    wifiScanning,
    setWifiScanning,
    wifiToggling,
    setWifiToggling,
    selectedSsid,
    setSelectedSsid,
    wifiPassword,
    setWifiPassword,
    manualSsid,
    setManualSsid,
    showManualWifi,
    setShowManualWifi,
    wifiConnectingSsid,
    setWifiConnectingSsid,
    wifiPin,
    setWifiPin,
    wifiNeedsPin,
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
    effectiveThermal,
    primaryFanRpm,
    liveCpuTempC,
    loadPrinters,
    loadChildActivity,
    previewTheme,
    activeVisualTheme,
    tokens,
    freeExplore,
    frozenSession,
    openWorkspace,
    save,
  };
}

export type ParentModeStateBag = ReturnType<typeof useParentModeState>;
