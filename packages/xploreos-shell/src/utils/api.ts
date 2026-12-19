import { adminUrlFor, preferHttpsAdminUrl, type DeviceTlsInfo } from '@xploreos/shared';
import type {
  AppManifest,
  ChildProfile,
  DeskFileEntry,
  DeskFolder,
  DeviceControlsState,
  GrokbotKidState,
  GrokbotStarterPrompt,
  KidBootstrapResponse,
  MailContact,
  PickerProfile,
  SanitizedMailCard,
  ScreenTimeGrantKind,
  ScreenTimeStatus,
  SystemPolicies,
  WifiNetwork,
} from '@xploreos/shared';

export const AGENT_HTTP = 'http://127.0.0.1:4000';
export const AGENT_WS = 'ws://127.0.0.1:4000/ws';

let shellProfileId: string | null = null;

export function setShellProfileId(profileId: string | null): void {
  shellProfileId = profileId;
}

export function agentFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (shellProfileId) headers.set('x-xplore-profile', shellProfileId);
  return fetch(input, { ...init, headers });
}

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
    subjects: ['math'],
    gradePacks: ['K', '1'],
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
    gradePacks: ['K', '1'],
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
    gradePacks: ['K', '1'],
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
    subtitle: 'Key Garden, Word Wagon, and Mac shortcuts',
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
    await agentFetch(`${AGENT_HTTP}/api/kid/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
  } catch {
    // Offline/dev safe no-op
  }
}

export function speakBrowserTts(text: string, volume = 1): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
  const gain = Math.max(0, Math.min(1, volume));
  if (!(gain > 0)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.94;
    u.pitch = 1.08;
    u.volume = gain;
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
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/bootstrap`);
    if (!res.ok) return null;
    return (await res.json()) as KidBootstrapResponse;
  } catch {
    return null;
  }
}

