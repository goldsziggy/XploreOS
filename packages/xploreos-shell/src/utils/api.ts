import type {
  AppManifest,
  DeskFileEntry,
  DeskFolder,
  GrokbotKidState,
  GrokbotStarterPrompt,
  KidBootstrapResponse,
  MailContact,
  SanitizedMailCard,
  SystemPolicies,
} from '@xploreos/shared';

export const AGENT_HTTP = 'http://127.0.0.1:4000';
export const AGENT_WS = 'ws://127.0.0.1:4000/ws';

export const DEFAULT_POLICIES: SystemPolicies = {
  bedtimeStart: '20:00',
  bedtimeEnd: '07:00',
  maxVolumePercent: 75,
  dailyScreenLimitMinutes: 90,
};

export const FALLBACK_APPS: AppManifest[] = [
  {
    slug: 'grokbot-pal',
    title: 'SPARKY AI BUDDY',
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
    webapp: {
      mode: 'local-bundle',
      entryUrl: '/games/pie-patrol/index.html',
      allowedDomains: [],
    },
  },
];

export const FALLBACK_DESK_FILES: DeskFileEntry[] = [
  {
    name: 'WELCOME_STORY.DOC',
    folder: 'My Stories',
    extension: '.DOC',
    sizeBytes: 164,
    updatedAt: new Date().toISOString(),
    previewText:
      'THE RED ROCKET\n\nOnce upon a time my bright red rocket zoomed past the sleepy moon. Friendly space owls waved hello as we floated home for pancakes!',
  },
  {
    name: 'ROCKET.PNG',
    folder: 'My Art',
    extension: '.PNG',
    sizeBytes: 12400,
    updatedAt: new Date().toISOString(),
    previewImageUrl: '/assets/card-lunchbox-lab.jpg',
  },
  {
    name: 'CASTLE.PNG',
    folder: 'My Art',
    extension: '.PNG',
    sizeBytes: 14200,
    updatedAt: new Date().toISOString(),
    previewImageUrl: '/assets/card-spell-o-matic.jpg',
  },
];

export const FALLBACK_CONTACTS: MailContact[] = [
  {
    id: 'grandma',
    displayName: 'Grandma',
    emailAddress: 'grandma@family.example',
    avatarUrl: '/assets/avatar-grandma.jpg',
    alwaysReviewInbound: false,
    alwaysReviewOutbound: false,
    maxOutboundPerHour: 3,
  },
  {
    id: 'dad',
    displayName: 'Dad',
    emailAddress: 'dad@family.example',
    avatarUrl: '/assets/avatar-dad.jpg',
    alwaysReviewInbound: false,
    alwaysReviewOutbound: false,
    maxOutboundPerHour: 3,
  },
  {
    id: 'mom',
    displayName: 'Mom',
    emailAddress: 'mom@family.example',
    avatarUrl: '/assets/avatar-mom.jpg',
    alwaysReviewInbound: false,
    alwaysReviewOutbound: false,
    maxOutboundPerHour: 3,
  },
];

export const FALLBACK_MESSAGES: SanitizedMailCard[] = [
  {
    id: 'welcome-grandma-1',
    direction: 'inbound',
    status: 'delivered',
    contactId: 'grandma',
    senderName: 'Grandma',
    avatarUrl: '/assets/avatar-grandma.jpg',
    subjectPlain: 'Welcome to Clubhouse Mail!',
    bodySanitizedPlain:
      'Hi Explorer! I loved hearing about your rocket adventure. Have fun learning today and earning magic coins! Love, Grandma',
    attachments: [],
    rewardCoins: 10,
    rewardClaimed: false,
    readByKid: false,
    createdAt: new Date().toISOString(),
  },
];

/**
 * Resolves a backend-served relative path (like /desk-media/..., /media/mail/..., /apps/...)
 * strictly to loopback http://127.0.0.1:4000, while keeping shell-bundled /assets/... and /games/... local.
 */
export function resolveLoopbackUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith(AGENT_HTTP) || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  if (url.startsWith('/assets/') || url.startsWith('/games/')) {
    return url;
  }
  if (url.startsWith('/')) {
    return `${AGENT_HTTP}${url}`;
  }
  return url;
}

export function resolveAppEntryUrl(app: AppManifest): string | null {
  const raw = app.webapp?.entryUrl;
  if (!raw) return null;
  if (raw.startsWith('/games/')) return raw;
  if (raw.startsWith('/apps/')) return `${AGENT_HTTP}${raw}`;
  if (raw.startsWith(AGENT_HTTP)) return raw;
  if (raw.startsWith('/')) return `${AGENT_HTTP}${raw}`;
  return null;
}

