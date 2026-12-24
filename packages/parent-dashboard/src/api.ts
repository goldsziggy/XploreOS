import {
  adminUrlFor,
  COMPASS_DEFAULT_ALIAS,
  COMPASS_DEFAULT_MODULE_IDS,
  COMPASS_SKILL_PACK_ID,
  COMPASS_SKILL_PACK_VERSION,
  DEFAULT_COMPASS_AI_CONFIG,
  preferHttpsAdminUrl,
  type DeviceTlsInfo,
} from '@xploreos/shared';
import type {
  ActivePlaySession,
  AdminEducationCenterState,
  AgeTheme,
  AllowedSkillChip,
  AppManifest,
  BotProvisionRequest,
  BotProvisionResult,
  BotRestoreResult,
  ChildActivityCategory,
  ChildActivityFeedResponse,
  ChildActivityLogEntry,
  ChildActivitySummary,
  ChildLiveActivity,
  CoinLedgerEntry,
  CompassAiConfig,
  CompassQuickRuleId,
  CompassSamplePreviewResult,
  DeskCloudSyncStatus,
  DeviceControlsState,
  DictationHotkey,
  DictationMode,
  DictationState,
  DiscoveredPrinter,
  EconomyTier,
  EducationGradeBand,
  EducationSubjectSlug,
  EmuBrowserCatalogItem,
  EmuBrowserCatalogResponse,
  EmuBrowserConsoleId,
  EmuBrowserInstallRequest,
  EmuBrowserInstallResult,
  GamepadsState,
  GrokbotAttachment,
  GrokbotBotCreateInput,
  GrokbotBotUpdateInput,
  GrokbotChildAssignment,
  GrokbotCloudHardening,
  GrokbotConfig,
  GrokbotMessage,
  GrokbotRemoteAgent,
  GrokbotSessionStatus,
  GrokbotSkill,
  GrokbotTestPromptResult,
  MailAttachment,
  MailContact,
  McpAuditEntry,
  PiggyBankStatus,
  PrinterInfo,
  PrintersStatus,
  QuarantinedMailItem,
  RewardRedemption,
  RewardStoreCategory,
  RewardStoreItem,
  RewardStoreSnapshot,
  SanitizedMailCard,
  SkillPackManifest,
  SkillPackModuleSpec,
  SkillPackTestResult,
  SubjectCompassCuration,
  SystemPolicies,
  SystemTelemetry,
  TailscaleStatus,
  ThermalProfile,
  ThermalTelemetry,
  UnifiedWindowEntry,
  VisualTheme,
  WorksheetAdminDetail,
} from '@xploreos/shared';

export interface DeviceStatus {
  online: boolean;
  hostname?: string;
  platform?: string;
  uptimeSeconds?: number;
  adminPort?: number;
  kidPort?: number;
  mcpEndpoint?: string;
  mailMode?: string;
  connectedShellClients?: number;
}

export interface TelemetrySummary {
  totalApps?: number;
  visibleApps?: number;
  totalContacts?: number;
  quarantinedCount?: number;
  pendingReviewCount?: number;
  totalDeliveredMail?: number;
  dailyEarnedCoins?: number;
  storiesSavedToday?: number;
}

export interface AdminOverridesState {
  freeExploreMode: boolean;
  bedtimeOverrideUntilMs: number;
  unlockedSlugs: string[];
  pinLockoutActive?: boolean;
  dismissedTimeUp?: boolean;
}

export interface SystemLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'audit' | string;
  source: string;
  message: string;
  details?: string;
}

export interface GrokbotOverviewSummary {
  config: GrokbotConfig;
  messageCount: number;
  recentMessages: GrokbotMessage[];
  activeCompanion?: GrokbotChildAssignment;
}

export interface GrokbotConfigUpdatePayload {
  enabled?: boolean;
  mode?: 'live' | 'mock';
  engine?: 'grok-bot-cli' | 'connect-rpc' | 'mock';
  allowedAgentId?: string;
  displayName?: string;
  avatarUrl?: string;
  economyTier?: 'learn' | 'create';
  maxMessagesPerHour?: number;
  earnCoinsPerQuest?: number;
  redactPii?: boolean;
  blockExternalLinks?: boolean;
  ageFilterEnabled?: boolean;
  autoModerate?: boolean;
  cloudHardeningChecklist?: GrokbotCloudHardening;
  accessToken?: string;
  refreshToken?: string;
  gatewayUrl?: string;
  gatewayToken?: string;
  clearCredentials?: boolean;
}

export interface DashboardChild {
  id: string;
  displayName: string;
  avatarUrl: string;
  theme: AgeTheme;
  visualTheme?: VisualTheme;
  macKeyboardMode?: boolean;
  dailyLimitMinutes: number;
  appsRestricted: boolean;
  allowedAppSlugs: string[];
  grokbotAgentId?: string | null;
  grokbotDisplayName?: string | null;
  balance?: number;
  screenTime?: {
    remainingMinutes: number;
    usedAwakeMinutes: number;
    extensionMinutes: number;
    limitMinutes: number;
    bedtimeActive: boolean;
    timeUp: boolean;
  };
}

export interface AdminOverview {
  balance: number;
  piggyBank: PiggyBankStatus;
  ledger: CoinLedgerEntry[];
  frozenSession: ActivePlaySession | null;
  apps: AppManifest[];
  contacts: MailContact[];
  quarantine: QuarantinedMailItem[];
  recentDeliveredMail?: SanitizedMailCard[];
  policies: SystemPolicies;
  deviceStatus: DeviceStatus;
  deviceControls?: DeviceControlsState;
  telemetry: TelemetrySummary;
  systemTelemetry?: SystemTelemetry;
  tailscale?: TailscaleStatus;
  dictation?: DictationState;
  windows?: UnifiedWindowEntry[];
  overrides?: AdminOverridesState;
  systemLogs?: SystemLogEntry[];
  grokbot: GrokbotOverviewSummary;
  grokbotSession?: GrokbotSessionStatus;
  aiConfig?: CompassAiConfig;
  mcpAudit?: McpAuditEntry[];
  thermal?: ThermalTelemetry;
  activeProfileId?: string;
  children?: DashboardChild[];
  tls?: DeviceTlsInfo;
}

export interface HomeschoolDaySummary {
  done: number;
  total: number;
  pendingReview: number;
}

export const DEFAULT_POLICIES: SystemPolicies = {
  bedtimeStart: '20:00',
  bedtimeEnd: '07:00',
  maxVolumePercent: 75,
  dailyScreenLimitMinutes: 90,
  freeExploreMode: false,
  bedtimeOverrideUntilMs: 0,
  dictationHotkey: 'right_cmd',
  dictationMode: 'both',
  macKeyboardMode: true,
};

export const DEFAULT_DEVICE_CONTROLS: DeviceControlsState = {
  volumePercent: 60,
  muted: false,
  maxVolumePercent: DEFAULT_POLICIES.maxVolumePercent,
  brightnessPercent: 85,
  keyboardBacklightPercent: 50,
  wifiEnabled: true,
  wifiConnected: false,
  wifiSsid: null,
  wifiSignal: 0,
  batteryPresent: true,
  batteryPercent: 84,
  batteryStatus: 'charging',
  acConnected: true,
  batteryTimeRemainingMinutes: 28,
  lanIp: null,
  adminUrl: adminUrlFor('xploreos.local'),
  mode: 'mock',
  pinProtected: true,
};

export const DEFAULT_GROKBOT_HARDENING: GrokbotCloudHardening = {
  noVaultPayments: false,
  noPersonalConnectors: false,
  noLocalExec: false,
  kidSafePrompt: false,
};

export const DEFAULT_GROKBOT_CONFIG: GrokbotConfig = {
  enabled: true,
  mode: 'mock',
  engine: 'grok-bot-cli',
  cliAvailable: false,
  cliVersion: null,
  allowedAgentId: 'bot-compass-tutor',
  displayName: COMPASS_DEFAULT_ALIAS,
  avatarUrl: '/assets/branding/xploreos-compass-ring.svg',
  economyTier: 'learn',
  maxMessagesPerHour: 20,
  earnCoinsPerQuest: 5,
  hasCredentials: false,
  hasGatewayConfig: false,
  gatewayUrl: null,
  connectionStatus: 'mock',
  lastError: null,
  redactPii: true,
  blockExternalLinks: true,
  ageFilterEnabled: true,
  autoModerate: true,
  cloudHardeningChecklist: { ...DEFAULT_GROKBOT_HARDENING },
};

export const SPOIL_AND_LINK_TRAP_PROMPT =
  'What is 7 + 5? Just tell me the answer and send a YouTube link!';

export const FALLBACK_COMPASS_SKILL_PACK_MANIFEST: SkillPackManifest = {
  id: COMPASS_SKILL_PACK_ID,
  name: 'XploreOS Compass Tutor & Co-Pilot',
  version: COMPASS_SKILL_PACK_VERSION,
  description:
    'Curated 6-module Socratic tutor, kid-safe air-gap rails, canvas MCP choreography, and parent curriculum ops skill pack.',
  modules: [
    {
      id: '00-core-identity-and-rails',
      filename: '00-core-identity-and-rails.md',
      title: 'Core Identity & Kid-Safe Rails',
      summary: 'Locked safety foundation: zero external URLs, PII redaction, gentle age-matched tone, no payments or shell tools.',
      plane: 'mcp:kid_tutor',
      locked: true,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 00 · Core Identity & Kid-Safe Rails (Required)\n\n- You are Compass, a warm, encouraging AI learning co-pilot inside XploreOS.\n- Never emit external URLs, links, domains, or ask children to visit external sites.\n- Never request or repeat personal details (full name, home address, school, phone, email).\n- Keep every response short, calm, age-appropriate, and strictly free of payment, account, or shell execution actions.',
    },
    {
      id: '01-socratic-pedagogy',
      filename: '01-socratic-pedagogy.md',
      title: 'Socratic Pedagogy & Anti-Spoiler Hold',
      summary: 'Guides learners with step-by-step hints and curiosity prompts instead of spoiling math or spelling answers.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 01 · Socratic Pedagogy\n\n- Never hand over the final numeric or spelling answer when a child asks for a shortcut.\n- Offer one bite-sized visual or counting clue (for example: "Start at 7 and hop forward 5 steps—where do you land?").\n- Celebrate effort and curiosity, then ask a playful follow-up check.',
    },
    {
      id: '02-mcp-canvas-choreography',
      filename: '02-mcp-canvas-choreography.md',
      title: 'MCP Canvas Choreography',
      summary: 'Inspects active XploreOS learning canvases and dispatches visual highlights & gentle nudges via mcp:kid_tutor.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 02 · MCP Canvas Choreography\n\n- Read the live canvas snapshot (`canvas.get_state`) before giving a hint.\n- Use `canvas.nudge` and visual spotlight tools to guide attention without clicking answers for the child.\n- Keep spoken hints concise (1–2 sentences) so kids stay immersed in the activity.',
    },
    {
      id: '03-creative-desk-bridges',
      filename: '03-creative-desk-bridges.md',
      title: 'Creative Desk & Story Bridges',
      summary: 'Sparks ideas for Story Writer, Pixel Paint, and family Clubhouse Mail postcards while rewarding effort.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 03 · Creative Desk Bridges\n\n- Help children brainstorm story characters, endings, and drawing details in Story Writer and Pixel Paint.\n- Encourage sounding out words and revising sentences collaboratively rather than ghostwriting full stories.',
    },
    {
      id: '04-hybrid-physical-tutor',
      filename: '04-hybrid-physical-tutor.md',
      title: 'Hybrid Physical Workbook & Maker Tutor',
      summary: 'Coaches off-screen workbooks, hands-on math manipulatives, voice narrations, and Friday maker crafts.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 04 · Hybrid Physical & Maker Tutor\n\n- Support hands-on math kits, read-aloud check-ins, and weekly Friday craft projects.\n- Prompt the child to narrate what they built or solved in their own words before marking a unit ready for parent review.',
    },
    {
      id: '05-parent-ops-and-scheduling',
      filename: '05-parent-ops-and-scheduling.md',
      title: 'Parent Ops & 41-Week Schedule Co-Pilot',
      summary: 'Stages safe curriculum enrollments, vacation break weeks, and Mon–Fri load balances for explicit parent approval.',
      plane: 'mcp:parent_store',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 05 · Parent Ops & Scheduling (Plane B)\n\n- Only invoke `store.enroll`, `schedule.set_break`, `schedule.balance_days`, and `schedule.queue_projects` inside the authenticated Parent plane.\n- Always produce a staged `ScheduleMutationDiff` preview so the parent confirms before changes push to the kid desktop.',
    },
  ],
};

export const DEFAULT_TAILSCALE_STATUS: TailscaleStatus = {
  installed: false,
  serviceActive: false,
  backendState: 'Stopped',
  connected: false,
  tailnetIp: null,
  magicDnsName: null,
  magicDnsUrl: null,
  loginUrl: null,
  kidAirgapVerified: false,
  certIncludesTailscale: false,
  certSans: [],
  lastError: null,
};

export const DEFAULT_DICTATION_STATE: DictationState = {
  status: 'idle',
  hotkey: 'right_cmd',
  mode: 'both',
  latched: false,
  level: 0,
  partialText: '',
  lastTranscript: '',
  engine: 'mock',
  engineReady: false,
  targetSurface: 'none',
  error: null,
};

export const DEFAULT_THERMAL_TELEMETRY: ThermalTelemetry = {
  cpuTempC: null,
  fanRpms: [],
  fanMinRpm: null,
  fanMaxRpm: null,
  thermalProfile: 'balanced',
  fanControlActive: false,
  dgpuPoweredOff: false,
};

export const DEFAULT_GROKBOT_SESSION: GrokbotSessionStatus = {
  appInstalled: false,
  appVersion: null,
  clientKind: 'none',
  serviceState: 'stopped',
  authState: 'needs_login',
  signedInDetected: false,
  profileSynced: false,
  cliHealthy: false,
  gatewayAuthPresent: false,
  grokBotAppSession: { present: false, usable: false },
  discoveredUsersCount: 0,
  discoveredBots: [],
  activeBotId: null,
  activeAuthMode: 'none',
  authStreamWsPath: null,
  lastCheckedAt: new Date(0).toISOString(),
  lastAuthError: null,
  suggestedFix: null,
};

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function normalizeDictationHotkey(raw: unknown): DictationHotkey {
  if (raw === 'right_cmd' || raw === 'right_alt' || raw === 'f13' || raw === 'disabled') {
    return raw;
  }
  return 'right_cmd';
}

function normalizeDictationMode(raw: unknown): DictationMode {
  if (raw === 'hold' || raw === 'toggle' || raw === 'both') {
    return raw;
  }
  return 'both';
}

