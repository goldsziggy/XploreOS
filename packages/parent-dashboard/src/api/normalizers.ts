import {
  adminUrlFor,
  preferHttpsAdminUrl,
  type AppManifest,
  type CoinLedgerEntry,
  type DeviceControlsState,
  type DeviceTlsInfo,
  type DictationHotkey,
  type DictationMode,
  type DictationState,
  type EconomyTier,
  type MailAttachment,
  type MailContact,
  type QuarantinedMailItem,
  type SystemTelemetry,
  type TailscaleStatus,
  type ThermalProfile,
  type ThermalTelemetry,
  type UnifiedWindowEntry,
} from '@xploreos/shared';
import {
  asArray,
  clampInt,
  DEFAULT_DEVICE_CONTROLS,
  DEFAULT_DICTATION_STATE,
  DEFAULT_POLICIES,
  DEFAULT_TAILSCALE_STATUS,
  type SystemLogEntry,
} from './core';

export function normalizeDictationHotkey(raw: unknown): DictationHotkey {
  if (raw === 'right_cmd' || raw === 'right_alt' || raw === 'f13' || raw === 'disabled') {
    return raw;
  }
  return 'right_cmd';
}

export function normalizeDictationMode(raw: unknown): DictationMode {
  if (raw === 'hold' || raw === 'toggle' || raw === 'both') {
    return raw;
  }
  return 'both';
}

export function normalizeAttachments(raw: unknown): MailAttachment[] {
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

export function normalizeApp(raw: Record<string, unknown>): AppManifest {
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

export function normalizeQuarantineItem(raw: Record<string, unknown>): QuarantinedMailItem {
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

export function normalizeLedger(raw: Record<string, unknown>): CoinLedgerEntry {
  return {
    id: Number(raw.id ?? 0),
    delta: Number(raw.delta ?? 0),
    reasonType: String(raw.reasonType ?? raw.reason_type ?? 'ADJUSTMENT'),
    appSlug: raw.appSlug != null ? String(raw.appSlug) : raw.app_slug != null ? String(raw.app_slug) : null,
    note: raw.note != null ? String(raw.note) : null,
    createdAt: String(raw.createdAt ?? raw.created_at ?? new Date().toISOString()),
  };
}

export function normalizeContact(raw: Record<string, unknown>): MailContact {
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

export function normalizeWindowEntry(raw: Record<string, unknown>): UnifiedWindowEntry {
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

export function normalizeLogEntry(raw: Record<string, unknown>, idx: number): SystemLogEntry {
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

export * from './device-normalizers';
