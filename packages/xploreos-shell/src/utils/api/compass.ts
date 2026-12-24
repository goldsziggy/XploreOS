import type { GrokbotKidState, GrokbotMessage, GrokbotStarterPrompt, GrokbotThread } from '@xploreos/shared';
import { AGENT_HTTP, agentFetch } from './core';

export const DEFAULT_GROKBOT_STARTERS: GrokbotStarterPrompt[] = [
  {
    id: 'space-mission',
    emoji: '🚀',
    title: 'Space Mission',
    prompt: 'Take me on a fun space mission to the moon and tell me one amazing space fact!',
    accent: '#2563EB',
  },
  {
    id: 'dino-mystery',
    emoji: '🦕',
    title: 'Dino Mystery',
    prompt: 'Give me a silly dinosaur mystery clue to solve!',
    accent: '#16A34A',
  },
  {
    id: 'story-starter',
    emoji: '📖',
    title: 'Story Starter',
    prompt: 'Help me start a magical adventure story I can finish in Story Writer!',
    accent: '#D97706',
  },
  {
    id: 'math-riddle',
    emoji: '🧮',
    title: 'Fun Math Riddle',
    prompt: 'Give me a fun age 6 math riddle with friendly animals!',
    accent: '#7C3AED',
  },
  {
    id: 'show-my-art',
    emoji: '🎨',
    title: 'Show My Art',
    prompt: 'I want to show you one of my drawings from My Art!',
    accent: '#EA580C',
  },
];

export const FALLBACK_GROKBOT_STATE: GrokbotKidState = {
  enabled: true,
  mode: 'mock',
  displayName: 'Compass',
  avatarUrl: '/assets/branding/xploreos-compass-ring.svg',
  economyTier: 'learn',
  remainingThisHour: 20,
  maxMessagesPerHour: 20,
  isThinking: false,
  bedtimeLocked: false,
  messages: [
    {
      id: 'welcome-compass-1',
      role: 'bot',
      textSanitized:
        "Hi Explorer! I'm Compass, your safe curiosity buddy! Ask me about space rockets, silly dinosaurs, fun math riddles, or let's dream up a story together!",
      attachments: [],
      suggestedReplies: [
        'Tell me a silly dino joke!',
        'Help me start a space story!',
        'Give me a fun math puzzle!',
      ],
      status: 'complete',
      coinsAwarded: 0,
      createdAt: new Date().toISOString(),
    },
  ],
  suggestedReplies: [
    'Tell me a silly dino joke!',
    'Help me start a space story!',
    'Give me a fun math puzzle!',
  ],
  starterPrompts: DEFAULT_GROKBOT_STARTERS,
};

function normalizeGrokbotState(raw: Partial<GrokbotKidState> | null | undefined): GrokbotKidState {
  const base = FALLBACK_GROKBOT_STATE;
  if (!raw || typeof raw !== 'object') return base;
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
    mode: raw.mode === 'live' ? 'live' : 'mock',
    displayName: typeof raw.displayName === 'string' && raw.displayName.trim() ? raw.displayName : base.displayName,
    avatarUrl: typeof raw.avatarUrl === 'string' && raw.avatarUrl.trim() ? raw.avatarUrl : base.avatarUrl,
    economyTier: raw.economyTier === 'create' ? 'create' : 'learn',
    remainingThisHour: typeof raw.remainingThisHour === 'number' ? Math.max(0, raw.remainingThisHour) : base.remainingThisHour,
    maxMessagesPerHour: typeof raw.maxMessagesPerHour === 'number' && raw.maxMessagesPerHour > 0 ? raw.maxMessagesPerHour : base.maxMessagesPerHour,
    isThinking: Boolean(raw.isThinking),
    bedtimeLocked: Boolean(raw.bedtimeLocked),
    offlineFallbackActive: Boolean(raw.offlineFallbackActive),
    syncWarning: typeof raw.syncWarning === 'string' ? raw.syncWarning : null,
    activeThreadId: typeof raw.activeThreadId === 'string' && raw.activeThreadId.trim() ? raw.activeThreadId : undefined,
    threads: Array.isArray(raw.threads) ? (raw.threads as GrokbotThread[]) : undefined,
    messages: Array.isArray(raw.messages) ? raw.messages : base.messages,
    suggestedReplies: Array.isArray(raw.suggestedReplies) ? raw.suggestedReplies : base.suggestedReplies,
    starterPrompts:
      Array.isArray(raw.starterPrompts) && raw.starterPrompts.length > 0 ? raw.starterPrompts : DEFAULT_GROKBOT_STARTERS,
  };
}

