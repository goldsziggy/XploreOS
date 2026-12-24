import { adminUrlFor, preferHttpsAdminUrl, type DeviceTlsInfo } from '@xploreos/shared';
import type {
  ActivePlaySession,
  AgeTheme,
  AppManifest,
  ChildActiveSurface,
  ChildProfile,
  DeskFileEntry,
  DeskFolder,
  DeviceControlsState,
  DictationState,
  EducationCenterSnapshot,
  EducationGradeBand,
  EducationSubjectSlug,
  EmuBrowserCatalogItem,
  EmuBrowserCatalogResponse,
  EmuBrowserConsoleId,
  EmuBrowserInstallRequest,
  EmuBrowserInstallResult,
  GamePackageSpec,
  GameProgressSummary,
  GameSaveSlot,
  GamepadsState,
  GrokbotBotCreateInput,
  GrokbotBotUpdateInput,
  GrokbotChildAssignment,
  GrokbotConfig,
  GrokbotKidState,
  GrokbotMessage,
  GrokbotRemoteAgent,
  GrokbotSessionStatus,
  GrokbotSkill,
  GrokbotStarterPrompt,
  GrokbotTestPromptResult,
  GrokbotThread,
  KidBootstrapResponse,
  KidPracticeQuotaStatus,
  KidPracticeRequest,
  MailContact,
  PickerProfile,
  RewardRedemption,
  RewardStoreItem,
  RewardStoreSnapshot,
  SanitizedMailCard,
  ScreenTimeGrantKind,
  ScreenTimeStatus,
  SystemPolicies,
  SystemTelemetry,
  TailscaleStatus,
  ThermalProfile,
  ThermalTelemetry,
  UnifiedWindowEntry,
  VisualTheme,
  WifiNetwork,
  WorksheetDocument,
} from '@xploreos/shared';

function resolveAgentOrigin(): { http: string; ws: string } {
  if (typeof window !== 'undefined' && window.location) {
    const { protocol, hostname, port, origin, host } = window.location;
    const isHttp = protocol === 'http:' || protocol === 'https:';
    const isLocalHost = hostname === '127.0.0.1' || hostname === 'localhost';
    const isViteDev = port === '5173' || port === '1420';
    if (isHttp && isLocalHost && !isViteDev) {
      const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
      return { http: origin, ws: `${wsProto}//${host}/ws` };
    }
  }
  return { http: 'http://127.0.0.1:4000', ws: 'ws://127.0.0.1:4000/ws' };
}

const RESOLVED_AGENT = resolveAgentOrigin();
export const AGENT_HTTP = RESOLVED_AGENT.http;
export const AGENT_WS = RESOLVED_AGENT.ws;

let shellProfileId: string | null = null;

export function setShellProfileId(profileId: string | null): void {
  shellProfileId = profileId;
}

export function agentFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (shellProfileId) headers.set('x-xplore-profile', shellProfileId);
  let signal = init?.signal;
  if (!signal && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    const isLongRunning =
      /\/(worksheets\/(generate|ingest)|worksheets\/[^/?]+\/(refine|generate-followup|clone)|education-center\/practice|mcp\/|curriculum\/|grokbot\/)/i.test(
        input
      );
    signal = AbortSignal.timeout(isLongRunning ? 90_000 : 15_000);
  }
  return fetch(input, { ...init, headers, signal });
}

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
];

export const FALLBACK_DESK_FILES: DeskFileEntry[] = [
  {
    name: 'THE_SECRET_TREEHOUSE.DOC',
    folder: 'My Stories',
    subpath: '',
    isDirectory: false,
    extension: '.DOC',
    sizeBytes: 248,
    updatedAt: new Date().toISOString(),
    previewText:
      'THE SECRET TREEHOUSE\n\nMy dad and I are building a secret treehouse in the big oak tree at the edge of the forest. We hauled up three thick wood boards, a bucket of nails, and a rope ladder.\n\nWe made a lookout window facing the stream where birds drink. Soon we will add a flag and a secret code so only friends can come inside.',
  },
  {
    name: 'TREEHOUSE.PNG',
    folder: 'My Art',
    subpath: '',
    isDirectory: false,
    extension: '.PNG',
    sizeBytes: 12400,
    updatedAt: new Date().toISOString(),
    previewImageUrl: '/assets/card-lunchbox-lab.jpg',
  },
  {
    name: 'BADGER.PNG',
    folder: 'My Art',
    subpath: '',
    isDirectory: false,
    extension: '.PNG',
    sizeBytes: 14200,
    updatedAt: new Date().toISOString(),
    previewImageUrl: '/assets/card-spell-o-matic.jpg',
  },
  {
    name: 'SUNNY_POND.PNG',
    folder: 'My Art',
    subpath: '',
    isDirectory: false,
    extension: '.PNG',
    sizeBytes: 11800,
    updatedAt: new Date().toISOString(),
    previewImageUrl: '/assets/card-bug-bot-clock.jpg',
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

// ============================================================
// Unified Single-Channel TTS Controller (Zero Double/Triple Speech)
// ============================================================

interface SpeechAudioState {
  muted: boolean;
  volumePercent: number;
  mode: 'linux' | 'mock';
}

let speechAudioState: SpeechAudioState = {
  muted: false,
  volumePercent: 65,
  mode: 'mock',
};

let activeSpeechToken = 0;
let activeSpeechTimers: number[] = [];

export function setSpeechAudioState(next: Partial<SpeechAudioState>): void {
  speechAudioState = {
    ...speechAudioState,
    ...next,
  };
}

function clearSpeechTimers(): void {
  for (const id of activeSpeechTimers) {
    window.clearTimeout(id);
  }
  activeSpeechTimers = [];
}

export function stopAllSpeech(): void {
  activeSpeechToken += 1;
  clearSpeechTimers();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speech synthesis errors
    }
  }
}

export interface SpeakTextOptions {
  /** Called with 0-based word index as words are spoken */
  onWord?: (wordIndex: number) => void;
  /** Called with 0-based sentence index when `sentences` are provided */
  sentences?: string[];
  onSentence?: (sentenceIndex: number) => void;
  /** Called when playback completes or is superseded */
  onEnd?: () => void;
  /** Override gain (0..1); defaults to deviceControls volume */
  volume?: number;
}