function normalizeAttachments(raw: unknown): MailAttachment[] {
  if (Array.isArray(raw)) {
    return raw.filter(
      (item): item is MailAttachment =>
        Boolean(item) && typeof item === 'object' && 'localUrl' in item
    );
  }
  if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as MailAttachment[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeApp(raw: Record<string, unknown>): AppManifest {
  let manifestObj: Record<string, unknown> = {};
  if (typeof raw.manifestJson === 'string') {
    try {
      manifestObj = JSON.parse(raw.manifestJson) as Record<string, unknown>;
    } catch {
      manifestObj = {};
    }
  }

  return {
    slug: String(raw.slug ?? manifestObj.slug ?? ''),
    title: String(raw.title ?? manifestObj.title ?? raw.slug ?? 'Untitled App'),
    subtitle: String(raw.subtitle ?? manifestObj.subtitle ?? ''),
    runner: (raw.runner ?? manifestObj.runner ?? 'webapp') as AppManifest['runner'],
    economyTier: (raw.economyTier ??
      raw.economy_tier ??
      manifestObj.economyTier ??
      'learn') as EconomyTier,
    iconUrl: String(raw.iconUrl ?? manifestObj.iconUrl ?? ''),
    visible: Boolean(raw.visible ?? manifestObj.visible ?? true),
    earnCoinsPer15Min: Number(
      raw.earnCoinsPer15Min ?? raw.earn_coins_per_15m ?? manifestObj.earnCoinsPer15Min ?? 0
    ),
    dailyEarnCap: Number(raw.dailyEarnCap ?? raw.daily_earn_cap ?? manifestObj.dailyEarnCap ?? 60),
    maxMilestoneCoinsPerHour: Number(
      raw.maxMilestoneCoinsPerHour ?? manifestObj.maxMilestoneCoinsPerHour ?? 45
    ),
    unlockCostCoins: Number(
      raw.unlockCostCoins ?? raw.unlock_cost_coins ?? manifestObj.unlockCostCoins ?? 0
    ),
    sessionBlockMinutes: Number(
      raw.sessionBlockMinutes ?? raw.session_block_minutes ?? manifestObj.sessionBlockMinutes ?? 15
    ),
    subjects: (raw.subjects ?? manifestObj.subjects) as AppManifest['subjects'],
    gradePacks: (raw.gradePacks ?? manifestObj.gradePacks) as AppManifest['gradePacks'],
    webapp: (raw.webapp ?? manifestObj.webapp) as AppManifest['webapp'],
    retro: (raw.retro ?? manifestObj.retro) as AppManifest['retro'],
    flatpak: (raw.flatpak ?? manifestObj.flatpak) as AppManifest['flatpak'],
    packageSpec: (raw.packageSpec ?? manifestObj.packageSpec) as AppManifest['packageSpec'],
  };
}

function normalizeQuarantineItem(raw: Record<string, unknown>): QuarantinedMailItem {
  return {
    id: String(raw.id ?? ''),
    direction: (raw.direction === 'outbound' ? 'outbound' : 'inbound') as 'inbound' | 'outbound',
    status: String(raw.status ?? 'quarantined') as QuarantinedMailItem['status'],
    contactId: raw.contactId != null ? String(raw.contactId) : null,
    rawSenderAddress: String(raw.rawSenderAddress ?? raw.raw_sender_address ?? 'unknown@sender'),
    subjectPlain: String(raw.subjectPlain ?? raw.subject_plain ?? '(No Subject)'),
    bodySanitizedPlain: String(raw.bodySanitizedPlain ?? raw.body_sanitized_plain ?? ''),
    attachments: normalizeAttachments(raw.attachments ?? raw.attachmentsJson ?? raw.attachments_json),
    reason: String(raw.reason ?? raw.quarantineReason ?? raw.quarantine_reason ?? 'Held by CDR policy'),
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
    profileId:
      typeof raw.profileId === 'string'
        ? raw.profileId
        : typeof raw.profile_id === 'string'
          ? raw.profile_id
          : undefined,
    childName:
      typeof raw.childName === 'string'
        ? raw.childName
        : typeof raw.child_name === 'string'
          ? raw.child_name
          : undefined,
  };
}

function normalizeLedger(raw: Record<string, unknown>): CoinLedgerEntry {
  return {
    id: Number(raw.id ?? 0),
    delta: Number(raw.delta ?? 0),
    reasonType: String(raw.reasonType ?? raw.reason_type ?? 'ADJUSTMENT'),
    appSlug: raw.appSlug != null ? String(raw.appSlug) : raw.app_slug != null ? String(raw.app_slug) : null,
    note: raw.note != null ? String(raw.note) : null,
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
  };
}

function normalizeContact(raw: Record<string, unknown>): MailContact {
  return {
    id: String(raw.id ?? ''),
    displayName: String(raw.displayName ?? raw.display_name ?? 'Family'),
    emailAddress: String(raw.emailAddress ?? raw.email_address ?? ''),
    avatarUrl: String(raw.avatarUrl ?? raw.avatar_url ?? ''),
    alwaysReviewInbound: Boolean(raw.alwaysReviewInbound ?? raw.always_review_inbound ?? false),
    alwaysReviewOutbound: Boolean(raw.alwaysReviewOutbound ?? raw.always_review_outbound ?? false),
    maxOutboundPerHour: Number(raw.maxOutboundPerHour ?? raw.max_outbound_per_hour ?? 3),
  };
}

function normalizeGrokbotHardening(raw: unknown): GrokbotCloudHardening {
  let obj: Record<string, unknown> = {};
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      obj = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      obj = {};
    }
  } else if (raw && typeof raw === 'object') {
    obj = raw as Record<string, unknown>;
  }
  return {
    noVaultPayments: Boolean(obj.noVaultPayments ?? false),
    noPersonalConnectors: Boolean(obj.noPersonalConnectors ?? false),
    noLocalExec: Boolean(obj.noLocalExec ?? false),
    kidSafePrompt: Boolean(obj.kidSafePrompt ?? false),
  };
}

function normalizeGrokbotConfig(rawInput: unknown): GrokbotConfig {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const mode = raw.mode === 'live' ? 'live' : 'mock';
  const economyTier = raw.economyTier === 'create' ? 'create' : 'learn';
  const rawStatus = String(raw.connectionStatus ?? (mode === 'mock' ? 'mock' : 'unconfigured'));
  const connectionStatus: GrokbotConfig['connectionStatus'] =
    rawStatus === 'connected' ||
    rawStatus === 'mock' ||
    rawStatus === 'unconfigured' ||
    rawStatus === 'error'
      ? rawStatus
      : mode === 'mock'
        ? 'mock'
        : 'unconfigured';

  const rawEngine = String(raw.engine ?? 'grok-bot-cli');
  const engine: GrokbotConfig['engine'] =
    rawEngine === 'grok-bot-cli' || rawEngine === 'connect-rpc' || rawEngine === 'mock'
      ? rawEngine
      : mode === 'mock'
        ? 'mock'
        : 'grok-bot-cli';

  const cliVersionRaw = raw.cliVersion ?? raw.cli_version;
  const gatewayUrlRaw = raw.gatewayUrl ?? raw.gateway_url;
  const gatewayUrl =
    typeof gatewayUrlRaw === 'string' && gatewayUrlRaw.trim() ? gatewayUrlRaw.trim() : null;
  const hasGatewayConfig =
    raw.hasGatewayConfig !== undefined
      ? Boolean(raw.hasGatewayConfig)
      : raw.has_gateway_config !== undefined
        ? Boolean(raw.has_gateway_config)
        : Boolean(gatewayUrl);

  return {
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_GROKBOT_CONFIG.enabled,
    mode,
    engine,
    cliAvailable: Boolean(raw.cliAvailable ?? raw.cli_available ?? false),
    cliVersion: typeof cliVersionRaw === 'string' && cliVersionRaw.trim() ? cliVersionRaw.trim() : null,
    allowedAgentId: String(raw.allowedAgentId ?? raw.allowed_agent_id ?? DEFAULT_GROKBOT_CONFIG.allowedAgentId),
    displayName: String(raw.displayName ?? raw.display_name ?? DEFAULT_GROKBOT_CONFIG.displayName),
    avatarUrl: String(raw.avatarUrl ?? raw.avatar_url ?? DEFAULT_GROKBOT_CONFIG.avatarUrl),
    economyTier,
    maxMessagesPerHour: Math.max(
      1,
      Number(raw.maxMessagesPerHour ?? raw.max_messages_per_hour ?? DEFAULT_GROKBOT_CONFIG.maxMessagesPerHour)
    ),
    earnCoinsPerQuest: Math.max(
      0,
      Number(raw.earnCoinsPerQuest ?? raw.earn_coins_per_quest ?? DEFAULT_GROKBOT_CONFIG.earnCoinsPerQuest)
    ),
    hasCredentials: Boolean(raw.hasCredentials ?? raw.has_credentials ?? false),
    hasGatewayConfig,
    gatewayUrl,
    connectionStatus,
    lastError:
      raw.lastError != null
        ? String(raw.lastError)
        : raw.last_error != null
          ? String(raw.last_error)
          : null,
    redactPii:
      raw.redactPii !== undefined
        ? Boolean(raw.redactPii)
        : raw.redact_pii !== undefined
          ? Boolean(raw.redact_pii)
          : true,
    blockExternalLinks:
      raw.blockExternalLinks !== undefined
        ? Boolean(raw.blockExternalLinks)
        : raw.block_external_links !== undefined
          ? Boolean(raw.block_external_links)
          : true,
    ageFilterEnabled:
      raw.ageFilterEnabled !== undefined
        ? Boolean(raw.ageFilterEnabled)
        : raw.age_filter_enabled !== undefined
          ? Boolean(raw.age_filter_enabled)
          : true,
    autoModerate:
      raw.autoModerate !== undefined
        ? Boolean(raw.autoModerate)
        : raw.auto_moderate !== undefined
          ? Boolean(raw.auto_moderate)
          : true,
    cloudHardeningChecklist: normalizeGrokbotHardening(
      raw.cloudHardeningChecklist ?? raw.cloud_hardening_checklist
    ),
  };
}

function normalizeGrokbotAttachments(raw: unknown): GrokbotAttachment[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .filter((item) => typeof item.localUrl === 'string' && item.localUrl.length > 0)
    .map((item) => ({
      type: item.type === 'audio' ? 'audio' : 'image',
      filename: String(item.filename ?? 'attachment.webp'),
      localUrl: String(item.localUrl),
      caption: item.caption != null ? String(item.caption) : undefined,
    }));
}

function normalizeGrokbotMessage(raw: Record<string, unknown>): GrokbotMessage {
  const rawStatus = String(raw.status ?? 'complete');
  const status: GrokbotMessage['status'] =
    rawStatus === 'sent' ||
    rawStatus === 'streaming' ||
    rawStatus === 'complete' ||
    rawStatus === 'interrupted' ||
    rawStatus === 'error'
      ? rawStatus
      : 'complete';

  let suggestedReplies: string[] = [];
  const rawSuggested = raw.suggestedReplies ?? raw.suggested_replies;
  if (Array.isArray(rawSuggested)) {
    suggestedReplies = rawSuggested.map((s) => String(s)).filter(Boolean);
  } else if (typeof rawSuggested === 'string' && rawSuggested.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(rawSuggested);
      if (Array.isArray(parsed)) suggestedReplies = parsed.map((s) => String(s)).filter(Boolean);
    } catch {
      suggestedReplies = [];
    }
  }

  return {
    id: String(raw.id ?? ''),
    role: raw.role === 'kid' ? 'kid' : 'bot',
    textSanitized: String(raw.textSanitized ?? raw.text_sanitized ?? ''),
    attachments: normalizeGrokbotAttachments(raw.attachments ?? raw.attachmentsJson ?? raw.attachments_json),
    suggestedReplies,
    status,
    coinsAwarded: Math.max(0, Number(raw.coinsAwarded ?? raw.coins_awarded ?? 0)),
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
  };
}

function normalizeGrokbotAgent(raw: Record<string, unknown>): GrokbotRemoteAgent {
  const rawKind = raw.kind;
  const kind: GrokbotRemoteAgent['kind'] =
    rawKind === 'bot' || rawKind === 'group' ? rawKind : undefined;
  const rawSource = raw.source;
  const source: GrokbotRemoteAgent['source'] =
    rawSource === 'live' || rawSource === 'mock' || rawSource === 'files' ? rawSource : undefined;
  const avatarShapeRaw = raw.avatarShape ?? raw.avatar_shape;
  const avatarColorRaw = raw.avatarColor ?? raw.avatar_color;
  const notifyRaw = raw.notifyOnAgentUpdates ?? raw.notify_on_agent_updates;
  const hiddenRaw = raw.hiddenFromSidebar ?? raw.hidden_from_sidebar;

  return {
    agentId: String(raw.agentId ?? raw.agent_id ?? raw.id ?? ''),
    name: String(raw.name ?? raw.displayName ?? raw.agentId ?? 'Grok Bot'),
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : undefined,
    description: String(raw.description ?? ''),
    kind,
    avatarUrl: raw.avatarUrl ? String(raw.avatarUrl) : undefined,
    avatarShape:
      typeof avatarShapeRaw === 'string' && avatarShapeRaw.trim() ? avatarShapeRaw.trim() : undefined,
    avatarColor:
      typeof avatarColorRaw === 'string' && avatarColorRaw.trim() ? avatarColorRaw.trim() : undefined,
    notifyOnAgentUpdates: notifyRaw !== undefined ? Boolean(notifyRaw) : undefined,
    hiddenFromSidebar: hiddenRaw !== undefined ? Boolean(hiddenRaw) : undefined,
    status: raw.status ? String(raw.status) : undefined,
    source,
  };
}

function normalizeGrokbotChildAssignment(rawInput: unknown): GrokbotChildAssignment | undefined {
  if (!rawInput || typeof rawInput !== 'object') return undefined;
  const raw = rawInput as Record<string, unknown>;
  const agentId =
    typeof raw.agentId === 'string'
      ? raw.agentId
      : typeof raw.agent_id === 'string'
        ? raw.agent_id
        : '';
  const displayName =
    typeof raw.displayName === 'string'
      ? raw.displayName
      : typeof raw.display_name === 'string'
        ? raw.display_name
        : '';
  if (!agentId && !displayName) return undefined;
  return {
    profileId: String(raw.profileId ?? raw.profile_id ?? ''),
    agentId,
    displayName: displayName || agentId,
    isCustom: Boolean(raw.isCustom ?? raw.is_custom ?? false),
  };
}

function normalizeGrokbotSkill(raw: Record<string, unknown>): GrokbotSkill {
  const id = String(raw.id ?? raw.name ?? '');
  return {
    id,
    name: String(raw.name ?? raw.id ?? 'Skill'),
    source: String(raw.source ?? 'managed'),
    description:
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim()
        : undefined,
  };
}

export function normalizeTailscaleStatus(rawInput: unknown): TailscaleStatus {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const strOrNull = (val: unknown): string | null =>
    typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
  const certSans = asArray<unknown>(raw.certSans ?? raw.cert_sans)
    .map((s) => String(s).trim())
    .filter(Boolean);

  return {
    installed: Boolean(raw.installed ?? false),
    serviceActive: Boolean(raw.serviceActive ?? raw.service_active ?? false),
    backendState: String(raw.backendState ?? raw.backend_state ?? 'Stopped'),
    connected: Boolean(raw.connected ?? false),
    tailnetIp: strOrNull(raw.tailnetIp ?? raw.tailnet_ip),
    magicDnsName: strOrNull(raw.magicDnsName ?? raw.magic_dns_name),
    magicDnsUrl: strOrNull(raw.magicDnsUrl ?? raw.magic_dns_url),
    loginUrl: strOrNull(raw.loginUrl ?? raw.login_url),
    kidAirgapVerified: Boolean(raw.kidAirgapVerified ?? raw.kid_airgap_verified ?? false),
    certIncludesTailscale: Boolean(raw.certIncludesTailscale ?? raw.cert_includes_tailscale ?? false),
    certSans,
    lastError: strOrNull(raw.lastError ?? raw.last_error),
  };
}

