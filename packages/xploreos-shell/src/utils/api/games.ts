import type { AppManifest, GamePackageSpec, GameProgressSummary, GameSaveSlot, GamepadsState } from '@xploreos/shared';
import { AGENT_HTTP, agentFetch, readJson } from './core';

export function fallbackGamePackageSpec(app: AppManifest): GamePackageSpec {
  if (app.packageSpec) return app.packageSpec;
  const isRetroCd = app.runner === 'retro';
  const isCart = app.slug === 'pie-patrol';
  const mediaType = isCart ? 'snes-cart' : isRetroCd ? 'cd-jewel' : 'xplore-module';
  const platformLabel = isCart
    ? 'Super 16-Bit Arcade Cart'
    : isRetroCd
      ? '90s Interactive CD-ROM'
      : 'XploreOS Lab Module';
  return {
    mediaType,
    frontCoverUrl: app.iconUrl || '/assets/icon-launchpad.jpg',
    backScreenshots: [app.iconUrl || '/assets/icon-launchpad.jpg'],
    releaseYear: isCart ? 1995 : isRetroCd ? 1997 : 2026,
    genre: app.economyTier === 'play' ? 'Arcade & Action' : 'Interactive Learning Lab',
    platformLabel,
    cachedOffline: true,
    tagline: app.subtitle || `${app.title} on XploreOS`,
    featureBullets: [
      `${platformLabel} built for 60fps Retina display`,
      'Full built-in keyboard & USB gamepad controls',
      '100% offline-safe inside your XploreOS profile',
    ],
    accentColor: isCart ? '#F97316' : '#10B981',
    boxCode: `${isCart ? 'SNS' : isRetroCd ? 'XCD' : 'XPL'}-${app.slug.slice(0, 4).toUpperCase()}-01`,
    controlsMap: [
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Move & steer' },
      { keys: 'Return / Space', gamepad: 'A / Start', action: 'Select, Jump or Run' },
      { keys: 'Right Cmd', gamepad: 'Mic Hold', action: 'Voice dictation & search' },
      { keys: 'F12', gamepad: 'Home', action: 'Return to XploreOS Desk' },
    ],
    manualPages: [
      {
        title: app.title,
        subtitle: 'Page 1 · Overview',
        body: app.subtitle || `Explore ${app.title} right on your XploreOS desk.`,
        bullets: [
          app.economyTier === 'learn'
            ? `Earn +${app.earnCoinsPer15Min || 15} Coins while learning.`
            : 'Unlock with earned Coins or Free Explore.',
        ],
      },
      {
        title: 'Controls & Tips',
        subtitle: 'Page 2 · Controls Guide',
        body: 'Use your built-in keyboard, trackpad, or a USB gamepad.',
        bullets: ['Arrow Keys steer', 'Return / Space activates actions', 'F12 returns Home'],
      },
      {
        title: 'Saving Your Progress',
        subtitle: 'Page 3 · Explorer Notes',
        body: 'Create Save State slots in Open Box to keep multiple adventures organized.',
        bullets: ['Each sibling profile has private save slots.'],
      },
    ],
  };
}

export async function fetchGamePackage(slug: string): Promise<{
  ok: boolean;
  packageSpec?: GamePackageSpec;
  slots: GameSaveSlot[];
  progress?: GameProgressSummary;
  offline?: boolean;
}> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/games/${encodeURIComponent(slug)}/package`, {
      method: 'GET',
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, slots: [] };
    }
    return {
      ok: true,
      packageSpec: json.packageSpec as GamePackageSpec | undefined,
      slots: Array.isArray(json.slots) ? (json.slots as GameSaveSlot[]) : [],
      progress: json.progress as GameProgressSummary | undefined,
    };
  } catch {
    return { ok: false, slots: [], offline: true };
  }
}

export async function createGameSaveSlot(
  slug: string,
  payload: {
    slotId?: string;
    label: string;
    summary?: string;
    playMinutes?: number;
    tier?: 'core' | 'medium' | 'hard';
    thumbnailBase64?: string;
  }
): Promise<{ ok: boolean; slot?: GameSaveSlot; slots?: GameSaveSlot[]; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/games/${encodeURIComponent(slug)}/slots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) return { ok: false };
    return {
      ok: true,
      slot: json.slot as GameSaveSlot | undefined,
      slots: Array.isArray(json.slots) ? (json.slots as GameSaveSlot[]) : undefined,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function deleteGameSaveSlot(
  slug: string,
  slotId: string
): Promise<{ ok: boolean; slots?: GameSaveSlot[]; offline?: boolean }> {
  try {
    const res = await agentFetch(
      `${AGENT_HTTP}/api/kid/games/${encodeURIComponent(slug)}/slots/${encodeURIComponent(slotId)}`,
      { method: 'DELETE' }
    );
    const json = await readJson(res);
    if (!res.ok || json.ok === false) return { ok: false };
    return {
      ok: true,
      slots: Array.isArray(json.slots) ? (json.slots as GameSaveSlot[]) : undefined,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export const FALLBACK_GAMEPADS_STATE: GamepadsState = {
  bluetoothAvailable: true,
  bluetoothPowered: true,
  scanning: false,
  connectedCount: 0,
  controllers: [],
  discovered: [],
  lastError: null,
  mode: 'mock',
};

export async function fetchGamepads(force = false): Promise<{ ok: boolean; gamepads?: GamepadsState; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/gamepads${force ? '?force=1' : ''}`, { method: 'GET' });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) return { ok: false };
    return { ok: true, gamepads: json.gamepads as GamepadsState };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function setBluetoothPower(powered: boolean): Promise<{ ok: boolean; gamepads?: GamepadsState }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/gamepads/bluetooth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ powered }),
    });
    const json = await readJson(res);
    return { ok: res.ok && json.ok !== false, gamepads: json.gamepads as GamepadsState | undefined };
  } catch {
    return { ok: false };
  }
}

export async function scanBluetoothGamepads(
  action: 'start' | 'stop'
): Promise<{ ok: boolean; gamepads?: GamepadsState }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/gamepads/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const json = await readJson(res);
    return { ok: res.ok && json.ok !== false, gamepads: json.gamepads as GamepadsState | undefined };
  } catch {
    return { ok: false };
  }
}

export async function pairBluetoothGamepad(
  mac: string
): Promise<{ ok: boolean; gamepads?: GamepadsState; error?: string }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/gamepads/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mac }),
    });
    const json = await readJson(res);
    return {
      ok: res.ok && json.ok !== false,
      gamepads: json.gamepads as GamepadsState | undefined,
      error: typeof json.error === 'string' ? json.error : undefined,
    };
  } catch {
    return { ok: false, error: 'Offline' };
  }
}

export async function disconnectBluetoothGamepad(mac: string): Promise<{ ok: boolean; gamepads?: GamepadsState }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/gamepads/disconnect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mac }),
    });
    const json = await readJson(res);
    return { ok: res.ok && json.ok !== false, gamepads: json.gamepads as GamepadsState | undefined };
  } catch {
    return { ok: false };
  }
}

export async function forgetBluetoothGamepad(mac: string): Promise<{ ok: boolean; gamepads?: GamepadsState }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/gamepads/forget`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mac }),
    });
    const json = await readJson(res);
    return { ok: res.ok && json.ok !== false, gamepads: json.gamepads as GamepadsState | undefined };
  } catch {
    return { ok: false };
  }
}