/**
 * Single-channel speech controller:
 * - On Linux appliance (`mode === 'linux'`), dispatches ONLY to `POST /api/kid/tts` (piper-tts / ElevenLabs)
 *   and drives highlight progression cleanly without firing `window.speechSynthesis`.
 * - In local browser/mock mode, speaks ONLY via `window.speechSynthesis` (never calling `postTts` simultaneously).
 * - Always cancels prior speech first so overlapping voices never happen.
 */
export function speakText(text: string, opts: SpeakTextOptions = {}): Promise<void> {
  const clean = text.trim();
  stopAllSpeech();
  if (!clean) {
    opts.onEnd?.();
    return Promise.resolve();
  }
  if (speechAudioState.muted || speechAudioState.volumePercent <= 0) {
    opts.onEnd?.();
    return Promise.resolve();
  }

  const token = activeSpeechToken;
  const words = clean.split(/\s+/).filter(Boolean);
  const sentences = opts.sentences && opts.sentences.length > 0 ? opts.sentences : null;

  const scheduleTimedProgression = (onComplete: () => void) => {
    if (sentences) {
      let elapsed = 0;
      sentences.forEach((sentence, idx) => {
        const wCount = Math.max(1, sentence.split(/\s+/).filter(Boolean).length);
        const dur = Math.max(1100, Math.min(4800, wCount * 330));
        const t = window.setTimeout(() => {
          if (token !== activeSpeechToken) return;
          opts.onSentence?.(idx);
        }, elapsed);
        activeSpeechTimers.push(t);
        elapsed += dur;
      });
      const doneTimer = window.setTimeout(() => {
        if (token !== activeSpeechToken) return;
        onComplete();
      }, elapsed + 220);
      activeSpeechTimers.push(doneTimer);
      return;
    }

    if (opts.onWord && words.length > 0) {
      words.forEach((_, idx) => {
        const t = window.setTimeout(() => {
          if (token !== activeSpeechToken) return;
          opts.onWord?.(idx);
        }, idx * 320);
        activeSpeechTimers.push(t);
      });
    }
    const totalMs = Math.max(900, Math.min(12000, words.length * 320 + 350));
    const doneTimer = window.setTimeout(() => {
      if (token !== activeSpeechToken) return;
      onComplete();
    }, totalMs);
    activeSpeechTimers.push(doneTimer);
  };

  const speakViaBrowser = (resolve: () => void) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      scheduleTimedProgression(() => {
        opts.onEnd?.();
        resolve();
      });
      return;
    }

    const gain = Math.max(
      0,
      Math.min(1, opts.volume ?? (speechAudioState.mode === 'linux' ? 1 : speechAudioState.volumePercent / 100))
    );
    if (gain <= 0) {
      opts.onEnd?.();
      resolve();
      return;
    }

    if (sentences) {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearSpeechTimers();
        if (token === activeSpeechToken) opts.onEnd?.();
        resolve();
      };

      const speakSentenceIdx = (idx: number) => {
        if (token !== activeSpeechToken || idx >= sentences.length) {
          finish();
          return;
        }
        opts.onSentence?.(idx);
        const line = sentences[idx];
        const estMs = Math.max(1200, Math.min(5200, line.split(/\s+/).filter(Boolean).length * 360));
        let advanced = false;
        const advance = () => {
          if (advanced || token !== activeSpeechToken) return;
          advanced = true;
          clearSpeechTimers();
          speakSentenceIdx(idx + 1);
        };
        activeSpeechTimers.push(window.setTimeout(advance, estMs + 600));
        try {
          window.speechSynthesis.cancel();
          const utt = new SpeechSynthesisUtterance(line);
          utt.rate = 0.94;
          utt.pitch = 1.04;
          utt.volume = gain;
          utt.onend = () => {
            activeSpeechTimers.push(window.setTimeout(advance, 120));
          };
          utt.onerror = () => {
            activeSpeechTimers.push(window.setTimeout(advance, Math.min(estMs, 1400)));
          };
          window.speechSynthesis.speak(utt);
        } catch {
          // Safety timer advances cleanly
        }
      };
      speakSentenceIdx(0);
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearSpeechTimers();
      if (token === activeSpeechToken) opts.onEnd?.();
      resolve();
    };

    // Fallback timers in case headless browser lacks speech voices/boundary events
    scheduleTimedProgression(finish);

    try {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(clean);
      utt.rate = 0.94;
      utt.pitch = 1.04;
      utt.volume = gain;
      if (opts.onWord && words.length > 0) {
        utt.onboundary = (ev) => {
          if (token !== activeSpeechToken) return;
          if (ev.name === 'word') {
            clearSpeechTimers();
            const prefix = clean.slice(0, ev.charIndex);
            const wordIndex = prefix.trim() ? prefix.trim().split(/\s+/).length : 0;
            opts.onWord?.(Math.min(words.length - 1, wordIndex));
          }
        };
      }
      utt.onend = finish;
      utt.onerror = () => {
        // Keep fallback timer running if speechSynthesis fails immediately
      };
      window.speechSynthesis.speak(utt);
    } catch {
      // Fallback progression already scheduled
    }
  };

  return new Promise<void>((resolve) => {
    if (speechAudioState.mode === 'linux') {
      void agentFetch(`${AGENT_HTTP}/api/kid/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean }),
      })
        .then((res) => {
          if (token !== activeSpeechToken) {
            resolve();
            return;
          }
          if (res.ok) {
            scheduleTimedProgression(() => {
              opts.onEnd?.();
              resolve();
            });
          } else {
            speakViaBrowser(resolve);
          }
        })
        .catch(() => {
          if (token !== activeSpeechToken) {
            resolve();
            return;
          }
          speakViaBrowser(resolve);
        });
      return;
    }

    speakViaBrowser(resolve);
  });
}

export async function postTts(text: string): Promise<void> {
  await speakText(text);
}

export function speakBrowserTts(text: string, volume?: number): void {
  void speakText(text, { volume });
}

export function stopBrowserTts(): void {
  stopAllSpeech();
}

/**
 * Checks whether a DOM node is a visible, enabled, editable text target.
 */
export function isEditableElement(el: Element | null | undefined): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement) || !el.isConnected) return false;
  if (el.offsetParent === null && window.getComputedStyle(el).position !== 'fixed') return false;
  if (el instanceof HTMLTextAreaElement) {
    return !el.disabled && !el.readOnly;
  }
  if (el instanceof HTMLInputElement) {
    if (el.disabled || el.readOnly) return false;
    const nonTextTypes = new Set([
      'button',
      'checkbox',
      'color',
      'file',
      'hidden',
      'image',
      'radio',
      'range',
      'reset',
      'submit',
    ]);
    return !nonTextTypes.has((el.type || 'text').toLowerCase());
  }
  return Boolean(el.isContentEditable);
}

/**
 * Cleanly inserts dictated text at the active caret/selection of the focused
 * (or resolved fallback) <input>, <textarea>, or [contenteditable] element,
 * using the native prototype value setter and dispatching a genuine InputEvent
 * so React 18 controlled inputs update reliably across every app.
 */
export function insertTextIntoActiveElement(
  rawText: string,
  fallbackTarget?: HTMLElement | null
): boolean {
  const text = rawText.trim();
  if (!text || typeof document === 'undefined') return false;

  const activeEl = document.activeElement as HTMLElement | null;
  const target: HTMLElement | null = isEditableElement(activeEl)
    ? activeEl
    : isEditableElement(fallbackTarget)
      ? fallbackTarget
      : null;

  if (!target) return false;

  if (document.activeElement !== target) {
    try {
      target.focus({ preventScroll: false });
    } catch {
      target.focus();
    }
  }

  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    if (target.disabled || target.readOnly) return false;
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? target.value.length;
    const before = target.value.slice(0, start);
    const after = target.value.slice(end);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before) && !/^[.,!?;:]/.test(text);
    const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
    const inserted = `${needsLeadingSpace ? ' ' : ''}${text}${needsTrailingSpace ? ' ' : ''}`;
    const nextValue = `${before}${inserted}${after}`;

    const proto = target instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(target, nextValue);
    } else {
      target.value = nextValue;
    }

    const nextCaret = before.length + inserted.length;
    try {
      target.setSelectionRange(nextCaret, nextCaret);
    } catch {
      // Some input types don't support setSelectionRange
    }

    try {
      target.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: false,
          data: inserted,
          inputType: 'insertText',
        })
      );
    } catch {
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  if (target.isContentEditable) {
    const sel = window.getSelection();
    if (sel) {
      let range: Range;
      if (sel.rangeCount > 0 && target.contains(sel.anchorNode)) {
        range = sel.getRangeAt(0);
      } else {
        range = document.createRange();
        range.selectNodeContents(target);
        range.collapse(false);
      }
      range.deleteContents();
      const node = document.createTextNode(`${text} `);
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      try {
        target.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            cancelable: false,
            data: `${text} `,
            inputType: 'insertText',
          })
        );
      } catch {
        target.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return true;
    }
  }

  return false;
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

export async function fetchDeskFiles(
  folder?: DeskFolder,
  subpath?: string
): Promise<{ files: DeskFileEntry[]; offline: boolean }> {
  try {
    const params = new URLSearchParams();
    if (folder && folder !== 'Desktop') params.set('folder', folder);
    if (subpath && subpath.trim()) params.set('subpath', subpath.trim());
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files${qs}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rawFiles: DeskFileEntry[] = Array.isArray(data) ? data : (data.files ?? []);
    const files = rawFiles.map((f) => ({
      ...f,
      subpath: f.subpath ?? '',
      isDirectory: Boolean(f.isDirectory || f.extension === 'DIR'),
    }));
    return { files, offline: false };
  } catch {
    const fallback =
      folder && folder !== 'Desktop'
        ? FALLBACK_DESK_FILES.filter((f) => f.folder === folder && (f.subpath ?? '') === (subpath ?? ''))
        : FALLBACK_DESK_FILES;
    return { files: fallback, offline: true };
  }
}

export async function fetchDeskDocContent(
  folder: DeskFolder,
  name: string,
  fallbackText?: string,
  subpath?: string
): Promise<string> {
  try {
    const cleanSub = (subpath ?? '').replace(/^\/+|\/+$/g, '');
    const subSegment = cleanSub
      ? `${cleanSub.split('/').map((s) => encodeURIComponent(s)).join('/')}/`
      : '';
    const res = await agentFetch(
      `${AGENT_HTTP}/desk-media/${encodeURIComponent(folder)}/${subSegment}${encodeURIComponent(name)}`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch {
    return fallbackText ?? '';
  }
}

export async function createDeskFolder(
  folder: DeskFolder,
  name: string,
  subpath?: string
): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/folder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, ...(subpath ? { subpath } : {}), name }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not create folder' };
    }
    return { ok: true };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function renameDeskEntry(
  folder: DeskFolder,
  oldName: string,
  newName: string,
  subpath?: string
): Promise<{ ok: boolean; name?: string; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/rename`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, ...(subpath ? { subpath } : {}), oldName, newName }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not rename item' };
    }
    return { ok: true, name: typeof json.name === 'string' ? json.name : newName };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function duplicateDeskEntry(
  folder: DeskFolder,
  name: string,
  subpath?: string
): Promise<{ ok: boolean; name?: string; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/duplicate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, ...(subpath ? { subpath } : {}), name }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Could not duplicate item' };
    }
    return { ok: true, name: typeof json.name === 'string' ? json.name : undefined };
  } catch {
    return { ok: false, offline: true };
  }
}

