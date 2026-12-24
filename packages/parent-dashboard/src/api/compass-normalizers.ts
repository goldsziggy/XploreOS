import {
  COMPASS_DEFAULT_ALIAS,
  COMPASS_DEFAULT_MODULE_IDS,
  COMPASS_SKILL_PACK_ID,
  COMPASS_SKILL_PACK_VERSION,
  DEFAULT_COMPASS_AI_CONFIG,
  type CompassAiConfig,
  type GrokbotAttachment,
  type GrokbotChildAssignment,
  type GrokbotCloudHardening,
  type GrokbotConfig,
  type GrokbotMessage,
  type GrokbotRemoteAgent,
  type GrokbotSessionStatus,
  type GrokbotSkill,
  type SkillPackManifest,
  type SkillPackModuleSpec,
} from '@xploreos/shared';
import { asArray, clampInt } from './core';
import {
  DEFAULT_GROKBOT_CONFIG,
  DEFAULT_GROKBOT_HARDENING,
  DEFAULT_GROKBOT_SESSION,
  FALLBACK_COMPASS_SKILL_PACK_MANIFEST,
} from './compass-defaults';
export * from './compass-defaults';

export function normalizeGrokbotHardening(raw: unknown): GrokbotCloudHardening {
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

export function normalizeGrokbotConfig(rawInput: unknown): GrokbotConfig {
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

export function normalizeGrokbotAttachments(raw: unknown): GrokbotAttachment[] {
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

export function normalizeGrokbotMessage(raw: Record<string, unknown>): GrokbotMessage {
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

export function normalizeGrokbotAgent(raw: Record<string, unknown>): GrokbotRemoteAgent {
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

export function normalizeGrokbotChildAssignment(rawInput: unknown): GrokbotChildAssignment | undefined {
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

export function normalizeGrokbotSkill(raw: Record<string, unknown>): GrokbotSkill {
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
