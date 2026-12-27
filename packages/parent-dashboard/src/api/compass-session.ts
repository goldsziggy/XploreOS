import {
  COMPASS_DEFAULT_ALIAS,
  COMPASS_DEFAULT_MODULE_IDS,
  COMPASS_SKILL_PACK_VERSION,
  DEFAULT_COMPASS_AI_CONFIG,
  type BotProvisionRequest,
  type BotProvisionResult,
  type BotRestoreResult,
  type CompassAiConfig,
  type GrokbotSessionStatus,
  type GrokbotTestPromptResult,
  type SkillPackManifest,
  type SkillPackTestResult,
} from '@xploreos/shared';
import { apiRequest, asArray } from './core';
import {
  DEFAULT_GROKBOT_SESSION,
  normalizeCompassAiConfig,
  normalizeGrokbotSession,
  normalizeSkillPackManifest,
  SPOIL_AND_LINK_TRAP_PROMPT,
} from './compass-normalizers';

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
  syncMode?: 'blocking' | 'background';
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