export interface DeskFileInfo {
  name: string;
  folder: DeskFolder;
  subpath?: string;
  isDirectory?: boolean;
  extension?: string;
  sizeBytes: number;
  createdAt?: string;
  updatedAt?: string;
  childCount?: number;
}

export async function fetchDeskFileInfo(
  folder: DeskFolder,
  name: string,
  subpath?: string
): Promise<DeskFileInfo | null> {
  try {
    const params = new URLSearchParams({ folder, name });
    if (subpath) params.set('subpath', subpath);
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/info?${params.toString()}`);
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, unknown>;
    const info = (json.info && typeof json.info === 'object' ? json.info : json) as DeskFileInfo;
    return info;
  } catch {
    return null;
  }
}

export async function trashDeskFile(
  folder: DeskFolder,
  name: string,
  subpath?: string
): Promise<{ ok: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/trash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, ...(subpath ? { subpath } : {}), name }),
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

export interface StorySaveResult {
  ok: boolean;
  savedName: string;
  authorBonusAwarded: boolean;
  balance?: number;
  reason?: string;
  offline?: boolean;
}

export interface SlideDeckSaveResult {
  ok: boolean;
  savedName: string;
  bonusAwarded: boolean;
  balance?: number;
  offline?: boolean;
}

export async function saveKidDeck(
  folder: 'My Stories' | 'School',
  filename: string,
  deckJson: string
): Promise<SlideDeckSaveResult> {
  const cleanName = filename.trim() || 'MY_SLIDES';
  const normalized = cleanName.toUpperCase().endsWith('.DECK') ? cleanName.toUpperCase() : `${cleanName.toUpperCase()}.DECK`;
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/slides/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, filename: normalized, content: deckJson }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      ok: true,
      savedName: data.savedName ?? normalized,
      bonusAwarded: Boolean(data.bonusAwarded),
      balance: typeof data.balance === 'number' ? data.balance : undefined,
      offline: false,
    };
  } catch {
    return {
      ok: false,
      savedName: normalized,
      bonusAwarded: false,
      offline: true,
    };
  }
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
  pin: string,
  parentToken?: string
): Promise<{ ok: boolean; networks: WifiNetwork[]; controls?: DeviceControlsState; error?: string; unauthorized?: boolean; offline?: boolean }> {
  const cleanPin = pin.trim();
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (parentToken) headers['x-parent-token'] = parentToken;
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/wifi/scan`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ pin: cleanPin, ...(parentToken ? { token: parentToken } : {}) }),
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
    return { ok: true, networks, controls: extractControlsPayload(json), offline: false };
  } catch {
    return { ok: false, networks: [], unauthorized: true, error: 'Parent PIN required.', offline: true };
  }
}