export async function postTts(text: string): Promise<void> {
  if (!text.trim()) return;
  try {
    await fetch(`${AGENT_HTTP}/api/kid/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
  } catch {
    // Offline/dev safe no-op
  }
}

export function speakBrowserTts(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.94;
    u.pitch = 1.08;
    window.speechSynthesis.speak(u);
  } catch {
    // Ignore speech synthesis errors in headless browsers
  }
}

export function stopBrowserTts(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}

export async function fetchBootstrap(): Promise<KidBootstrapResponse | null> {
  try {
    const res = await fetch(`${AGENT_HTTP}/api/kid/bootstrap`);
    if (!res.ok) return null;
    return (await res.json()) as KidBootstrapResponse;
  } catch {
    return null;
  }
}

export async function fetchDeskFiles(folder?: DeskFolder): Promise<{ files: DeskFileEntry[]; offline: boolean }> {
  try {
    const qs = folder && folder !== 'Desktop' ? `?folder=${encodeURIComponent(folder)}` : '';
    const res = await fetch(`${AGENT_HTTP}/api/kid/files${qs}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const files: DeskFileEntry[] = Array.isArray(data) ? data : (data.files ?? []);
    return { files, offline: false };
  } catch {
    const fallback =
      folder && folder !== 'Desktop'
        ? FALLBACK_DESK_FILES.filter((f) => f.folder === folder)
        : FALLBACK_DESK_FILES;
    return { files: fallback, offline: true };
  }
}

export async function fetchDeskDocContent(folder: DeskFolder, name: string, fallbackText?: string): Promise<string> {
  try {
    const res = await fetch(
      `${AGENT_HTTP}/desk-media/${encodeURIComponent(folder)}/${encodeURIComponent(name)}`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch {
    return fallbackText ?? '';
  }
}

export async function trashDeskFile(folder: DeskFolder, name: string): Promise<{ ok: boolean }> {
  try {
    const res = await fetch(`${AGENT_HTTP}/api/kid/files/trash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, name }),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export async function restoreDeskFile(name: string, targetFolder?: DeskFolder): Promise<{ ok: boolean }> {
  try {
    const res = await fetch(`${AGENT_HTTP}/api/kid/files/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(targetFolder ? { name, targetFolder } : { name }),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export interface KidMailResponse {
  contacts: MailContact[];
  messages: SanitizedMailCard[];
  unreadCount: number;
  offline?: boolean;
}

export async function fetchKidMail(): Promise<KidMailResponse> {
  try {
    const res = await fetch(`${AGENT_HTTP}/api/kid/mail`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Partial<KidMailResponse>;
    const contacts = Array.isArray(data.contacts) ? data.contacts : FALLBACK_CONTACTS;
    const messages = Array.isArray(data.messages) ? data.messages : [];
    const unreadCount =
      typeof data.unreadCount === 'number'
        ? data.unreadCount
        : messages.filter((m) => m.direction === 'inbound' && !m.readByKid).length;
    return { contacts, messages, unreadCount, offline: false };
  } catch {
    return {
      contacts: FALLBACK_CONTACTS,
      messages: FALLBACK_MESSAGES,
      unreadCount: FALLBACK_MESSAGES.filter((m) => m.direction === 'inbound' && !m.readByKid).length,
      offline: true,
    };
  }
}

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
  displayName: 'Sparky',
  avatarUrl: '/assets/avatar-grokbot-pal.jpg',
  economyTier: 'learn',
  remainingThisHour: 20,
  maxMessagesPerHour: 20,
  isThinking: false,
  bedtimeLocked: false,
  messages: [
    {
      id: 'welcome-sparky-1',
      role: 'bot',
      textSanitized:
        "Hi Explorer! I'm Sparky, your safe curiosity buddy! Ask me about space rockets, silly dinosaurs, fun math riddles, or let's dream up a story together!",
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
    messages: Array.isArray(raw.messages) ? raw.messages : base.messages,
    suggestedReplies: Array.isArray(raw.suggestedReplies) ? raw.suggestedReplies : base.suggestedReplies,
    starterPrompts:
      Array.isArray(raw.starterPrompts) && raw.starterPrompts.length > 0 ? raw.starterPrompts : DEFAULT_GROKBOT_STARTERS,
  };
}

export async function fetchGrokbotState(): Promise<{ state: GrokbotKidState; offline: boolean }> {
  try {
    const res = await fetch(`${AGENT_HTTP}/api/kid/grokbot/state`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Partial<GrokbotKidState>;
    return { state: normalizeGrokbotState(data), offline: false };
  } catch {
    return { state: FALLBACK_GROKBOT_STATE, offline: true };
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
}): Promise<GrokbotSendResult> {
  try {
    const res = await fetch(`${AGENT_HTTP}/api/kid/grokbot/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Could not reach Sparky (HTTP ${res.status})`,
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
    const res = await fetch(`${AGENT_HTTP}/api/kid/grokbot/interrupt`, {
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

export interface StorySaveResult {
  ok: boolean;
  savedName: string;
  authorBonusAwarded: boolean;
  balance?: number;
  reason?: string;
  offline?: boolean;
}

export async function saveKidStory(
  folder: 'My Stories' | 'School',
  filename: string,
  content: string
): Promise<StorySaveResult> {
  const cleanName = filename.trim() || 'MY_STORY';
  const normalized = cleanName.toUpperCase().endsWith('.DOC') ? cleanName.toUpperCase() : `${cleanName.toUpperCase()}.DOC`;
  try {
    const res = await fetch(`${AGENT_HTTP}/api/kid/story/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, filename: normalized, content }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      ok: true,
      savedName: data.savedName ?? normalized,
      authorBonusAwarded: Boolean(data.authorBonusAwarded),
      balance: typeof data.balance === 'number' ? data.balance : undefined,
      reason: data.reason,
      offline: false,
    };
  } catch {
    return {
      ok: false,
      savedName: normalized,
      authorBonusAwarded: false,
      offline: true,
    };
  }
}