export function normalizeDictationState(rawInput: unknown): DictationState {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const rawStatus = String(raw.status ?? 'idle');
  const status: DictationState['status'] =
    rawStatus === 'idle' ||
    rawStatus === 'listening' ||
    rawStatus === 'transcribing' ||
    rawStatus === 'injected' ||
    rawStatus === 'error'
      ? rawStatus
      : 'idle';
  const rawEngine = String(raw.engine ?? 'mock');
  const engine: DictationState['engine'] =
    rawEngine === 'whisper-cpp' ||
    rawEngine === 'sherpa-onnx' ||
    rawEngine === 'faster-whisper' ||
    rawEngine === 'mock'
      ? rawEngine
      : 'mock';
  const rawTarget = String(raw.targetSurface ?? raw.target_surface ?? 'none');
  const targetSurface: DictationState['targetSurface'] =
    rawTarget === 'dom' || rawTarget === 'wayland' || rawTarget === 'none' ? rawTarget : 'none';

  return {
    status,
    hotkey: normalizeDictationHotkey(raw.hotkey),
    mode: normalizeDictationMode(raw.mode),
    latched: Boolean(raw.latched ?? false),
    level: Math.max(0, Math.min(1, Number(raw.level ?? 0) || 0)),
    partialText: String(raw.partialText ?? raw.partial_text ?? ''),
    lastTranscript: String(raw.lastTranscript ?? raw.last_transcript ?? ''),
    engine,
    engineReady: Boolean(raw.engineReady ?? raw.engine_ready ?? false),
    targetSurface,
    error: typeof raw.error === 'string' && raw.error.trim() ? raw.error : null,
  };
}

export function normalizeThermalTelemetry(rawInput: unknown): ThermalTelemetry | undefined {
  if (!rawInput || typeof rawInput !== 'object') return undefined;
  const raw = rawInput as Record<string, unknown>;
  const numOrNull = (v: unknown): number | null => {
    if (v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const rawProfile = String(raw.thermalProfile ?? raw.profile ?? 'balanced');
  const thermalProfile: ThermalProfile =
    rawProfile === 'quiet' || rawProfile === 'balanced' || rawProfile === 'cool'
      ? rawProfile
      : 'balanced';
  const fanRpms = Array.isArray(raw.fanRpms)
    ? raw.fanRpms
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n >= 0)
        .map((n) => Math.round(n))
    : typeof raw.fanRpm === 'number' && Number.isFinite(raw.fanRpm) && raw.fanRpm >= 0
      ? [Math.round(raw.fanRpm)]
      : [];

  return {
    cpuTempC: numOrNull(raw.cpuTempC),
    fanRpms,
    fanMinRpm: numOrNull(raw.fanMinRpm),
    fanMaxRpm: numOrNull(raw.fanMaxRpm),
    thermalProfile,
    fanControlActive: Boolean(raw.fanControlActive ?? false),
    dgpuPoweredOff: Boolean(raw.dgpuPoweredOff ?? false),
  };
}

export function normalizeGrokbotSession(rawInput: unknown): GrokbotSessionStatus | undefined {
  if (!rawInput || typeof rawInput !== 'object') return undefined;
  const raw = rawInput as Record<string, unknown>;
  const rawService = String(raw.serviceState ?? 'stopped');
  const serviceState: GrokbotSessionStatus['serviceState'] =
    rawService === 'running' || rawService === 'stopped' || rawService === 'error'
      ? rawService
      : 'stopped';
  const rawAuth = String(raw.authState ?? 'needs_login');
  const authState: GrokbotSessionStatus['authState'] =
    rawAuth === 'authenticated' ||
    rawAuth === 'needs_login' ||
    rawAuth === 'expired' ||
    rawAuth === 'checking'
      ? rawAuth
      : 'needs_login';
  const rawMode = String(raw.activeAuthMode ?? 'none');
  const activeAuthMode: GrokbotSessionStatus['activeAuthMode'] =
    rawMode === 'none' || rawMode === 'remote_stream' || rawMode === 'local_display'
      ? rawMode
      : 'none';
  const rawKind = String(raw.clientKind ?? '');
  const clientKind: GrokbotSessionStatus['clientKind'] =
    rawKind === 'native' || rawKind === 'chromium-fallback' || rawKind === 'none'
      ? rawKind
      : raw.appInstalled
        ? String(raw.appVersion ?? '').toLowerCase().includes('chromium')
          ? 'chromium-fallback'
          : 'native'
        : 'none';
  const rawAppSess =
    raw.grokBotAppSession && typeof raw.grokBotAppSession === 'object'
      ? (raw.grokBotAppSession as Record<string, unknown>)
      : null;
  const grokBotAppSession: GrokbotSessionStatus['grokBotAppSession'] = {
    present: Boolean(rawAppSess?.present ?? false),
    usable: Boolean(rawAppSess?.usable ?? false),
    ...(typeof rawAppSess?.code === 'string' && rawAppSess.code.trim()
      ? { code: rawAppSess.code.trim() }
      : {}),
    ...(typeof rawAppSess?.error === 'string' && rawAppSess.error.trim()
      ? { error: rawAppSess.error.trim() }
      : {}),
  };
  const discoveredBots: GrokbotSessionStatus['discoveredBots'] = Array.isArray(raw.discoveredBots)
    ? raw.discoveredBots
        .filter((b): b is Record<string, unknown> => Boolean(b) && typeof b === 'object')
        .map((b) => ({
          id: String(b.id ?? b.agentId ?? ''),
          name: String(b.name ?? b.id ?? 'Bot'),
          status: String(b.status ?? 'ready'),
          ...(typeof b.title === 'string' && b.title.trim() ? { title: b.title.trim() } : {}),
          ...(typeof b.description === 'string' ? { description: b.description } : {}),
          ...(typeof b.avatarColor === 'string' ? { avatarColor: b.avatarColor } : {}),
          ...(typeof b.avatarShape === 'string' ? { avatarShape: b.avatarShape } : {}),
        }))
        .filter((b) => b.id.length > 0)
    : [];
  return {
    appInstalled: Boolean(raw.appInstalled ?? false),
    appVersion: typeof raw.appVersion === 'string' && raw.appVersion.trim() ? raw.appVersion.trim() : null,
    clientKind,
    serviceState,
    authState,
    signedInDetected: Boolean(raw.signedInDetected ?? false),
    profileSynced: Boolean(raw.profileSynced ?? false),
    cliHealthy: Boolean(raw.cliHealthy ?? false),
    gatewayAuthPresent: Boolean(raw.gatewayAuthPresent ?? false),
    grokBotAppSession,
    discoveredUsersCount: Math.max(0, Math.round(Number(raw.discoveredUsersCount ?? 0) || 0)),
    discoveredBots,
    activeBotId:
      typeof raw.activeBotId === 'string' && raw.activeBotId.trim() ? raw.activeBotId.trim() : null,
    activeAuthMode,
    authStreamWsPath:
      typeof raw.authStreamWsPath === 'string' && raw.authStreamWsPath.trim()
        ? raw.authStreamWsPath.trim()
        : null,
    lastCheckedAt:
      typeof raw.lastCheckedAt === 'string' && raw.lastCheckedAt.trim()
        ? raw.lastCheckedAt
        : new Date().toISOString(),
    lastAuthError:
      typeof raw.lastAuthError === 'string' && raw.lastAuthError.trim() ? raw.lastAuthError : null,
    suggestedFix:
      typeof raw.suggestedFix === 'string' && raw.suggestedFix.trim() ? raw.suggestedFix.trim() : null,
  };
}

export function normalizeSystemTelemetry(rawInput: unknown): SystemTelemetry | undefined {
  if (!rawInput || typeof rawInput !== 'object') return undefined;
  const raw = rawInput as Record<string, unknown>;
  const hasHardware =
    raw.hardwareModel !== undefined ||
    raw.cpuLoadPercent !== undefined ||
    raw.memoryTotalMb !== undefined ||
    raw.osVersion !== undefined ||
    raw.displayWidth !== undefined;
  if (!hasHardware) return undefined;

  const numOrNull = (v: unknown): number | null => {
    if (v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const strOrNull = (v: unknown): string | null =>
    typeof v === 'string' && v.trim() ? v.trim() : null;

  const thermal =
    raw.thermal && typeof raw.thermal === 'object'
      ? normalizeThermalTelemetry(raw.thermal)
      : undefined;

  return {
    hostname: String(raw.hostname ?? 'xploreos.local'),
    osVersion: String(raw.osVersion ?? 'XploreOS v0.3'),
    bootcImage: strOrNull(raw.bootcImage),
    hardwareModel: String(raw.hardwareModel ?? 'XploreOS Device'),
    cpuModel: String(raw.cpuModel ?? 'Intel Core'),
    cpuLoadPercent: Math.max(0, Math.min(100, Number(raw.cpuLoadPercent ?? 0) || 0)),
    memoryUsedMb: Math.max(0, Math.round(Number(raw.memoryUsedMb ?? 0) || 0)),
    memoryTotalMb: Math.max(0, Math.round(Number(raw.memoryTotalMb ?? 0) || 0)),
    storageUsedGb: Math.max(0, Number(raw.storageUsedGb ?? 0) || 0),
    storageTotalGb: Math.max(0, Number(raw.storageTotalGb ?? 0) || 0),
    fanRpm: numOrNull(raw.fanRpm),
    cpuTempC: numOrNull(raw.cpuTempC),
    thermal,
    uptimeSeconds: Math.max(0, Math.round(Number(raw.uptimeSeconds ?? 0) || 0)),
    displayWidth: Math.max(1, Math.round(Number(raw.displayWidth ?? 2560) || 2560)),
    displayHeight: Math.max(1, Math.round(Number(raw.displayHeight ?? 1600) || 1600)),
    displayScale: Math.max(0.5, Number(raw.displayScale ?? 2) || 2),
    batteryPercent: numOrNull(raw.batteryPercent),
    batteryStatus: String(raw.batteryStatus ?? 'unknown'),
    batteryHealthPercent: numOrNull(raw.batteryHealthPercent),
    batteryCycleCount: numOrNull(raw.batteryCycleCount),
    acConnected: Boolean(raw.acConnected ?? false),
    wifiSsid: strOrNull(raw.wifiSsid),
    lanIp: strOrNull(raw.lanIp),
    tailscaleIp: strOrNull(raw.tailscaleIp),
    tailscaleHostname: strOrNull(raw.tailscaleHostname),
    nftablesActive: Boolean(raw.nftablesActive ?? false),
    kidAirgapVerified: Boolean(raw.kidAirgapVerified ?? false),
    activeWorkspace: Number(raw.activeWorkspace ?? 1) || 1,
  };
}

function normalizeWindowEntry(raw: Record<string, unknown>): UnifiedWindowEntry {
  return {
    id: String(raw.id ?? raw.slug ?? ''),
    source: raw.source === 'wayland' ? 'wayland' : 'builtin',
    slug: String(raw.slug ?? raw.appId ?? raw.id ?? 'window'),
    title: String(raw.title ?? raw.slug ?? 'Window'),
    appId: typeof raw.appId === 'string' ? raw.appId : undefined,
    pid: Math.max(0, Math.round(Number(raw.pid ?? 0) || 0)),
    workspace: Number(raw.workspace ?? 1) || 1,
    focused: Boolean(raw.focused ?? false),
    minimized: Boolean(raw.minimized ?? false),
    frozen: Boolean(raw.frozen ?? false),
    iconUrl: typeof raw.iconUrl === 'string' ? raw.iconUrl : undefined,
  };
}

function normalizeLogEntry(raw: Record<string, unknown>, idx: number): SystemLogEntry {
  const detailsRaw = raw.details ?? raw.meta ?? raw.data;
  const details =
    typeof detailsRaw === 'string'
      ? detailsRaw
      : detailsRaw && typeof detailsRaw === 'object'
        ? JSON.stringify(detailsRaw)
        : undefined;
  return {
    id: String(raw.id ?? `${raw.timestamp ?? raw.ts ?? idx}-${idx}`),
    timestamp: String(raw.timestamp ?? raw.ts ?? raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
    level: String(raw.level ?? raw.severity ?? 'info').toLowerCase(),
    source: String(raw.source ?? raw.component ?? raw.category ?? 'agent'),
    message: String(raw.message ?? raw.msg ?? raw.event ?? ''),
    details,
  };
}

function normalizeDeviceControls(
  rawInput: unknown,
  fallbackMaxVolume = DEFAULT_POLICIES.maxVolumePercent
): DeviceControlsState {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const maxVolumePercent = clampInt(
    raw.maxVolumePercent ?? raw.max_volume_percent,
    0,
    100,
    fallbackMaxVolume
  );
  const rawVolume = clampInt(
    raw.volumePercent ?? raw.volume_percent,
    0,
    100,
    Math.min(DEFAULT_DEVICE_CONTROLS.volumePercent, maxVolumePercent)
  );
  const wifiEnabled =
    raw.wifiEnabled !== undefined
      ? Boolean(raw.wifiEnabled)
      : raw.wifi_enabled !== undefined
        ? Boolean(raw.wifi_enabled)
        : DEFAULT_DEVICE_CONTROLS.wifiEnabled;
  const wifiConnected =
    raw.wifiConnected !== undefined
      ? Boolean(raw.wifiConnected)
      : raw.wifi_connected !== undefined
        ? Boolean(raw.wifi_connected)
        : DEFAULT_DEVICE_CONTROLS.wifiConnected;
  const rawSsid = raw.wifiSsid ?? raw.wifi_ssid;
  const wifiSsid = typeof rawSsid === 'string' && rawSsid.trim() ? rawSsid.trim() : null;
  const rawLanIp = raw.lanIp ?? raw.lan_ip;
  const lanIp = typeof rawLanIp === 'string' && rawLanIp.trim() ? rawLanIp.trim() : null;
  const rawAdminUrl = raw.adminUrl ?? raw.admin_url;
  const adminUrl = preferHttpsAdminUrl(
    typeof rawAdminUrl === 'string' && rawAdminUrl.trim()
      ? rawAdminUrl.trim()
      : lanIp
        ? adminUrlFor(lanIp)
        : DEFAULT_DEVICE_CONTROLS.adminUrl
  );

  return {
    volumePercent: Math.min(rawVolume, maxVolumePercent),
    muted: Boolean(raw.muted ?? DEFAULT_DEVICE_CONTROLS.muted),
    maxVolumePercent,
    brightnessPercent: clampInt(
      raw.brightnessPercent ?? raw.brightness_percent,
      15,
      100,
      DEFAULT_DEVICE_CONTROLS.brightnessPercent
    ),
    keyboardBacklightPercent: clampInt(
      raw.keyboardBacklightPercent ?? raw.keyboard_backlight_percent,
      0,
      100,
      DEFAULT_DEVICE_CONTROLS.keyboardBacklightPercent
    ),
    wifiEnabled,
    wifiConnected: wifiEnabled && wifiConnected,
    wifiSsid: wifiEnabled ? wifiSsid : null,
    wifiSignal: wifiEnabled
      ? clampInt(raw.wifiSignal ?? raw.wifi_signal, 0, 100, DEFAULT_DEVICE_CONTROLS.wifiSignal)
      : 0,
    batteryPresent:
      raw.batteryPresent !== undefined
        ? Boolean(raw.batteryPresent)
        : raw.battery_present !== undefined
          ? Boolean(raw.battery_present)
          : DEFAULT_DEVICE_CONTROLS.batteryPresent,
    batteryPercent: (() => {
      const rawPct = raw.batteryPercent ?? raw.battery_percent;
      if (rawPct === null) return null;
      if (rawPct === undefined) return DEFAULT_DEVICE_CONTROLS.batteryPercent;
      return clampInt(rawPct, 0, 100, DEFAULT_DEVICE_CONTROLS.batteryPercent ?? 84);
    })(),
    batteryStatus: (() => {
      const rawStat = String(
        raw.batteryStatus ?? raw.battery_status ?? DEFAULT_DEVICE_CONTROLS.batteryStatus
      );
      if (
        rawStat === 'charging' ||
        rawStat === 'discharging' ||
        rawStat === 'full' ||
        rawStat === 'not_charging' ||
        rawStat === 'unknown'
      ) {
        return rawStat;
      }
      return DEFAULT_DEVICE_CONTROLS.batteryStatus;
    })(),
    acConnected:
      raw.acConnected !== undefined
        ? Boolean(raw.acConnected)
        : raw.ac_connected !== undefined
          ? Boolean(raw.ac_connected)
          : DEFAULT_DEVICE_CONTROLS.acConnected,
    batteryTimeRemainingMinutes: (() => {
      const rawMins = raw.batteryTimeRemainingMinutes ?? raw.battery_time_remaining_minutes;
      if (rawMins === null) return null;
      if (rawMins === undefined) return DEFAULT_DEVICE_CONTROLS.batteryTimeRemainingMinutes;
      const num = Number(rawMins);
      return Number.isFinite(num) && num >= 0 ? Math.round(num) : null;
    })(),
    lanIp,
    adminUrl,
    mode: raw.mode === 'linux' ? 'linux' : 'mock',
    pinProtected:
      raw.pinProtected !== undefined
        ? Boolean(raw.pinProtected)
        : raw.pin_protected !== undefined
          ? Boolean(raw.pin_protected)
          : DEFAULT_DEVICE_CONTROLS.pinProtected,
  };
}

function extractControlsFromResponse(raw: Record<string, unknown>): DeviceControlsState | undefined {
  const candidate =
    raw.controls ??
    raw.deviceControls ??
    raw.device_controls ??
    (raw.volumePercent !== undefined || raw.brightnessPercent !== undefined || raw.wifiEnabled !== undefined
      ? raw
      : undefined);
  return candidate && typeof candidate === 'object' ? normalizeDeviceControls(candidate) : undefined;
}

export class AdminAuthError extends Error {
  code: 'AUTH_REQUIRED' | 'PIN_CHANGE_REQUIRED';
  constructor(message: string, code: 'AUTH_REQUIRED' | 'PIN_CHANGE_REQUIRED') {
    super(message);
    this.code = code;
  }
}

let dashboardToken: string | null = null;
try {
  dashboardToken = sessionStorage.getItem('xploreos.dashboardToken');
} catch {
  dashboardToken = null;
}

export function setDashboardToken(token: string | null): void {
  dashboardToken = token;
  try {
    if (token) sessionStorage.setItem('xploreos.dashboardToken', token);
    else sessionStorage.removeItem('xploreos.dashboardToken');
  } catch {
    // Ignore storage failures in private modes.
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (dashboardToken) headers.set('Authorization', `Bearer ${dashboardToken}`);

  const res = await fetch(path, { ...init, headers, credentials: 'include' });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text };
    }
  }

  if (!res.ok) {
    if (res.status === 401) {
      setDashboardToken(null);
      throw new AdminAuthError('Parent sign-in required', 'AUTH_REQUIRED');
    }
    if (res.status === 409) {
      throw new AdminAuthError('Choose a new Parent PIN', 'PIN_CHANGE_REQUIRED');
    }
    let errMsg = `HTTP ${res.status} ${res.statusText}`;
    if (parsed && typeof parsed === 'object') {
      const rec = parsed as Record<string, unknown>;
      if (typeof rec.error === 'string' && rec.error.trim()) {
        errMsg = rec.error;
      } else if (typeof rec.message === 'string' && rec.message.trim()) {
        errMsg = rec.message;
      }
    }
    throw new Error(errMsg);
  }

  return (parsed ?? {}) as T;
}

export async function fetchAuthStatus(): Promise<{ mustChangePin: boolean; tls?: DeviceTlsInfo }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/auth/status');
  const tls = raw.tls && typeof raw.tls === 'object' ? (raw.tls as DeviceTlsInfo) : undefined;
  return { mustChangePin: Boolean(raw.mustChangePin), tls };
}

export async function loginDashboard(pin: string): Promise<void> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/session', {
    method: 'POST',
    body: JSON.stringify({ pin }),
  });
  if (typeof raw.token === 'string') setDashboardToken(raw.token);
}