export async function connectWifiNetwork(
  pin: string,
  ssid: string,
  password?: string,
  parentToken?: string
): Promise<DeviceControlMutationResult> {
  const cleanPin = pin.trim();
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (parentToken) headers['x-parent-token'] = parentToken;
    const body: { pin: string; ssid: string; password?: string; token?: string } = { pin: cleanPin, ssid };
    if (password && password.length > 0) {
      body.password = password;
    }
    if (parentToken) {
      body.token = parentToken;
    }
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/wifi/connect`, {
      method: 'POST',
      headers,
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

export async function toggleWifiRadio(
  pin: string,
  enabled: boolean,
  parentToken?: string
): Promise<DeviceControlMutationResult> {
  const cleanPin = pin.trim();
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (parentToken) headers['x-parent-token'] = parentToken;
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/controls/wifi/toggle`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ pin: cleanPin, enabled, ...(parentToken ? { token: parentToken } : {}) }),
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

export interface ParentGrokbotSummary {
  config: GrokbotConfig;
  messageCount: number;
  recentMessages: GrokbotMessage[];
  activeCompanion?: GrokbotChildAssignment;
}

export interface ParentOverridesSummary {
  freeExploreMode: boolean;
  bedtimeOverrideUntilMs: number;
  unlockedSlugs: string[];
  pinLockedOut?: boolean;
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
  mustChangePin?: boolean;
  tls?: DeviceTlsInfo;
  grokbotSession?: GrokbotSessionStatus;
  grokbot?: ParentGrokbotSummary;
  systemTelemetry?: SystemTelemetry;
  thermal?: ThermalTelemetry;
  deviceControls?: DeviceControlsState;
  tailscale?: TailscaleStatus;
  frozenSession?: ActivePlaySession | null;
  overrides?: ParentOverridesSummary;
}

function extractGrokbotSession(json: Record<string, unknown>): GrokbotSessionStatus | undefined {
  if (json.session && typeof json.session === 'object') {
    return json.session as GrokbotSessionStatus;
  }
  if (typeof json.serviceState === 'string' && typeof json.authState === 'string') {
    return json as unknown as GrokbotSessionStatus;
  }
  return undefined;
}

function extractThermalTelemetry(json: Record<string, unknown>): ThermalTelemetry | undefined {
  if (json.thermal && typeof json.thermal === 'object') {
    return json.thermal as ThermalTelemetry;
  }
  if (typeof json.thermalProfile === 'string') {
    return json as unknown as ThermalTelemetry;
  }
  return undefined;
}

