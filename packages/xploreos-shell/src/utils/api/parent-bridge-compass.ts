import type {
  ChildProfile,
  GrokbotBotCreateInput,
  GrokbotBotUpdateInput,
  GrokbotChildAssignment,
  GrokbotConfig,
  GrokbotMessage,
  GrokbotRemoteAgent,
  GrokbotSessionStatus,
  GrokbotSkill,
  GrokbotTestPromptResult,
} from '@xploreos/shared';
import { parentJson } from './parent-bridge';

function extractGrokbotSession(json: Record<string, unknown>): GrokbotSessionStatus | undefined {
  const candidate = json.session ?? json.grokbotSession;
  return candidate && typeof candidate === 'object' ? (candidate as GrokbotSessionStatus) : undefined;
}

export interface ParentGrokbotSessionResult {
  ok: boolean;
  session?: GrokbotSessionStatus;
  error?: string;
}

export async function fetchParentGrokbotStatus(
  token: string,
  force = false
): Promise<ParentGrokbotSessionResult> {
  const qs = force ? '?force=1' : '';
  const res = await parentJson(token, `/api/kid/parent/grokbot/status${qs}`, 'GET');
  return {
    ok: res.ok,
    session: extractGrokbotSession(res.json),
    error: res.error,
  };
}

export interface ParentGrokbotAutofixResult extends ParentGrokbotSessionResult {
  fixed?: boolean;
  actionsTaken?: string[];
}

export async function autofixParentGrokbot(token: string): Promise<ParentGrokbotAutofixResult> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/autofix', 'POST', {}, 30_000);
  return {
    ok: res.ok,
    fixed: Boolean(res.json.fixed),
    actionsTaken: Array.isArray(res.json.actionsTaken)
      ? res.json.actionsTaken.map((s) => String(s))
      : [],
    session: extractGrokbotSession(res.json),
    error: res.error,
  };
}


export async function startParentGrokbotAuth(
  token: string,
  mode: 'local_display' | 'remote_stream' = 'local_display'
): Promise<ParentGrokbotSessionResult> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/auth/start', 'POST', { mode });
  return {
    ok: res.ok,
    session: extractGrokbotSession(res.json),
    error: res.error,
  };
}

export async function stopParentGrokbotAuth(token: string): Promise<ParentGrokbotSessionResult> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/auth/stop', 'POST', {});
  return {
    ok: res.ok,
    session: extractGrokbotSession(res.json),
    error: res.error,
  };
}

export async function restartParentGrokbotApp(token: string): Promise<ParentGrokbotSessionResult> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/restart', 'POST', {});
  return {
    ok: res.ok,
    session: extractGrokbotSession(res.json),
    error: res.error,
  };
}

export async function resetParentGrokbotSession(token: string): Promise<ParentGrokbotSessionResult> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/reset', 'POST', {});
  return {
    ok: res.ok,
    session: extractGrokbotSession(res.json),
    error: res.error,
  };
}

export async function testParentGrokbotCli(token: string): Promise<ParentGrokbotSessionResult> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/test-cli', 'POST', {});
  return {
    ok: res.ok,
    session: extractGrokbotSession(res.json),
    error: res.error,
  };
}

export interface ParentGrokbotAgentsResult {
  ok: boolean;
  mode?: 'live' | 'mock';
  allowedAgentId?: string;
  activeCompanion?: GrokbotChildAssignment;
  cliAvailable?: boolean;
  cliVersion?: string | null;
  agents: GrokbotRemoteAgent[];
  error?: string;
}

export async function fetchParentGrokbotAgents(
  token: string,
  profileId?: string
): Promise<ParentGrokbotAgentsResult> {
  const qs = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
  const res = await parentJson(token, `/api/kid/parent/grokbot/agents${qs}`, 'GET', undefined, 25_000);
  return {
    ok: res.ok,
    mode: res.json.mode === 'live' ? 'live' : res.json.mode === 'mock' ? 'mock' : undefined,
    allowedAgentId: typeof res.json.allowedAgentId === 'string' ? res.json.allowedAgentId : undefined,
    activeCompanion:
      res.json.activeCompanion && typeof res.json.activeCompanion === 'object'
        ? (res.json.activeCompanion as GrokbotChildAssignment)
        : undefined,
    cliAvailable: typeof res.json.cliAvailable === 'boolean' ? res.json.cliAvailable : undefined,
    cliVersion:
      typeof res.json.cliVersion === 'string'
        ? res.json.cliVersion
        : res.json.cliVersion === null
          ? null
          : undefined,
    agents: Array.isArray(res.json.agents) ? (res.json.agents as GrokbotRemoteAgent[]) : [],
    error: res.error,
  };
}

export interface ParentGrokbotAssignResult {
  ok: boolean;
  config?: GrokbotConfig;
  activeCompanion?: GrokbotChildAssignment;
  child?: ChildProfile;
  error?: string;
}