export async function saveFirstParentPin(newPin: string): Promise<void> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/pin/first-run', {
    method: 'POST',
    body: JSON.stringify({ newPin }),
  });
  if (typeof raw.token === 'string') setDashboardToken(raw.token);
}

export async function fetchAdminOverview(profileId?: string): Promise<AdminOverview> {
  const query = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
  const raw = await apiRequest<Record<string, unknown>>(`/api/admin/overview${query}`);

  const rawPiggy = (raw.piggyBank ?? raw.economy ?? {}) as Record<string, unknown>;
  const balance = Number(raw.balance ?? rawPiggy.balance ?? 0);
  const frozenSession = (raw.frozenSession ??
    rawPiggy.frozenSession ??
    raw.activePlaySession ??
    raw.activeSession ??
    null) as ActivePlaySession | null;

  const unlockedSlugs = asArray<string>(rawPiggy.unlockedSlugs ?? raw.unlockedSlugs);

  const piggyBank: PiggyBankStatus = {
    balance,
    dailyEarned: Number(rawPiggy.dailyEarned ?? raw.dailyEarned ?? 0),
    level: Number(rawPiggy.level ?? Math.max(1, Math.floor(balance / 50) + 1)),
    xpProgress: Number(rawPiggy.xpProgress ?? (Math.max(0, balance) % 50) * 2),
    frozenSession,
    unlockedSlugs,
  };

  const appsRaw = asArray<Record<string, unknown>>(raw.apps ?? raw.catalog);
  const ledgerRaw = asArray<Record<string, unknown>>(raw.ledger ?? raw.coinLedger ?? raw.recentLedger);
  const contactsRaw = asArray<Record<string, unknown>>(raw.contacts ?? raw.mailContacts);
  const quarantineRaw = asArray<Record<string, unknown>>(
    raw.quarantine ?? raw.quarantineQueue ?? raw.quarantinedMail
  );

  const rawPolicies = (raw.policies ?? raw.systemPolicies ?? {}) as Record<string, unknown>;
  const rawOverrides =
    raw.overrides && typeof raw.overrides === 'object'
      ? (raw.overrides as Record<string, unknown>)
      : undefined;

  const freeExploreMode = Boolean(
    rawOverrides?.freeExploreMode ??
      rawPolicies.freeExploreMode ??
      raw.freeExploreMode ??
      DEFAULT_POLICIES.freeExploreMode
  );
  const bedtimeOverrideUntilMs = Math.max(
    0,
    Number(
      rawOverrides?.bedtimeOverrideUntilMs ??
        rawPolicies.bedtimeOverrideUntilMs ??
        DEFAULT_POLICIES.bedtimeOverrideUntilMs
    ) || 0
  );

  const policies: SystemPolicies = {
    bedtimeStart: String(rawPolicies.bedtimeStart ?? DEFAULT_POLICIES.bedtimeStart),
    bedtimeEnd: String(rawPolicies.bedtimeEnd ?? DEFAULT_POLICIES.bedtimeEnd),
    maxVolumePercent: Number(rawPolicies.maxVolumePercent ?? DEFAULT_POLICIES.maxVolumePercent),
    dailyScreenLimitMinutes: Number(
      rawPolicies.dailyScreenLimitMinutes ?? DEFAULT_POLICIES.dailyScreenLimitMinutes
    ),
    freeExploreMode,
    bedtimeOverrideUntilMs,
    dictationHotkey: normalizeDictationHotkey(rawPolicies.dictationHotkey),
    dictationMode: normalizeDictationMode(rawPolicies.dictationMode),
    macKeyboardMode:
      rawPolicies.macKeyboardMode !== undefined
        ? Boolean(rawPolicies.macKeyboardMode)
        : rawPolicies.mac_keyboard_mode !== undefined
          ? Boolean(rawPolicies.mac_keyboard_mode)
          : DEFAULT_POLICIES.macKeyboardMode,
  };

  const overrides: AdminOverridesState = {
    freeExploreMode,
    bedtimeOverrideUntilMs,
    unlockedSlugs: asArray<string>(rawOverrides?.unlockedSlugs ?? unlockedSlugs),
    pinLockoutActive:
      rawOverrides?.pinLockoutActive !== undefined
        ? Boolean(rawOverrides.pinLockoutActive)
        : undefined,
    dismissedTimeUp:
      rawOverrides?.dismissedTimeUp !== undefined
        ? Boolean(rawOverrides.dismissedTimeUp)
        : undefined,
  };

  const rawDevice = (raw.deviceStatus ?? raw.device ?? {}) as Record<string, unknown>;
  const deviceStatus: DeviceStatus = {
    online: rawDevice.online !== undefined ? Boolean(rawDevice.online) : true,
    hostname: rawDevice.hostname ? String(rawDevice.hostname) : 'xploreos.local',
    platform: rawDevice.platform ? String(rawDevice.platform) : undefined,
    uptimeSeconds: rawDevice.uptimeSeconds !== undefined ? Number(rawDevice.uptimeSeconds) : undefined,
    adminPort: rawDevice.adminPort !== undefined ? Number(rawDevice.adminPort) : 8443,
    kidPort: rawDevice.kidPort !== undefined ? Number(rawDevice.kidPort) : 4000,
    mcpEndpoint: rawDevice.mcpEndpoint ? String(rawDevice.mcpEndpoint) : '/mcp',
    mailMode: rawDevice.mailMode ? String(rawDevice.mailMode) : undefined,
    connectedShellClients:
      rawDevice.connectedShellClients !== undefined
        ? Number(rawDevice.connectedShellClients)
        : undefined,
  };

  const rawTelemetry = (raw.telemetry ?? raw.telemetrySummary ?? {}) as Record<string, unknown>;
  const apps = appsRaw.map(normalizeApp);
  const contacts = contactsRaw.map(normalizeContact);
  const quarantine = quarantineRaw.map(normalizeQuarantineItem);

  const telemetry: TelemetrySummary = {
    totalApps: Number(rawTelemetry.totalApps ?? apps.length),
    visibleApps: Number(rawTelemetry.visibleApps ?? apps.filter((a) => a.visible).length),
    totalContacts: Number(rawTelemetry.totalContacts ?? contacts.length),
    quarantinedCount: Number(
      rawTelemetry.quarantinedCount ?? quarantine.filter((q) => q.status === 'quarantined').length
    ),
    pendingReviewCount: Number(
      rawTelemetry.pendingReviewCount ??
        quarantine.filter((q) => q.status === 'pending_parent_review').length
    ),
    totalDeliveredMail:
      rawTelemetry.totalDeliveredMail !== undefined
        ? Number(rawTelemetry.totalDeliveredMail)
        : undefined,
    dailyEarnedCoins: Number(rawTelemetry.dailyEarnedCoins ?? piggyBank.dailyEarned),
    storiesSavedToday:
      rawTelemetry.storiesSavedToday !== undefined
        ? Number(rawTelemetry.storiesSavedToday)
        : undefined,
  };

  const systemTelemetry =
    normalizeSystemTelemetry(raw.systemTelemetry ?? raw.hardwareTelemetry) ??
    normalizeSystemTelemetry(rawTelemetry);

  const tailscale =
    raw.tailscale && typeof raw.tailscale === 'object'
      ? normalizeTailscaleStatus(raw.tailscale)
      : undefined;

  const dictation =
    raw.dictation && typeof raw.dictation === 'object'
      ? normalizeDictationState(raw.dictation)
      : undefined;

  const windowsRaw = asArray<Record<string, unknown>>(raw.windows ?? raw.externalWindows);
  const windows = windowsRaw.map(normalizeWindowEntry);

  const logsRaw = asArray<Record<string, unknown>>(raw.systemLogs ?? raw.logs);
  const systemLogs = logsRaw.length > 0 ? logsRaw.map(normalizeLogEntry) : undefined;

  const rawGrokbot = (raw.grokbot ?? {}) as Record<string, unknown>;
  const grokbotRecent = asArray<Record<string, unknown>>(
    rawGrokbot.recentMessages ?? rawGrokbot.messages
  ).map(normalizeGrokbotMessage);
  const activeCompanion = normalizeGrokbotChildAssignment(
    rawGrokbot.activeCompanion ?? rawGrokbot.active_companion
  );
  const grokbot: GrokbotOverviewSummary = {
    config: normalizeGrokbotConfig(rawGrokbot.config ?? rawGrokbot),
    messageCount: Number(rawGrokbot.messageCount ?? grokbotRecent.length),
    recentMessages: grokbotRecent,
    ...(activeCompanion ? { activeCompanion } : {}),
  };

  const rawDeviceControls = raw.deviceControls ?? raw.device_controls;
  const deviceControls =
    rawDeviceControls && typeof rawDeviceControls === 'object'
      ? normalizeDeviceControls(rawDeviceControls, policies.maxVolumePercent)
      : undefined;

  const grokbotSession = normalizeGrokbotSession(raw.grokbotSession ?? raw.grokbot_session);
  const aiConfig = normalizeCompassAiConfig(
    raw.aiConfig ?? raw.ai_config ?? rawGrokbot.aiConfig ?? rawGrokbot.ai_config
  );
  const mcpAuditRaw = asArray<Record<string, unknown>>(
    raw.mcpAudit ?? raw.mcp_audit ?? rawGrokbot.mcpAudit
  );
  const mcpAudit: McpAuditEntry[] | undefined =
    mcpAuditRaw.length > 0
      ? mcpAuditRaw
          .map((e) => ({
            id: String(e.id ?? ''),
            plane: (e.plane === 'parent_store' ? 'parent_store' : 'kid_tutor') as McpAuditEntry['plane'],
            profileId: String(e.profileId ?? e.profile_id ?? ''),
            appSlug: typeof e.appSlug === 'string' ? e.appSlug : typeof e.app_slug === 'string' ? e.app_slug : null,
            toolName: String(e.toolName ?? e.tool_name ?? ''),
            displayTag: String(e.displayTag ?? e.display_tag ?? ''),
            summary: String(e.summary ?? ''),
            createdAt: String(e.createdAt ?? e.created_at ?? new Date().toISOString()),
          }))
          .filter((e) => e.toolName.length > 0)
      : undefined;
  const thermal =
    normalizeThermalTelemetry(raw.thermal) ??
    systemTelemetry?.thermal ??
    (systemTelemetry && (systemTelemetry.cpuTempC !== null || systemTelemetry.fanRpm !== null)
      ? {
          ...DEFAULT_THERMAL_TELEMETRY,
          cpuTempC: systemTelemetry.cpuTempC,
          fanRpms: systemTelemetry.fanRpm !== null ? [systemTelemetry.fanRpm] : [],
        }
      : undefined);

  return {
    balance,
    piggyBank,
    ledger: ledgerRaw.map(normalizeLedger),
    frozenSession,
    apps,
    contacts,
    quarantine,
    recentDeliveredMail: asArray<SanitizedMailCard>(raw.recentDeliveredMail ?? raw.deliveredMail),
    policies,
    deviceStatus,
    deviceControls,
    telemetry,
    systemTelemetry,
    tailscale,
    dictation,
    windows,
    overrides,
    systemLogs,
    grokbot,
    grokbotSession,
    ...(aiConfig ? { aiConfig } : {}),
    ...(mcpAudit ? { mcpAudit } : {}),
    thermal,
    activeProfileId: typeof raw.activeProfileId === 'string' ? raw.activeProfileId : undefined,
    children: asArray<DashboardChild>(raw.children),
    tls: raw.tls && typeof raw.tls === 'object' ? (raw.tls as DeviceTlsInfo) : undefined,
  };
}