export async function fetchParentOverview(token: string): Promise<ParentOverview | null> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/overview`, {
      headers: { 'x-parent-token': token },
    });
    if (!res.ok) return null;
    const json = await readJson(res);
    const systemTelemetry =
      json.systemTelemetry && typeof json.systemTelemetry === 'object'
        ? (json.systemTelemetry as SystemTelemetry)
        : undefined;
    const thermal =
      json.thermal && typeof json.thermal === 'object'
        ? (json.thermal as ThermalTelemetry)
        : systemTelemetry?.thermal;
    return {
      children: Array.isArray(json.children) ? (json.children as ParentOverview['children']) : [],
      apps: Array.isArray(json.apps) ? (json.apps as AppManifest[]) : [],
      quarantine: Array.isArray(json.quarantine) ? (json.quarantine as ParentOverview['quarantine']) : [],
      policies: (json.policies as SystemPolicies) ?? DEFAULT_POLICIES,
      mustChangePin: typeof json.mustChangePin === 'boolean' ? json.mustChangePin : undefined,
      tls: json.tls && typeof json.tls === 'object' ? (json.tls as DeviceTlsInfo) : undefined,
      grokbotSession:
        json.grokbotSession && typeof json.grokbotSession === 'object'
          ? (json.grokbotSession as GrokbotSessionStatus)
          : undefined,
      grokbot:
        json.grokbot && typeof json.grokbot === 'object' ? (json.grokbot as ParentGrokbotSummary) : undefined,
      systemTelemetry,
      thermal,
      deviceControls:
        json.deviceControls && typeof json.deviceControls === 'object'
          ? normalizeDeviceControls(json.deviceControls as Partial<DeviceControlsState>)
          : undefined,
      tailscale:
        json.tailscale && typeof json.tailscale === 'object' ? (json.tailscale as TailscaleStatus) : undefined,
      frozenSession:
        json.frozenSession === null
          ? null
          : json.frozenSession && typeof json.frozenSession === 'object'
            ? (json.frozenSession as ActivePlaySession)
            : undefined,
      overrides:
        json.overrides && typeof json.overrides === 'object'
          ? (json.overrides as ParentOverridesSummary)
          : undefined,
    };
  } catch {
    return null;
  }
}

export async function parentJson(
  token: string,
  path: string,
  method: string,
  body?: unknown,
  timeoutMs?: number
): Promise<{ ok: boolean; error?: string; json: Record<string, unknown> }> {
  try {
    const headers: Record<string, string> = { 'x-parent-token': token };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const signal =
      timeoutMs && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(timeoutMs)
        : undefined;
    const res = await agentFetch(`${AGENT_HTTP}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify({ ...(body as object), token }),
      signal,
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

export interface ParentTerminalTicketResult {
  ok: boolean;
  wsUrl?: string;
  adminToken?: string;
  adminPort?: number;
  error?: string;
}

export async function fetchParentTerminalTicket(
  token: string,
  mode: 'gbot' | 'admin' = 'gbot'
): Promise<ParentTerminalTicketResult> {
  const res = await parentJson(token, '/api/kid/parent/terminal-ticket', 'POST', { mode }, 10_000);
  if (!res.ok) {
    return { ok: false, error: res.error ?? 'Could not open Parent CLI session' };
  }
  return {
    ok: true,
    wsUrl: typeof res.json.wsUrl === 'string' ? res.json.wsUrl : undefined,
    adminToken: typeof res.json.adminToken === 'string' ? res.json.adminToken : undefined,
    adminPort: typeof res.json.adminPort === 'number' ? res.json.adminPort : 8443,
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

export async function setParentThermalProfile(
  token: string,
  profile: ThermalProfile
): Promise<{ ok: boolean; thermal?: ThermalTelemetry; error?: string }> {
  const res = await parentJson(token, '/api/kid/parent/device/thermal-profile', 'POST', { profile });
  return {
    ok: res.ok,
    thermal: extractThermalTelemetry(res.json),
    error: res.error,
  };
}

export async function fetchParentEmuBrowserCatalog(
  token: string,
  opts?: {
    consoleId?: EmuBrowserConsoleId | 'all';
    q?: string;
    refresh?: boolean;
  }
): Promise<{ ok: boolean; catalog?: EmuBrowserCatalogResponse; error?: string }> {
  const params = new URLSearchParams();
  if (opts?.consoleId && opts.consoleId !== 'all') {
    params.set('console', opts.consoleId);
  }
  const trimmedQ = opts?.q?.trim();
  if (trimmedQ) {
    params.set('q', trimmedQ);
  }
  if (opts?.refresh) {
    params.set('refresh', '1');
  }
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await parentJson(token, `/api/kid/parent/emubrowser/catalog${qs}`, 'GET', undefined, 45_000);
  if (!res.ok) {
    return { ok: false, error: res.error ?? 'Could not load EmuBrowser catalog.' };
  }
  const raw = res.json;
  const items = Array.isArray(raw.items) ? (raw.items as EmuBrowserCatalogItem[]) : [];
  const catalog: EmuBrowserCatalogResponse = {
    consoles: Array.isArray(raw.consoles) ? (raw.consoles as EmuBrowserCatalogResponse['consoles']) : [],
    items,
    totalCount: typeof raw.totalCount === 'number' ? raw.totalCount : items.length,
    fetchedAt: typeof raw.fetchedAt === 'string' ? raw.fetchedAt : new Date().toISOString(),
    stale: Boolean(raw.stale),
    ...(typeof raw.error === 'string' && raw.error ? { error: raw.error } : {}),
  };
  return { ok: true, catalog };
}

export function getParentEmuBrowserCoverUrl(
  token: string,
  coverPath: string | null | undefined
): string | null {
  if (!coverPath) return null;
  const trimmed = coverPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/apps/') || trimmed.startsWith('/assets/')) {
    return resolveLoopbackUrl(trimmed);
  }
  const params = new URLSearchParams({ path: trimmed });
  if (token) params.set('token', token);
  return `${AGENT_HTTP}/api/kid/parent/emubrowser/cover?${params.toString()}`;
}

export async function installParentEmuBrowserGame(
  token: string,
  payload: EmuBrowserInstallRequest
): Promise<{ ok: boolean; result?: EmuBrowserInstallResult; error?: string }> {
  const res = await parentJson(token, '/api/kid/parent/emubrowser/install', 'POST', payload, 180_000);
  if (!res.ok) {
    return { ok: false, error: res.error ?? 'Could not install game offline.' };
  }
  return {
    ok: true,
    result: res.json as unknown as EmuBrowserInstallResult,
  };
}

export async function uninstallParentEmuBrowserGame(
  token: string,
  slug: string
): Promise<{ ok: boolean; slug?: string; error?: string }> {
  const res = await parentJson(token, '/api/kid/parent/emubrowser/uninstall', 'POST', { slug }, 20_000);
  if (!res.ok) {
    return { ok: false, error: res.error ?? 'Could not remove game.' };
  }
  return {
    ok: true,
    slug: typeof res.json.slug === 'string' ? res.json.slug : slug,
  };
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

// ============================================================
// v0.3 Unified Windowing, System Telemetry, Dictation & Overrides
// ============================================================

export async function fetchExternalWindows(): Promise<{
  windows: UnifiedWindowEntry[];
  activeWorkspace: number;
  offline: boolean;
}> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/windows`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await readJson(res);
    const windows = Array.isArray(json.windows) ? (json.windows as UnifiedWindowEntry[]) : [];
    const activeWorkspace = typeof json.activeWorkspace === 'number' ? json.activeWorkspace : 1;
    return { windows, activeWorkspace, offline: false };
  } catch {
    return { windows: [], activeWorkspace: 1, offline: true };
  }
}

export async function launchExternalWindow(slug: string): Promise<{ ok: boolean; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/windows/launch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug }),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : `Could not launch ${slug}` };
    }
    return { ok: true };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function focusExternalWindow(payload: {
  id?: string;
  workspace?: number;
  slug?: string;
}): Promise<{ ok: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/windows/focus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export async function closeExternalWindow(payload: {
  id?: string;
  pid?: number;
  slug?: string;
}): Promise<{ ok: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/windows/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export async function returnToHomeShell(): Promise<{ ok: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/windows/home`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

export const FALLBACK_TELEMETRY: SystemTelemetry = {
  hostname: 'xploreos.local',
  osVersion: 'XploreOS 0.3 · Fedora 45 Atomic (Sway)',
  bootcImage: 'ghcr.io/goldsziggy/xploreos:v0.3',
  hardwareModel: 'MacBookPro12,1 (Retina, 13-inch, Early 2015)',
  cpuModel: 'Intel Core i5-5257U @ 2.70GHz',
  cpuLoadPercent: 14,
  memoryUsedMb: 2140,
  memoryTotalMb: 8192,
  storageUsedGb: 34.2,
  storageTotalGb: 251,
  fanRpm: 1850,
  cpuTempC: 48,
  uptimeSeconds: 4620,
  displayWidth: 2560,
  displayHeight: 1600,
  displayScale: 2,
  batteryPercent: 94,
  batteryStatus: 'charging',
  batteryHealthPercent: 86,
  batteryCycleCount: 312,
  acConnected: true,
  wifiSsid: 'Home-WiFi-5G',
  lanIp: '192.168.1.156',
  tailscaleIp: null,
  tailscaleHostname: null,
  nftablesActive: true,
  kidAirgapVerified: true,
  activeWorkspace: 1,
};

export async function fetchSystemTelemetry(): Promise<{ telemetry: SystemTelemetry; offline: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/telemetry`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await readJson(res);
    const raw = (json.telemetry && typeof json.telemetry === 'object' ? json.telemetry : json) as Partial<SystemTelemetry>;
    return {
      telemetry: { ...FALLBACK_TELEMETRY, ...raw },
      offline: false,
    };
  } catch {
    return { telemetry: FALLBACK_TELEMETRY, offline: true };
  }
}

export const DEFAULT_DICTATION_STATE: DictationState = {
  status: 'idle',
  hotkey: 'right_cmd',
  mode: 'both',
  latched: false,
  level: 0,
  peakRms: 0,
  silentWarning: false,
  partialText: '',
  lastTranscript: '',
  engine: 'mock',
  engineReady: false,
  targetSurface: 'none',
  error: null,
};

export async function fetchDictationState(): Promise<DictationState> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/dictation/state`);
    if (!res.ok) return DEFAULT_DICTATION_STATE;
    const json = await readJson(res);
    const raw = (json.dictation && typeof json.dictation === 'object' ? json.dictation : json) as Partial<DictationState>;
    return { ...DEFAULT_DICTATION_STATE, ...raw };
  } catch {
    return DEFAULT_DICTATION_STATE;
  }
}