export async function fetchDeskFiles(folder?: DeskFolder): Promise<{ files: DeskFileEntry[]; offline: boolean }> {
  try {
    const qs = folder && folder !== 'Desktop' ? `?folder=${encodeURIComponent(folder)}` : '';
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files${qs}`);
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
    const res = await agentFetch(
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
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/trash`, {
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
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/restore`, {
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
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/mail`);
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
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/grokbot/state`);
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
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/grokbot/send`, {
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
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/story/save`, {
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

export const FALLBACK_WIFI_NETWORKS: WifiNetwork[] = [
  { ssid: 'Home-WiFi-5G', signal: 88, security: 'WPA2', active: true },
  { ssid: 'Home-WiFi-Guest', signal: 64, security: 'WPA2', active: false },
  { ssid: 'Clubhouse-Hotspot', signal: 42, security: 'WPA3', active: false },
];

export const FALLBACK_DEVICE_CONTROLS: DeviceControlsState = {
  volumePercent: 60,
  muted: false,
  maxVolumePercent: DEFAULT_POLICIES.maxVolumePercent,
  brightnessPercent: 85,
  keyboardBacklightPercent: 40,
  wifiEnabled: true,
  wifiConnected: true,
  wifiSsid: 'Home-WiFi-5G',
  wifiSignal: 88,
  batteryPresent: true,
  batteryPercent: 84,
  batteryStatus: 'charging',
  acConnected: true,
  batteryTimeRemainingMinutes: 28,
  lanIp: '127.0.0.1',
  adminUrl: adminUrlFor('127.0.0.1'),
  mode: 'mock',
  pinProtected: true,
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function normalizeDeviceControls(
  raw: Partial<DeviceControlsState> | { controls?: Partial<DeviceControlsState> } | null | undefined,
  base: DeviceControlsState = FALLBACK_DEVICE_CONTROLS
): DeviceControlsState {
  if (!raw || typeof raw !== 'object') return base;
  const candidate =
    'controls' in raw && raw.controls && typeof raw.controls === 'object'
      ? raw.controls
      : (raw as Partial<DeviceControlsState>);

  const maxVolumePercent = clampInt(candidate.maxVolumePercent, 0, 100, base.maxVolumePercent);
  const volumePercent = clampInt(candidate.volumePercent, 0, maxVolumePercent, Math.min(base.volumePercent, maxVolumePercent));
  const brightnessPercent = clampInt(candidate.brightnessPercent, 15, 100, base.brightnessPercent);
  const keyboardBacklightPercent = clampInt(candidate.keyboardBacklightPercent, 0, 100, base.keyboardBacklightPercent);
  const wifiSignal = clampInt(candidate.wifiSignal, 0, 100, base.wifiSignal);
  const lanIp =
    candidate.lanIp === null
      ? null
      : typeof candidate.lanIp === 'string' && candidate.lanIp.trim()
        ? candidate.lanIp.trim()
        : base.lanIp;

  return {
    volumePercent,
    muted: typeof candidate.muted === 'boolean' ? candidate.muted : base.muted,
    maxVolumePercent,
    brightnessPercent,
    keyboardBacklightPercent,
    wifiEnabled: typeof candidate.wifiEnabled === 'boolean' ? candidate.wifiEnabled : base.wifiEnabled,
    wifiConnected: typeof candidate.wifiConnected === 'boolean' ? candidate.wifiConnected : base.wifiConnected,
    wifiSsid:
      candidate.wifiSsid === null
        ? null
        : typeof candidate.wifiSsid === 'string'
          ? candidate.wifiSsid
          : base.wifiSsid,
    wifiSignal,
    batteryPresent:
      typeof candidate.batteryPresent === 'boolean' ? candidate.batteryPresent : base.batteryPresent,
    batteryPercent:
      candidate.batteryPercent === null
        ? null
        : typeof candidate.batteryPercent === 'number' && Number.isFinite(candidate.batteryPercent)
          ? clampInt(candidate.batteryPercent, 0, 100, base.batteryPercent ?? 84)
          : base.batteryPercent,
    batteryStatus:
      candidate.batteryStatus === 'charging' ||
      candidate.batteryStatus === 'discharging' ||
      candidate.batteryStatus === 'full' ||
      candidate.batteryStatus === 'not_charging' ||
      candidate.batteryStatus === 'unknown'
        ? candidate.batteryStatus
        : base.batteryStatus,
    acConnected: typeof candidate.acConnected === 'boolean' ? candidate.acConnected : base.acConnected,
    batteryTimeRemainingMinutes:
      candidate.batteryTimeRemainingMinutes === null
        ? null
        : typeof candidate.batteryTimeRemainingMinutes === 'number' &&
            Number.isFinite(candidate.batteryTimeRemainingMinutes)
          ? Math.max(0, Math.round(candidate.batteryTimeRemainingMinutes))
          : base.batteryTimeRemainingMinutes,
    lanIp,
    adminUrl: preferHttpsAdminUrl(
      typeof candidate.adminUrl === 'string' && candidate.adminUrl.trim()
        ? candidate.adminUrl.trim()
        : lanIp
          ? adminUrlFor(lanIp)
          : base.adminUrl,
      lanIp ?? '127.0.0.1'
    ),
    mode: candidate.mode === 'linux' ? 'linux' : 'mock',
    pinProtected: typeof candidate.pinProtected === 'boolean' ? candidate.pinProtected : base.pinProtected,
  };
}

function extractControlsPayload(json: Record<string, unknown>): DeviceControlsState | undefined {
  if (json.controls && typeof json.controls === 'object') {
    return normalizeDeviceControls(json.controls as Partial<DeviceControlsState>);
  }
  if (typeof json.volumePercent === 'number' || typeof json.brightnessPercent === 'number') {
    return normalizeDeviceControls(json as Partial<DeviceControlsState>);
  }
  return undefined;
}

export async function fetchDeviceControls(): Promise<{ controls: DeviceControlsState; offline: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Record<string, unknown>;
    const controls = extractControlsPayload(data) ?? FALLBACK_DEVICE_CONTROLS;
    return { controls, offline: false };
  } catch {
    return { controls: FALLBACK_DEVICE_CONTROLS, offline: true };
  }
}

export interface DeviceControlMutationResult {
  ok: boolean;
  controls?: DeviceControlsState;
  error?: string;
  unauthorized?: boolean;
  offline?: boolean;
}

export async function updateVolumeControl(payload: {
  volumePercent?: number;
  delta?: number;
  muted?: boolean;
}): Promise<DeviceControlMutationResult> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/volume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Volume update failed (HTTP ${res.status})`,
        offline: false,
      };
    }
    return {
      ok: true,
      controls: extractControlsPayload(json),
      offline: false,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function updateBrightnessControl(payload: {
  brightnessPercent?: number;
  delta?: number;
  keyboardBacklightPercent?: number;
  keyboardDelta?: number;
}): Promise<DeviceControlMutationResult> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/brightness`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Brightness update failed (HTTP ${res.status})`,
        offline: false,
      };
    }
    return {
      ok: true,
      controls: extractControlsPayload(json),
      offline: false,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function verifyParentPin(pin: string): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  const cleanPin = pin.trim();
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/parent-unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: cleanPin }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : 'Incorrect Parent PIN. Please try again.',
        offline: false,
      };
    }
    return { ok: true, offline: false };
  } catch {
    return { ok: false, error: 'XploreOS could not check the Parent PIN.', offline: true };
  }
}

export async function scanWifiNetworks(
  pin: string
): Promise<{ ok: boolean; networks: WifiNetwork[]; error?: string; unauthorized?: boolean; offline?: boolean }> {
  const cleanPin = pin.trim();
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/wifi/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: cleanPin }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 403 || res.status === 401) {
      return {
        ok: false,
        networks: [],
        unauthorized: true,
        error: typeof json.error === 'string' ? json.error : 'Parent PIN required to scan Wi-Fi.',
        offline: false,
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        networks: [],
        error: typeof json.error === 'string' ? json.error : `Wi-Fi scan failed (HTTP ${res.status})`,
        offline: false,
      };
    }
    const rawNetworks = Array.isArray(json.networks) ? json.networks : [];
    const networks: WifiNetwork[] = rawNetworks
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        ssid: typeof item.ssid === 'string' ? item.ssid : '',
        signal: clampInt(item.signal, 0, 100, 50),
        security: typeof item.security === 'string' && item.security.trim() ? item.security : 'WPA2',
        active: Boolean(item.active),
      }))
      .filter((n) => n.ssid.length > 0);
    return { ok: true, networks, offline: false };
  } catch {
    return { ok: false, networks: [], unauthorized: true, error: 'Parent PIN required.', offline: true };
  }
}