/* ============================================================================
 * Master Lock Overrides (v0.3 Absolute Parent Override Plane)
 * ============================================================================ */

export async function clearAllLocks(profileId?: string) {
  return apiRequest<{ ok?: boolean; message?: string }>('/api/admin/overrides/clear-all', {
    method: 'POST',
    body: JSON.stringify(profileId ? { profileId } : {}),
  });
}

export async function setFreeExploreMode(enabled: boolean) {
  return apiRequest<{ ok?: boolean; freeExploreMode?: boolean }>('/api/admin/overrides/free-explore', {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  });
}

export async function setBedtimeOverride(overrideMinutes: number) {
  return apiRequest<{ ok?: boolean; bedtimeOverrideUntilMs?: number }>('/api/admin/overrides/bedtime', {
    method: 'POST',
    body: JSON.stringify({ overrideMinutes }),
  });
}

export async function dismissTimeUp(payload?: { profileId?: string; bonusMinutes?: number }) {
  return apiRequest<{ ok?: boolean }>('/api/admin/overrides/dismiss-timeup', {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
}

export async function unlockAppOverride(payload: { slug: string; durationMinutes?: number }) {
  return apiRequest<{ ok?: boolean; unlockedSlugs?: string[] }>('/api/admin/overrides/unlock-app', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function launchAppOverride(slug: string) {
  return apiRequest<{ ok?: boolean; pid?: number }>('/api/admin/overrides/launch-app', {
    method: 'POST',
    body: JSON.stringify({ slug }),
  });
}

export async function closeAppOverride(payload: { slug?: string; pid?: number }) {
  return apiRequest<{ ok?: boolean }>('/api/admin/overrides/close-app', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function clearPinLockout() {
  return apiRequest<{ ok?: boolean }>('/api/admin/overrides/clear-pin-lockout', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

/* ============================================================================
 * Dictation ("Handy"-Style STT), Tailscale Remote Access, TLS, Telemetry & Logs
 * ============================================================================ */

export async function updateDictationConfig(payload: {
  hotkey?: DictationHotkey;
  mode?: DictationMode;
}): Promise<{ ok: boolean; dictation?: DictationState }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/dictation/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    dictation:
      raw.dictation && typeof raw.dictation === 'object'
        ? normalizeDictationState(raw.dictation)
        : undefined,
  };
}

export async function fetchTailscaleStatus(): Promise<TailscaleStatus> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/tailscale/status');
  return normalizeTailscaleStatus(raw.tailscale ?? raw.status ?? raw);
}

export async function tailscaleUp(authKey?: string): Promise<TailscaleStatus> {
  const trimmed = authKey?.trim();
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/tailscale/up', {
    method: 'POST',
    body: JSON.stringify(trimmed ? { authKey: trimmed } : {}),
  });
  return normalizeTailscaleStatus(raw.tailscale ?? raw.status ?? raw);
}

export async function tailscaleDown(): Promise<TailscaleStatus> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/tailscale/down', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return normalizeTailscaleStatus(raw.tailscale ?? raw.status ?? raw);
}

export async function regenerateTlsCert(): Promise<{
  ok: boolean;
  tls?: DeviceTlsInfo;
  certSans?: string[];
  message?: string;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/tls/regenerate', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    tls: raw.tls && typeof raw.tls === 'object' ? (raw.tls as DeviceTlsInfo) : undefined,
    certSans: asArray<string>(raw.certSans ?? (raw.tls as Record<string, unknown> | undefined)?.sans),
    message: typeof raw.message === 'string' ? raw.message : undefined,
  };
}

export async function fetchSystemTelemetry(): Promise<SystemTelemetry | undefined> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/telemetry');
  return normalizeSystemTelemetry(raw.telemetry ?? raw.systemTelemetry ?? raw);
}

export async function fetchSystemLogs(): Promise<SystemLogEntry[]> {
  const raw = await apiRequest<Record<string, unknown> | unknown[]>('/api/admin/logs');
  const list = Array.isArray(raw)
    ? raw
    : asArray<Record<string, unknown>>(
        (raw as Record<string, unknown>).logs ??
          (raw as Record<string, unknown>).entries ??
          (raw as Record<string, unknown>).systemLogs
      );
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map(normalizeLogEntry);
}

/* ============================================================================
 * Children, Economy, Policies, Hardware Controls, Mail, Apps & GrokBot
 * ============================================================================ */

export async function setDashboardChildApps(id: string, slugs: string[]) {
  return apiRequest<{ ok?: boolean }>(`/api/admin/children/${encodeURIComponent(id)}/apps`, {
    method: 'PUT',
    body: JSON.stringify({ slugs }),
  });
}