export async function startDictation(): Promise<{ ok: boolean; dictation?: DictationState; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/dictation/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const json = await readJson(res);
    if (!res.ok) return { ok: false };
    const rawState = json.dictation ?? json.state;
    const dictation =
      rawState && typeof rawState === 'object'
        ? { ...DEFAULT_DICTATION_STATE, ...(rawState as Partial<DictationState>) }
        : undefined;
    return { ok: true, dictation };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function stopDictation(): Promise<{
  ok: boolean;
  text?: string;
  transcriptId?: string;
  dictation?: DictationState;
  offline?: boolean;
}> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/dictation/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const json = await readJson(res);
    if (!res.ok) return { ok: false };
    const rawState = json.dictation ?? json.state;
    const dictation =
      rawState && typeof rawState === 'object'
        ? { ...DEFAULT_DICTATION_STATE, ...(rawState as Partial<DictationState>) }
        : undefined;
    const text = typeof json.text === 'string' ? json.text : '';
    const transcriptId = typeof json.transcriptId === 'string' ? json.transcriptId : undefined;
    return { ok: true, text, transcriptId, dictation };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function uploadDictationAudio(
  audioBase64: string,
  mimeType: string,
  opts?: { inject?: boolean }
): Promise<{ ok: boolean; text?: string; transcriptId?: string; error?: string; offline?: boolean }> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/dictation/audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64, mimeType, inject: Boolean(opts?.inject) }),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === 'string' ? json.error : 'Transcription failed' };
    }
    return {
      ok: true,
      text: typeof json.text === 'string' ? json.text : '',
      transcriptId: typeof json.transcriptId === 'string' ? json.transcriptId : undefined,
    };
  } catch {
    return { ok: false, offline: true };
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

export async function setParentFreeExplore(
  token: string,
  enabled: boolean
): Promise<{ ok: boolean; error?: string }> {
  const result = await parentJson(token, '/api/kid/parent/overrides/free-explore', 'POST', { enabled });
  return { ok: result.ok, error: result.error };
}

export async function clearParentLocks(
  token: string,
  profileId?: string
): Promise<{ ok: boolean; error?: string }> {
  const result = await parentJson(token, '/api/kid/parent/overrides/clear-all', 'POST', profileId ? { profileId } : {});
  return { ok: result.ok, error: result.error };
}

export async function resumeParentFrozenApp(
  token: string,
  bonusMinutes = 15
): Promise<{ ok: boolean; resumed?: boolean; session?: ActivePlaySession | null; unlockedSlugs?: string[]; error?: string }> {
  const result = await parentJson(token, '/api/kid/parent/overrides/resume', 'POST', { bonusMinutes });
  if (!result.ok) return { ok: false, error: result.error ?? 'Could not resume paused app' };
  const data = result.json ?? {};
  return {
    ok: true,
    resumed: Boolean(data.resumed),
    session: (data.session as ActivePlaySession | null | undefined) ?? null,
    unlockedSlugs: Array.isArray(data.unlockedSlugs) ? (data.unlockedSlugs as string[]) : undefined,
  };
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

// ============================================================
// v0.9 Kid Education Center & Compass Practice API Helpers
// ============================================================

export interface WorksheetPracticeResult {
  correctCount: number;
  totalCount: number;
  scorePct: number;
  bonusCoinsGranted: number;
  balance?: number;
  practiceQuota: KidPracticeQuotaStatus;
}

export interface SubmitWorksheetResponse {
  ok: boolean;
  attemptId?: string;
  status?: string;
  worksheet?: WorksheetDocument;
  stagedForReview?: boolean;
  rewardCoins?: number;
  balance?: number;
  practiceResult?: WorksheetPracticeResult;
  error?: string;
}

export async function submitWorksheet(
  worksheetId: string,
  payload: {
    savedValues: Record<string, string>;
    scratchworkDataUrls?: Record<string, string>;
    elapsedSeconds?: number;
  }
): Promise<SubmitWorksheetResponse> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/worksheets/${encodeURIComponent(worksheetId)}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Could not submit worksheet (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      attemptId: typeof json.attemptId === 'string' ? json.attemptId : undefined,
      status: typeof json.status === 'string' ? json.status : 'submitted',
      worksheet: json.worksheet && typeof json.worksheet === 'object' ? (json.worksheet as WorksheetDocument) : undefined,
      stagedForReview: typeof json.stagedForReview === 'boolean' ? json.stagedForReview : undefined,
      rewardCoins: typeof json.rewardCoins === 'number' ? json.rewardCoins : undefined,
      balance: typeof json.balance === 'number' ? json.balance : undefined,
      practiceResult:
        json.practiceResult && typeof json.practiceResult === 'object'
          ? (json.practiceResult as WorksheetPracticeResult)
          : undefined,
    };
  } catch {
    return { ok: false, error: 'Offline: could not submit worksheet right now.' };
  }
}