export async function fetchGrokbotState(
  threadId?: string
): Promise<{ state: GrokbotKidState; offline: boolean }> {
  try {
    const qs = threadId ? `?threadId=${encodeURIComponent(threadId)}` : '';
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/grokbot/state${qs}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Partial<GrokbotKidState>;
    return { state: normalizeGrokbotState(data), offline: false };
  } catch {
    return { state: FALLBACK_GROKBOT_STATE, offline: true };
  }
}

export async function createGrokbotThread(
  title?: string
): Promise<{ ok: boolean; thread?: GrokbotThread; state?: GrokbotKidState; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/grokbot/threads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(title ? { title } : {}),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not create chat' };
    }
    return {
      ok: true,
      thread: json.thread as GrokbotThread | undefined,
      state: json.state ? normalizeGrokbotState(json.state as Partial<GrokbotKidState>) : undefined,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function renameGrokbotThread(
  threadId: string,
  title: string
): Promise<{ ok: boolean; thread?: GrokbotThread; state?: GrokbotKidState; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/grokbot/threads/${encodeURIComponent(threadId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not rename chat' };
    }
    return {
      ok: true,
      thread: json.thread as GrokbotThread | undefined,
      state: json.state ? normalizeGrokbotState(json.state as Partial<GrokbotKidState>) : undefined,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function deleteGrokbotThread(
  threadId: string
): Promise<{ ok: boolean; state?: GrokbotKidState; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/grokbot/threads/${encodeURIComponent(threadId)}`, {
      method: 'DELETE',
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not delete chat' };
    }
    return {
      ok: true,
      state: json.state ? normalizeGrokbotState(json.state as Partial<GrokbotKidState>) : undefined,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export interface GrokbotSendResult {
  ok: boolean;
  state?: GrokbotKidState;
  coinsAwarded?: number;
  balance?: number;
  error?: string;
  offline?: boolean;
}

export async function sendGrokbotMessage(payload: {
  text: string;
  artUrl?: string;
  artName?: string;
  threadId?: string;
}): Promise<GrokbotSendResult> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/grokbot/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Could not reach Compass (HTTP ${res.status})`,
        state: json.state ? normalizeGrokbotState(json.state as Partial<GrokbotKidState>) : undefined,
        offline: false,
      };
    }
    const inlineState =
      json.state && typeof json.state === 'object'
        ? normalizeGrokbotState(json.state as Partial<GrokbotKidState>)
        : Array.isArray(json.messages)
          ? normalizeGrokbotState(json as Partial<GrokbotKidState>)
          : undefined;
    return {
      ok: true,
      state: inlineState,
      coinsAwarded: typeof json.coinsAwarded === 'number' ? json.coinsAwarded : undefined,
      balance: typeof json.balance === 'number' ? json.balance : undefined,
      offline: false,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function interruptGrokbotRun(): Promise<{ ok: boolean; state?: GrokbotKidState; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/grokbot/interrupt`, {
      method: 'POST',
    });
    if (!res.ok) return { ok: false, offline: false };
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const inlineState =
      json.state && typeof json.state === 'object'
        ? normalizeGrokbotState(json.state as Partial<GrokbotKidState>)
        : Array.isArray(json.messages)
          ? normalizeGrokbotState(json as Partial<GrokbotKidState>)
          : undefined;
    return { ok: true, state: inlineState, offline: false };
  } catch {
    return { ok: false, offline: true };
  }
}