export async function assignParentGrokbotBot(
  token: string,
  payload: {
    profileId?: string;
    agentId: string;
    displayName?: string;
    setAsDefault?: boolean;
    clearCustom?: boolean;
  }
): Promise<ParentGrokbotAssignResult> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/assign', 'POST', payload);
  return {
    ok: res.ok,
    config: res.json.config && typeof res.json.config === 'object' ? (res.json.config as GrokbotConfig) : undefined,
    activeCompanion:
      res.json.activeCompanion && typeof res.json.activeCompanion === 'object'
        ? (res.json.activeCompanion as GrokbotChildAssignment)
        : undefined,
    child: res.json.child && typeof res.json.child === 'object' ? (res.json.child as ChildProfile) : undefined,
    error: res.error,
  };
}

export interface ParentGrokbotBotMutationResult {
  ok: boolean;
  mode?: 'live' | 'mock';
  bot?: GrokbotRemoteAgent;
  deletedRef?: string;
  agents?: GrokbotRemoteAgent[];
  config?: GrokbotConfig;
  activeCompanion?: GrokbotChildAssignment;
  error?: string;
}

export async function createParentGrokbotBot(
  token: string,
  payload: GrokbotBotCreateInput
): Promise<ParentGrokbotBotMutationResult> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/bots', 'POST', payload, 25_000);
  return {
    ok: res.ok,
    mode: res.json.mode === 'live' ? 'live' : res.json.mode === 'mock' ? 'mock' : undefined,
    bot: res.json.bot && typeof res.json.bot === 'object' ? (res.json.bot as GrokbotRemoteAgent) : undefined,
    agents: Array.isArray(res.json.agents) ? (res.json.agents as GrokbotRemoteAgent[]) : undefined,
    config: res.json.config && typeof res.json.config === 'object' ? (res.json.config as GrokbotConfig) : undefined,
    activeCompanion:
      res.json.activeCompanion && typeof res.json.activeCompanion === 'object'
        ? (res.json.activeCompanion as GrokbotChildAssignment)
        : undefined,
    error: res.error,
  };
}

export async function updateParentGrokbotBot(
  token: string,
  ref: string,
  payload: GrokbotBotUpdateInput
): Promise<ParentGrokbotBotMutationResult> {
  const res = await parentJson(
    token,
    `/api/kid/parent/grokbot/bots/${encodeURIComponent(ref)}`,
    'PATCH',
    payload,
    25_000
  );
  return {
    ok: res.ok,
    mode: res.json.mode === 'live' ? 'live' : res.json.mode === 'mock' ? 'mock' : undefined,
    bot: res.json.bot && typeof res.json.bot === 'object' ? (res.json.bot as GrokbotRemoteAgent) : undefined,
    agents: Array.isArray(res.json.agents) ? (res.json.agents as GrokbotRemoteAgent[]) : undefined,
    config: res.json.config && typeof res.json.config === 'object' ? (res.json.config as GrokbotConfig) : undefined,
    error: res.error,
  };
}

export async function deleteParentGrokbotBot(
  token: string,
  ref: string
): Promise<ParentGrokbotBotMutationResult> {
  const res = await parentJson(
    token,
    `/api/kid/parent/grokbot/bots/${encodeURIComponent(ref)}`,
    'DELETE',
    undefined,
    25_000
  );
  return {
    ok: res.ok,
    mode: res.json.mode === 'live' ? 'live' : res.json.mode === 'mock' ? 'mock' : undefined,
    deletedRef: typeof res.json.deletedRef === 'string' ? res.json.deletedRef : undefined,
    agents: Array.isArray(res.json.agents) ? (res.json.agents as GrokbotRemoteAgent[]) : undefined,
    config: res.json.config && typeof res.json.config === 'object' ? (res.json.config as GrokbotConfig) : undefined,
    error: res.error,
  };
}

export async function fetchParentGrokbotSkills(
  token: string
): Promise<{ ok: boolean; mode?: 'live' | 'mock'; skills: GrokbotSkill[]; error?: string }> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/skills', 'GET', undefined, 20_000);
  return {
    ok: res.ok,
    mode: res.json.mode === 'live' ? 'live' : res.json.mode === 'mock' ? 'mock' : undefined,
    skills: Array.isArray(res.json.skills) ? (res.json.skills as GrokbotSkill[]) : [],
    error: res.error,
  };
}