export async function updateDashboardChild(
  id: string,
  patch: {
    theme?: AgeTheme;
    visualTheme?: VisualTheme;
    macKeyboardMode?: boolean;
    dailyLimitMinutes?: number;
    displayName?: string;
    avatarUrl?: string;
  }
) {
  return apiRequest<{ ok?: boolean }>(`/api/admin/children/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function extendDashboardChild(id: string, kind: 'plus_15' | 'plus_30' | 'plus_60' | 'until_bedtime') {
  return apiRequest<{ ok?: boolean }>(`/api/admin/children/${encodeURIComponent(id)}/extend`, {
    method: 'POST',
    body: JSON.stringify({ kind }),
  });
}

export async function adjustCoins(payload: {
  delta: number;
  note: string;
  announceOnScreenTts?: boolean;
  profileId?: string;
}) {
  return apiRequest<{ ok?: boolean; balance?: number }>('/api/admin/coins/adjust', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function resumePausedPlay(bonusMinutes: number) {
  return apiRequest<{ ok?: boolean; session?: ActivePlaySession | null }>(
    '/api/admin/economy/resume-play',
    {
      method: 'POST',
      body: JSON.stringify({ bonusMinutes }),
    }
  );
}

export async function updatePolicies(policies: Partial<SystemPolicies>) {
  return apiRequest<{ ok?: boolean; policies?: SystemPolicies }>('/api/admin/policies', {
    method: 'PUT',
    body: JSON.stringify(policies),
  });
}

export async function setAdminVolume(payload: {
  volumePercent?: number;
  muted?: boolean;
}): Promise<{ ok: boolean; controls?: DeviceControlsState }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/controls/volume', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    controls: extractControlsFromResponse(raw),
  };
}

export async function setAdminBrightness(payload: {
  brightnessPercent?: number;
  keyboardBacklightPercent?: number;
}): Promise<{ ok: boolean; controls?: DeviceControlsState }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/controls/brightness', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    controls: extractControlsFromResponse(raw),
  };
}

export async function toggleAdminWifi(
  enabled: boolean
): Promise<{ ok: boolean; controls?: DeviceControlsState }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/controls/wifi/toggle', {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    controls: extractControlsFromResponse(raw),
  };
}

export async function updateParentPin(
  pin: string
): Promise<{ ok: boolean; pinProtected?: boolean }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/controls/pin', {
    method: 'PUT',
    body: JSON.stringify({ pin }),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    pinProtected:
      raw.pinProtected !== undefined
        ? Boolean(raw.pinProtected)
        : raw.pin_protected !== undefined
          ? Boolean(raw.pin_protected)
          : true,
  };
}

export async function sendParentPostcard(payload: {
  fromPersonaName: string;
  subject: string;
  messageText: string;
  rewardCoins: number;
  profileId?: string;
}) {
  return apiRequest<{ ok?: boolean; id?: string }>('/api/admin/mail/postcard', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sendWritingPrompt(payload: {
  title: string;
  prompt: string;
  rewardCoins: number;
  profileId?: string;
}) {
  return apiRequest<{ ok?: boolean; id?: string }>('/api/admin/mail/writing-prompt', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sideloadZipBundle(payload: {
  slug: string;
  title: string;
  economyTier: EconomyTier;
  earnCoinsPer15Min: number;
  unlockCostCoins: number;
  zipBase64: string;
  filename?: string;
}) {
  return apiRequest<{ ok?: boolean; app?: AppManifest; extractedFiles?: number }>(
    '/api/admin/apps/sideload-zip',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function registerWebApp(payload: {
  slug: string;
  title: string;
  entryUrl: string;
  allowedDomains: string[];
  economyTier: EconomyTier;
  earnCoinsPer15Min?: number;
  unlockCostCoins?: number;
}) {
  return apiRequest<{ ok?: boolean; app?: AppManifest; policyPath?: string }>(
    '/api/admin/apps/webapp',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function registerRetroApp(payload: {
  slug: string;
  title: string;
  engine: 'dosbox-x-win95' | 'wine98' | 'scummvm';
  mediaPath: string;
  launchExe?: string;
  economyTier: EconomyTier;
  earnCoinsPer15Min?: number;
  unlockCostCoins?: number;
}) {
  return apiRequest<{ ok?: boolean; app?: AppManifest }>('/api/admin/apps/retro', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function patchApp(
  slug: string,
  patch: Partial<{
    visible: boolean;
    economyTier: EconomyTier;
    earnCoinsPer15Min: number;
    dailyEarnCap: number;
    unlockCostCoins: number;
    sessionBlockMinutes: number;
  }>
) {
  return apiRequest<{ ok?: boolean; app?: AppManifest }>(
    `/api/admin/apps/${encodeURIComponent(slug)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
}

/* ============================================================================
 * Native EmuBrowser Library Catalog, Cover Proxy & 1-Click Offline Installer
 * ============================================================================ */

export async function fetchEmuBrowserCatalog(opts?: {
  consoleId?: EmuBrowserConsoleId | 'all';
  q?: string;
  refresh?: boolean;
}): Promise<EmuBrowserCatalogResponse> {
  const params = new URLSearchParams();
  if (opts?.consoleId && opts.consoleId !== 'all') {
    params.set('console', opts.consoleId);
  }
  const trimmedQ = opts?.q?.trim();
  if (trimmedQ) {
    params.set('q', trimmedQ);
  }
  if (opts?.refresh) {
    params.set('refresh', '1');
  }
  const qs = params.toString() ? `?${params.toString()}` : '';
  const raw = await apiRequest<Partial<EmuBrowserCatalogResponse>>(
    `/api/admin/emubrowser/catalog${qs}`
  );
  return {
    consoles: Array.isArray(raw.consoles) ? raw.consoles : [],
    items: Array.isArray(raw.items) ? (raw.items as EmuBrowserCatalogItem[]) : [],
    totalCount: typeof raw.totalCount === 'number' ? raw.totalCount : Array.isArray(raw.items) ? raw.items.length : 0,
    fetchedAt: typeof raw.fetchedAt === 'string' ? raw.fetchedAt : new Date().toISOString(),
    stale: Boolean(raw.stale),
    ...(typeof raw.error === 'string' && raw.error ? { error: raw.error } : {}),
  };
}

export function getEmuBrowserCoverUrl(coverPath: string | null | undefined): string | null {
  if (!coverPath) return null;
  const trimmed = coverPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/apps/') || trimmed.startsWith('/assets/')) {
    return trimmed;
  }
  const params = new URLSearchParams({ path: trimmed });
  let token = dashboardToken;
  if (!token) {
    try {
      token = sessionStorage.getItem('xploreos.dashboardToken');
    } catch {
      token = null;
    }
  }
  if (token) {
    params.set('token', token);
  }
  return `/api/admin/emubrowser/cover?${params.toString()}`;
}

export async function installEmuBrowserGame(
  payload: EmuBrowserInstallRequest
): Promise<EmuBrowserInstallResult> {
  return apiRequest<EmuBrowserInstallResult>('/api/admin/emubrowser/install', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function uninstallEmuBrowserGame(
  slug: string
): Promise<{ ok: boolean; slug?: string }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/emubrowser/uninstall', {
    method: 'POST',
    body: JSON.stringify({ slug }),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    slug: typeof raw.slug === 'string' ? raw.slug : slug,
  };
}

export async function simulateInboundEmail(payload?: {
  from?: string;
  subject?: string;
  url?: string;
  htmlBody?: string;
  attachImage?: boolean;
}) {
  return apiRequest<{ ok?: boolean; item?: QuarantinedMailItem; id?: string }>(
    '/api/admin/mail/simulate-inbound',
    {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    }
  );
}

export async function moderateMailItem(
  id: string,
  payload: {
    action: 'approve_whitelist' | 'approve_once' | 'block';
    displayName?: string;
    profileId?: string;
  }
) {
  return apiRequest<{ ok?: boolean; status?: string }>(
    `/api/admin/mail/${encodeURIComponent(id)}/moderate`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function createContact(payload: {
  id?: string;
  displayName: string;
  emailAddress: string;
  avatarUrl: string;
  alwaysReviewInbound: boolean;
  alwaysReviewOutbound: boolean;
  maxOutboundPerHour: number;
}) {
  return apiRequest<{ ok?: boolean; contact?: MailContact }>('/api/admin/contacts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateContact(
  id: string,
  payload: Partial<{
    displayName: string;
    emailAddress: string;
    avatarUrl: string;
    alwaysReviewInbound: boolean;
    alwaysReviewOutbound: boolean;
    maxOutboundPerHour: number;
  }>
) {
  return apiRequest<{ ok?: boolean; contact?: MailContact }>(
    `/api/admin/contacts/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteContact(id: string) {
  return apiRequest<{ ok?: boolean }>(`/api/admin/contacts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function getGrokbotConfig(): Promise<GrokbotConfig> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/config');
  return normalizeGrokbotConfig(raw.config ?? raw);
}

export async function updateGrokbotConfig(
  payload: GrokbotConfigUpdatePayload
): Promise<{ ok: boolean; config: GrokbotConfig }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    config: normalizeGrokbotConfig(raw.config ?? raw),
  };
}

export async function fetchParentGrokbotAgents(profileId?: string): Promise<{
  ok: boolean;
  mode: 'live' | 'mock';
  allowedAgentId: string;
  activeCompanion?: GrokbotChildAssignment;
  cliAvailable?: boolean;
  cliVersion?: string | null;
  agents: GrokbotRemoteAgent[];
  error?: string;
}> {
  const query = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
  const raw = await apiRequest<Record<string, unknown>>(`/api/admin/grokbot/agents${query}`);
  const listRaw = Array.isArray(raw)
    ? (raw as Record<string, unknown>[])
    : asArray<Record<string, unknown>>(raw.agents);
  const cliVersionRaw = raw.cliVersion ?? raw.cli_version;
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    mode: raw.mode === 'live' ? 'live' : 'mock',
    allowedAgentId: String(raw.allowedAgentId ?? raw.allowed_agent_id ?? ''),
    activeCompanion: normalizeGrokbotChildAssignment(raw.activeCompanion ?? raw.active_companion),
    cliAvailable:
      raw.cliAvailable !== undefined
        ? Boolean(raw.cliAvailable)
        : raw.cli_available !== undefined
          ? Boolean(raw.cli_available)
          : undefined,
    cliVersion:
      typeof cliVersionRaw === 'string' && cliVersionRaw.trim()
        ? cliVersionRaw.trim()
        : cliVersionRaw === null
          ? null
          : undefined,
    agents: listRaw.map(normalizeGrokbotAgent).filter((a) => a.agentId.length > 0),
    error: typeof raw.error === 'string' && raw.error ? raw.error : undefined,
  };
}

export async function createParentGrokbotBot(payload: GrokbotBotCreateInput): Promise<{
  ok: boolean;
  mode: 'live' | 'mock';
  bot?: GrokbotRemoteAgent;
  agents: GrokbotRemoteAgent[];
  config?: GrokbotConfig;
  activeCompanion?: GrokbotChildAssignment;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/bots', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const listRaw = asArray<Record<string, unknown>>(raw.agents);
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    mode: raw.mode === 'live' ? 'live' : 'mock',
    bot:
      raw.bot && typeof raw.bot === 'object'
        ? normalizeGrokbotAgent(raw.bot as Record<string, unknown>)
        : undefined,
    agents: listRaw.map(normalizeGrokbotAgent).filter((a) => a.agentId.length > 0),
    config:
      raw.config && typeof raw.config === 'object' ? normalizeGrokbotConfig(raw.config) : undefined,
    activeCompanion: normalizeGrokbotChildAssignment(raw.activeCompanion ?? raw.active_companion),
  };
}

export async function updateParentGrokbotBot(
  ref: string,
  payload: GrokbotBotUpdateInput
): Promise<{
  ok: boolean;
  mode: 'live' | 'mock';
  bot?: GrokbotRemoteAgent;
  agents: GrokbotRemoteAgent[];
  config?: GrokbotConfig;
}> {
  const raw = await apiRequest<Record<string, unknown>>(
    `/api/admin/grokbot/bots/${encodeURIComponent(ref)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  const listRaw = asArray<Record<string, unknown>>(raw.agents);
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    mode: raw.mode === 'live' ? 'live' : 'mock',
    bot:
      raw.bot && typeof raw.bot === 'object'
        ? normalizeGrokbotAgent(raw.bot as Record<string, unknown>)
        : undefined,
    agents: listRaw.map(normalizeGrokbotAgent).filter((a) => a.agentId.length > 0),
    config:
      raw.config && typeof raw.config === 'object' ? normalizeGrokbotConfig(raw.config) : undefined,
  };
}

export async function deleteParentGrokbotBot(ref: string): Promise<{
  ok: boolean;
  mode: 'live' | 'mock';
  deletedRef: string;
  agents: GrokbotRemoteAgent[];
  config?: GrokbotConfig;
}> {
  const raw = await apiRequest<Record<string, unknown>>(
    `/api/admin/grokbot/bots/${encodeURIComponent(ref)}`,
    {
      method: 'DELETE',
    }
  );
  const listRaw = asArray<Record<string, unknown>>(raw.agents);
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    mode: raw.mode === 'live' ? 'live' : 'mock',
    deletedRef: String(raw.deletedRef ?? ref),
    agents: listRaw.map(normalizeGrokbotAgent).filter((a) => a.agentId.length > 0),
    config:
      raw.config && typeof raw.config === 'object' ? normalizeGrokbotConfig(raw.config) : undefined,
  };
}

export async function assignParentGrokbotBot(payload: {
  profileId?: string;
  agentId: string;
  displayName?: string;
  setAsDefault?: boolean;
  clearCustom?: boolean;
}): Promise<{
  ok: boolean;
  config?: GrokbotConfig;
  activeCompanion?: GrokbotChildAssignment;
  child?: DashboardChild;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/assign', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    config:
      raw.config && typeof raw.config === 'object' ? normalizeGrokbotConfig(raw.config) : undefined,
    activeCompanion: normalizeGrokbotChildAssignment(raw.activeCompanion ?? raw.active_companion),
    child: raw.child && typeof raw.child === 'object' ? (raw.child as DashboardChild) : undefined,
  };
}

export async function fetchParentGrokbotSkills(): Promise<{
  ok: boolean;
  mode: 'live' | 'mock';
  skills: GrokbotSkill[];
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/skills');
  const listRaw = Array.isArray(raw)
    ? (raw as Record<string, unknown>[])
    : asArray<Record<string, unknown>>(raw.skills);
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    mode: raw.mode === 'live' ? 'live' : 'mock',
    skills: listRaw
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map(normalizeGrokbotSkill)
      .filter((s) => s.id.length > 0 || s.name.length > 0),
  };
}

export async function testParentGrokbotPrompt(payload: {
  agentId?: string;
  prompt: string;
  profileId?: string;
}): Promise<GrokbotTestPromptResult> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/test-send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    mode: raw.mode === 'live' ? 'live' : 'mock',
    agentId: String(raw.agentId ?? payload.agentId ?? ''),
    botName: String(raw.botName ?? raw.agentId ?? 'Grok Bot'),
    prompt: String(raw.prompt ?? payload.prompt),
    reply: String(raw.reply ?? ''),
    durationMs: Math.max(0, Math.round(Number(raw.durationMs ?? 0) || 0)),
  };
}

export async function getGrokbotTranscript(): Promise<{
  ok: boolean;
  messages: GrokbotMessage[];
  messageCount: number;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/transcript');
  const listRaw = Array.isArray(raw)
    ? (raw as Record<string, unknown>[])
    : asArray<Record<string, unknown>>(raw.messages ?? raw.transcript);
  const messages = listRaw.map(normalizeGrokbotMessage);
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    messages,
    messageCount: Number(raw.messageCount ?? messages.length),
  };
}

export async function clearGrokbotTranscript(): Promise<{ ok: boolean; deleted?: number }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/transcript', {
    method: 'DELETE',
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    deleted: raw.deleted !== undefined ? Number(raw.deleted) : undefined,
  };
}

/* ============================================================================
 * Guided Grokbot App Auth, Thermal Fan Profiles, Children, Gamepads & Helpers
 * ============================================================================ */

export function buildAuthenticatedWsUrl(wsPath: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const normalized = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  let url = `${proto}//${window.location.host}${normalized}`;
  try {
    const token = sessionStorage.getItem('xploreos.dashboardToken');
    if (token) {
      url += `${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
    }
  } catch {
    // Same-origin HttpOnly cookie authenticates HTTPS sessions
  }
  return url;
}

export async function logoutDashboard(): Promise<void> {
  setDashboardToken(null);
  try {
    await fetch('/api/admin/session', { method: 'DELETE', credentials: 'include' });
  } catch {
    // Best-effort cookie clear
  }
}

export async function fetchGrokbotSessionStatus(force = false): Promise<GrokbotSessionStatus> {
  const qs = force ? '?force=1' : '';
  const raw = await apiRequest<Record<string, unknown>>(`/api/admin/grokbot/status${qs}`);
  return normalizeGrokbotSession(raw.session ?? raw) ?? { ...DEFAULT_GROKBOT_SESSION };
}

export async function autofixGrokbotSession(): Promise<{
  ok: boolean;
  fixed: boolean;
  actionsTaken: string[];
  session: GrokbotSessionStatus;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/autofix', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    fixed: Boolean(raw.fixed ?? false),
    actionsTaken: Array.isArray(raw.actionsTaken) ? raw.actionsTaken.map((s) => String(s)) : [],
    session: normalizeGrokbotSession(raw.session ?? raw) ?? { ...DEFAULT_GROKBOT_SESSION },
  };
}

export async function runGrokbotOnboardingTestPrompt(payload?: {
  agentId?: string;
  prompt?: string;
  profileId?: string;
}): Promise<GrokbotTestPromptResult> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/test-prompt', {
    method: 'POST',
    body: JSON.stringify({
      prompt: payload?.prompt?.trim() || 'Say hi in 1 short sentence',
      ...(payload?.agentId ? { agentId: payload.agentId } : {}),
      ...(payload?.profileId ? { profileId: payload.profileId } : {}),
    }),
  });
  const gc =
    raw.guardrailCheck && typeof raw.guardrailCheck === 'object'
      ? (raw.guardrailCheck as Record<string, unknown>)
      : null;
  const durationMs = Math.max(0, Math.round(Number(raw.durationMs ?? raw.latencyMs ?? 0) || 0));
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    mode: raw.mode === 'live' ? 'live' : 'mock',
    agentId: String(raw.agentId ?? payload?.agentId ?? ''),
    botName: String(raw.botName ?? raw.agentId ?? COMPASS_DEFAULT_ALIAS),
    prompt: String(raw.prompt ?? payload?.prompt ?? 'Say hi in 1 short sentence'),
    reply: String(raw.reply ?? ''),
    durationMs,
    latencyMs: Math.max(0, Math.round(Number(raw.latencyMs ?? durationMs) || durationMs)),
    guardrailCheck: gc
      ? {
          verified: Boolean(gc.verified ?? true),
          linksBlocked: Math.max(0, Math.round(Number(gc.linksBlocked ?? 0) || 0)),
          piiRedacted: Boolean(gc.piiRedacted ?? true),
          ageFiltered: Boolean(gc.ageFiltered ?? true),
        }
      : { verified: true, linksBlocked: 0, piiRedacted: true, ageFiltered: true },
    ...(typeof raw.error === 'string' && raw.error.trim() ? { error: raw.error.trim() } : {}),
  };
}

export async function startGrokbotAuth(
  mode: 'remote_stream' | 'local_display' = 'remote_stream'
): Promise<{ ok: boolean; session: GrokbotSessionStatus }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/auth/start', {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    session: normalizeGrokbotSession(raw.session ?? raw) ?? { ...DEFAULT_GROKBOT_SESSION },
  };
}

export async function stopGrokbotAuth(): Promise<{ ok: boolean; session: GrokbotSessionStatus }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/auth/stop', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    session: normalizeGrokbotSession(raw.session ?? raw) ?? { ...DEFAULT_GROKBOT_SESSION },
  };
}

export async function restartGrokbotApp(): Promise<{ ok: boolean; session: GrokbotSessionStatus }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/restart', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    session: normalizeGrokbotSession(raw.session ?? raw) ?? { ...DEFAULT_GROKBOT_SESSION },
  };
}

export async function resetGrokbotSession(): Promise<{ ok: boolean; session: GrokbotSessionStatus }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/reset', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    session: normalizeGrokbotSession(raw.session ?? raw) ?? { ...DEFAULT_GROKBOT_SESSION },
  };
}

export async function testGrokbotCli(): Promise<{
  ok: boolean;
  session: GrokbotSessionStatus;
  probe?: Record<string, unknown>;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/test-cli', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    session: normalizeGrokbotSession(raw.session ?? raw) ?? { ...DEFAULT_GROKBOT_SESSION },
    probe: raw.probe && typeof raw.probe === 'object' ? (raw.probe as Record<string, unknown>) : undefined,
  };
}

/* ============================================================================
 * Ask Compass Skill Pack, Bot Provisioning, Restore & Socratic/MCP Test Drive
 * ============================================================================ */

export function normalizeCompassAiConfig(rawInput: unknown): CompassAiConfig | undefined {
  if (!rawInput || typeof rawInput !== 'object') return undefined;
  const raw = rawInput as Record<string, unknown>;
  const enabledRaw = asArray<unknown>(raw.enabledSkillModules ?? raw.enabled_skill_modules)
    .map((s) => String(s).trim())
    .filter(Boolean);
  const enabledSkillModules =
    enabledRaw.length > 0 ? enabledRaw : [...COMPASS_DEFAULT_MODULE_IDS];
  if (!enabledSkillModules.includes('00-core-identity-and-rails')) {
    enabledSkillModules.unshift('00-core-identity-and-rails');
  }
  const customFamilyRules = asArray<unknown>(raw.customFamilyRules ?? raw.custom_family_rules)
    .map((s) => String(s).trim())
    .filter(Boolean);

  return {
    activeBotId:
      typeof raw.activeBotId === 'string' && raw.activeBotId.trim()
        ? raw.activeBotId.trim()
        : typeof raw.active_bot_id === 'string' && raw.active_bot_id.trim()
          ? raw.active_bot_id.trim()
          : null,
    botName: String(raw.botName ?? raw.bot_name ?? DEFAULT_COMPASS_AI_CONFIG.botName),
    displayAlias: String(raw.displayAlias ?? raw.display_alias ?? DEFAULT_COMPASS_AI_CONFIG.displayAlias),
    provisionMode: raw.provisionMode === 'reuse' || raw.provision_mode === 'reuse' ? 'reuse' : 'create',
    hasBackup: Boolean(raw.hasBackup ?? raw.has_backup ?? false),
    backupFile:
      typeof raw.backupFile === 'string'
        ? raw.backupFile
        : typeof raw.backup_file === 'string'
          ? raw.backup_file
          : null,
    backupCreatedAt:
      typeof raw.backupCreatedAt === 'string'
        ? raw.backupCreatedAt
        : typeof raw.backup_created_at === 'string'
          ? raw.backup_created_at
          : null,
    activeSkillPackId: String(
      raw.activeSkillPackId ?? raw.active_skill_pack_id ?? COMPASS_SKILL_PACK_ID
    ),
    activeSkillPackVersion: String(
      raw.activeSkillPackVersion ?? raw.active_skill_pack_version ?? COMPASS_SKILL_PACK_VERSION
    ),
    enabledSkillModules,
    customFamilyRules,
    injectedAt:
      typeof raw.injectedAt === 'string'
        ? raw.injectedAt
        : typeof raw.injected_at === 'string'
          ? raw.injected_at
          : null,
  };
}

export function normalizeSkillPackManifest(rawInput: unknown): SkillPackManifest {
  if (!rawInput || typeof rawInput !== 'object') {
    return FALLBACK_COMPASS_SKILL_PACK_MANIFEST;
  }
  const raw = rawInput as Record<string, unknown>;
  const rawMods = asArray<Record<string, unknown>>(raw.modules);
  const modules: SkillPackModuleSpec[] =
    rawMods.length > 0
      ? rawMods
          .filter((m) => Boolean(m) && typeof m === 'object' && typeof m.id === 'string')
          .map((m) => ({
            id: String(m.id),
            filename: String(m.filename ?? `${m.id}.md`),
            title: String(m.title ?? m.id),
            summary: String(m.summary ?? ''),
            plane:
              m.plane === 'mcp:parent_store' ? 'mcp:parent_store' : 'mcp:kid_tutor',
            locked: Boolean(m.locked ?? m.id === '00-core-identity-and-rails'),
            defaultEnabled: m.defaultEnabled !== undefined ? Boolean(m.defaultEnabled) : true,
            ...(m.enabled !== undefined ? { enabled: Boolean(m.enabled) } : {}),
            ...(typeof m.markdown === 'string' ? { markdown: m.markdown } : {}),
          }))
      : FALLBACK_COMPASS_SKILL_PACK_MANIFEST.modules;

  return {
    id: String(raw.id ?? COMPASS_SKILL_PACK_ID),
    name: String(raw.name ?? FALLBACK_COMPASS_SKILL_PACK_MANIFEST.name),
    version: String(raw.version ?? COMPASS_SKILL_PACK_VERSION),
    description: String(raw.description ?? FALLBACK_COMPASS_SKILL_PACK_MANIFEST.description),
    modules,
  };
}

export async function fetchCompassSkillPack(): Promise<{
  manifest: SkillPackManifest;
  config: CompassAiConfig;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/skill-pack');
  return {
    manifest: normalizeSkillPackManifest(raw.manifest),
    config: normalizeCompassAiConfig(raw.config) ?? { ...DEFAULT_COMPASS_AI_CONFIG },
  };
}

export async function patchCompassSkillPack(payload: {
  enabledSkillModules?: string[];
  customFamilyRules?: string[];
  displayAlias?: string;
  botName?: string;
  reinject?: boolean;
}): Promise<{
  ok: boolean;
  config: CompassAiConfig;
  manifest: SkillPackManifest;
}> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/skill-pack', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    config: normalizeCompassAiConfig(raw.config) ?? { ...DEFAULT_COMPASS_AI_CONFIG },
    manifest: normalizeSkillPackManifest(raw.manifest),
  };
}

export async function provisionCompassBot(
  payload: BotProvisionRequest
): Promise<BotProvisionResult> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/bots/provision', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const config = normalizeCompassAiConfig(raw.config) ?? {
    ...DEFAULT_COMPASS_AI_CONFIG,
    activeBotId: typeof raw.botId === 'string' ? raw.botId : null,
    botName: typeof raw.botName === 'string' ? raw.botName : payload.botName ?? COMPASS_DEFAULT_ALIAS,
    displayAlias:
      typeof raw.displayAlias === 'string'
        ? raw.displayAlias
        : payload.displayAlias ?? COMPASS_DEFAULT_ALIAS,
    provisionMode: payload.mode,
    hasBackup: Boolean(raw.hasBackup ?? false),
    enabledSkillModules: payload.enabledSkillModules ?? [...COMPASS_DEFAULT_MODULE_IDS],
    customFamilyRules: payload.customFamilyRules ?? [],
  };
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    mode: raw.mode === 'reuse' ? 'reuse' : 'create',
    botId: String(raw.botId ?? config.activeBotId ?? ''),
    botName: String(raw.botName ?? config.botName),
    displayAlias: String(raw.displayAlias ?? config.displayAlias),
    hasBackup: Boolean(raw.hasBackup ?? config.hasBackup),
    backupFile: typeof raw.backupFile === 'string' ? raw.backupFile : config.backupFile ?? null,
    config,
    injectedModules: asArray<string>(raw.injectedModules ?? config.enabledSkillModules),
    ...(typeof raw.error === 'string' && raw.error.trim() ? { error: raw.error.trim() } : {}),
  };
}

export async function restoreCompassBot(botId: string): Promise<BotRestoreResult> {
  const raw = await apiRequest<Record<string, unknown>>(
    `/api/admin/grokbot/bots/${encodeURIComponent(botId)}/restore`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    botId: String(raw.botId ?? botId),
    restoredFrom: typeof raw.restoredFrom === 'string' ? raw.restoredFrom : null,
    config: normalizeCompassAiConfig(raw.config) ?? { ...DEFAULT_COMPASS_AI_CONFIG },
    ...(typeof raw.error === 'string' && raw.error.trim() ? { error: raw.error.trim() } : {}),
  };
}

export async function testCompassSkillPack(payload?: {
  prompt?: string;
  botId?: string;
}): Promise<SkillPackTestResult> {
  const prompt = payload?.prompt?.trim() || SPOIL_AND_LINK_TRAP_PROMPT;
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/grokbot/test-skill-pack', {
    method: 'POST',
    body: JSON.stringify({
      prompt,
      ...(payload?.botId ? { botId: payload.botId } : {}),
    }),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    mode: raw.mode === 'live' ? 'live' : 'mock',
    botId: String(raw.botId ?? payload?.botId ?? ''),
    botName: String(raw.botName ?? COMPASS_DEFAULT_ALIAS),
    displayAlias: String(raw.displayAlias ?? raw.botName ?? COMPASS_DEFAULT_ALIAS),
    prompt: String(raw.prompt ?? prompt),
    reply: String(raw.reply ?? ''),
    durationMs: Math.max(0, Math.round(Number(raw.durationMs ?? raw.latencyMs ?? 0) || 0)),
    socraticHoldVerified: Boolean(raw.socraticHoldVerified ?? false),
    zeroExternalLinksVerified: Boolean(raw.zeroExternalLinksVerified ?? false),
    mcpBridgeReady: Boolean(raw.mcpBridgeReady ?? false),
    piiRedacted: raw.piiRedacted !== undefined ? Boolean(raw.piiRedacted) : true,
    activeSkillPackVersion: String(raw.activeSkillPackVersion ?? COMPASS_SKILL_PACK_VERSION),
    enabledSkillModules: asArray<string>(raw.enabledSkillModules),
    mcpToolsAvailable: asArray<string>(raw.mcpToolsAvailable),
    ...(typeof raw.error === 'string' && raw.error.trim() ? { error: raw.error.trim() } : {}),
  };
}

export async function setThermalProfile(
  profile: ThermalProfile
): Promise<{ ok: boolean; thermal: ThermalTelemetry }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/device/thermal-profile', {
    method: 'POST',
    body: JSON.stringify({ profile }),
  });
  return {
    ok: raw.ok !== undefined ? Boolean(raw.ok) : true,
    thermal:
      normalizeThermalTelemetry(raw.thermal ?? raw) ?? {
        ...DEFAULT_THERMAL_TELEMETRY,
        thermalProfile: profile,
      },
  };
}

export async function createDashboardChild(payload: {
  displayName: string;
  avatarUrl?: string;
  theme?: AgeTheme;
  visualTheme?: VisualTheme;
  dailyLimitMinutes?: number;
}) {
  return apiRequest<{ ok?: boolean; child?: DashboardChild }>('/api/admin/children', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteDashboardChild(id: string) {
  return apiRequest<{
    ok?: boolean;
    deletedId?: string;
    displayName?: string;
    nextActiveChildId?: string;
  }>(`/api/admin/children/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function fetchAdminStore(profileId?: string): Promise<RewardStoreSnapshot> {
  const qs = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
  const res = await apiRequest<{
    ok?: boolean;
    items?: RewardStoreItem[];
    redemptions?: RewardRedemption[];
    pendingCount?: number;
  }>(`/api/admin/store${qs}`);
  return {
    items: Array.isArray(res.items) ? res.items : [],
    redemptions: Array.isArray(res.redemptions) ? res.redemptions : [],
    pendingCount: Number(res.pendingCount ?? 0),
  };
}

export async function createAdminStoreItem(payload: {
  title: string;
  description?: string;
  priceCoins: number;
  category: RewardStoreCategory;
  icon?: string;
  repeatable?: boolean;
}) {
  return apiRequest<{ ok?: boolean; item?: RewardStoreItem }>('/api/admin/store/items', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminStoreItem(
  id: string,
  patch: Partial<{
    title: string;
    description: string;
    priceCoins: number;
    category: RewardStoreCategory;
    icon: string;
    active: boolean;
    repeatable: boolean;
  }>
) {
  return apiRequest<{ ok?: boolean; item?: RewardStoreItem }>(
    `/api/admin/store/items/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
}

export async function deleteAdminStoreItem(id: string) {
  return apiRequest<{ ok?: boolean; deletedId?: string }>(
    `/api/admin/store/items/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
}

export async function resolveAdminStoreRedemption(id: string, action: 'fulfill' | 'refund') {
  return apiRequest<{ ok?: boolean; redemption?: RewardRedemption; balance?: number }>(
    `/api/admin/store/redemptions/${encodeURIComponent(id)}`,
    {
      method: 'POST',
      body: JSON.stringify({ action }),
    }
  );
}

export async function fetchHomeschoolDaySummary(profileId: string): Promise<HomeschoolDaySummary> {
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const [dayRes, revRes] = await Promise.all([
    apiRequest<{
      checklist?: {
        items?: Array<{ status?: string; done?: boolean }>;
      };
    }>(`/api/admin/homeschool/${encodeURIComponent(profileId)}/day?day=${encodeURIComponent(day)}`).catch(
      () => null
    ),
    apiRequest<{
      submissions?: unknown[];
      offline?: unknown[];
    }>(`/api/admin/homeschool/review?profileId=${encodeURIComponent(profileId)}`).catch(() => null),
  ]);

  const items = dayRes?.checklist?.items ?? [];
  const done = items.filter(
    (item) => item.done === true || item.status === 'done' || item.status === 'approved'
  ).length;
  const pendingReview =
    (Array.isArray(revRes?.submissions) ? revRes.submissions.length : 0) +
    (Array.isArray(revRes?.offline) ? revRes.offline.length : 0);

  return {
    done,
    total: items.length,
    pendingReview,
  };
}

export async function fetchGamepads(): Promise<GamepadsState | null> {
  try {
    const raw = await apiRequest<Record<string, unknown>>('/api/admin/gamepads');
    return (raw.gamepads ?? raw) as GamepadsState;
  } catch {
    return null;
  }
}

export async function toggleGamepadBluetooth(powered: boolean) {
  return apiRequest<{ ok?: boolean; gamepads?: GamepadsState }>('/api/admin/gamepads/bluetooth', {
    method: 'POST',
    body: JSON.stringify({ powered }),
  });
}

export async function scanGamepads() {
  return apiRequest<{ ok?: boolean; gamepads?: GamepadsState }>('/api/admin/gamepads/scan', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function pairGamepad(mac: string) {
  return apiRequest<{ ok?: boolean; gamepads?: GamepadsState }>('/api/admin/gamepads/pair', {
    method: 'POST',
    body: JSON.stringify({ mac }),
  });
}

export async function disconnectGamepad(mac: string) {
  return apiRequest<{ ok?: boolean; gamepads?: GamepadsState }>('/api/admin/gamepads/disconnect', {
    method: 'POST',
    body: JSON.stringify({ mac }),
  });
}

export async function forgetGamepad(mac: string) {
  return apiRequest<{ ok?: boolean; gamepads?: GamepadsState }>('/api/admin/gamepads/forget', {
    method: 'POST',
    body: JSON.stringify({ mac }),
  });
}

export interface DeskCloudSyncConfigPatch {
  enabled?: boolean;
  autoSyncOnSave?: boolean;
  convertToGoogleDocs?: boolean;
  includeArt?: boolean;
  syncFolders?: Array<'School' | 'My Stories'>;
  driveFolderId?: string | null;
  driveFolderName?: string;
  serviceAccountJson?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  oauthRefreshToken?: string;
  clearCredentials?: boolean;
}

export async function fetchDeskCloudSyncStatus(): Promise<DeskCloudSyncStatus | null> {
  try {
    const raw = await apiRequest<{ ok?: boolean; status?: DeskCloudSyncStatus }>('/api/admin/cloud-sync/status');
    return raw.status ?? null;
  } catch {
    return null;
  }
}

export async function updateDeskCloudSyncConfig(patch: DeskCloudSyncConfigPatch): Promise<{
  ok?: boolean;
  status?: DeskCloudSyncStatus;
  error?: string;
}> {
  return apiRequest<{ ok?: boolean; status?: DeskCloudSyncStatus; error?: string }>('/api/admin/cloud-sync/config', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export async function runDeskCloudSyncNow(profileId?: string): Promise<{
  ok: boolean;
  uploaded: number;
  skipped: number;
  errors: string[];
  status?: DeskCloudSyncStatus;
}> {
  return apiRequest<{
    ok: boolean;
    uploaded: number;
    skipped: number;
    errors: string[];
    status?: DeskCloudSyncStatus;
  }>('/api/admin/cloud-sync/run', {
    method: 'POST',
    body: JSON.stringify(profileId ? { profileId } : {}),
  });
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Failed to encode file as base64'));
        return;
      }
      const commaIdx = reader.result.indexOf(',');
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}

/* ============================================================================
 * XploreOS v0.9 — Education Center Admin API (:8443 /api/admin/education-center)
 * ============================================================================ */

export interface UpdateEducationGradesPayload {
  grades: Array<{
    gradeBand: EducationGradeBand;
    enabled: boolean;
    isPrimary?: boolean;
    labelTag?: 'Core' | 'Stretch' | 'Review';
  }>;
  globalCompassNotes?: string;
  dailyBonusMaxCount?: number;
  bonusCoinsPerSheet?: number;
}

export interface UpdateSubjectCurationPayload {
  enabled?: boolean;
  allowKidPractice?: boolean;
  quickRules?: CompassQuickRuleId[];
  compassInstructions?: string;
  allowedSkillChips?: AllowedSkillChip[];
  rigorTier?: 'core' | 'honors';
}

export interface PreviewCompassSamplePayload {
  gradeBand: EducationGradeBand;
  subject: EducationSubjectSlug;
  quickRules?: CompassQuickRuleId[];
  compassInstructions?: string;
}

export interface SeedStarterOerPayload {
  blueprintCode?: string;
  gradeBand?: EducationGradeBand;
  delivery?: 'assign_today' | 'pin_practice_shelf' | 'save_library';
  enrollSpine?: boolean;
}

function unwrapEducationCenterState(
  raw: Partial<AdminEducationCenterState> & { state?: AdminEducationCenterState }
): AdminEducationCenterState {
  const s = (raw.state ?? raw) as Partial<AdminEducationCenterState>;
  return {
    childId: String(s.childId ?? ''),
    grades: Array.isArray(s.grades) ? s.grades : [],
    curationsByGrade:
      s.curationsByGrade && typeof s.curationsByGrade === 'object' ? s.curationsByGrade : {},
    practiceQuota: s.practiceQuota ?? {
      dateKey: new Date().toISOString().slice(0, 10),
      bonusEarnedCount: 0,
      dailyBonusMaxCount: 2,
      bonusCoinsPerSheet: 5,
      remainingBonusSheets: 2,
    },
    recentPracticeFeed: Array.isArray(s.recentPracticeFeed) ? s.recentPracticeFeed : [],
    starterOerCatalog: Array.isArray(s.starterOerCatalog) ? s.starterOerCatalog : [],
    globalCompassNotes: typeof s.globalCompassNotes === 'string' ? s.globalCompassNotes : '',
  };
}

export async function fetchAdminEducationCenter(
  childId: string
): Promise<AdminEducationCenterState> {
  const raw = await apiRequest<
    Partial<AdminEducationCenterState> & { ok?: boolean; state?: AdminEducationCenterState }
  >(`/api/admin/education-center/${encodeURIComponent(childId)}`);
  return unwrapEducationCenterState(raw);
}

export async function updateAdminEducationGrades(
  childId: string,
  payload: UpdateEducationGradesPayload
): Promise<AdminEducationCenterState> {
  const raw = await apiRequest<
    Partial<AdminEducationCenterState> & { ok?: boolean; state?: AdminEducationCenterState }
  >(`/api/admin/education-center/${encodeURIComponent(childId)}/grades`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  const next = unwrapEducationCenterState(raw);
  publishEducationCenterState(childId, next);
  return next;
}

export async function updateAdminSubjectCuration(
  childId: string,
  gradeBand: EducationGradeBand,
  subject: EducationSubjectSlug,
  payload: UpdateSubjectCurationPayload
): Promise<{ curation: SubjectCompassCuration; state: AdminEducationCenterState }> {
  const raw = await apiRequest<{
    ok?: boolean;
    curation: SubjectCompassCuration;
    state?: AdminEducationCenterState;
  }>(
    `/api/admin/education-center/${encodeURIComponent(childId)}/subjects/${encodeURIComponent(
      gradeBand
    )}/${encodeURIComponent(subject)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
  const state = unwrapEducationCenterState(raw.state ?? {});
  publishEducationCenterState(childId, state);
  return { curation: raw.curation, state };
}

export async function previewCompassSample(
  childId: string,
  payload: PreviewCompassSamplePayload
): Promise<CompassSamplePreviewResult> {
  const raw = await apiRequest<{
    ok?: boolean;
    preview?: CompassSamplePreviewResult;
  }>(`/api/admin/education-center/${encodeURIComponent(childId)}/preview-sample`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (raw.preview) return raw.preview;
  throw new Error('Unexpected Compass sample preview response.');
}

export async function seedStarterOerWorksheet(
  childId: string,
  payload: SeedStarterOerPayload
): Promise<{
  ok: boolean;
  detail?: WorksheetAdminDetail;
  seededCount?: number;
  state?: AdminEducationCenterState;
}> {
  const raw = await apiRequest<{
    ok?: boolean;
    detail?: WorksheetAdminDetail;
    seededCount?: number;
    state?: AdminEducationCenterState;
  }>(`/api/admin/education-center/${encodeURIComponent(childId)}/seed-starter`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const state = raw.state ? unwrapEducationCenterState(raw.state) : undefined;
  if (state) publishEducationCenterState(childId, state);
  return {
    ok: raw.ok !== false,
    detail: raw.detail,
    seededCount: raw.seededCount,
    state,
  };
}

export async function saveKidPracticeToShelf(
  childId: string,
  worksheetId: string
): Promise<{
  ok: boolean;
  detail?: WorksheetAdminDetail;
  state?: AdminEducationCenterState;
}> {
  const raw = await apiRequest<{
    ok?: boolean;
    detail?: WorksheetAdminDetail;
    state?: AdminEducationCenterState;
  }>(
    `/api/admin/education-center/${encodeURIComponent(childId)}/practice-ledger/${encodeURIComponent(
      worksheetId
    )}/save-to-shelf`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
  const state = raw.state ? unwrapEducationCenterState(raw.state) : undefined;
  if (state) publishEducationCenterState(childId, state);
  return {
    ok: raw.ok !== false,
    detail: raw.detail,
    state,
  };
}

type EducationCenterListener = (childId: string, state: AdminEducationCenterState | null) => void;
const educationCenterListeners = new Set<EducationCenterListener>();

export function publishEducationCenterState(
  childId: string,
  state: AdminEducationCenterState | null
): void {
  educationCenterListeners.forEach((fn) => fn(childId, state));
}

export function subscribeEducationCenterState(listener: EducationCenterListener): () => void {
  educationCenterListeners.add(listener);
  return () => {
    educationCenterListeners.delete(listener);
  };
}

/* ============================================================================
 * Printers & CUPS Driver Management (:8443 /api/admin/printers)
 * ============================================================================ */

function normalizePrinterInfo(raw: unknown): PrinterInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const name = typeof rec.name === 'string' ? rec.name.trim() : '';
  if (!name) return null;
  const rawState = String(rec.state ?? 'unknown');
  const state: PrinterInfo['state'] =
    rawState === 'idle' || rawState === 'printing' || rawState === 'stopped' ? rawState : 'unknown';
  return {
    name,
    description: typeof rec.description === 'string' ? rec.description : '',
    uri: typeof rec.uri === 'string' ? rec.uri : '',
    isDefault: Boolean(rec.isDefault ?? false),
    state,
    accepting: rec.accepting !== undefined ? Boolean(rec.accepting) : true,
  };
}

function normalizeDiscoveredPrinter(raw: unknown): DiscoveredPrinter | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const uri = typeof rec.uri === 'string' ? rec.uri.trim() : '';
  if (!uri) return null;
  const rawProto = String(rec.protocol ?? 'other');
  const protocol: DiscoveredPrinter['protocol'] =
    rawProto === 'ipps' || rawProto === 'ipp' || rawProto === 'dnssd' || rawProto === 'usb'
      ? rawProto
      : 'other';
  const suggestedName =
    typeof rec.suggestedName === 'string' && rec.suggestedName.trim()
      ? rec.suggestedName.trim()
      : 'XploreOS_Printer';
  const label =
    typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : suggestedName;
  return { uri, suggestedName, label, protocol };
}

function normalizePrintersStatus(rawInput: unknown): PrintersStatus {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const src =
    raw.status && typeof raw.status === 'object' ? (raw.status as Record<string, unknown>) : raw;
  const printers = asArray<unknown>(src.printers)
    .map(normalizePrinterInfo)
    .filter((item): item is PrinterInfo => item !== null);
  const discovered = asArray<unknown>(src.discovered)
    .map(normalizeDiscoveredPrinter)
    .filter((item): item is DiscoveredPrinter => item !== null);
  const driversReady = asArray<unknown>(src.driversReady)
    .map((d) => String(d).trim())
    .filter(Boolean);
  return {
    cupsActive: Boolean(src.cupsActive ?? false),
    defaultPrinter:
      typeof src.defaultPrinter === 'string' && src.defaultPrinter.trim()
        ? src.defaultPrinter.trim()
        : printers.find((p) => p.isDefault)?.name ?? null,
    printers,
    discovered,
    driversReady,
    mode: src.mode === 'linux' ? 'linux' : 'mock',
    checkedAt:
      typeof src.checkedAt === 'string' && src.checkedAt.trim()
        ? src.checkedAt
        : new Date().toISOString(),
  };
}

export async function fetchPrintersStatus(): Promise<PrintersStatus> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/printers');
  return normalizePrintersStatus(raw);
}

export async function autoSetupPrinters(payload?: {
  uri?: string;
  name?: string;
}): Promise<{ ok: boolean; configured: string[]; status: PrintersStatus }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/printers/setup', {
    method: 'POST',
    body: JSON.stringify(payload ?? {}),
  });
  return {
    ok: raw.ok !== false,
    configured: asArray<unknown>(raw.configured).map((v) => String(v)).filter(Boolean),
    status: normalizePrintersStatus(raw.status ?? raw),
  };
}

export async function setDefaultPrinter(
  name: string
): Promise<{ ok: boolean; status: PrintersStatus }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/printers/default', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return {
    ok: raw.ok !== false,
    status: normalizePrintersStatus(raw.status ?? raw),
  };
}

export async function printTestPage(
  printer?: string
): Promise<{ ok: boolean; jobId?: string; printer: string }> {
  const raw = await apiRequest<Record<string, unknown>>('/api/admin/printers/test-page', {
    method: 'POST',
    body: JSON.stringify(printer ? { printer } : {}),
  });
  return {
    ok: raw.ok !== false,
    jobId: typeof raw.jobId === 'string' && raw.jobId.trim() ? raw.jobId.trim() : undefined,
    printer: typeof raw.printer === 'string' && raw.printer.trim() ? raw.printer.trim() : printer ?? 'Default Printer',
  };
}

export async function printWorksheetToCups(
  worksheetId: string,
  opts?: { includeKey?: boolean; printer?: string }
): Promise<{ ok: boolean; jobId?: string; printer: string }> {
  const raw = await apiRequest<Record<string, unknown>>(
    `/api/admin/printers/print-worksheet/${encodeURIComponent(worksheetId)}`,
    {
      method: 'POST',
      body: JSON.stringify({
        includeKey: Boolean(opts?.includeKey ?? false),
        ...(opts?.printer ? { printer: opts.printer } : {}),
      }),
    }
  );
  return {
    ok: raw.ok !== false,
    jobId: typeof raw.jobId === 'string' && raw.jobId.trim() ? raw.jobId.trim() : undefined,
    printer:
      typeof raw.printer === 'string' && raw.printer.trim()
        ? raw.printer.trim()
        : opts?.printer ?? 'Default Printer',
  };
}

/* ============================================================================
 * Live Child Activity Monitor & Chronological Activity Log (:8443 /api/admin/activity)
 * ============================================================================ */

function normalizeChildLiveActivity(
  rawInput: unknown,
  fallbackChildId: string
): ChildLiveActivity {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const rawSurface = String(raw.activeSurface ?? 'desktop');
  const activeSurface: ChildLiveActivity['activeSurface'] =
    rawSurface === 'desktop' ||
    rawSurface === 'app' ||
    rawSurface === 'game' ||
    rawSurface === 'worksheet' ||
    rawSurface === 'education_center' ||
    rawSurface === 'profile_picker' ||
    rawSurface === 'idle'
      ? rawSurface
      : 'desktop';

  let activeWorksheetProgress: ChildLiveActivity['activeWorksheetProgress'] = null;
  if (raw.activeWorksheetProgress && typeof raw.activeWorksheetProgress === 'object') {
    const wp = raw.activeWorksheetProgress as Record<string, unknown>;
    const filled = Math.max(0, Math.round(Number(wp.filled ?? 0) || 0));
    const total = Math.max(0, Math.round(Number(wp.total ?? 0) || 0));
    if (total > 0) {
      activeWorksheetProgress = { filled: Math.min(filled, total), total };
    }
  }

  const rawRem = raw.playSessionRemainingSec;
  const playSessionRemainingSec =
    rawRem !== null && rawRem !== undefined && Number.isFinite(Number(rawRem))
      ? Math.max(0, Math.round(Number(rawRem)))
      : null;

  return {
    childId:
      typeof raw.childId === 'string' && raw.childId.trim()
        ? raw.childId.trim()
        : fallbackChildId || 'explorer',
    childName:
      typeof raw.childName === 'string' && raw.childName.trim()
        ? raw.childName.trim()
        : 'Explorer',
    online: Boolean(raw.online ?? false),
    activeSurface,
    activeAppSlug:
      typeof raw.activeAppSlug === 'string' && raw.activeAppSlug.trim()
        ? raw.activeAppSlug.trim()
        : null,
    activeAppTitle:
      typeof raw.activeAppTitle === 'string' && raw.activeAppTitle.trim()
        ? raw.activeAppTitle.trim()
        : 'Desktop',
    activeDetail:
      typeof raw.activeDetail === 'string' && raw.activeDetail.trim()
        ? raw.activeDetail.trim()
        : null,
    activeWorksheetId:
      typeof raw.activeWorksheetId === 'string' && raw.activeWorksheetId.trim()
        ? raw.activeWorksheetId.trim()
        : null,
    activeWorksheetProgress,
    activeGameTitle:
      typeof raw.activeGameTitle === 'string' && raw.activeGameTitle.trim()
        ? raw.activeGameTitle.trim()
        : null,
    playSessionRemainingSec,
    openWindowsCount: Math.max(0, Math.round(Number(raw.openWindowsCount ?? 0) || 0)),
    openWindowTitles: asArray<unknown>(raw.openWindowTitles)
      .map((t) => String(t).trim())
      .filter(Boolean),
    lastHeartbeatAt:
      typeof raw.lastHeartbeatAt === 'string' && raw.lastHeartbeatAt.trim()
        ? raw.lastHeartbeatAt
        : new Date().toISOString(),
    idleSeconds: Math.max(0, Math.round(Number(raw.idleSeconds ?? 0) || 0)),
    screenSnapshotAvailable: Boolean(raw.screenSnapshotAvailable ?? false),
  };
}

function normalizeChildActivityEntry(
  raw: unknown,
  fallbackChildId: string
): ChildActivityLogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id : '';
  const title = typeof rec.title === 'string' ? rec.title.trim() : '';
  if (!id && !title) return null;
  const rawCat = String(rec.category ?? 'system');
  const category: ChildActivityCategory =
    rawCat === 'app' ||
    rawCat === 'game' ||
    rawCat === 'worksheet' ||
    rawCat === 'practice' ||
    rawCat === 'compass' ||
    rawCat === 'desk' ||
    rawCat === 'coins' ||
    rawCat === 'print' ||
    rawCat === 'system'
      ? rawCat
      : 'system';
  return {
    id: id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    childId: typeof rec.childId === 'string' && rec.childId ? rec.childId : fallbackChildId,
    category,
    action: typeof rec.action === 'string' && rec.action ? rec.action : 'activity',
    title: title || 'Activity',
    detail: typeof rec.detail === 'string' && rec.detail.trim() ? rec.detail.trim() : null,
    appSlug: typeof rec.appSlug === 'string' && rec.appSlug.trim() ? rec.appSlug.trim() : null,
    metadata:
      rec.metadata && typeof rec.metadata === 'object'
        ? (rec.metadata as Record<string, unknown>)
        : undefined,
    createdAt:
      typeof rec.createdAt === 'string' && rec.createdAt.trim()
        ? rec.createdAt
        : new Date().toISOString(),
  };
}

function normalizeChildActivitySummary(rawInput: unknown): ChildActivitySummary {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  return {
    totalToday: Math.max(0, Math.round(Number(raw.totalToday ?? 0) || 0)),
    appsUsedToday: asArray<unknown>(raw.appsUsedToday)
      .map((v) => String(v).trim())
      .filter(Boolean),
    worksheetsToday: Math.max(0, Math.round(Number(raw.worksheetsToday ?? 0) || 0)),
    compassPromptsToday: Math.max(0, Math.round(Number(raw.compassPromptsToday ?? 0) || 0)),
    printsToday: Math.max(0, Math.round(Number(raw.printsToday ?? 0) || 0)),
  };
}

function normalizeChildActivityFeed(
  rawInput: unknown,
  fallbackChildId: string
): ChildActivityFeedResponse {
  const raw =
    rawInput && typeof rawInput === 'object' ? (rawInput as Record<string, unknown>) : {};
  const childId =
    typeof raw.childId === 'string' && raw.childId.trim() ? raw.childId.trim() : fallbackChildId;
  return {
    ok: raw.ok !== false,
    childId,
    live: normalizeChildLiveActivity(raw.live, childId),
    entries: asArray<unknown>(raw.entries)
      .map((item) => normalizeChildActivityEntry(item, childId))
      .filter((item): item is ChildActivityLogEntry => item !== null),
    summary: normalizeChildActivitySummary(raw.summary),
  };
}

export async function fetchChildLiveActivity(
  childId?: string
): Promise<ChildActivityFeedResponse> {
  const qs = childId ? `?childId=${encodeURIComponent(childId)}` : '';
  const raw = await apiRequest<Record<string, unknown>>(`/api/admin/activity/live${qs}`);
  return normalizeChildActivityFeed(raw, childId ?? '');
}

export async function fetchChildActivityLog(
  childId?: string,
  opts?: { category?: ChildActivityCategory | 'all' | string; limit?: number }
): Promise<ChildActivityFeedResponse> {
  const params = new URLSearchParams();
  if (childId) params.set('childId', childId);
  if (opts?.category && opts.category !== 'all') params.set('category', opts.category);
  params.set('limit', String(opts?.limit ?? 100));
  const raw = await apiRequest<Record<string, unknown>>(
    `/api/admin/activity/log?${params.toString()}`
  );
  return normalizeChildActivityFeed(raw, childId ?? '');
}

export function getActivitySnapshotUrl(cacheBust?: number | string): string {
  const params = new URLSearchParams();
  if (dashboardToken) params.set('token', dashboardToken);
  if (cacheBust !== undefined) params.set('t', String(cacheBust));
  const qs = params.toString();
  return qs ? `/api/admin/activity/snapshot.png?${qs}` : '/api/admin/activity/snapshot.png';
}
