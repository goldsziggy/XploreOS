import type {
  AgeTheme,
  AppManifest,
  KidBootstrapResponse,
  PickerProfile,
  ScreenTimeStatus,
  SystemPolicies,
  VisualTheme,
} from '@xploreos/shared';
import { AGENT_HTTP, agentFetch, readJson, setShellProfileId } from './core';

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

export const FALLBACK_APPS: AppManifest[] = [
  {
    slug: 'grokbot-pal',
    title: 'COMPASS AI BUDDY',
    subtitle: 'Your Safe Explorer Helper',
    runner: 'builtin',
    economyTier: 'learn',
    iconUrl: '/assets/card-grokbot-pal.jpg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 30,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
  },
  {
    slug: 'lunchbox-lab',
    title: 'LUNCHBOX LAB',
    subtitle: "Frankie's Silly Cafeteria Math",
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-lunchbox-lab.jpg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['math'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/lunchbox-lab/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'spell-o-matic',
    title: 'SPELL-O-MATIC',
    subtitle: "Professor Hoot's Wacky Word Machine",
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-spell-o-matic.jpg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['reading'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/spell-o-matic/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'clockwork-bug-bot',
    title: 'BUG BOT CLOCK',
    subtitle: "Sir Clanks-a-Lot's Time & Logic Quest",
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-bug-bot-clock.jpg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['logic', 'math'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/clockwork-bug-bot/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'pie-patrol',
    title: 'PIE PATROL!',
    subtitle: 'Slapstick Custard Trampoline Arcade',
    runner: 'webapp',
    economyTier: 'play',
    iconUrl: '/assets/card-pie-patrol.jpg',
    visible: true,
    earnCoinsPer15Min: 0,
    dailyEarnCap: 0,
    maxMilestoneCoinsPerHour: 0,
    unlockCostCoins: 20,
    sessionBlockMinutes: 15,
    subjects: [],
    gradePacks: [],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/pie-patrol/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'keyboard-meadow',
    title: 'KEYBOARD MEADOW',
    subtitle: 'Key Garden, Word Wagon, and ⌘ shortcuts',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-keyboard-meadow.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['typing'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/keyboard-meadow/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'greenhollow',
    title: 'GREENHOLLOW VALLEY',
    subtitle: 'An original valley of learning places',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-greenhollow.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['math', 'reading', 'bible', 'typing'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/greenhollow/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'supply-galley',
    title: "QUARTERMASTER'S GALLEY",
    subtitle: 'Fractions, Coins & Making Change',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-supply-galley.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['math'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/supply-galley/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'dispatch-desk',
    title: 'SIGNAL & DISPATCH DESK',
    subtitle: 'Reading Mysteries, Grammar & Map Routes',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-dispatch-desk.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['reading', 'writing'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/dispatch-desk/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'torque-contraptions',
    title: 'TORQUE & TRAIL',
    subtitle: 'Simple Machines, Circuits & Logic Gates',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-torque-contraptions.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['science', 'logic'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/torque-contraptions/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'token-loom',
    title: 'NEXT-WORD LOOM',
    subtitle: 'AI Tokens, Probabilities & Surprise Slider',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-token-loom.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['logic', 'reading'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/token-loom/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'prompt-foundry',
    title: 'PROMPT FOUNDRY',
    subtitle: 'Prompt Specificity, 5-Slot Memory & Guardrails',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-prompt-foundry.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['writing', 'logic'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/prompt-foundry/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'verification-bureau',
    title: 'VERIFICATION BUREAU',
    subtitle: 'Dataset Bias, Hallucinations & Privacy Shield',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-verification-bureau.svg',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['science', 'logic', 'reading'],
    gradePacks: ['1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/verification-bureau/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'tenfold',
    title: 'TENFOLD',
    subtitle: 'Pop-Up Math Construct Adventure & Base-10 Tactics',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-tenfold.webp',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['math', 'logic'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/tenfold/index.html',
      allowedDomains: [],
    },
  },
  {
    slug: 'glyphkin',
    title: 'GLYPHKIN',
    subtitle: 'The Unbound Archipelago · 560-Monster Touch-Typing RPG',
    runner: 'webapp',
    economyTier: 'learn',
    iconUrl: '/assets/card-glyphkin.webp',
    visible: true,
    earnCoinsPer15Min: 15,
    dailyEarnCap: 60,
    maxMilestoneCoinsPerHour: 45,
    unlockCostCoins: 0,
    sessionBlockMinutes: 15,
    subjects: ['typing', 'reading', 'logic'],
    gradePacks: ['K', '1', '2'],
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/glyphkin/index.html',
      allowedDomains: [],
    },
  },
];


export async function fetchBootstrap(): Promise<KidBootstrapResponse | null> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/bootstrap`);
    if (!res.ok) return null;
    return (await res.json()) as KidBootstrapResponse;
  } catch {
    return null;
  }
}


export async function fetchPickerProfiles(): Promise<{
  profiles: PickerProfile[];
  mustChangePin: boolean;
  unreadByChild: Record<string, number>;
  offline: boolean;
}> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/profiles`);
    const json = await readJson(res);
    const profiles = Array.isArray(json.profiles) ? (json.profiles as PickerProfile[]) : [];
    const unreadByChild =
      json.unreadByChild && typeof json.unreadByChild === 'object'
        ? (json.unreadByChild as Record<string, number>)
        : {};
    return { profiles, mustChangePin: Boolean(json.mustChangePin), unreadByChild, offline: false };
  } catch {
    return { profiles: [], mustChangePin: false, unreadByChild: {}, offline: true };
  }
}

export async function selectChildSession(profileId: string): Promise<{ ok: boolean; screenTime?: ScreenTimeStatus }> {
  setShellProfileId(profileId);
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId }),
    });
    const json = await readJson(res);
    return { ok: res.ok && json.ok !== false, screenTime: json.screenTime as ScreenTimeStatus | undefined };
  } catch {
    return { ok: false };
  }
}

export async function postPresence(visible: boolean): Promise<ScreenTimeStatus | null> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visible }),
    });
    const json = await readJson(res);
    return (json.screenTime as ScreenTimeStatus | undefined) ?? null;
  } catch {
    return null;
  }
}


export async function updateProfilePreferences(payload: {
  theme?: AgeTheme;
  visualTheme?: VisualTheme;
  macKeyboardMode?: boolean;
  guideId?: string;
  wallpaper?: string;
}): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/profile/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not update preferences' };
    }
    return { ok: true };
  } catch {
    return { ok: false, offline: true };
  }
}