export async function testParentGrokbotPrompt(
  token: string,
  payload: { agentId?: string; prompt: string; profileId?: string }
): Promise<{ ok: boolean; result?: GrokbotTestPromptResult; error?: string }> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/test-send', 'POST', payload, 40_000);
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  const gc =
    res.json.guardrailCheck && typeof res.json.guardrailCheck === 'object'
      ? (res.json.guardrailCheck as Record<string, unknown>)
      : null;
  const durationMs = typeof res.json.durationMs === 'number' ? res.json.durationMs : 0;
  return {
    ok: true,
    result: {
      ok: true,
      mode: res.json.mode === 'live' ? 'live' : 'mock',
      agentId: typeof res.json.agentId === 'string' ? res.json.agentId : (payload.agentId ?? ''),
      botName: typeof res.json.botName === 'string' ? res.json.botName : 'Compass',
      prompt: typeof res.json.prompt === 'string' ? res.json.prompt : payload.prompt,
      reply: typeof res.json.reply === 'string' ? res.json.reply : '',
      durationMs,
      latencyMs: typeof res.json.latencyMs === 'number' ? res.json.latencyMs : durationMs,
      guardrailCheck: gc
        ? {
            verified: Boolean(gc.verified ?? true),
            linksBlocked: Math.max(0, Math.round(Number(gc.linksBlocked ?? 0) || 0)),
            piiRedacted: Boolean(gc.piiRedacted ?? true),
            ageFiltered: Boolean(gc.ageFiltered ?? true),
          }
        : undefined,
    },
  };
}

export async function testParentGrokbotOnboardingPrompt(
  token: string,
  payload?: { agentId?: string; prompt?: string; profileId?: string }
): Promise<{ ok: boolean; result?: GrokbotTestPromptResult; error?: string }> {
  const prompt = payload?.prompt?.trim() || 'Say hi in 1 short sentence';
  const res = await parentJson(
    token,
    '/api/kid/parent/grokbot/test-prompt',
    'POST',
    {
      prompt,
      ...(payload?.agentId ? { agentId: payload.agentId } : {}),
      ...(payload?.profileId ? { profileId: payload.profileId } : {}),
    },
    40_000
  );
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  const gc =
    res.json.guardrailCheck && typeof res.json.guardrailCheck === 'object'
      ? (res.json.guardrailCheck as Record<string, unknown>)
      : null;
  const durationMs = typeof res.json.durationMs === 'number' ? res.json.durationMs : 0;
  return {
    ok: true,
    result: {
      ok: true,
      mode: res.json.mode === 'live' ? 'live' : 'mock',
      agentId: typeof res.json.agentId === 'string' ? res.json.agentId : (payload?.agentId ?? ''),
      botName: typeof res.json.botName === 'string' ? res.json.botName : 'Compass',
      prompt: typeof res.json.prompt === 'string' ? res.json.prompt : prompt,
      reply: typeof res.json.reply === 'string' ? res.json.reply : '',
      durationMs,
      latencyMs: typeof res.json.latencyMs === 'number' ? res.json.latencyMs : durationMs,
      guardrailCheck: gc
        ? {
            verified: Boolean(gc.verified ?? true),
            linksBlocked: Math.max(0, Math.round(Number(gc.linksBlocked ?? 0) || 0)),
            piiRedacted: Boolean(gc.piiRedacted ?? true),
            ageFiltered: Boolean(gc.ageFiltered ?? true),
          }
        : { verified: true, linksBlocked: 0, piiRedacted: true, ageFiltered: true },
    },
  };
}

export async function updateParentGrokbotConfig(
  token: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; config?: GrokbotConfig; error?: string }> {
  const res = await parentJson(token, '/api/kid/parent/grokbot/config', 'PUT', payload);
  return {
    ok: res.ok,
    config: res.json.config && typeof res.json.config === 'object' ? (res.json.config as GrokbotConfig) : undefined,
    error: res.error,
  };
}

export async function fetchParentGrokbotTranscript(
  token: string,
  profileId?: string,
  limit = 40
): Promise<{ ok: boolean; messages: GrokbotMessage[]; messageCount: number; error?: string }> {
  const params = new URLSearchParams();
  if (profileId) params.set('profileId', profileId);
  if (limit) params.set('limit', String(limit));
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await parentJson(token, `/api/kid/parent/grokbot/transcript${qs}`, 'GET');
  const messages = Array.isArray(res.json.messages) ? (res.json.messages as GrokbotMessage[]) : [];
  const messageCount = typeof res.json.messageCount === 'number' ? res.json.messageCount : messages.length;
  return { ok: res.ok, messages, messageCount, error: res.error };
}

export async function clearParentGrokbotTranscript(
  token: string,
  profileId?: string
): Promise<{ ok: boolean; deleted?: number; messages?: GrokbotMessage[]; error?: string }> {
  const qs = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
  const res = await parentJson(token, `/api/kid/parent/grokbot/transcript${qs}`, 'DELETE');
  return {
    ok: res.ok,
    deleted: typeof res.json.deleted === 'number' ? res.json.deleted : undefined,
    messages: Array.isArray(res.json.messages) ? (res.json.messages as GrokbotMessage[]) : undefined,
    error: res.error,
  };
}
