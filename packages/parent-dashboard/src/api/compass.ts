import type {
  GrokbotBotCreateInput,
  GrokbotBotUpdateInput,
  GrokbotChildAssignment,
  GrokbotConfig,
  GrokbotMessage,
  GrokbotRemoteAgent,
  GrokbotSkill,
  GrokbotTestPromptResult,
} from '@xploreos/shared';
import { apiRequest, asArray, type DashboardChild, type GrokbotConfigUpdatePayload } from './core';
import {
  normalizeGrokbotAgent,
  normalizeGrokbotChildAssignment,
  normalizeGrokbotConfig,
  normalizeGrokbotMessage,
  normalizeGrokbotSkill,
} from './compass-normalizers';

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
