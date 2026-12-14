import type {
  AppManifest,
  DeskFileEntry,
  DeskFolder,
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