export async function connectWifiNetwork(
  pin: string,
  ssid: string,
  password?: string
): Promise<DeviceControlMutationResult> {
  const cleanPin = pin.trim();
  try {
    const body: { pin: string; ssid: string; password?: string } = { pin: cleanPin, ssid };
    if (password && password.length > 0) {
      body.password = password;
    }
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/wifi/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 403 || res.status === 401) {
      return {
        ok: false,
        unauthorized: true,
        error: typeof json.error === 'string' ? json.error : 'Parent PIN required to change Wi-Fi.',
        offline: false,
      };
    }
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Could not connect to ${ssid} (HTTP ${res.status})`,
        offline: false,
      };
    }
    return {
      ok: true,
      controls: extractControlsPayload(json),
      offline: false,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function toggleWifiRadio(pin: string, enabled: boolean): Promise<DeviceControlMutationResult> {
  const cleanPin = pin.trim();
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/wifi/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: cleanPin, enabled }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 403 || res.status === 401) {
      return {
        ok: false,
        unauthorized: true,
        error: typeof json.error === 'string' ? json.error : 'Parent PIN required to toggle Wi-Fi.',
        offline: false,
      };
    }
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Could not toggle Wi-Fi (HTTP ${res.status})`,
        offline: false,
      };
    }
    return {
      ok: true,
      controls: extractControlsPayload(json),
      offline: false,
    };
  } catch {
    return { ok: false, offline: true };
  }
}

export interface ParentUnlockResult {
  ok: boolean;
  token?: string;
  mustChangePin?: boolean;
  error?: string;
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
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

export async function unlockParent(pin: string): Promise<ParentUnlockResult> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const json = await readJson(res);
    if (res.status === 409 || json.mustChangePin) {
      return { ok: false, mustChangePin: true, error: 'Choose a new Parent PIN' };
    }
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Incorrect Parent PIN' };
    }
    return { ok: true, token: String(json.token ?? '') };
  } catch {
    return { ok: false, error: 'XploreOS could not check the Parent PIN.' };
  }
}

export async function setFirstParentPin(newPin: string): Promise<ParentUnlockResult> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/pin/first-run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPin }),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not save the Parent PIN' };
    }
    return { ok: true, token: String(json.token ?? '') };
  } catch {
    return { ok: false, error: 'XploreOS could not save the Parent PIN.' };
  }
}

export async function extendChildTime(
  token: string,
  profileId: string,
  kind: ScreenTimeGrantKind,
  source: 'shell_override' | 'parent_mode' = 'shell_override'
): Promise<{ ok: boolean; error?: string; screenTime?: ScreenTimeStatus; clamped?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/children/${encodeURIComponent(profileId)}/extend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-parent-token': token },
      body: JSON.stringify({ token, kind, source }),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not add minutes' };
    }
    return { ok: true, screenTime: json.screenTime as ScreenTimeStatus | undefined, clamped: Boolean(json.clamped) };
  } catch {
    return { ok: false, error: 'XploreOS could not add minutes.' };
  }
}

export interface ParentOverview {
  children: Array<ChildProfile & { screenTime?: ScreenTimeStatus; balance?: number }>;
  apps: AppManifest[];
  quarantine: Array<{
    id: string;
    subjectPlain: string;
    reason: string;
    childName?: string;
    profileId?: string;
    status: string;
  }>;
  policies: SystemPolicies;
  tls?: DeviceTlsInfo;
}

export async function fetchParentOverview(token: string): Promise<ParentOverview | null> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/overview`, {
      headers: { 'x-parent-token': token },
    });
    if (!res.ok) return null;
    const json = await readJson(res);
    return {
      children: Array.isArray(json.children) ? (json.children as ParentOverview['children']) : [],
      apps: Array.isArray(json.apps) ? (json.apps as AppManifest[]) : [],
      quarantine: Array.isArray(json.quarantine) ? (json.quarantine as ParentOverview['quarantine']) : [],
      policies: (json.policies as SystemPolicies) ?? {
        bedtimeStart: '20:00',
        bedtimeEnd: '07:00',
        maxVolumePercent: 75,
        dailyScreenLimitMinutes: 90,
      },
      tls: json.tls && typeof json.tls === 'object' ? (json.tls as DeviceTlsInfo) : undefined,
    };
  } catch {
    return null;
  }
}

export async function parentJson(
  token: string,
  path: string,
  method: string,
  body?: unknown
): Promise<{ ok: boolean; error?: string; json: Record<string, unknown> }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-parent-token': token },
      body: body === undefined ? undefined : JSON.stringify({ ...(body as object), token }),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Request failed', json };
    }
    return { ok: true, json };
  } catch {
    return { ok: false, error: 'XploreOS could not save that.', json: {} };
  }
}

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
