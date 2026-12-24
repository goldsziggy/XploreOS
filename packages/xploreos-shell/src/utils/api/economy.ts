import type {
  ActivePlaySession,
  RewardRedemption,
  RewardStoreItem,
  RewardStoreSnapshot,
  ScreenTimeStatus,
} from '@xploreos/shared';
import { AGENT_HTTP, agentFetch, readJson } from './core';

export async function fetchKidChecklist(): Promise<Record<string, unknown> | null> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/checklist`);
    const json = await readJson(res);
    if (!res.ok || json.ok === false) return null;
    return (json.checklist as Record<string, unknown> | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function claimChecklistItem(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/checklist/${encodeURIComponent(id)}/claim`, { method: 'POST' });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not mark that done' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'XploreOS could not mark that done.' };
  }
}

export async function turnInWork(body: {
  tool: string;
  title: string;
  subject?: string;
  folder?: string;
  filename?: string;
  bodyText?: string;
  itemId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/work`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not turn that in' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'XploreOS could not turn that in.' };
  }
}


export async function spendCoinsExtendTime(opts?: {
  cost?: number;
  minutes?: number;
}): Promise<{
  ok: boolean;
  balance?: number;
  session?: ActivePlaySession | null;
  screenTime?: ScreenTimeStatus;
  unlockedSlugs?: string[];
  needed?: number;
  error?: string;
}> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/play/spend-extend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts ?? {}),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        needed: typeof json.needed === 'number' ? json.needed : undefined,
        balance: typeof json.balance === 'number' ? json.balance : undefined,
        error: typeof json.error === 'string' ? json.error : 'Not enough coins right now',
      };
    }
    return {
      ok: true,
      balance: typeof json.balance === 'number' ? json.balance : undefined,
      session: (json.session as ActivePlaySession | null | undefined) ?? null,
      screenTime: json.screenTime as ScreenTimeStatus | undefined,
      unlockedSlugs: Array.isArray(json.unlockedSlugs) ? (json.unlockedSlugs as string[]) : undefined,
    };
  } catch {
    return { ok: false, error: 'Offline: could not spend coins right now.' };
  }
}


export interface KidStoreResponse extends RewardStoreSnapshot {
  balance?: number;
}

export async function fetchKidStore(): Promise<KidStoreResponse | null> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/store`);
    const json = await readJson(res);
    if (!res.ok || json.ok === false) return null;
    return {
      items: Array.isArray(json.items) ? (json.items as RewardStoreItem[]) : [],
      redemptions: Array.isArray(json.redemptions) ? (json.redemptions as RewardRedemption[]) : [],
      pendingCount: Number(json.pendingCount ?? 0),
      balance: typeof json.balance === 'number' ? json.balance : undefined,
    };
  } catch {
    return null;
  }
}

export async function redeemKidStoreItem(
  itemId: string,
  note?: string
): Promise<{
  ok: boolean;
  redemption?: RewardRedemption;
  balance?: number;
  error?: string;
}> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/store/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId, note }),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : 'Could not buy that reward right now.',
      };
    }
    return {
      ok: true,
      redemption: json.redemption as RewardRedemption | undefined,
      balance: typeof json.balance === 'number' ? json.balance : undefined,
    };
  } catch {
    return { ok: false, error: 'Reward Store is offline.' };
  }
}