const DEFAULT_PRACTICE_QUOTA: KidPracticeQuotaStatus = {
  dateKey: new Date().toISOString().slice(0, 10),
  bonusEarnedCount: 0,
  dailyBonusMaxCount: 2,
  bonusCoinsPerSheet: 5,
  remainingBonusSheets: 2,
};

export const FALLBACK_EDUCATION_CENTER_SNAPSHOT: EducationCenterSnapshot = {
  childId: 'child-explorer',
  activeGrades: [
    {
      childId: 'child-explorer',
      gradeBand: '1',
      enabled: true,
      isPrimary: true,
      labelTag: 'Core',
      pendingCount: 0,
    },
  ],
  curationsByGrade: {
    '1': [
      {
        childId: 'child-explorer',
        gradeBand: '1',
        subject: 'math',
        enabled: true,
        allowKidPractice: true,
        quickRules: ['ten_frames', 'integer_bars'],
        compassInstructions: '',
        allowedSkillChips: [
          { slug: 'make_10_sums', label: 'Make-10 Sums', oerStandardCode: '1.OA.C.6' },
          { slug: 'coins', label: 'Coins', oerStandardCode: '1.MD.B' },
          { slug: 'clocks', label: 'Clocks', oerStandardCode: '1.MD.B.3' },
        ],
        rigorTier: 'honors',
        oerSpineId: '',
        updatedAt: new Date().toISOString(),
      },
      {
        childId: 'child-explorer',
        gradeBand: '1',
        subject: 'reading_ela',
        enabled: true,
        allowKidPractice: true,
        quickRules: ['decodable_only', 'elkonin_boxes'],
        compassInstructions: '',
        allowedSkillChips: [
          { slug: 'digraphs', label: 'Digraphs (sh, ch, th)', oerStandardCode: 'RF.1.3.A' },
          { slug: 'vowel_teams', label: 'Vowel Teams', oerStandardCode: 'RF.1.3.C' },
        ],
        rigorTier: 'honors',
        oerSpineId: '',
        updatedAt: new Date().toISOString(),
      },
      {
        childId: 'child-explorer',
        gradeBand: '1',
        subject: 'writing',
        enabled: true,
        allowKidPractice: true,
        quickRules: ['short_stories_15w'],
        compassInstructions: '',
        allowedSkillChips: [
          { slug: 'sentence_builders', label: 'Sentence Builders', oerStandardCode: 'L.1.1' },
        ],
        rigorTier: 'honors',
        oerSpineId: '',
        updatedAt: new Date().toISOString(),
      },
      {
        childId: 'child-explorer',
        gradeBand: '1',
        subject: 'logic_coding',
        enabled: true,
        allowKidPractice: true,
        quickRules: ['svg_diagrams'],
        compassInstructions: '',
        allowedSkillChips: [
          { slug: 'pattern_sequences', label: 'Pattern Sequences', oerStandardCode: 'CSTA.1A-AP-10' },
        ],
        rigorTier: 'honors',
        oerSpineId: '',
        updatedAt: new Date().toISOString(),
      },
      {
        childId: 'child-explorer',
        gradeBand: '1',
        subject: 'science',
        enabled: true,
        allowKidPractice: true,
        quickRules: ['svg_diagrams'],
        compassInstructions: '',
        allowedSkillChips: [
          { slug: 'light_and_sound', label: 'Light & Sound', oerStandardCode: '1-PS4-1' },
        ],
        rigorTier: 'honors',
        oerSpineId: '',
        updatedAt: new Date().toISOString(),
      },
      {
        childId: 'child-explorer',
        gradeBand: '1',
        subject: 'history_geo',
        enabled: true,
        allowKidPractice: true,
        quickRules: ['svg_diagrams'],
        compassInstructions: '',
        allowedSkillChips: [
          { slug: 'map_compass_directions', label: 'Map & Compass', oerStandardCode: 'D2.Geo.2' },
        ],
        rigorTier: 'honors',
        oerSpineId: '',
        updatedAt: new Date().toISOString(),
      },
    ],
  },
  assignedItems: [],
  practiceShelfItems: [],
  recentMissedSkills: [],
  practiceQuota: DEFAULT_PRACTICE_QUOTA,
  aiLive: false,
};

export async function fetchEducationCenter(): Promise<EducationCenterSnapshot> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/education-center`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await readJson(res);
    const raw = (
      json.snapshot && typeof json.snapshot === 'object' ? json.snapshot : json
    ) as Partial<EducationCenterSnapshot>;
    return {
      childId: typeof raw.childId === 'string' && raw.childId ? raw.childId : FALLBACK_EDUCATION_CENTER_SNAPSHOT.childId,
      activeGrades: Array.isArray(raw.activeGrades) ? raw.activeGrades : FALLBACK_EDUCATION_CENTER_SNAPSHOT.activeGrades,
      curationsByGrade:
        raw.curationsByGrade && typeof raw.curationsByGrade === 'object'
          ? raw.curationsByGrade
          : FALLBACK_EDUCATION_CENTER_SNAPSHOT.curationsByGrade,
      assignedItems: Array.isArray(raw.assignedItems) ? raw.assignedItems : [],
      practiceShelfItems: Array.isArray(raw.practiceShelfItems) ? raw.practiceShelfItems : [],
      recentMissedSkills: Array.isArray(raw.recentMissedSkills) ? raw.recentMissedSkills : [],
      practiceQuota:
        raw.practiceQuota && typeof raw.practiceQuota === 'object'
          ? raw.practiceQuota
          : DEFAULT_PRACTICE_QUOTA,
      aiLive: Boolean(raw.aiLive),
    };
  } catch {
    return FALLBACK_EDUCATION_CENTER_SNAPSHOT;
  }
}

export interface GenerateKidPracticeResponse {
  ok: boolean;
  worksheet?: WorksheetDocument;
  interactiveLaunchTarget?: string;
  practiceQuota: KidPracticeQuotaStatus;
  mode: 'live' | 'offline_deterministic';
  appliedCompassRulesSummary?: string[];
  error?: string;
}

export async function generateKidPractice(
  req: Omit<KidPracticeRequest, 'childId'> & { gradeBand: EducationGradeBand; subject: EducationSubjectSlug }
): Promise<GenerateKidPracticeResponse> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/education-center/practice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
    const json = await readJson(res);
    const quota =
      json.practiceQuota && typeof json.practiceQuota === 'object'
        ? (json.practiceQuota as KidPracticeQuotaStatus)
        : DEFAULT_PRACTICE_QUOTA;
    const mode: 'live' | 'offline_deterministic' = json.mode === 'live' ? 'live' : 'offline_deterministic';
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        practiceQuota: quota,
        mode,
        error: typeof json.error === 'string' ? json.error : `Could not create practice (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      worksheet: json.worksheet && typeof json.worksheet === 'object' ? (json.worksheet as WorksheetDocument) : undefined,
      interactiveLaunchTarget:
        typeof json.interactiveLaunchTarget === 'string' ? json.interactiveLaunchTarget : undefined,
      practiceQuota: quota,
      mode,
      appliedCompassRulesSummary: Array.isArray(json.appliedCompassRulesSummary)
        ? json.appliedCompassRulesSummary.map((s) => String(s))
        : undefined,
    };
  } catch {
    return {
      ok: false,
      practiceQuota: DEFAULT_PRACTICE_QUOTA,
      mode: 'offline_deterministic',
      error: 'Could not reach the practice maker right now.',
    };
  }
}

// ============================================================
// Kid Desktop Live Activity Heartbeat & Universal Print Helpers
// ============================================================

export interface KidActivityHeartbeatPayload {
  activeSurface: ChildActiveSurface;
  activeAppSlug: string | null;
  activeAppTitle: string;
  activeDetail?: string | null;
  activeWorksheetId?: string | null;
  activeWorksheetProgress?: { filled: number; total: number } | null;
  activeGameTitle?: string | null;
  openWindowsCount: number;
  openWindowTitles: string[];
  idleSeconds: number;
}

export async function sendKidActivityHeartbeat(payload: KidActivityHeartbeatPayload): Promise<void> {
  try {
    await agentFetch(`${AGENT_HTTP}/api/kid/activity/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Fire-and-forget safe: never disrupt kid desktop when offline
  }
}

export async function fetchKidPrinterStatus(): Promise<{
  ready: boolean;
  defaultPrinter: string | null;
  cupsActive: boolean;
}> {
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/printers/status`);
    if (!res.ok) return { ready: false, defaultPrinter: null, cupsActive: false };
    const json = await readJson(res);
    const defaultPrinter =
      typeof json.defaultPrinter === 'string' && json.defaultPrinter.trim()
        ? json.defaultPrinter.trim()
        : null;
    return {
      ready: Boolean(json.ready),
      defaultPrinter,
      cupsActive: Boolean(json.cupsActive),
    };
  } catch {
    return { ready: false, defaultPrinter: null, cupsActive: false };
  }
}

export async function printKidWorksheet(worksheetId: string): Promise<{
  ok: boolean;
  jobId?: string;
  printer?: string | null;
  error?: string;
}> {
  const cleanId = worksheetId.trim();
  if (!cleanId) {
    return { ok: false, error: 'No worksheet selected to print.' };
  }
  try {
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/print/worksheet/${encodeURIComponent(cleanId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const json = await readJson(res);
    if (!res.ok || json.ok === false) {
      return {
        ok: false,
        error: typeof json.error === 'string' ? json.error : `Could not print worksheet (HTTP ${res.status})`,
      };
    }
    return {
      ok: true,
      jobId: typeof json.jobId === 'string' ? json.jobId : undefined,
      printer: typeof json.printer === 'string' && json.printer.trim() ? json.printer.trim() : null,
    };
  } catch {
    return { ok: false, error: 'Printer service is offline.' };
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
