import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import {
  COMPASS_DEFAULT_ALIAS,
  GrokbotBotCreateInputSchema,
  GrokbotBotUpdateInputSchema,
  type AgeTheme,
  type GrokbotAttachment,
  type GrokbotBootstrapSummary,
  type GrokbotBotCreateInput,
  type GrokbotBotUpdateInput,
  type GrokbotChildAssignment,
  type GrokbotCloudHardening,
  type GrokbotConfig,
  type GrokbotKidState,
  type GrokbotMessage,
  type GrokbotRemoteAgent,
  type GrokbotSkill,
  type GrokbotStarterPrompt,
  type GrokbotTestPromptResult,
  type GrokbotThread,
  type ShellWsEvent,
  type SystemPolicies,
} from '@xploreos/shared';
import * as schema from '../db/schema.js';
import { scrubUrlsAndDomains, stripHtmlToPlainText } from './mail-cdr.js';
import {
  GrokBotCliAdapter,
  buildKidSafePromptEnvelope,
  redactOutboundPii,
  resolveDefaultGrokbotXdgConfigHome,
  type GrokBotCliCredentials,
  type GrokBotCliProbeResult,
} from './grokbot-cli-adapter.js';
import {
  buildDeterministicSocraticReply,
  determineSocraticRung,
} from './grokbot-skill-injector.js';
import {
  buildContextualTutorReplies,
  extractSpellingTargetWord,
  materializeCompassArtifacts,
  parseSpokenOrDigitArithmetic,
  sanitizeCompassSvg,
  splitWordIntoSyllables,
  stripCompassArtifactBlocks,
  type MaterializeCompassArtifactsInput,
  type MaterializeCompassArtifactsResult,
} from './compass-visuals/index.js';

export { buildKidSafePromptEnvelope, redactOutboundPii };

const DEFAULT_API_BASE = 'https://api2.cursor.sh';
const DEFAULT_DISPLAY_NAME = COMPASS_DEFAULT_ALIAS;
const DEFAULT_AVATAR_URL = '/assets/avatar-grokbot-pal.jpg';
const DEFAULT_AGENT_ID = 'bot-sparky-tutor';
const MAX_CURIOSITY_COINS_PER_HOUR = 30;
const MOCK_THINKING_MS = 350;

// Strict RPC allowlist: ONLY chat, transcript, suggested replies, attachment reads, and parent-only agent listing.
// Vault, VirtualCard, Connectors, Settings, LocalExec, and Draft/Email sending RPCs are NEVER permitted.
const ALLOWED_LIVE_RPCS = new Set([
  'ListGrokBotAgents',
  'ListGrokBotTranscriptEntries',
  'SendGrokBotUserMessage',
  'GetGrokBotSendStatus',
  'WatchGrokBotTranscripts',
  'InterruptGrokBotAgentRun',
  'SuggestGrokBotReplies',
  'ResolveGrokBotAttachmentReads',
  'UpdateGrokBotAgent',
  'CreateGrokBotAgent',
]);

const SAFE_STORAGE_SALT = 'saltysalt';
const LINUX_BASIC_TEXT_PASSWORD = 'peanuts';
const SAFE_STORAGE_IV = Buffer.alloc(16, 32);

export interface SandSecretsAuth {
  accessToken: string;
  refreshToken?: string;
  teamId?: string;
  appVersion?: string;
  accountKey?: string;
}

function decryptElectronSafeStorage(encryptedBase64: string): string {
  const encrypted = Buffer.from(encryptedBase64, 'base64');
  if (encrypted.length <= 3) {
    throw new Error('Encrypted Safe Storage payload is truncated');
  }
  const prefix = encrypted.subarray(0, 3).toString('latin1');
  let password: string;
  if (prefix === 'v10') {
    password = LINUX_BASIC_TEXT_PASSWORD;
  } else if (prefix === 'v11' && process.platform === 'linux') {
    password = execFileSync(
      'secret-tool',
      [
        'lookup',
        'xdg:schema',
        'chrome_libsecret_os_crypt_password_v2',
        'application',
        'Grok Bot',
      ],
      { encoding: 'utf8', timeout: 2_500, stdio: ['ignore', 'pipe', 'ignore'] }
    ).trimEnd();
  } else {
    throw new Error(`Unsupported Safe Storage prefix: ${prefix}`);
  }
  const key = crypto.pbkdf2Sync(password, SAFE_STORAGE_SALT, 1, 16, 'sha1');
  const decipher = crypto.createDecipheriv('aes-128-cbc', key, SAFE_STORAGE_IV);
  return Buffer.concat([decipher.update(encrypted.subarray(3)), decipher.final()]).toString('utf8');
}

/**
 * Reads and decrypts the active OAuth access/refresh token + optional teamId from the
 * root-isolated Grok Bot Thick Client `sand-secrets.json` profile so Temporal server-hosted
 * bots can be messaged directly via `api2.cursor.sh` Connect-RPC (`SendGrokBotUserMessage`)
 * even when `grok-bot-cli` (`gbot send`) hits HTTP 409 on legacy box gateway routes.
 */
export function readSandSecretsAuth(profileDir?: string): SandSecretsAuth | null {
  if (process.env.XPLOREOS_DISABLE_SAND_SECRETS === '1') return null;
  const dir = profileDir?.trim();
  if (!dir) return null;

  const grokBotDir = path.join(dir, 'Grok Bot');
  const secretsPath = path.join(grokBotDir, 'sand-secrets.json');
  if (!existsSync(secretsPath)) return null;

  try {
    const stored = JSON.parse(readFileSync(secretsPath, 'utf8')) as Record<string, unknown>;
    if (!stored || typeof stored !== 'object') return null;
    if (stored.version != null && stored.version !== 1) return null;

    let accountsRoot: Record<string, unknown> | null = null;
    if (typeof stored['cursor-accounts'] === 'string') {
      accountsRoot = JSON.parse(stored['cursor-accounts']) as Record<string, unknown>;
    } else if (stored['cursor-accounts'] && typeof stored['cursor-accounts'] === 'object') {
      accountsRoot = stored['cursor-accounts'] as Record<string, unknown>;
    }
    const accountsMap =
      accountsRoot && typeof accountsRoot.accounts === 'object' && accountsRoot.accounts !== null
        ? (accountsRoot.accounts as Record<string, Record<string, unknown>>)
        : {};
    const activeKey =
      typeof accountsRoot?.active === 'string' && Object.prototype.hasOwnProperty.call(accountsMap, accountsRoot.active)
        ? accountsRoot.active
        : Object.keys(accountsMap)[0];
    if (!activeKey) return null;

    const activeAccount = accountsMap[activeKey];
    if (!activeAccount || typeof activeAccount !== 'object') return null;

    const encAccess = activeAccount['cursor-access-token'];
    if (typeof encAccess !== 'string' || !encAccess) return null;
    const accessToken = decryptElectronSafeStorage(encAccess).trim();
    if (!accessToken) return null;

    let refreshToken: string | undefined;
    const encRefresh = activeAccount['cursor-refresh-token'];
    if (typeof encRefresh === 'string' && encRefresh) {
      try {
        const dec = decryptElectronSafeStorage(encRefresh).trim();
        if (dec) refreshToken = dec;
      } catch {
        // Optional refresh token
      }
    }

    let teamId: string | undefined;
    const encTeam = activeAccount['cursor-selected-team-id'];
    if (typeof encTeam === 'string' && encTeam) {
      try {
        const dec = decryptElectronSafeStorage(encTeam).trim();
        if (/^[1-9][0-9]*$/.test(dec)) teamId = dec;
      } catch {
        // Optional team ID
      }
    }

    let appVersion: string | undefined;
    const statusPath = path.join(grokBotDir, 'desktop-status.json');
    if (existsSync(statusPath)) {
      try {
        const status = JSON.parse(readFileSync(statusPath, 'utf8')) as Record<string, unknown>;
        if (typeof status.appVersion === 'string' && status.appVersion.trim()) {
          appVersion = status.appVersion.trim();
        }
      } catch {
        // Optional version
      }
    }

    return {
      accessToken,
      ...(refreshToken ? { refreshToken } : {}),
      ...(teamId ? { teamId } : {}),
      ...(appVersion ? { appVersion } : {}),
      accountKey: activeKey,
    };
  } catch {
    return null;
  }
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const BLOCKED_ATTACHMENT_EXTS = new Set([
  '.pdf',
  '.zip',
  '.rar',
  '.7z',
  '.tar',
  '.gz',
  '.svg',
  '.html',
  '.htm',
  '.xhtml',
  '.exe',
  '.msi',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.js',
  '.mjs',
  '.cjs',
  '.dmg',
  '.pkg',
  '.apk',
  '.docm',
  '.xlsm',
]);

export const DEFAULT_CLOUD_HARDENING: GrokbotCloudHardening = {
  noVaultPayments: false,
  noPersonalConnectors: false,
  noLocalExec: false,
  kidSafePrompt: false,
};

export const GROKBOT_STARTER_PROMPTS: GrokbotStarterPrompt[] = [
  {
    id: 'space-mission',
    emoji: '🚀',
    title: 'Space Mission',
    prompt: 'Take me on a fun space mission to Saturn!',
    accent: '#3B82F6',
  },
  {
    id: 'dino-mystery',
    emoji: '🦕',
    title: 'Dino Mystery',
    prompt: 'Tell me a cool mystery about a friendly dinosaur!',
    accent: '#16A34A',
  },
  {
    id: 'story-starter',
    emoji: '📖',
    title: 'Story Starter',
    prompt: 'Help me start an awesome adventure story about a brave explorer!',
    accent: '#D97706',
  },
  {
    id: 'math-riddle',
    emoji: '🧮',
    title: 'Fun Math Riddle',
    prompt: 'Give me a silly fun math puzzle for a 6 year old!',
    accent: '#8B5CF6',
  },
  {
    id: 'art-idea',
    emoji: '🎨',
    title: 'Art Adventure',
    prompt: 'Give me a super fun idea for a drawing to paint in My Art!',
    accent: '#EC4899',
  },
];

const DEFAULT_WELCOME_SUGGESTIONS = [
  'Tell me a silly dino joke!',
  'Help me start a space story!',
  'Give me a fun math puzzle!',
];

function createDefaultMockAgents(): GrokbotRemoteAgent[] {
  return [
    {
      agentId: 'bot-sparky-tutor',
      name: 'Compass Explorer Guide',
      title: 'Compass Tutor',
      description:
        'Kid-safe Socratic thinking instrument for space, dinosaurs, math puzzles, and story ideas. Vault, connectors, and local-exec disabled.',
      kind: 'bot',
      avatarUrl: '/assets/avatar-grokbot-pal.jpg',
      avatarColor: 'blue',
      avatarShape: 'gem',
      notifyOnAgentUpdates: true,
      hiddenFromSidebar: false,
      status: 'ready',
      source: 'mock',
    },
    {
      agentId: 'bot-hoot-stories',
      name: 'Professor Hoot Story Buddy',
      title: 'Story & Reading Coach',
      description:
        'Warm creative writing and reading buddy for imaginative quests, rhymes, and vocabulary adventures.',
      kind: 'bot',
      avatarColor: 'violet',
      avatarShape: 'cloud',
      notifyOnAgentUpdates: true,
      hiddenFromSidebar: false,
      status: 'ready',
      source: 'mock',
    },
    {
      agentId: 'bot-work-inbox',
      name: 'Parent Work & Email Bot',
      title: 'Work Assistant',
      description:
        'Connected to work Gmail, Calendar, and Slack channels. Keep hidden & blocked from child.',
      kind: 'bot',
      avatarColor: 'gray',
      avatarShape: 'shield',
      notifyOnAgentUpdates: false,
      hiddenFromSidebar: true,
      status: 'ready',
      source: 'mock',
    },
    {
      agentId: 'bot-finance-vault',
      name: 'Household Budget & Bills Bot',
      title: 'Household Finance',
      description:
        'Connected to 1Password vault and household bill payments. Keep hidden & blocked from child.',
      kind: 'bot',
      avatarColor: 'black',
      avatarShape: 'hex',
      notifyOnAgentUpdates: false,
      hiddenFromSidebar: true,
      status: 'ready',
      source: 'mock',
    },
  ];
}

function createDefaultMockSkills(): GrokbotSkill[] {
  return [
    {
      id: 'kid-safe-tutor',
      name: 'kid-safe-tutor',
      source: 'workflow',
      description: 'Guides kid-friendly Socratic explanations for math, space, and science quests.',
    },
    {
      id: 'reading-level-coach',
      name: 'reading-level-coach',
      source: 'workflow',
      description: 'Calibrates story prompts, vocabulary, and sentence length to each child age tier.',
    },
    {
      id: 'daily-briefing',
      name: 'daily-briefing',
      source: 'automation',
      description: 'Household schedule and daily summary automation skill.',
    },
  ];
}

export interface RuntimeEnvelopeHookInput {
  profileId: string;
  userText: string;
  ageTheme: AgeTheme;
  childFirstName?: string;
  attachedArtLabel?: string;
  hintAttemptCount?: number;
}

export interface GrokbotBridgeDeps {
  db: BetterSQLite3Database<typeof schema>;
  mediaDir: string;
  envFilePath?: string;
  getPolicies: () => SystemPolicies;
  getPiggyBankBalance: () => number;
  addLedgerEntry: (delta: number, reasonType: string, note: string, appSlug?: string | null) => number;
  broadcastShellEvent: (event: ShellWsEvent) => void;
  readKidArtFile?: (artName: string) => Promise<{ buffer: Buffer; contentType: string }>;
  cliAdapter?: GrokBotCliAdapter;
  getChildFirstName?: (profileId: string) => string | undefined;
  getChildAssignment?: (profileId: string) => { agentId?: string | null; displayName?: string | null } | null;
  setChildAssignment?: (profileId: string, agentId: string | null, displayName: string | null) => void;
  buildRuntimeEnvelope?: (input: RuntimeEnvelopeHookInput) => string;
  getCompassDisplayAlias?: () => string | null;
  materializeArtifacts?: (input: MaterializeCompassArtifactsInput) => Promise<MaterializeCompassArtifactsResult>;
}

export type GrokbotEngine = GrokbotConfig['engine'];

export interface GrokbotConfigUpdateInput {
  enabled?: boolean;
  mode?: 'live' | 'mock';
  engine?: GrokbotEngine;
  allowedAgentId?: string;
  displayName?: string;
  avatarUrl?: string;
  economyTier?: 'learn' | 'create';
  maxMessagesPerHour?: number;
  earnCoinsPerQuest?: number;
  apiBase?: string;
  accessToken?: string;
  refreshToken?: string;
  gatewayUrl?: string;
  gatewayToken?: string;
  clearCredentials?: boolean;
  redactPii?: boolean;
  blockExternalLinks?: boolean;
  ageFilterEnabled?: boolean;
  autoModerate?: boolean;
  cloudHardeningChecklist?: Partial<GrokbotCloudHardening>;
}

export interface GrokbotSendInput {
  text?: string;
  artUrl?: string;
  artName?: string;
  threadId?: string;
  hintAttemptCount?: number;
}

export interface GrokbotSendResult {
  ok: true;
  kidMessage: GrokbotMessage;
  botMessage: GrokbotMessage;
  coinsAwarded: number;
  balance: number;
  state: GrokbotKidState;
}

interface EnvCredentials {
  accessToken?: string;
  refreshToken?: string;
  gatewayUrl?: string;
  gatewayToken?: string;
  xdgConfigHome?: string;
  allowedAgentId?: string;
  displayName?: string;
  avatarUrl?: string;
  apiBase?: string;
  mode?: 'live' | 'mock';
  engine?: GrokbotEngine;
}

interface PersistedHardeningBundle extends GrokbotCloudHardening {
  engine: GrokbotEngine;
  redactPii: boolean;
  blockExternalLinks: boolean;
  ageFilterEnabled: boolean;
  autoModerate: boolean;
  gatewayUrl?: string;
  gatewayToken?: string;
}

const DEFAULT_GUARDRAILS = {
  engine: 'grok-bot-cli' as GrokbotEngine,
  redactPii: true,
  blockExternalLinks: true,
  ageFilterEnabled: true,
  autoModerate: true,
};

export function sanitizeGrokbotText(rawText: string, maxLength = 2000): string {
  const input = String(rawText ?? '');
  // Convert markdown links [label](https://...) before HTML/URL scrubbing so raw URLs never slip through
  const withoutMarkdownLinks = input.replace(
    /\[([^\]]+)\]\(\s*(?:https?:|mailto:|www\.|\/\/)[^)]+\)/gi,
    '$1 [link hidden by Parent]'
  );
  const withoutHtml = /<[a-z!/][^>]*>/i.test(withoutMarkdownLinks)
    ? stripHtmlToPlainText(withoutMarkdownLinks)
    : withoutMarkdownLinks;
  return scrubUrlsAndDomains(withoutHtml).slice(0, maxLength).trim();
}

export function sanitizeSuggestedReplies(items: string[]): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of items) {
    const sanitized = sanitizeGrokbotText(item, 90).replace(/\s+/g, ' ').trim();
    if (!sanitized || sanitized.includes('[link hidden by Parent]')) continue;
    const key = sanitized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(sanitized);
    if (clean.length >= 3) break;
  }
  return clean;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return -1;
  return h * 60 + m;
}

export function isBedtimeLockedNow(policies: SystemPolicies, now = new Date()): boolean {
  if (process.env.XPLOREOS_IGNORE_BEDTIME === '1') return false;
  if (policies.freeExploreMode) return false;
  if (policies.bedtimeOverrideUntilMs && policies.bedtimeOverrideUntilMs > now.getTime()) return false;
  const start = parseMinutes(policies.bedtimeStart);
  const end = parseMinutes(policies.bedtimeEnd);
  if (start < 0 || end < 0 || start === end) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  if (start > end) {
    return cur >= start || cur < end;
  }
  return cur >= start && cur < end;
}

export function evaluateCuriosityQuestion(text: string): { qualified: boolean; wordCount: number } {
  const cleaned = text.trim();
  if (cleaned.length < 10) return { qualified: false, wordCount: 0 };

  const tokens = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const realWords = tokens.filter((w) => {
    const lettersOnly = w.replace(/[^a-z]/g, '');
    if (/^\d+$/.test(w)) return true;
    if (lettersOnly.length < 2) return w === 'a' || w === 'i';
    // Reject single-character mashing like "aaaaaa" or "zzzzz"
    if (/^(.)\1{2,}$/.test(lettersOnly)) return false;
    if (/(.)\1{3,}/.test(lettersOnly)) return false;
    // Reject obvious keyboard mash sequences
    if (/^(asdf|qwer|zxcv|hjkl|yuio|jkl;)+/i.test(lettersOnly)) return false;
    // Must contain at least one vowel or 'y' (for words >= 4 letters) to filter random consonant mash
    if (lettersOnly.length >= 4 && !/[aeiouy]/.test(lettersOnly)) return false;
    return true;
  });

  const uniqueReal = new Set(realWords.filter((w) => w.length >= 2));
  const qualified = realWords.length >= 3 && uniqueReal.size >= 2;
  return { qualified, wordCount: realWords.length };
}

function parseEnvContent(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function parseJsonArray<T>(raw: string): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function parseHardeningBundle(raw: string): PersistedHardeningBundle {
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedHardeningBundle>;
    const rawEngine = parsed.engine;
    const engine: GrokbotEngine =
      rawEngine === 'grok-bot-cli' || rawEngine === 'connect-rpc' || rawEngine === 'mock'
        ? rawEngine
        : DEFAULT_GUARDRAILS.engine;
    return {
      noVaultPayments: Boolean(parsed.noVaultPayments),
      noPersonalConnectors: Boolean(parsed.noPersonalConnectors),
      noLocalExec: Boolean(parsed.noLocalExec),
      kidSafePrompt: Boolean(parsed.kidSafePrompt),
      engine,
      redactPii: parsed.redactPii ?? DEFAULT_GUARDRAILS.redactPii,
      blockExternalLinks: parsed.blockExternalLinks ?? DEFAULT_GUARDRAILS.blockExternalLinks,
      ageFilterEnabled: parsed.ageFilterEnabled ?? DEFAULT_GUARDRAILS.ageFilterEnabled,
      autoModerate: parsed.autoModerate ?? DEFAULT_GUARDRAILS.autoModerate,
      ...(typeof parsed.gatewayUrl === 'string' && parsed.gatewayUrl.trim()
        ? { gatewayUrl: parsed.gatewayUrl.trim() }
        : {}),
      ...(typeof parsed.gatewayToken === 'string' && parsed.gatewayToken.trim()
        ? { gatewayToken: parsed.gatewayToken.trim() }
        : {}),
    };
  } catch {
    return {
      ...DEFAULT_CLOUD_HARDENING,
      ...DEFAULT_GUARDRAILS,
    };
  }
}

function parseCloudHardening(raw: string): GrokbotCloudHardening {
  const bundle = parseHardeningBundle(raw);
  return {
    noVaultPayments: bundle.noVaultPayments,
    noPersonalConnectors: bundle.noPersonalConnectors,
    noLocalExec: bundle.noLocalExec,
    kidSafePrompt: bundle.kidSafePrompt,
  };
}

function applyAutoModeration(text: string, buddyName: string): string {
  const unsafePattern =
    /\b(?:kill yourself|commit suicide|self[- ]harm|send me your (?:home )?address|tell me your (?:phone number|password|credit card))\b/i;
  if (unsafePattern.test(text)) {
    return `${buddyName} keeps our clubhouse safe and kind! Let's ask a fun science, space, dinosaur, math, or story question instead!`;
  }
  return text;
}

function sanitizeInboundBotText(
  rawText: string,
  guardrails: Pick<PersistedHardeningBundle, 'blockExternalLinks' | 'autoModerate'> & { redactPii?: boolean },
  buddyName: string,
  maxLength = 2000
): string {
  const input = String(rawText ?? '');
  let cleaned = guardrails.blockExternalLinks
    ? sanitizeGrokbotText(input, maxLength)
    : (/<[a-z!/][^>]*>/i.test(input) ? stripHtmlToPlainText(input) : input).slice(0, maxLength).trim();
  if (!cleaned) return '';
  if (guardrails.redactPii !== false) {
    cleaned = redactOutboundPii(cleaned).redacted;
  }
  return guardrails.autoModerate ? applyAutoModeration(cleaned, buddyName) : cleaned;
}

function splitIntoStreamChunks(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const words = trimmed.split(/\s+/);
  if (words.length <= 4) return [trimmed];
  const chunkWordCount = Math.max(3, Math.ceil(words.length / 6));
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += chunkWordCount) {
    const segment = words.slice(i, i + chunkWordCount).join(' ');
    chunks.push(i === 0 ? segment : ` ${segment}`);
  }
  return chunks;
}

function normalizeApiBase(raw?: string): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_API_BASE;
  if (!/^https?:\/\//i.test(trimmed)) return DEFAULT_API_BASE;
  return trimmed;
}

export function decodeTranscriptBody(entry: Record<string, unknown>): {
  role: 'kid' | 'bot' | null;
  text: string;
  attachmentPaths: string[];
  entryId: string;
  seq: number | null;
} {
  const entryKind = String(entry.entryKind ?? entry.entry_kind ?? '').toLowerCase();
  const seqRaw = entry.seq;
  const seqNum =
    typeof seqRaw === 'number' && Number.isFinite(seqRaw)
      ? seqRaw
      : typeof seqRaw === 'string' && /^\d+$/.test(seqRaw.trim())
        ? Number(seqRaw.trim())
        : null;
  let entryId = String(entry.entryId ?? entry.entry_id ?? entry.seq ?? crypto.randomUUID());
  let bodyRaw = '';

  if (typeof entry.body === 'string' && entry.body.length > 0) {
    try {
      const decoded = Buffer.from(entry.body, 'base64').toString('utf8');
      // Use decoded base64 if it looks like JSON or readable UTF-8
      if (decoded.trim().startsWith('{') || decoded.trim().startsWith('[') || /^[\x09\x0a\x0d\x20-\x7e\u00a0-\uffff]+$/.test(decoded)) {
        bodyRaw = decoded;
      } else {
        bodyRaw = entry.body;
      }
    } catch {
      bodyRaw = entry.body;
    }
  } else if (entry.body && typeof entry.body === 'object') {
    bodyRaw = JSON.stringify(entry.body);
  }

  let text = '';
  let parsedRole: 'kid' | 'bot' | null = null;
  const attachmentPaths: string[] = [];

  if (bodyRaw.trim().startsWith('{')) {
    try {
      const obj = JSON.parse(bodyRaw) as Record<string, unknown>;
      if (typeof obj.id === 'string' && obj.id.trim()) {
        entryId = obj.id.trim();
      }

      const objKind = String(obj.kind ?? '').toLowerCase();
      const rawRole = String(obj.role ?? obj.authorRole ?? obj.sender ?? obj.type ?? '').toLowerCase();

      // Temporal Grok Bot transcript entries:
      // - Bot reply:   { kind: "send-message", id: "tbs0", message: { type: "text", content: "..." } }
      // - User prompt: { kind: "message", role: "user", id: "...", content: "..." }
      if (objKind === 'send-message' || entryKind === 'send-message') {
        parsedRole = 'bot';
        if (obj.message && typeof obj.message === 'object' && !Array.isArray(obj.message)) {
          const msgObj = obj.message as Record<string, unknown>;
          if (typeof msgObj.content === 'string') {
            text = msgObj.content;
          } else if (typeof msgObj.text === 'string') {
            text = msgObj.text;
          } else if (typeof msgObj.caption === 'string') {
            text = msgObj.caption;
          }
          if (typeof msgObj.path === 'string' && msgObj.path.trim()) {
            attachmentPaths.push(msgObj.path.trim());
          }
        }
      } else if (objKind === 'message' || entryKind === 'message') {
        if (rawRole === 'user' || rawRole === 'human' || rawRole === 'kid') {
          parsedRole = 'kid';
        } else if (rawRole === 'assistant' || rawRole === 'bot' || rawRole === 'agent') {
          parsedRole = 'bot';
        }
      } else if (rawRole.includes('user') || rawRole.includes('human') || rawRole === 'kid') {
        parsedRole = 'kid';
      } else if (rawRole.includes('assistant') || rawRole.includes('bot') || rawRole.includes('agent')) {
        parsedRole = 'bot';
      }

      if (!text) {
        if (typeof obj.text === 'string') {
          text = obj.text;
        } else if (typeof obj.content === 'string') {
          text = obj.content;
        } else if (typeof obj.message === 'string') {
          text = obj.message;
        } else if (obj.message && typeof obj.message === 'object' && !Array.isArray(obj.message)) {
          const msgObj = obj.message as Record<string, unknown>;
          if (typeof msgObj.content === 'string') {
            text = msgObj.content;
          } else if (typeof msgObj.text === 'string') {
            text = msgObj.text;
          }
        } else if (Array.isArray(obj.content)) {
          text = obj.content
            .map((part) => {
              if (typeof part === 'string') return part;
              if (part && typeof part === 'object') {
                const p = part as Record<string, unknown>;
                if (typeof p.text === 'string') return p.text;
              }
              return '';
            })
            .filter(Boolean)
            .join('\n');
        } else if (Array.isArray(obj.blocks)) {
          text = obj.blocks
            .map((b) => (b && typeof b === 'object' && typeof (b as Record<string, unknown>).text === 'string'
              ? String((b as Record<string, unknown>).text)
              : ''))
            .filter(Boolean)
            .join('\n');
        }
      }

      const rawAtts = obj.attachmentPaths ?? obj.attachment_paths ?? obj.attachments;
      if (Array.isArray(rawAtts)) {
        for (const a of rawAtts) {
          if (typeof a === 'string' && a.trim()) {
            attachmentPaths.push(a.trim());
          } else if (a && typeof a === 'object') {
            const pathVal = (a as Record<string, unknown>).path ?? (a as Record<string, unknown>).attachmentPath;
            if (typeof pathVal === 'string' && pathVal.trim()) {
              attachmentPaths.push(pathVal.trim());
            }
          }
        }
      }
    } catch {
      text = bodyRaw;
    }
  } else {
    text = bodyRaw;
  }

  if (!parsedRole) {
    if (entryKind.includes('user') || entryKind.includes('human')) {
      parsedRole = 'kid';
    } else if (
      entryKind === 'send-message' ||
      entryKind.includes('assistant') ||
      entryKind.includes('bot') ||
      entryKind.includes('agent') ||
      entryKind.includes('reply') ||
      entryKind.includes('response')
    ) {
      parsedRole = 'bot';
    }
  }

  return { role: parsedRole, text, attachmentPaths, entryId, seq: seqNum };
}

export class GrokbotBridgeService {
  private readonly db: BetterSQLite3Database<typeof schema>;
  private readonly mediaDir: string;
  private readonly envFilePath: string;
  private readonly getPolicies: () => SystemPolicies;
  private readonly getPiggyBankBalance: () => number;
  private readonly addLedgerEntry: (
    delta: number,
    reasonType: string,
    note: string,
    appSlug?: string | null
  ) => number;
  private readonly broadcastShellEvent: (event: ShellWsEvent) => void;
  private readonly readKidArtFile?: (artName: string) => Promise<{ buffer: Buffer; contentType: string }>;
  private readonly getChildFirstName?: (profileId: string) => string | undefined;
  private readonly getChildAssignment?: (
    profileId: string
  ) => { agentId?: string | null; displayName?: string | null } | null;
  private readonly setChildAssignment?: (
    profileId: string,
    agentId: string | null,
    displayName: string | null
  ) => void;
  private runtimeEnvelopeBuilder?: (input: RuntimeEnvelopeHookInput) => string;
  private getCompassDisplayAlias?: () => string | null;
  private artifactMaterializer?: (input: MaterializeCompassArtifactsInput) => Promise<MaterializeCompassArtifactsResult>;
  private readonly cliAdapter: GrokBotCliAdapter;

  private isThinking = false;
  private activeAbortController: AbortController | null = null;
  private mockTurnCounter = 0;
  private activeProfileId = 'child-explorer';
  private activeAgeTheme: AgeTheme = 'explorers';
  private readonly profileAgeThemes = new Map<string, AgeTheme>();
  private readonly profileThreadCursors = new Map<string, string>();
  private readonly activeThreadByProfile = new Map<string, string>();
  private readonly lastDispatchedThreadByProfile = new Map<string, string>();
  private threadSchemaReady = false;
  private readonly temporalAgentIds = new Set<string>();
  private cliProbe: GrokBotCliProbeResult | null = null;
  private envXdgConfigHome: string | undefined;
  private mockAgents: GrokbotRemoteAgent[] = createDefaultMockAgents();
  private mockSkills: GrokbotSkill[] = createDefaultMockSkills();
  private readonly knownAgentNames = new Map<string, string>(
    createDefaultMockAgents().map((a) => [a.agentId, a.name])
  );

  private rememberAgentNames(agents: GrokbotRemoteAgent[]): void {
    for (const agent of agents) {
      if (agent.agentId?.trim() && agent.name?.trim()) {
        this.knownAgentNames.set(agent.agentId.trim(), agent.name.trim());
      }
    }
  }

  private resolveKnownAgentName(agentId: string): string | undefined {
    const clean = agentId.trim();
    if (!clean) return undefined;
    const mockHit = this.mockAgents.find((a) => a.agentId === clean);
    if (mockHit?.name?.trim()) return mockHit.name.trim();
    return this.knownAgentNames.get(clean);
  }

  setActiveProfile(profileId: string, ageTheme?: AgeTheme): void {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(profileId)) return;
    this.activeProfileId = profileId;
    if (ageTheme === 'little' || ageTheme === 'explorers' || ageTheme === 'adventurers') {
      this.profileAgeThemes.set(profileId, ageTheme);
      this.activeAgeTheme = ageTheme;
    } else {
      this.activeAgeTheme = this.profileAgeThemes.get(profileId) ?? 'explorers';
    }
    this.ensureWelcomeGreeting();
  }

  getActiveAgeTheme(profileId = this.activeProfileId): AgeTheme {
    return this.profileAgeThemes.get(profileId) ?? this.activeAgeTheme;
  }

  getThreadCursor(profileId = this.activeProfileId): string | null {
    return this.profileThreadCursors.get(profileId) ?? null;
  }

  setThreadCursor(profileId: string, cursor: string | null): void {
    if (!cursor?.trim()) {
      this.profileThreadCursors.delete(profileId);
    } else {
      this.profileThreadCursors.set(profileId, cursor.trim());
    }
  }

  getCliAdapter(): GrokBotCliAdapter {
    return this.cliAdapter;
  }

  async probeCli(): Promise<GrokBotCliProbeResult> {
    const probe = await this.cliAdapter.probeCli(this.buildCliCredentials());
    this.cliProbe = probe;
    return probe;
  }

  constructor(deps: GrokbotBridgeDeps) {
    this.db = deps.db;
    this.mediaDir = path.resolve(deps.mediaDir);
    this.envFilePath = deps.envFilePath ?? process.env.XPLOREOS_GROKBOT_ENV ?? '/etc/xploreos/grokbot.env';
    this.getPolicies = deps.getPolicies;
    this.getPiggyBankBalance = deps.getPiggyBankBalance;
    this.addLedgerEntry = deps.addLedgerEntry;
    this.broadcastShellEvent = deps.broadcastShellEvent;
    this.readKidArtFile = deps.readKidArtFile;
    this.getChildFirstName = deps.getChildFirstName;
    this.getChildAssignment = deps.getChildAssignment;
    this.setChildAssignment = deps.setChildAssignment;
    this.runtimeEnvelopeBuilder = deps.buildRuntimeEnvelope;
    this.getCompassDisplayAlias = deps.getCompassDisplayAlias;
    this.artifactMaterializer = deps.materializeArtifacts;
    this.cliAdapter =
      deps.cliAdapter ??
      new GrokBotCliAdapter({
        getCredentials: () => this.buildCliCredentials(),
      });
    this.ensureThreadSchema();
  }

  private ensureThreadSchema(): void {
    if (this.threadSchemaReady) return;
    try {
      this.db.run(sql`
        CREATE TABLE IF NOT EXISTS grokbot_threads (
          id TEXT PRIMARY KEY,
          profile_id TEXT NOT NULL DEFAULT 'child-explorer',
          title TEXT NOT NULL DEFAULT 'General Chat',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      const cols = this.db.all<{ name: string }>(sql`PRAGMA table_info(grokbot_messages)`);
      if (cols.length > 0 && !cols.some((c) => c.name === 'thread_id')) {
        this.db.run(sql`ALTER TABLE grokbot_messages ADD COLUMN thread_id TEXT NOT NULL DEFAULT 'default'`);
      }
      this.threadSchemaReady = true;
    } catch {
      // Allow callers that initialize schema lazily before init()
    }
  }

  private defaultThreadIdFor(profileId: string): string {
    return `main-${profileId}`;
  }

  private deriveThreadTitle(text: string): string {
    const cleaned = sanitizeGrokbotText(text, 80)
      .replace(/[\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return 'New Chat';
    if (cleaned.length <= 36) return cleaned;
    const sliced = cleaned.slice(0, 36);
    const lastSpace = sliced.lastIndexOf(' ');
    return `${(lastSpace > 16 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
  }

  private ensureDefaultThread(profileId = this.activeProfileId): string {
    this.ensureThreadSchema();
    const mainId = this.defaultThreadIdFor(profileId);
    // Migrate any pre-multi-thread rows ('default' or '') onto this profile's main thread
    try {
      this.db
        .update(schema.grokbotMessages)
        .set({ threadId: mainId })
        .where(
          and(
            eq(schema.grokbotMessages.profileId, profileId),
            sql`(${schema.grokbotMessages.threadId} = 'default' OR ${schema.grokbotMessages.threadId} = '')`
          )
        )
        .run();
    } catch {
      // Ignore if table not ready
    }

    const existing = this.db
      .select()
      .from(schema.grokbotThreads)
      .where(eq(schema.grokbotThreads.profileId, profileId))
      .orderBy(desc(schema.grokbotThreads.updatedAt), desc(schema.grokbotThreads.createdAt))
      .all();

    if (existing.length === 0) {
      const now = new Date();
      this.db
        .insert(schema.grokbotThreads)
        .values({
          id: mainId,
          profileId,
          title: 'General Chat',
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .run();
      return mainId;
    }
    return existing[0].id;
  }

  getActiveThreadId(profileId = this.activeProfileId): string {
    return this.resolveActiveThreadId(undefined, profileId);
  }

  private resolveActiveThreadId(requestedThreadId?: string, profileId = this.activeProfileId): string {
    const latestId = this.ensureDefaultThread(profileId);
    const candidate = requestedThreadId?.trim();
    if (candidate) {
      const hit = this.db
        .select({ id: schema.grokbotThreads.id })
        .from(schema.grokbotThreads)
        .where(and(eq(schema.grokbotThreads.id, candidate), eq(schema.grokbotThreads.profileId, profileId)))
        .get();
      if (hit) {
        this.activeThreadByProfile.set(profileId, hit.id);
        return hit.id;
      }
    }
    const remembered = this.activeThreadByProfile.get(profileId);
    if (remembered) {
      const hit = this.db
        .select({ id: schema.grokbotThreads.id })
        .from(schema.grokbotThreads)
        .where(and(eq(schema.grokbotThreads.id, remembered), eq(schema.grokbotThreads.profileId, profileId)))
        .get();
      if (hit) return hit.id;
    }
    this.activeThreadByProfile.set(profileId, latestId);
    return latestId;
  }

  private isInternalMcpAuditMessage(id: string, textSanitized: string): boolean {
    if (id.startsWith('mcp-audit-') || id.startsWith('edu-audit-')) return true;
    return /^\s*\[mcp:/i.test(textSanitized);
  }

  listThreads(profileId = this.activeProfileId, excludeInternalMcp = false): GrokbotThread[] {
    this.ensureDefaultThread(profileId);
    const rows = this.db
      .select()
      .from(schema.grokbotThreads)
      .where(eq(schema.grokbotThreads.profileId, profileId))
      .orderBy(desc(schema.grokbotThreads.updatedAt), desc(schema.grokbotThreads.createdAt))
      .all();

    const msgs = this.db
      .select({
        id: schema.grokbotMessages.id,
        threadId: schema.grokbotMessages.threadId,
        textSanitized: schema.grokbotMessages.textSanitized,
        createdAt: schema.grokbotMessages.createdAt,
      })
      .from(schema.grokbotMessages)
      .where(eq(schema.grokbotMessages.profileId, profileId))
      .orderBy(desc(schema.grokbotMessages.createdAt), desc(schema.grokbotMessages.id))
      .all();

    const stats = new Map<string, { count: number; preview: string }>();
    for (const msg of msgs) {
      if (excludeInternalMcp && this.isInternalMcpAuditMessage(msg.id, msg.textSanitized)) {
        continue;
      }
      const tid = msg.threadId || this.defaultThreadIdFor(profileId);
      const entry = stats.get(tid);
      if (!entry) {
        stats.set(tid, {
          count: 1,
          preview: msg.textSanitized.replace(/\s+/g, ' ').trim().slice(0, 72),
        });
      } else {
        entry.count += 1;
      }
    }

    return rows.map((row) => {
      const s = stats.get(row.id);
      return {
        id: row.id,
        title: row.title,
        preview: s?.preview ?? '',
        messageCount: s?.count ?? 0,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }

  createThread(
    title?: string,
    profileId = this.activeProfileId
  ): { thread: GrokbotThread; state: GrokbotKidState } {
    this.ensureDefaultThread(profileId);
    const cleanTitle = title?.trim() ? sanitizeGrokbotText(title, 42) || 'New Chat' : 'New Chat';
    const id = `thread-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date();
    this.db
      .insert(schema.grokbotThreads)
      .values({
        id,
        profileId,
        title: cleanTitle,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    this.activeThreadByProfile.set(profileId, id);
    this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: this.isThinking, threadId: id });
    const thread: GrokbotThread = {
      id,
      title: cleanTitle,
      preview: '',
      messageCount: 0,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    return { thread, state: this.getKidState(id) };
  }

  renameThread(
    threadId: string,
    title: string,
    profileId = this.activeProfileId
  ): { thread: GrokbotThread; state: GrokbotKidState } {
    this.ensureDefaultThread(profileId);
    const cleanId = String(threadId ?? '').trim();
    const cleanTitle = sanitizeGrokbotText(title, 42).replace(/\s+/g, ' ').trim();
    if (!cleanId || !cleanTitle) {
      throw new Error('Thread id and title are required');
    }
    const existing = this.db
      .select()
      .from(schema.grokbotThreads)
      .where(and(eq(schema.grokbotThreads.id, cleanId), eq(schema.grokbotThreads.profileId, profileId)))
      .get();
    if (!existing) {
      throw new Error('Chat thread not found');
    }
    const now = new Date();
    this.db
      .update(schema.grokbotThreads)
      .set({ title: cleanTitle, updatedAt: now })
      .where(and(eq(schema.grokbotThreads.id, cleanId), eq(schema.grokbotThreads.profileId, profileId)))
      .run();
    this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: this.isThinking, threadId: cleanId });
    const updated = this.listThreads(profileId).find((t) => t.id === cleanId)!;
    return { thread: updated, state: this.getKidState(cleanId) };
  }

  deleteThread(
    threadId: string,
    profileId = this.activeProfileId
  ): { deletedId: string; state: GrokbotKidState } {
    this.ensureDefaultThread(profileId);
    const cleanId = String(threadId ?? '').trim();
    const existing = this.db
      .select()
      .from(schema.grokbotThreads)
      .where(and(eq(schema.grokbotThreads.id, cleanId), eq(schema.grokbotThreads.profileId, profileId)))
      .get();
    if (!existing) {
      throw new Error('Chat thread not found');
    }

    this.db
      .delete(schema.grokbotMessages)
      .where(and(eq(schema.grokbotMessages.profileId, profileId), eq(schema.grokbotMessages.threadId, cleanId)))
      .run();
    this.db
      .delete(schema.grokbotThreads)
      .where(and(eq(schema.grokbotThreads.id, cleanId), eq(schema.grokbotThreads.profileId, profileId)))
      .run();

    const remaining = this.db
      .select()
      .from(schema.grokbotThreads)
      .where(eq(schema.grokbotThreads.profileId, profileId))
      .orderBy(desc(schema.grokbotThreads.updatedAt), desc(schema.grokbotThreads.createdAt))
      .all();

    let nextActiveId: string;
    if (remaining.length > 0) {
      nextActiveId = remaining[0].id;
    } else {
      nextActiveId = this.ensureDefaultThread(profileId);
    }
    this.activeThreadByProfile.set(profileId, nextActiveId);
    if (this.lastDispatchedThreadByProfile.get(profileId) === cleanId) {
      this.lastDispatchedThreadByProfile.delete(profileId);
    }
    this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: this.isThinking, threadId: nextActiveId });
    return { deletedId: cleanId, state: this.getKidState(nextActiveId) };
  }

  setRuntimeEnvelopeBuilder(fn: (input: RuntimeEnvelopeHookInput) => string): void {
    this.runtimeEnvelopeBuilder = fn;
  }

  setCompassDisplayAliasResolver(fn: () => string | null): void {
    this.getCompassDisplayAlias = fn;
  }

  setArtifactMaterializer(
    fn: (input: MaterializeCompassArtifactsInput) => Promise<MaterializeCompassArtifactsResult>
  ): void {
    this.artifactMaterializer = fn;
  }

  resolveEffectiveCompanion(profileId = this.activeProfileId): GrokbotChildAssignment {
    const cfg = this.requireConfigRow();
    const compassAlias = this.getCompassDisplayAlias?.()?.trim() || '';
    const defaultDisplayName =
      cfg.displayName && cfg.displayName !== 'Sparky'
        ? cfg.displayName
        : compassAlias || DEFAULT_DISPLAY_NAME;
    const custom = this.getChildAssignment?.(profileId);
    const customAgentId = typeof custom?.agentId === 'string' ? custom.agentId.trim() : '';
    const customDisplayName =
      typeof custom?.displayName === 'string' ? custom.displayName.trim() : '';

    if (customAgentId) {
      return {
        profileId,
        agentId: customAgentId,
        displayName: customDisplayName || this.resolveKnownAgentName(customAgentId) || defaultDisplayName,
        isCustom: true,
      };
    }

    return {
      profileId,
      agentId: cfg.allowedAgentId,
      displayName: defaultDisplayName,
      isCustom: false,
    };
  }

  private resolveGrokbotProfileDir(): string | undefined {
    return this.envXdgConfigHome || resolveDefaultGrokbotXdgConfigHome();
  }

  private resolveSandSecretsAuth(): SandSecretsAuth | null {
    return readSandSecretsAuth(this.resolveGrokbotProfileDir());
  }

  private hasEffectiveConnectRpcAuth(row: typeof schema.grokbotConfig.$inferSelect): boolean {
    if (row.accessToken.trim() || row.refreshToken.trim()) return true;
    const sandAuth = this.resolveSandSecretsAuth();
    return Boolean(sandAuth?.accessToken || sandAuth?.refreshToken);
  }

  private buildCliCredentials(): GrokBotCliCredentials {
    const row = this.getConfigRow();
    const bundle = row ? parseHardeningBundle(row.cloudHardeningJson) : null;
    const accessToken = row?.accessToken.trim() || process.env.CURSOR_ACCESS_TOKEN?.trim() || undefined;
    const apiBase = row?.apiBase.trim() || process.env.CURSOR_API_BASE_URL?.trim() || undefined;
    const gatewayUrl = bundle?.gatewayUrl || process.env.GROK_BOT_GATEWAY_URL?.trim() || undefined;
    const gatewayToken = bundle?.gatewayToken || process.env.GROK_BOT_GATEWAY_TOKEN?.trim() || undefined;
    const xdgConfigHome = this.resolveGrokbotProfileDir();
    return {
      ...(accessToken ? { accessToken } : {}),
      ...(apiBase ? { apiBase } : {}),
      ...(gatewayUrl ? { gatewayUrl } : {}),
      ...(gatewayToken ? { gatewayToken } : {}),
      ...(xdgConfigHome ? { xdgConfigHome } : {}),
    };
  }

  async init(): Promise<void> {
    this.ensureThreadSchema();
    await fs.mkdir(this.mediaDir, { recursive: true });
    const envCreds = await this.loadEnvCredentials();
    this.envXdgConfigHome = envCreds.xdgConfigHome;
    const existing = this.getConfigRow();

    if (!existing) {
      const hasEnvCreds = Boolean(
        envCreds.accessToken ||
          envCreds.refreshToken ||
          (envCreds.gatewayUrl && envCreds.gatewayToken)
      );
      const initialMode: 'live' | 'mock' =
        envCreds.mode ?? (hasEnvCreds && envCreds.allowedAgentId ? 'live' : 'mock');

      const initialBundle: PersistedHardeningBundle = {
        ...DEFAULT_CLOUD_HARDENING,
        ...DEFAULT_GUARDRAILS,
        engine: envCreds.engine ?? DEFAULT_GUARDRAILS.engine,
        ...(envCreds.gatewayUrl ? { gatewayUrl: envCreds.gatewayUrl } : {}),
        ...(envCreds.gatewayToken ? { gatewayToken: envCreds.gatewayToken } : {}),
      };

      this.db
        .insert(schema.grokbotConfig)
        .values({
          id: 'default',
          enabled: true,
          mode: initialMode,
          allowedAgentId: envCreds.allowedAgentId || DEFAULT_AGENT_ID,
          displayName: envCreds.displayName || DEFAULT_DISPLAY_NAME,
          avatarUrl: envCreds.avatarUrl || DEFAULT_AVATAR_URL,
          economyTier: 'learn',
          maxMessagesPerHour: 20,
          earnCoinsPerQuest: 5,
          apiBase: normalizeApiBase(envCreds.apiBase),
          accessToken: envCreds.accessToken ?? '',
          refreshToken: envCreds.refreshToken ?? '',
          cloudHardeningJson: JSON.stringify(initialBundle),
          lastError: null,
          updatedAt: new Date(),
        })
        .onConflictDoNothing()
        .run();
    } else if (!existing.accessToken && !existing.refreshToken && (envCreds.accessToken || envCreds.refreshToken)) {
      this.db
        .update(schema.grokbotConfig)
        .set({
          accessToken: envCreds.accessToken ?? '',
          refreshToken: envCreds.refreshToken ?? '',
          ...(envCreds.allowedAgentId ? { allowedAgentId: envCreds.allowedAgentId } : {}),
          ...(envCreds.apiBase ? { apiBase: normalizeApiBase(envCreds.apiBase) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.grokbotConfig.id, 'default'))
        .run();
    }

    // Probe installed grok-bot-cli asynchronously (bounded to 300ms on cold boot so :4000 binds instantaneously)
    const probePromise = this.cliAdapter.probeCli(this.buildCliCredentials()).catch(() => null);
    this.cliProbe = await Promise.race([
      probePromise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 300)),
    ]);
    void probePromise.then((p) => {
      if (p) this.cliProbe = p;
    });
    this.ensureWelcomeGreeting();
  }

  private async loadEnvCredentials(): Promise<EnvCredentials> {
    let fileVars: Record<string, string> = {};
    if (this.envFilePath && existsSync(this.envFilePath)) {
      try {
        const raw = await fs.readFile(this.envFilePath, 'utf8');
        fileVars = parseEnvContent(raw);
      } catch {
        // Ignore unreadable env file in unprivileged/dev environments
      }
    }

    const pick = (key: string): string | undefined => {
      const fromProc = process.env[key]?.trim();
      if (fromProc) return fromProc;
      const fromFile = fileVars[key]?.trim();
      if (fromFile) return fromFile;
      return undefined;
    };

    const rawMode = pick('GROKBOT_MODE');
    const rawEngine = pick('GROKBOT_ENGINE');
    return {
      accessToken: pick('GROKBOT_ACCESS_TOKEN') ?? pick('CURSOR_ACCESS_TOKEN'),
      refreshToken: pick('GROKBOT_REFRESH_TOKEN'),
      gatewayUrl: pick('GROK_BOT_GATEWAY_URL'),
      gatewayToken: pick('GROK_BOT_GATEWAY_TOKEN'),
      xdgConfigHome:
        pick('GROKBOT_XDG_CONFIG_HOME') ??
        fileVars.XDG_CONFIG_HOME?.trim() ??
        resolveDefaultGrokbotXdgConfigHome(),
      allowedAgentId: pick('GROKBOT_ALLOWED_AGENT_ID'),
      displayName: pick('GROKBOT_DISPLAY_NAME'),
      avatarUrl: pick('GROKBOT_AVATAR_URL'),
      apiBase: pick('GROKBOT_API_BASE') ?? pick('CURSOR_API_BASE_URL'),
      mode: rawMode === 'live' || rawMode === 'mock' ? rawMode : undefined,
      engine:
        rawEngine === 'grok-bot-cli' || rawEngine === 'connect-rpc' || rawEngine === 'mock'
          ? rawEngine
          : undefined,
    };
  }

  private async persistEnvFileBestEffort(row: typeof schema.grokbotConfig.$inferSelect): Promise<void> {
    if (!this.envFilePath) return;
    // Only write if explicitly configured via XPLOREOS_GROKBOT_ENV or parent dir already exists on Linux
    const explicitPath = Boolean(process.env.XPLOREOS_GROKBOT_ENV);
    const parentDir = path.dirname(this.envFilePath);
    if (!explicitPath && !existsSync(parentDir)) return;

    try {
      await fs.mkdir(parentDir, { recursive: true });
      const bundle = parseHardeningBundle(row.cloudHardeningJson);
      const lines = [
        '# Managed by xploreos-agent (root-only credentials for single-bot Grok Bot bridge)',
        `GROKBOT_MODE=${row.mode}`,
        `GROKBOT_API_BASE=${row.apiBase}`,
        `GROKBOT_ALLOWED_AGENT_ID=${row.allowedAgentId}`,
        `GROKBOT_DISPLAY_NAME=${JSON.stringify(row.displayName)}`,
        `GROKBOT_AVATAR_URL=${row.avatarUrl}`,
        `GROKBOT_ACCESS_TOKEN=${row.accessToken}`,
        `GROKBOT_REFRESH_TOKEN=${row.refreshToken}`,
        ...(bundle.gatewayUrl ? [`GROK_BOT_GATEWAY_URL=${bundle.gatewayUrl}`] : []),
        ...(bundle.gatewayToken ? [`GROK_BOT_GATEWAY_TOKEN=${bundle.gatewayToken}`] : []),
        '',
      ];
      await fs.writeFile(this.envFilePath, lines.join('\n'), { encoding: 'utf8', mode: 0o600 });
      await fs.chmod(this.envFilePath, 0o600).catch(() => {});
    } catch {
      // Best-effort only: SQLite holds the authoritative state in dev/unprivileged setups
    }
  }

  private getConfigRow(): typeof schema.grokbotConfig.$inferSelect | undefined {
    return this.db
      .select()
      .from(schema.grokbotConfig)
      .where(eq(schema.grokbotConfig.id, 'default'))
      .get();
  }

  private requireConfigRow(): typeof schema.grokbotConfig.$inferSelect {
    const row = this.getConfigRow();
    if (row) return row;
    const now = new Date();
    const fallback: typeof schema.grokbotConfig.$inferInsert = {
      id: 'default',
      enabled: true,
      mode: 'mock',
      allowedAgentId: DEFAULT_AGENT_ID,
      displayName: DEFAULT_DISPLAY_NAME,
      avatarUrl: DEFAULT_AVATAR_URL,
      economyTier: 'learn',
      maxMessagesPerHour: 20,
      earnCoinsPerQuest: 5,
      apiBase: DEFAULT_API_BASE,
      accessToken: '',
      refreshToken: '',
      cloudHardeningJson: JSON.stringify({ ...DEFAULT_CLOUD_HARDENING, ...DEFAULT_GUARDRAILS }),
      lastError: null,
      updatedAt: now,
    };
    this.db.insert(schema.grokbotConfig).values(fallback).onConflictDoNothing().run();
    return this.getConfigRow()!;
  }

  private ensureWelcomeGreeting(): void {
    const mainThreadId = this.ensureDefaultThread(this.activeProfileId);
    const countRow = this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.grokbotMessages)
      .where(eq(schema.grokbotMessages.profileId, this.activeProfileId))
      .get();
    if (Number(countRow?.count ?? 0) > 0) return;

    const companion = this.resolveEffectiveCompanion(this.activeProfileId);
    const buddyName = companion.displayName.trim() || DEFAULT_DISPLAY_NAME;
    this.db
      .insert(schema.grokbotMessages)
      .values({
        id: `welcome-${this.activeProfileId}-${crypto.randomUUID().slice(0, 8)}`,
        remoteEntryId: null,
        threadId: mainThreadId,
        role: 'bot',
        textSanitized: `Hi Explorer! I'm ${buddyName}, your safe adventure helper! Ask me about space rockets, dinosaurs, silly math puzzles, or let's dream up a brand-new story together!`,
        attachmentsJson: '[]',
        suggestedRepliesJson: JSON.stringify(DEFAULT_WELCOME_SUGGESTIONS),
        status: 'complete',
        coinsAwarded: 0,
        createdAt: new Date(),
        profileId: this.activeProfileId,
      })
      .run();
  }

  getPublicConfig(): GrokbotConfig {
    const row = this.requireConfigRow();
    const bundle = parseHardeningBundle(row.cloudHardeningJson);
    const cliAvailable = this.cliProbe ? this.cliProbe.available : this.cliAdapter.isAvailable();
    const cliVersion = this.cliProbe?.version ?? null;
    const gatewayUrl = bundle.gatewayUrl || process.env.GROK_BOT_GATEWAY_URL?.trim() || null;
    const hasGatewayCreds = Boolean(
      (bundle.gatewayUrl && bundle.gatewayToken) ||
        (process.env.GROK_BOT_GATEWAY_URL?.trim() && process.env.GROK_BOT_GATEWAY_TOKEN?.trim())
    );
    const sandAuth = this.resolveSandSecretsAuth();
    const hasCredentials = Boolean(
      row.accessToken.trim() ||
        row.refreshToken.trim() ||
        sandAuth?.accessToken ||
        hasGatewayCreds ||
        this.cliProbe?.appSessionUsable ||
        this.cliProbe?.gatewayAuthPresent
    );
    const effectiveEngine: GrokbotEngine =
      row.mode === 'mock'
        ? 'mock'
        : bundle.engine === 'mock'
          ? 'grok-bot-cli'
          : bundle.engine;

    let connectionStatus: GrokbotConfig['connectionStatus'];
    if (row.mode === 'mock') {
      connectionStatus = 'mock';
    } else if (!hasCredentials) {
      connectionStatus = 'unconfigured';
    } else if (row.lastError) {
      connectionStatus = 'error';
    } else {
      connectionStatus = 'connected';
    }

    return {
      enabled: row.enabled,
      mode: row.mode,
      engine: effectiveEngine,
      cliAvailable,
      cliVersion,
      allowedAgentId: row.allowedAgentId,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      economyTier: row.economyTier,
      maxMessagesPerHour: row.maxMessagesPerHour,
      earnCoinsPerQuest: row.earnCoinsPerQuest,
      hasCredentials,
      hasGatewayConfig: hasGatewayCreds,
      gatewayUrl,
      connectionStatus,
      lastError: row.lastError ?? null,
      redactPii: bundle.redactPii,
      blockExternalLinks: bundle.blockExternalLinks,
      ageFilterEnabled: bundle.ageFilterEnabled,
      autoModerate: bundle.autoModerate,
      cloudHardeningChecklist: parseCloudHardening(row.cloudHardeningJson),
    };
  }

  getBootstrapSummary(): GrokbotBootstrapSummary {
    const cfg = this.getPublicConfig();
    const companion = this.resolveEffectiveCompanion(this.activeProfileId);
    return {
      enabled: cfg.enabled,
      displayName: companion.displayName,
      avatarUrl: cfg.avatarUrl,
      mode: cfg.mode,
    };
  }

  async updateConfig(input: GrokbotConfigUpdateInput): Promise<GrokbotConfig> {
    const current = this.requireConfigRow();
    const currentBundle = parseHardeningBundle(current.cloudHardeningJson);
    const nextBundle: PersistedHardeningBundle = {
      noVaultPayments: input.cloudHardeningChecklist?.noVaultPayments ?? currentBundle.noVaultPayments,
      noPersonalConnectors:
        input.cloudHardeningChecklist?.noPersonalConnectors ?? currentBundle.noPersonalConnectors,
      noLocalExec: input.cloudHardeningChecklist?.noLocalExec ?? currentBundle.noLocalExec,
      kidSafePrompt: input.cloudHardeningChecklist?.kidSafePrompt ?? currentBundle.kidSafePrompt,
      engine: input.engine ?? currentBundle.engine,
      redactPii: input.redactPii ?? currentBundle.redactPii,
      blockExternalLinks: input.blockExternalLinks ?? currentBundle.blockExternalLinks,
      ageFilterEnabled: input.ageFilterEnabled ?? currentBundle.ageFilterEnabled,
      autoModerate: input.autoModerate ?? currentBundle.autoModerate,
      ...(currentBundle.gatewayUrl ? { gatewayUrl: currentBundle.gatewayUrl } : {}),
      ...(currentBundle.gatewayToken ? { gatewayToken: currentBundle.gatewayToken } : {}),
    };

    let nextAccessToken = current.accessToken;
    let nextRefreshToken = current.refreshToken;
    let nextMode = input.mode ?? current.mode;
    let nextLastError = current.lastError;

    if (input.engine === 'mock' && !input.mode) {
      nextMode = 'mock';
    } else if ((input.engine === 'grok-bot-cli' || input.engine === 'connect-rpc') && !input.mode) {
      nextMode = 'live';
    }

    if (input.clearCredentials) {
      nextAccessToken = '';
      nextRefreshToken = '';
      delete nextBundle.gatewayUrl;
      delete nextBundle.gatewayToken;
      nextLastError = null;
      if (!input.mode) nextMode = 'mock';
      if (this.cliProbe) {
        this.cliProbe = {
          ...this.cliProbe,
          gatewayAuthPresent: false,
          appSessionPresent: false,
          appSessionUsable: false,
          appSessionError: null,
        };
      }
    } else {
      if (typeof input.accessToken === 'string' && input.accessToken.trim().length > 0) {
        nextAccessToken = input.accessToken.trim();
        nextLastError = null;
      }
      if (typeof input.refreshToken === 'string' && input.refreshToken.trim().length > 0) {
        nextRefreshToken = input.refreshToken.trim();
        nextLastError = null;
      }
      if (typeof input.gatewayUrl === 'string' && input.gatewayUrl.trim().length > 0) {
        nextBundle.gatewayUrl = input.gatewayUrl.trim();
        nextLastError = null;
      }
      if (typeof input.gatewayToken === 'string' && input.gatewayToken.trim().length > 0) {
        nextBundle.gatewayToken = input.gatewayToken.trim();
        nextLastError = null;
      }
    }

    if (nextMode === 'mock') {
      nextLastError = null;
    }

    const nextDisplayName =
      typeof input.displayName === 'string' && input.displayName.trim().length > 0
        ? sanitizeGrokbotText(input.displayName, 48) || current.displayName
        : current.displayName;
    const nextAllowedAgentId =
      typeof input.allowedAgentId === 'string' && input.allowedAgentId.trim().length > 0
        ? input.allowedAgentId.trim().slice(0, 128)
        : current.allowedAgentId;
    const nextAvatarUrl =
      typeof input.avatarUrl === 'string' && input.avatarUrl.trim().length > 0
        ? input.avatarUrl.trim()
        : current.avatarUrl;
    const nextMaxMessagesPerHour =
      input.maxMessagesPerHour !== undefined && Number.isFinite(Number(input.maxMessagesPerHour))
        ? Math.min(120, Math.max(1, Math.floor(Number(input.maxMessagesPerHour))))
        : current.maxMessagesPerHour;
    const nextEarnCoinsPerQuest =
      input.earnCoinsPerQuest !== undefined && Number.isFinite(Number(input.earnCoinsPerQuest))
        ? Math.min(25, Math.max(0, Math.floor(Number(input.earnCoinsPerQuest))))
        : current.earnCoinsPerQuest;

    this.db
      .update(schema.grokbotConfig)
      .set({
        enabled: input.enabled ?? current.enabled,
        mode: nextMode,
        allowedAgentId: nextAllowedAgentId,
        displayName: nextDisplayName,
        avatarUrl: nextAvatarUrl,
        economyTier: input.economyTier ?? current.economyTier,
        maxMessagesPerHour: nextMaxMessagesPerHour,
        earnCoinsPerQuest: nextEarnCoinsPerQuest,
        apiBase: input.apiBase ? normalizeApiBase(input.apiBase) : current.apiBase,
        accessToken: nextAccessToken,
        refreshToken: nextRefreshToken,
        cloudHardeningJson: JSON.stringify(nextBundle),
        lastError: nextLastError,
        updatedAt: new Date(),
      })
      .where(eq(schema.grokbotConfig.id, 'default'))
      .run();

    if (nextAllowedAgentId !== current.allowedAgentId) {
      this.profileThreadCursors.clear();
    }

    // Instant Kill-Switch: when Parent triggers "Pause AI", halt active inference immediately!
    if (input.enabled === false) {
      this.cliAdapter.killActiveProcess();
      await this.interruptRun();
    }

    const updatedRow = this.requireConfigRow();
    await this.persistEnvFileBestEffort(updatedRow);
    this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: this.isThinking });
    return this.getPublicConfig();
  }

  private toMessage(row: typeof schema.grokbotMessages.$inferSelect): GrokbotMessage {
    return {
      id: row.id,
      threadId: row.threadId || this.defaultThreadIdFor(row.profileId),
      role: row.role,
      textSanitized: row.textSanitized,
      attachments: parseJsonArray<GrokbotAttachment>(row.attachmentsJson),
      suggestedReplies: parseJsonArray<string>(row.suggestedRepliesJson),
      status: row.status,
      coinsAwarded: row.coinsAwarded,
      createdAt: row.createdAt.toISOString(),
    };
  }

  getMessages(limit = 60, profileId = this.activeProfileId, threadId?: string): GrokbotMessage[] {
    this.ensureThreadSchema();
    const safeLimit = Math.min(200, Math.max(1, Math.floor(limit)));
    const whereClause = threadId
      ? and(eq(schema.grokbotMessages.profileId, profileId), eq(schema.grokbotMessages.threadId, threadId))
      : eq(schema.grokbotMessages.profileId, profileId);
    const rows = this.db
      .select()
      .from(schema.grokbotMessages)
      .where(whereClause)
      .orderBy(desc(schema.grokbotMessages.createdAt), asc(schema.grokbotMessages.role), desc(schema.grokbotMessages.id))
      .limit(safeLimit)
      .all();
    rows.reverse();
    return rows.map((r) => this.toMessage(r));
  }

  getMessageCount(profileId = this.activeProfileId): number {
    const row = this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.grokbotMessages)
      .where(eq(schema.grokbotMessages.profileId, profileId))
      .get();
    return Number(row?.count ?? 0);
  }

  getRemainingThisHour(): number {
    const cfg = this.requireConfigRow();
    const oneHourAgo = new Date(Date.now() - 60 * 60_000);
    const row = this.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.grokbotMessages)
      .where(
        and(
          eq(schema.grokbotMessages.role, 'kid'),
          eq(schema.grokbotMessages.profileId, this.activeProfileId),
          gte(schema.grokbotMessages.createdAt, oneHourAgo)
        )
      )
      .get();
    const used = Number(row?.count ?? 0);
    return Math.max(0, cfg.maxMessagesPerHour - used);
  }

  getKidState(requestedThreadId?: string): GrokbotKidState {
    const cfg = this.getPublicConfig();
    const companion = this.resolveEffectiveCompanion(this.activeProfileId);
    const activeThreadId = this.resolveActiveThreadId(requestedThreadId, this.activeProfileId);
    const threads = this.listThreads(this.activeProfileId, true);
    const messages = this.getMessages(60, this.activeProfileId, activeThreadId).filter(
      (m) => !this.isInternalMcpAuditMessage(m.id, m.textSanitized)
    );
    const latestBot = [...messages].reverse().find((m) => m.role === 'bot');
    const suggestedReplies =
      latestBot && latestBot.suggestedReplies.length > 0
        ? latestBot.suggestedReplies
        : DEFAULT_WELCOME_SUGGESTIONS;

    const offlineFallbackActive =
      cfg.mode === 'live' && Boolean(cfg.lastError && /offline fallback/i.test(cfg.lastError));

    return {
      enabled: cfg.enabled,
      mode: cfg.mode,
      displayName: companion.displayName,
      avatarUrl: cfg.avatarUrl,
      economyTier: cfg.economyTier,
      remainingThisHour: this.getRemainingThisHour(),
      maxMessagesPerHour: cfg.maxMessagesPerHour,
      isThinking: this.isThinking,
      bedtimeLocked: isBedtimeLockedNow(this.getPolicies()),
      offlineFallbackActive,
      syncWarning: cfg.mode === 'live' ? (cfg.lastError ?? null) : null,
      activeThreadId,
      threads,
      messages,
      suggestedReplies,
      starterPrompts: GROKBOT_STARTER_PROMPTS,
    };
  }

  getOverviewSummary(profileId = this.activeProfileId) {
    return {
      config: this.getPublicConfig(),
      activeCompanion: this.resolveEffectiveCompanion(profileId),
      messageCount: this.getMessageCount(profileId),
      recentMessages: this.getMessages(20, profileId),
    };
  }

  clearTranscript(): { deletedCount: number; messages: GrokbotMessage[] } {
    this.ensureThreadSchema();
    const before = this.getMessageCount();
    this.db.delete(schema.grokbotMessages).where(eq(schema.grokbotMessages.profileId, this.activeProfileId)).run();
    this.db.delete(schema.grokbotThreads).where(eq(schema.grokbotThreads.profileId, this.activeProfileId)).run();
    this.activeThreadByProfile.delete(this.activeProfileId);
    this.lastDispatchedThreadByProfile.delete(this.activeProfileId);
    this.ensureWelcomeGreeting();
    const activeThreadId = this.resolveActiveThreadId(undefined, this.activeProfileId);
    this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: false, threadId: activeThreadId });
    return { deletedCount: before, messages: this.getMessages(60, this.activeProfileId, activeThreadId) };
  }

  // =========================================================================
  // Connect-RPC Transport (Strict Allowlist + OAuth Refresh on 401)
  // =========================================================================

  private async refreshAccessToken(
    row: typeof schema.grokbotConfig.$inferSelect,
    refreshTokenOverride?: string
  ): Promise<string | null> {
    const refreshToken = (refreshTokenOverride ?? row.refreshToken).trim();
    if (!refreshToken) return null;

    const url = `${normalizeApiBase(row.apiBase)}/oauth/token`;
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!resp.ok) {
        return null;
      }
      const data = (await resp.json()) as Record<string, unknown>;
      const newAccess = typeof data.access_token === 'string' ? data.access_token.trim() : '';
      const newRefresh = typeof data.refresh_token === 'string' ? data.refresh_token.trim() : refreshToken;
      if (!newAccess) return null;

      if (!refreshTokenOverride || row.accessToken.trim() || row.refreshToken.trim()) {
        this.db
          .update(schema.grokbotConfig)
          .set({
            accessToken: newAccess,
            refreshToken: newRefresh,
            lastError: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.grokbotConfig.id, 'default'))
          .run();

        await this.persistEnvFileBestEffort(this.requireConfigRow());
      }
      return newAccess;
    } catch {
      return null;
    }
  }

  private async callConnectRpc<TResp>(
    method: string,
    payload: Record<string, unknown>,
    signal?: AbortSignal,
    opts?: { suppressLastError?: boolean }
  ): Promise<TResp> {
    if (!ALLOWED_LIVE_RPCS.has(method)) {
      throw new Error(`RPC method "${method}" is blocked by XploreOS GrokBot allowlist`);
    }

    let row = this.requireConfigRow();
    const sandAuth = this.resolveSandSecretsAuth();
    let token = row.accessToken.trim() || sandAuth?.accessToken?.trim() || '';
    const effectiveRefreshToken = row.refreshToken.trim() || sandAuth?.refreshToken?.trim() || '';
    const usingSandSecretRefresh = !row.refreshToken.trim() && Boolean(sandAuth?.refreshToken?.trim());

    if (!token && effectiveRefreshToken) {
      const refreshed = await this.refreshAccessToken(
        row,
        usingSandSecretRefresh ? effectiveRefreshToken : undefined
      );
      if (refreshed) {
        token = refreshed;
        row = this.requireConfigRow();
      }
    }
    if (!token) {
      throw new Error('Grok Bot credentials are not configured on this XploreOS appliance');
    }

    const endpoint = `${normalizeApiBase(row.apiBase)}/aiserver.v1.GrokBotService/${method}`;
    const clientVersion =
      process.env.SAND_CLIENT_VERSION?.trim() || sandAuth?.appVersion || '1.14.0';
    const boxNamespace = process.env.SAND_BOX_NAMESPACE?.trim() || 'prod';

    const execute = async (bearer: string) =>
      fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Connect-Protocol-Version': '1',
          Authorization: `Bearer ${bearer}`,
          'x-cursor-client-type': 'sand',
          'x-cursor-client-version': clientVersion,
          'x-sand-box-namespace': boxNamespace,
          ...(sandAuth?.teamId ? { 'x-cursor-team-id': sandAuth.teamId } : {}),
        },
        body: JSON.stringify(payload),
        signal: signal ?? AbortSignal.timeout(25_000),
      });

    let resp = await execute(token);
    if (resp.status === 401 && effectiveRefreshToken) {
      const refreshed = await this.refreshAccessToken(
        row,
        usingSandSecretRefresh ? effectiveRefreshToken : undefined
      );
      if (refreshed) {
        resp = await execute(refreshed);
      }
    }

    if (!resp.ok) {
      const detail = await resp.text().catch(() => '');
      const errMsg = `GrokBotService/${method} failed (HTTP ${resp.status})${detail ? `: ${detail.slice(0, 180)}` : ''}`;
      if (!opts?.suppressLastError) {
        this.recordLastError(errMsg);
      }
      throw new Error(errMsg);
    }

    if (!opts?.suppressLastError) {
      this.recordLastError(null);
    }
    return (await resp.json()) as TResp;
  }

  private recordLastError(errMsg: string | null): void {
    this.db
      .update(schema.grokbotConfig)
      .set({ lastError: errMsg, updatedAt: new Date() })
      .where(eq(schema.grokbotConfig.id, 'default'))
      .run();
  }

  // =========================================================================
  // PARENT-ONLY Operations: Bot Inventory, CRUD, Assignment, Skills & Testing
  // =========================================================================

  async listParentAgents(profileId = this.activeProfileId): Promise<{
    mode: 'live' | 'mock';
    agents: GrokbotRemoteAgent[];
    allowedAgentId: string;
    activeCompanion: GrokbotChildAssignment;
    cliAvailable: boolean;
    cliVersion: string | null;
  }> {
    const row = this.requireConfigRow();
    const cliAvailable = this.cliProbe ? this.cliProbe.available : this.cliAdapter.isAvailable();
    const cliVersion = this.cliProbe?.version ?? null;
    const activeCompanion = this.resolveEffectiveCompanion(profileId);

    if (row.mode === 'mock') {
      return {
        mode: 'mock',
        agents: this.mockAgents.map((a) => ({ ...a })),
        allowedAgentId: row.allowedAgentId,
        activeCompanion,
        cliAvailable,
        cliVersion,
      };
    }

    const bundle = parseHardeningBundle(row.cloudHardeningJson);
    const preferCli = bundle.engine !== 'connect-rpc' && this.cliAdapter.isAvailable();

    if (preferCli) {
      try {
        const agents = await this.cliAdapter.listBots(this.buildCliCredentials());
        this.rememberAgentNames(agents);
        this.recordLastError(null);
        return {
          mode: 'live',
          agents,
          allowedAgentId: row.allowedAgentId,
          activeCompanion,
          cliAvailable,
          cliVersion,
        };
      } catch (cliErr) {
        const hasRpcTokens = this.hasEffectiveConnectRpcAuth(row);
        if (!hasRpcTokens) {
          const msg = cliErr instanceof Error ? cliErr.message : 'grok-bot-cli list failed';
          this.recordLastError(msg);
          throw cliErr;
        }
        // Fall through to Connect-RPC fallback when OAuth / Thick Client tokens are present
      }
    }

    const resp = await this.callConnectRpc<{ agents?: Array<Record<string, unknown>> }>('ListGrokBotAgents', {
      includeTeamAgents: false,
    });

    const agents: GrokbotRemoteAgent[] = [];
    for (const raw of resp.agents ?? []) {
      const agentId = String(raw.agentId ?? raw.agent_id ?? raw.id ?? raw.legacyAgentId ?? raw.legacy_agent_id ?? '').trim();
      if (!agentId) continue;
      const name = String(raw.name ?? raw.title ?? agentId).trim();
      const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : undefined;
      const description = String(raw.description ?? raw.publicDescription ?? raw.public_description ?? raw.subtitle ?? '').trim();
      const avatarUrl = typeof raw.avatarUrl === 'string' && raw.avatarUrl.trim() ? raw.avatarUrl.trim() : undefined;
      agents.push({
        agentId,
        name,
        ...(title ? { title } : {}),
        description,
        ...(avatarUrl ? { avatarUrl } : {}),
        status: 'ready',
        source: 'live',
      });
    }

    this.rememberAgentNames(agents);
    return {
      mode: 'live',
      agents,
      allowedAgentId: row.allowedAgentId,
      activeCompanion,
      cliAvailable,
      cliVersion,
    };
  }

  async getRemoteBot(ref: string): Promise<{ mode: 'live' | 'mock'; bot: GrokbotRemoteAgent }> {
    const cleanRef = String(ref ?? '').trim();
    if (!cleanRef || cleanRef.startsWith('-')) {
      throw new Error('Valid bot reference is required');
    }
    const row = this.requireConfigRow();
    if (row.mode === 'mock') {
      const found = this.mockAgents.find(
        (a) => a.agentId === cleanRef || a.name.toLowerCase() === cleanRef.toLowerCase()
      );
      if (!found) {
        throw new Error(`Bot "${cleanRef}" not found`);
      }
      return { mode: 'mock', bot: { ...found } };
    }

    const bot = await this.cliAdapter.getBot(cleanRef, this.buildCliCredentials());
    this.recordLastError(null);
    return { mode: 'live', bot };
  }

  async createRemoteBot(input: GrokbotBotCreateInput): Promise<{
    mode: 'live' | 'mock';
    bot: GrokbotRemoteAgent;
    agents: GrokbotRemoteAgent[];
    config: GrokbotConfig;
    activeCompanion?: GrokbotChildAssignment;
  }> {
    const parsedRes = GrokbotBotCreateInputSchema.safeParse(input);
    if (!parsedRes.success) {
      const issue = parsedRes.error.issues[0];
      throw new Error(issue ? `${issue.path.join('.') || 'input'}: ${issue.message}` : 'Invalid bot payload');
    }
    const parsed = parsedRes.data;
    const row = this.requireConfigRow();

    let bot: GrokbotRemoteAgent;
    let agents: GrokbotRemoteAgent[];

    if (row.mode === 'mock') {
      const slug = parsed.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 28);
      const agentId = `bot-${slug || 'companion'}-${crypto.randomBytes(3).toString('hex')}`;
      bot = {
        agentId,
        name: parsed.name.trim(),
        ...(parsed.title?.trim() ? { title: parsed.title.trim() } : {}),
        description: parsed.description?.trim() ?? '',
        kind: 'bot',
        avatarShape: parsed.avatarShape ?? 'gem',
        avatarColor: parsed.avatarColor ?? 'blue',
        notifyOnAgentUpdates: true,
        hiddenFromSidebar: false,
        status: 'ready',
        source: 'mock',
      };
      this.mockAgents.push(bot);
      agents = this.mockAgents.map((a) => ({ ...a }));
    } else {
      bot = await this.cliAdapter.createBot(parsed, this.buildCliCredentials());
      this.recordLastError(null);
      agents = await this.cliAdapter.listBots(this.buildCliCredentials()).catch(() => [bot]);
    }

    this.rememberAgentNames([bot, ...agents]);
    let activeCompanion: GrokbotChildAssignment | undefined;
    if (parsed.assignToProfileId || parsed.setAsDefault) {
      const assigned = await this.assignBotToChild({
        profileId: parsed.assignToProfileId,
        agentId: bot.agentId,
        displayName: bot.name,
        setAsDefault: Boolean(parsed.setAsDefault),
      });
      activeCompanion = assigned.activeCompanion;
    } else {
      this.rememberAgentNames([bot, ...agents]);
    this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: this.isThinking });
    }

    return {
      mode: row.mode,
      bot,
      agents,
      config: this.getPublicConfig(),
      ...(activeCompanion ? { activeCompanion } : {}),
    };
  }

  async updateRemoteBot(
    ref: string,
    input: GrokbotBotUpdateInput
  ): Promise<{
    mode: 'live' | 'mock';
    bot: GrokbotRemoteAgent;
    agents: GrokbotRemoteAgent[];
    config: GrokbotConfig;
  }> {
    const cleanRef = String(ref ?? '').trim();
    if (!cleanRef || cleanRef.startsWith('-')) {
      throw new Error('Valid bot reference is required');
    }
    const parsedRes = GrokbotBotUpdateInputSchema.safeParse(input);
    if (!parsedRes.success) {
      const issue = parsedRes.error.issues[0];
      throw new Error(issue ? `${issue.path.join('.') || 'input'}: ${issue.message}` : 'Invalid bot update payload');
    }
    const parsed = parsedRes.data;
    const row = this.requireConfigRow();

    let bot: GrokbotRemoteAgent;
    let agents: GrokbotRemoteAgent[];

    if (row.mode === 'mock') {
      const idx = this.mockAgents.findIndex(
        (a) => a.agentId === cleanRef || a.name.toLowerCase() === cleanRef.toLowerCase()
      );
      if (idx === -1) {
        throw new Error(`Bot "${cleanRef}" not found`);
      }
      const existing = this.mockAgents[idx];
      const updated: GrokbotRemoteAgent = {
        ...existing,
        ...(parsed.name !== undefined ? { name: parsed.name.trim() } : {}),
        ...(parsed.title !== undefined ? { title: parsed.title.trim() } : {}),
        ...(parsed.description !== undefined ? { description: parsed.description.trim() } : {}),
        ...(parsed.avatarShape !== undefined ? { avatarShape: parsed.avatarShape } : {}),
        ...(parsed.avatarColor !== undefined ? { avatarColor: parsed.avatarColor } : {}),
        ...(typeof parsed.notifyOnAgentUpdates === 'boolean'
          ? { notifyOnAgentUpdates: parsed.notifyOnAgentUpdates }
          : {}),
        ...(typeof parsed.hiddenFromSidebar === 'boolean'
          ? { hiddenFromSidebar: parsed.hiddenFromSidebar }
          : {}),
      };
      this.mockAgents[idx] = updated;
      bot = { ...updated };
      agents = this.mockAgents.map((a) => ({ ...a }));
    } else {
      try {
        bot = await this.cliAdapter.updateBot(cleanRef, parsed, this.buildCliCredentials());
        this.recordLastError(null);
        agents = await this.cliAdapter.listBots(this.buildCliCredentials()).catch(() => [bot]);
      } catch (cliErr) {
        if (!this.hasEffectiveConnectRpcAuth(row)) {
          throw cliErr;
        }
        const rpcResp = await this.callConnectRpc<{ agent?: Record<string, unknown> }>(
          'UpdateGrokBotAgent',
          {
            id: cleanRef,
            ...(parsed.name !== undefined ? { name: parsed.name.trim() } : {}),
            ...(parsed.title !== undefined ? { title: parsed.title.trim() } : {}),
            ...(parsed.description !== undefined ? { description: parsed.description.trim() } : {}),
            ...(parsed.avatarShape !== undefined ? { avatarShape: parsed.avatarShape } : {}),
            ...(parsed.avatarColor !== undefined ? { avatarColor: parsed.avatarColor } : {}),
            partialUpdate: true,
          }
        );
        const raw = rpcResp.agent ?? {};
        bot = {
          agentId: String(raw.agentId ?? raw.id ?? cleanRef).trim(),
          name: String(raw.name ?? parsed.name ?? cleanRef).trim(),
          ...(typeof raw.title === 'string' && raw.title.trim() ? { title: raw.title.trim() } : {}),
          description: String(raw.description ?? parsed.description ?? '').trim(),
          kind: 'bot',
          status: 'ready',
          source: 'live',
        };
        agents = [bot];
      }
    }

    this.rememberAgentNames([bot, ...agents]);
    this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: this.isThinking });
    return {
      mode: row.mode,
      bot,
      agents,
      config: this.getPublicConfig(),
    };
  }

  async deleteRemoteBot(ref: string): Promise<{
    mode: 'live' | 'mock';
    deletedRef: string;
    agents: GrokbotRemoteAgent[];
    config: GrokbotConfig;
  }> {
    const cleanRef = String(ref ?? '').trim();
    if (!cleanRef || cleanRef.startsWith('-')) {
      throw new Error('Valid bot reference is required');
    }
    const row = this.requireConfigRow();
    if (cleanRef === row.allowedAgentId) {
      throw new Error(
        `Cannot delete "${cleanRef}" while it is pinned as the household default AI companion. Select another default bot first.`
      );
    }

    if (row.mode === 'mock') {
      const target = this.mockAgents.find(
        (a) => a.agentId === cleanRef || a.name.toLowerCase() === cleanRef.toLowerCase()
      );
      if (!target) {
        throw new Error(`Bot "${cleanRef}" not found`);
      }
      if (target.agentId === row.allowedAgentId) {
        throw new Error(
          `Cannot delete "${target.name}" (${target.agentId}) while it is pinned as the household default AI companion. Select another default bot first.`
        );
      }
      this.mockAgents = this.mockAgents.filter((a) => a.agentId !== target.agentId);
      this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: this.isThinking });
      return {
        mode: 'mock',
        deletedRef: target.agentId,
        agents: this.mockAgents.map((a) => ({ ...a })),
        config: this.getPublicConfig(),
      };
    }

    const deleted = await this.cliAdapter.deleteBot(cleanRef, this.buildCliCredentials());
    this.recordLastError(null);
    const agents = await this.cliAdapter.listBots(this.buildCliCredentials()).catch(() => []);
    this.rememberAgentNames(agents);
    this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: this.isThinking });
    return {
      mode: 'live',
      deletedRef: deleted.agentId || cleanRef,
      agents,
      config: this.getPublicConfig(),
    };
  }

  async assignBotToChild(input: {
    profileId?: string;
    agentId?: string;
    displayName?: string;
    setAsDefault?: boolean;
    clearCustom?: boolean;
  }): Promise<{
    config: GrokbotConfig;
    activeCompanion: GrokbotChildAssignment;
  }> {
    const profileId = input.profileId?.trim() || undefined;
    const targetProfileId = profileId || this.activeProfileId;
    const cleanAgentId = typeof input.agentId === 'string' ? input.agentId.trim().slice(0, 128) : '';
    const cleanDisplayName =
      typeof input.displayName === 'string' && input.displayName.trim().length > 0
        ? sanitizeGrokbotText(input.displayName, 48) || undefined
        : undefined;

    if (input.clearCustom && profileId) {
      this.setChildAssignment?.(profileId, null, null);
    } else {
      if (!cleanAgentId) {
        throw new Error('agentId is required to assign an AI companion');
      }
      const resolvedDisplayName = cleanDisplayName || this.resolveKnownAgentName(cleanAgentId);
      if (input.setAsDefault || !profileId) {
        await this.updateConfig({
          allowedAgentId: cleanAgentId,
          ...(resolvedDisplayName ? { displayName: resolvedDisplayName } : {}),
        });
        this.profileThreadCursors.clear();
      }
      if (profileId && !input.clearCustom) {
        this.setChildAssignment?.(profileId, cleanAgentId, resolvedDisplayName ?? null);
      }
    }

    this.profileThreadCursors.delete(targetProfileId);
    this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: this.isThinking });
    return {
      config: this.getPublicConfig(),
      activeCompanion: this.resolveEffectiveCompanion(targetProfileId),
    };
  }

  async listRemoteSkills(): Promise<{ mode: 'live' | 'mock'; skills: GrokbotSkill[] }> {
    const row = this.requireConfigRow();
    if (row.mode === 'mock') {
      return {
        mode: 'mock',
        skills: this.mockSkills.map((s) => ({ ...s })),
      };
    }

    const skills = await this.cliAdapter.listSkills(this.buildCliCredentials());
    this.recordLastError(null);
    return { mode: 'live', skills };
  }

  async addRemoteSkill(skillPath: string): Promise<{ mode: 'live' | 'mock'; skill: GrokbotSkill }> {
    const row = this.requireConfigRow();
    if (row.mode === 'mock') {
      const targetFile = skillPath.endsWith('.md') ? skillPath : path.join(skillPath, 'SKILL.md');
      const raw = existsSync(targetFile) ? readFileSync(targetFile, 'utf8') : '';
      const nameMatch = /^name:\s*["']?([^"'\r\n]+)["']?/m.exec(raw);
      const descMatch = /^description:\s*["']?([^"'\r\n]+)["']?/m.exec(raw);
      const name = (nameMatch?.[1] || path.basename(path.dirname(targetFile)) || 'xploreos-skill').trim();
      const description = descMatch?.[1]?.trim();
      const skill: GrokbotSkill = {
        id: name,
        name,
        source: 'workflow',
        ...(description ? { description } : {}),
      };
      this.mockSkills = [...this.mockSkills.filter((s) => s.id !== skill.id && s.name !== skill.name), skill];
      return { mode: 'mock', skill };
    }

    const skill = await this.cliAdapter.addSkill(skillPath, this.buildCliCredentials());
    this.recordLastError(null);
    return { mode: 'live', skill };
  }

  async removeRemoteSkill(skillRef: string): Promise<{ mode: 'live' | 'mock'; skill: GrokbotSkill }> {
    const row = this.requireConfigRow();
    if (row.mode === 'mock') {
      const needle = skillRef.trim().toLowerCase();
      const match = this.mockSkills.find((s) => s.id.toLowerCase() === needle || s.name.toLowerCase() === needle);
      if (!match) {
        throw new Error(`No skill "${skillRef}".`);
      }
      this.mockSkills = this.mockSkills.filter((s) => s.id !== match.id);
      return { mode: 'mock', skill: match };
    }

    const skill = await this.cliAdapter.removeSkill(skillRef, this.buildCliCredentials());
    this.recordLastError(null);
    return { mode: 'live', skill };
  }

  async sendParentTestPrompt(input: {
    agentId?: string;
    prompt: string;
    profileId?: string;
    hintAttemptCount?: number;
  }): Promise<GrokbotTestPromptResult> {
    const prompt = String(input.prompt ?? '').trim();
    if (!prompt) {
      throw new Error('Test prompt cannot be empty');
    }

    const startedAt = Date.now();
    const cfg = this.requireConfigRow();
    const guardrails = parseHardeningBundle(cfg.cloudHardeningJson);
    const targetProfileId = input.profileId?.trim() || this.activeProfileId;
    const companion = this.resolveEffectiveCompanion(targetProfileId);
    const targetAgentId = input.agentId?.trim() || companion.agentId.trim();
    if (!targetAgentId) {
      throw new Error('Select a bot before running a test prompt');
    }

    let botName =
      targetAgentId === companion.agentId ? companion.displayName : targetAgentId;
    let rawReply = '';

    if (cfg.mode === 'mock') {
      const mockBot = this.mockAgents.find(
        (a) => a.agentId === targetAgentId || a.name.toLowerCase() === targetAgentId.toLowerCase()
      );
      if (mockBot) {
        botName = mockBot.name;
      }
      const baseReply = this.generateMockReply(botName, prompt, '', input.hintAttemptCount).text;
      const instructionsNote = mockBot?.description?.trim()
        ? ` (Instructions: ${mockBot.description.trim().slice(0, 140)})`
        : '';
      rawReply = `[${botName}] ${baseReply}${instructionsNote}`;
    } else {
      const outboundPrompt = this.prepareOutboundPrompt(
        prompt,
        guardrails,
        '',
        targetProfileId,
        input.hintAttemptCount
      );
      const preferCli =
        guardrails.engine !== 'connect-rpc' &&
        this.cliAdapter.isAvailable() &&
        !this.temporalAgentIds.has(targetAgentId);
      const canUseConnectRpc = this.hasEffectiveConnectRpcAuth(cfg);

      if (preferCli) {
        try {
          const res = await this.cliAdapter.sendAndPoll({
            target: targetAgentId,
            prompt: outboundPrompt,
            creds: this.buildCliCredentials(),
          });
          rawReply = res.text;
        } catch (cliErr) {
          const errMsg = cliErr instanceof Error ? cliErr.message : String(cliErr);
          if (/\b409\b|runs on the server/i.test(errMsg)) {
            this.temporalAgentIds.add(targetAgentId);
          }
          if (!canUseConnectRpc) {
            throw cliErr;
          }
          const res = await this.runConnectRpcTurn(
            cfg,
            targetAgentId,
            outboundPrompt,
            () => {},
            AbortSignal.timeout(45_000)
          );
          rawReply = res.text;
        }
      } else if (canUseConnectRpc) {
        const res = await this.runConnectRpcTurn(
          cfg,
          targetAgentId,
          outboundPrompt,
          () => {},
          AbortSignal.timeout(45_000)
        );
        rawReply = res.text;
      } else {
        throw new Error('No live Grok Bot CLI or credentials available on this device');
      }
    }

    const reply =
      sanitizeInboundBotText(stripCompassArtifactBlocks(rawReply), guardrails, botName) ||
      `${botName} is ready to explore!`;
    const durationMs = Math.max(0, Date.now() - startedAt);
    const linksBlocked = (reply.match(/\[link hidden by Parent\]/g) ?? []).length;

    return {
      ok: true,
      mode: cfg.mode,
      agentId: targetAgentId,
      botName,
      prompt,
      reply,
      durationMs,
      latencyMs: durationMs,
      guardrailCheck: {
        verified: true,
        linksBlocked,
        piiRedacted: guardrails.redactPii,
        ageFiltered: guardrails.ageFilterEnabled,
      },
    };
  }

  /**
   * Sends a structured parent/system prompt (e.g. JSON worksheet blueprint generation) directly
   * to the live GrokBot agent WITHOUT wrapping it in the young-child chat persona or truncating
   * at 2,000 characters. Never writes to the child's chat transcript.
   */
  async runStructuredParentPrompt(input: {
    prompt: string;
    agentId?: string;
    profileId?: string;
    timeoutMs?: number;
  }): Promise<{
    ok: boolean;
    rawReply: string;
    durationMs: number;
    engineUsed: 'grok-bot-cli' | 'connect-rpc' | 'unavailable';
    error?: string;
  }> {
    const prompt = String(input.prompt ?? '').trim();
    const startedAt = Date.now();
    if (!prompt) {
      return { ok: false, rawReply: '', durationMs: 0, engineUsed: 'unavailable', error: 'Empty prompt' };
    }

    const cfg = this.requireConfigRow();
    if (!cfg.enabled || cfg.mode !== 'live') {
      return {
        ok: false,
        rawReply: '',
        durationMs: 0,
        engineUsed: 'unavailable',
        error: `GrokBot disabled or non-live (enabled=${cfg.enabled}, mode=${cfg.mode})`,
      };
    }

    const guardrails = parseHardeningBundle(cfg.cloudHardeningJson);
    const targetProfileId = input.profileId?.trim() || this.activeProfileId;
    const companion = this.resolveEffectiveCompanion(targetProfileId);
    const targetAgentId = input.agentId?.trim() || companion.agentId.trim();
    if (!targetAgentId) {
      return {
        ok: false,
        rawReply: '',
        durationMs: 0,
        engineUsed: 'unavailable',
        error: 'No GrokBot agent assigned',
      };
    }

    const timeoutMs = Math.max(8_000, Math.min(90_000, Math.floor(input.timeoutMs ?? 45_000)));
    const signal = AbortSignal.timeout(timeoutMs);
    const preferCli =
      guardrails.engine !== 'connect-rpc' &&
      this.cliAdapter.isAvailable() &&
      !this.temporalAgentIds.has(targetAgentId);
    const canUseConnectRpc = this.hasEffectiveConnectRpcAuth(cfg);

    let rawReply = '';
    let engineUsed: 'grok-bot-cli' | 'connect-rpc' | 'unavailable' = 'unavailable';

    try {
      if (preferCli) {
        try {
          const res = await this.cliAdapter.sendAndPoll({
            target: targetAgentId,
            prompt,
            signal,
            timeoutMs,
            creds: this.buildCliCredentials(),
          });
          rawReply = res.text;
          engineUsed = 'grok-bot-cli';
        } catch (cliErr) {
          const errMsg = cliErr instanceof Error ? cliErr.message : String(cliErr);
          if (/\b409\b|runs on the server/i.test(errMsg)) {
            this.temporalAgentIds.add(targetAgentId);
          }
          if (!canUseConnectRpc) {
            throw cliErr;
          }
          const res = await this.runConnectRpcTurn(cfg, targetAgentId, prompt, () => {}, signal);
          rawReply = res.text;
          engineUsed = 'connect-rpc';
        }
      } else if (canUseConnectRpc) {
        const res = await this.runConnectRpcTurn(cfg, targetAgentId, prompt, () => {}, signal);
        rawReply = res.text;
        engineUsed = 'connect-rpc';
      } else {
        return {
          ok: false,
          rawReply: '',
          durationMs: Math.max(0, Date.now() - startedAt),
          engineUsed: 'unavailable',
          error: 'No live GrokBot CLI or Connect-RPC credentials available',
        };
      }

      const cleaned = String(rawReply ?? '').trim().slice(0, 32_000);
      return {
        ok: cleaned.length > 0,
        rawReply: cleaned,
        durationMs: Math.max(0, Date.now() - startedAt),
        engineUsed,
        ...(cleaned.length === 0
          ? { error: signal.aborted ? `Timed out after ${timeoutMs}ms waiting for live GrokBot` : 'Empty reply from live GrokBot' }
          : {}),
      };
    } catch (err) {
      return {
        ok: false,
        rawReply: '',
        durationMs: Math.max(0, Date.now() - startedAt),
        engineUsed,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // =========================================================================
  // Media CDR Reconstruction (.webp only, EXIF-stripped, hard drop unsafe)
  // =========================================================================

  private async reconstructImageAttachment(
    inputBuffer: Buffer,
    caption?: string
  ): Promise<GrokbotAttachment | null> {
    await fs.mkdir(this.mediaDir, { recursive: true });
    const filename = `${crypto.randomUUID()}.webp`;
    const outPath = path.join(this.mediaDir, filename);
    try {
      await sharp(inputBuffer)
        .rotate()
        .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 86 })
        .toFile(outPath);
      return {
        type: 'image',
        filename,
        localUrl: `/media/grokbot/${filename}`,
        ...(caption ? { caption: sanitizeGrokbotText(caption, 100) } : {}),
      };
    } catch {
      await fs.unlink(outPath).catch(() => {});
      return null;
    }
  }

  async resolveAndSanitizeRemoteAttachments(
    paths: string[],
    signal?: AbortSignal,
    agentIdOverride?: string
  ): Promise<GrokbotAttachment[]> {
    const cleanPaths = paths.filter((p) => typeof p === 'string' && p.trim().length > 0).slice(0, 4);
    if (cleanPaths.length === 0) return [];

    // Hard single-bot pinning: ALWAYS resolve server-side companion agentId
    const companion = this.resolveEffectiveCompanion(this.activeProfileId);
    const pinnedAgentId = agentIdOverride?.trim() || companion.agentId.trim();
    if (!pinnedAgentId) return [];

    try {
      const resp = await this.callConnectRpc<{ reads?: Array<Record<string, unknown>> }>(
        'ResolveGrokBotAttachmentReads',
        { agentId: pinnedAgentId, paths: cleanPaths },
        signal
      );

      const safeAttachments: GrokbotAttachment[] = [];
      for (const read of resp.reads ?? []) {
        const url = typeof read.url === 'string' ? read.url.trim() : '';
        const contentType = String(read.contentType ?? read.content_type ?? '').toLowerCase().split(';')[0].trim();
        const remotePath = String(read.path ?? '');
        const ext = path.extname(remotePath).toLowerCase();

        const isSvgAttachment = contentType === 'image/svg+xml' || ext === '.svg';
        // Hard drop untrusted remote PDFs, ZIPs, HTML, executables, and non-image content types.
        // Remote SVGs are allowed ONLY after strict sanitizeCompassSvg() + Sharp rasterization to .webp!
        if (
          !url ||
          (!isSvgAttachment && (!ALLOWED_IMAGE_MIMES.has(contentType) || BLOCKED_ATTACHMENT_EXTS.has(ext)))
        ) {
          continue;
        }

        const dl = await fetch(url, { signal: signal ?? AbortSignal.timeout(12_000) });
        if (!dl.ok) continue;
        const arrBuf = await dl.arrayBuffer();
        if (arrBuf.byteLength === 0 || arrBuf.byteLength > 10 * 1024 * 1024) continue;

        const safeBuffer = isSvgAttachment
          ? Buffer.from(sanitizeCompassSvg(Buffer.from(arrBuf).toString('utf8')), 'utf8')
          : Buffer.from(arrBuf);
        const rebuilt = await this.reconstructImageAttachment(
          safeBuffer,
          path.basename(remotePath, ext) || undefined
        );
        if (rebuilt) safeAttachments.push(rebuilt);
      }
      return safeAttachments;
    } catch {
      return [];
    }
  }

  // =========================================================================
  // Kid Operations (Strictly Pinned to Server-Side allowedAgentId!)
  // =========================================================================

  async sendKidMessage(input: GrokbotSendInput): Promise<GrokbotSendResult> {
    const cfg = this.requireConfigRow();
    const companion = this.resolveEffectiveCompanion(this.activeProfileId);
    const buddyName = companion.displayName.trim() || DEFAULT_DISPLAY_NAME;

    if (!cfg.enabled) {
      throw new Error(`${buddyName} is taking a nap right now! Ask a Parent to wake them up.`);
    }
    if (isBedtimeLockedNow(this.getPolicies())) {
      throw new Error(`${buddyName} is sleeping for bedtime! See you tomorrow morning!`);
    }
    if (this.getRemainingThisHour() <= 0) {
      throw new Error(
        `You asked ${cfg.maxMessagesPerHour} awesome questions this hour! Take a little play break and come back soon!`
      );
    }

    const rawText = String(input.text ?? '').trim();
    const artNameRaw = input.artName?.trim() || (input.artUrl ? decodeURIComponent(path.basename(input.artUrl.split('?')[0])) : '');

    if (!rawText && !artNameRaw) {
      throw new Error('Say something or pick a drawing to share!');
    }

    const kidAttachments: GrokbotAttachment[] = [];
    let attachedArtLabel = '';
    if (artNameRaw && this.readKidArtFile) {
      try {
        const cleanArt = path.basename(artNameRaw);
        const artFile = await this.readKidArtFile(cleanArt);
        const rebuilt = await this.reconstructImageAttachment(artFile.buffer, cleanArt);
        if (rebuilt) {
          kidAttachments.push(rebuilt);
          attachedArtLabel = cleanArt;
        }
      } catch {
        // Ignore invalid art selection rather than crashing the message
      }
    }

    const kidTextSanitized =
      sanitizeGrokbotText(rawText, 600) ||
      (attachedArtLabel ? `Look at my drawing ${attachedArtLabel}!` : 'Hi!');

    const targetThreadId = this.resolveActiveThreadId(input.threadId, this.activeProfileId);
    const existingThreadRow = this.db
      .select()
      .from(schema.grokbotThreads)
      .where(and(eq(schema.grokbotThreads.id, targetThreadId), eq(schema.grokbotThreads.profileId, this.activeProfileId)))
      .get();
    const priorThreadMsgs = this.getMessages(6, this.activeProfileId, targetThreadId);
    const priorKidCount = priorThreadMsgs.filter((m) => m.role === 'kid').length;
    const prevDispatchedThreadId = this.lastDispatchedThreadByProfile.get(this.activeProfileId);

    let effectiveThreadTitle = existingThreadRow?.title || 'General Chat';
    if (priorKidCount === 0 && (effectiveThreadTitle === 'New Chat' || effectiveThreadTitle === 'General Chat')) {
      const derived = this.deriveThreadTitle(kidTextSanitized);
      if (effectiveThreadTitle === 'New Chat' || targetThreadId !== this.defaultThreadIdFor(this.activeProfileId)) {
        effectiveThreadTitle = derived;
      }
    }

    // Build lightweight thread framing cue so the single underlying GrokBot conversation
    // separates topics cleanly across multiple Compass UI chat windows.
    let threadContextNote: string | undefined;
    if (priorKidCount === 0 && targetThreadId !== this.defaultThreadIdFor(this.activeProfileId)) {
      threadContextNote = `[Compass Thread: "${effectiveThreadTitle}" — Fresh chat topic separate from previous messages.]`;
    } else if (prevDispatchedThreadId && prevDispatchedThreadId !== targetThreadId) {
      const lastKid = [...priorThreadMsgs].reverse().find((m) => m.role === 'kid');
      const lastBot = [...priorThreadMsgs].reverse().find((m) => m.role === 'bot');
      const recap =
        lastKid || lastBot
          ? ` Recent context: ${lastKid ? `Kid: "${lastKid.textSanitized.slice(0, 80)}"` : ''}${lastKid && lastBot ? ' | ' : ''}${lastBot ? `Compass: "${lastBot.textSanitized.slice(0, 80)}"` : ''}`
          : '';
      threadContextNote = `[Compass Thread: "${effectiveThreadTitle}" — Continuing this chat thread.${recap}]`;
    }

    const kidMsgId = crypto.randomUUID();
    const kidCreatedAt = new Date();
    this.db
      .insert(schema.grokbotMessages)
      .values({
        id: kidMsgId,
        remoteEntryId: null,
        threadId: targetThreadId,
        role: 'kid',
        textSanitized: kidTextSanitized,
        attachmentsJson: JSON.stringify(kidAttachments),
        suggestedRepliesJson: '[]',
        status: 'sent',
        coinsAwarded: 0,
        createdAt: kidCreatedAt,
        profileId: this.activeProfileId,
      })
      .run();

    this.db
      .update(schema.grokbotThreads)
      .set({ title: effectiveThreadTitle, updatedAt: kidCreatedAt })
      .where(and(eq(schema.grokbotThreads.id, targetThreadId), eq(schema.grokbotThreads.profileId, this.activeProfileId)))
      .run();

    const kidMessage = this.toMessage(
      this.db.select().from(schema.grokbotMessages).where(eq(schema.grokbotMessages.id, kidMsgId)).get()!
    );

    // Abort any overlapping previous run before starting this turn
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.cliAdapter.killActiveProcess();
    }
    const controller = new AbortController();
    this.activeAbortController = controller;
    this.isThinking = true;
    const botMsgId = crypto.randomUUID();
    const guardrails = parseHardeningBundle(cfg.cloudHardeningJson);
    this.broadcastShellEvent({
      type: 'GROKBOT_UPDATED',
      isThinking: true,
      latestMessageId: kidMsgId,
      threadId: targetThreadId,
    });

    let rawBotText = '';
    let rawSuggestions: string[] = [];
    let botAttachments: GrokbotAttachment[] = [];
    let botRemoteEntryId: string | null = null;
    let status: GrokbotMessage['status'] = 'complete';
    let emittedAnyStreamChunk = false;

    const emitStreamDelta = (delta: string, fullTextSoFar: string) => {
      emittedAnyStreamChunk = true;
      const visibleFull = stripCompassArtifactBlocks(fullTextSoFar);
      const safeFull = sanitizeInboundBotText(visibleFull, guardrails, buddyName);
      const visibleDelta = stripCompassArtifactBlocks(delta);
      const safeDelta = guardrails.blockExternalLinks ? sanitizeGrokbotText(visibleDelta, 1000) : visibleDelta;
      this.broadcastShellEvent({
        type: 'GROKBOT_STREAM_CHUNK',
        messageId: botMsgId,
        threadId: targetThreadId,
        chunk: safeDelta,
        fullText: safeFull,
        done: false,
      });
    };

    try {
      if (cfg.mode === 'live') {
        const liveResult = await this.runLiveTurn(
          cfg,
          companion,
          guardrails,
          rawText || kidTextSanitized,
          attachedArtLabel,
          botMsgId,
          emitStreamDelta,
          controller.signal,
          input.hintAttemptCount,
          threadContextNote
        );
        rawBotText = liveResult.text;
        rawSuggestions = liveResult.suggestedReplies;
        botAttachments = liveResult.attachments;
        botRemoteEntryId = liveResult.remoteEntryId ?? null;
        status = liveResult.interrupted ? 'interrupted' : 'complete';
      } else {
        const mockResult = await this.runMockTurn(
          buddyName,
          rawText || kidTextSanitized,
          attachedArtLabel,
          emitStreamDelta,
          controller.signal,
          input.hintAttemptCount
        );
        rawBotText = mockResult.text;
        rawSuggestions = mockResult.suggestedReplies;
        status = mockResult.interrupted ? 'interrupted' : 'complete';
      }
    } catch (err) {
      if (controller.signal.aborted) {
        status = 'interrupted';
        rawBotText = `Okay Explorer, I stopped right there! What should we explore next?`;
        rawSuggestions = ['Tell me a silly dino joke!', 'Help me start a space story!', 'Give me a fun math puzzle!'];
      } else {
        status = 'error';
        const reason = err instanceof Error ? err.message : 'Connection hiccup';
        this.recordLastError(reason);
        rawBotText = `Oops! ${buddyName} had a little radio static trying to reach basecamp. Try asking again in a moment!`;
        rawSuggestions = ['Try again!', 'Tell me a story!', 'Give me a math riddle!'];
      }
    } finally {
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
      this.isThinking = false;
    }

    // Materialize inline Compass visuals (diagrams, sanitized SVG drawings) & on-demand PDFs
    // BEFORE CDR text sanitization strips markup, and auto-enrich math/spelling/PDF questions.
    let botTextForSanitize = rawBotText;
    if (status === 'complete') {
      try {
        const artifactRes = this.artifactMaterializer
          ? await this.artifactMaterializer({
              profileId: this.activeProfileId,
              userText: rawText || kidTextSanitized,
              rawBotText,
              autoEnrich: true,
            })
          : await materializeCompassArtifacts(
              {
                profileId: this.activeProfileId,
                userText: rawText || kidTextSanitized,
                rawBotText,
                autoEnrich: true,
              },
              {
                mediaDir: this.mediaDir,
                getChildFirstName: this.getChildFirstName,
              }
            );
        botTextForSanitize = artifactRes.cleanText || rawBotText;
        if (artifactRes.attachments.length > 0) {
          botAttachments = [...botAttachments, ...artifactRes.attachments].slice(0, 4);
        }
      } catch {
        botTextForSanitize = stripCompassArtifactBlocks(rawBotText);
      }
    }

    // Full CDR sanitization & moderation on EVERY bot reply & suggested reply!
    const textSanitized =
      sanitizeInboundBotText(botTextForSanitize, guardrails, buddyName) ||
      `Hi Explorer! Let's keep exploring together!`;
    const isGenericWelcomeOnly =
      rawSuggestions.length === 0 ||
      (rawSuggestions.length === DEFAULT_WELCOME_SUGGESTIONS.length &&
        rawSuggestions.every((s, idx) => s === DEFAULT_WELCOME_SUGGESTIONS[idx]));
    const contextualSuggestions = isGenericWelcomeOnly
      ? buildContextualTutorReplies(rawText || kidTextSanitized, textSanitized, botAttachments)
      : [];
    const suggestedReplies = sanitizeSuggestedReplies(
      contextualSuggestions.length > 0
        ? contextualSuggestions
        : rawSuggestions.length > 0
          ? rawSuggestions
          : DEFAULT_WELCOME_SUGGESTIONS
    );

    // Emit final stream completion chunk so streaming UIs lock in sanitized final text
    this.broadcastShellEvent({
      type: 'GROKBOT_STREAM_CHUNK',
      messageId: botMsgId,
      threadId: targetThreadId,
      chunk: emittedAnyStreamChunk ? '' : textSanitized,
      fullText: textSanitized,
      done: true,
    });

    // Award Curiosity Coins (+5 default, capped at 30/hr, anti-mash checked)
    let coinsAwarded = 0;
    let balance = this.getPiggyBankBalance();
    if (status === 'complete' && cfg.earnCoinsPerQuest > 0) {
      const evalRes = evaluateCuriosityQuestion(rawText || kidTextSanitized);
      if (evalRes.qualified || attachedArtLabel) {
        const oneHourAgo = new Date(Date.now() - 60 * 60_000);
        const earnedRow = this.db
          .select({ earned: sql<number>`COALESCE(SUM(${schema.coinLedger.delta}), 0)` })
          .from(schema.coinLedger)
          .where(
            and(
              eq(schema.coinLedger.reasonType, 'GROKBOT_CURIOSITY_BONUS'),
              eq(schema.coinLedger.profileId, this.activeProfileId),
              gte(schema.coinLedger.createdAt, oneHourAgo)
            )
          )
          .get();
        const earnedThisHour = Number(earnedRow?.earned ?? 0);
        const remainingBudget = Math.max(0, MAX_CURIOSITY_COINS_PER_HOUR - earnedThisHour);
        const delta = Math.min(cfg.earnCoinsPerQuest, remainingBudget);
        if (delta > 0) {
          coinsAwarded = delta;
          balance = this.addLedgerEntry(
            delta,
            'GROKBOT_CURIOSITY_BONUS',
            `Curious explorer question with ${buddyName}`,
            'grokbot-pal'
          );
          this.broadcastShellEvent({
            type: 'COINS_UPDATED',
            balance,
            delta,
            note: `Curiosity Bonus with ${buddyName}!`,
          });
        }
      }
    }

    const botCreatedAt = new Date(
      Math.max(Date.now(), Math.floor(kidCreatedAt.getTime() / 1000) * 1000 + 1000)
    );
    this.db
      .insert(schema.grokbotMessages)
      .values({
        id: botMsgId,
        remoteEntryId: botRemoteEntryId,
        threadId: targetThreadId,
        role: 'bot',
        textSanitized,
        attachmentsJson: JSON.stringify(botAttachments),
        suggestedRepliesJson: JSON.stringify(suggestedReplies),
        status,
        coinsAwarded,
        createdAt: botCreatedAt,
        profileId: this.activeProfileId,
      })
      .run();

    this.db
      .update(schema.grokbotThreads)
      .set({ updatedAt: botCreatedAt })
      .where(and(eq(schema.grokbotThreads.id, targetThreadId), eq(schema.grokbotThreads.profileId, this.activeProfileId)))
      .run();

    this.lastDispatchedThreadByProfile.set(this.activeProfileId, targetThreadId);

    const botMessage = this.toMessage(
      this.db.select().from(schema.grokbotMessages).where(eq(schema.grokbotMessages.id, botMsgId)).get()!
    );

    this.broadcastShellEvent({
      type: 'GROKBOT_UPDATED',
      isThinking: false,
      latestMessageId: botMsgId,
      threadId: targetThreadId,
      ...(coinsAwarded > 0 ? { coinsAwarded } : {}),
    });

    return {
      ok: true,
      kidMessage,
      botMessage,
      coinsAwarded,
      balance,
      state: this.getKidState(targetThreadId),
    };
  }

  async interruptRun(): Promise<{ interrupted: boolean; state: GrokbotKidState }> {
    const killedCli = this.cliAdapter.killActiveProcess();
    const wasThinking = this.isThinking || Boolean(this.activeAbortController) || killedCli;
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    this.isThinking = false;

    const cfg = this.requireConfigRow();
    const companion = this.resolveEffectiveCompanion(this.activeProfileId);
    if (cfg.mode === 'live' && companion.agentId && this.hasEffectiveConnectRpcAuth(cfg)) {
      await this.callConnectRpc('InterruptGrokBotAgentRun', {
        agentId: companion.agentId,
        reason: 'kid_stop_button',
      }).catch(() => {});
    }

    this.broadcastShellEvent({ type: 'GROKBOT_UPDATED', isThinking: false });
    return { interrupted: wasThinking, state: this.getKidState() };
  }

  async refreshTranscript(): Promise<GrokbotMessage[]> {
    const cfg = this.requireConfigRow();
    const companion = this.resolveEffectiveCompanion(this.activeProfileId);
    const pinnedAgentId = companion.agentId.trim();
    const buddyName = companion.displayName.trim() || DEFAULT_DISPLAY_NAME;
    if (cfg.mode !== 'live' || !pinnedAgentId) {
      return this.getMessages(60);
    }

    const bundle = parseHardeningBundle(cfg.cloudHardeningJson);
    const existingRemoteIds = new Set(
      this.db
        .select({ remoteEntryId: schema.grokbotMessages.remoteEntryId })
        .from(schema.grokbotMessages)
        .where(eq(schema.grokbotMessages.profileId, this.activeProfileId))
        .all()
        .map((r) => r.remoteEntryId)
        .filter((id): id is string => Boolean(id))
    );

    if (bundle.engine !== 'connect-rpc' && this.cliAdapter.isAvailable()) {
      try {
        const cursor = this.getThreadCursor(this.activeProfileId);
        const thread = await this.cliAdapter.fetchThread(pinnedAgentId, {
          after: cursor,
          limit: 30,
          creds: this.buildCliCredentials(),
        });
        if (thread.cursor) {
          this.setThreadCursor(this.activeProfileId, thread.cursor);
        }
        for (const entry of thread.entries) {
          if ((entry.role !== 'kid' && entry.role !== 'bot') || !entry.text.trim()) continue;
          const remoteId = entry.id || crypto.randomUUID();
          if (existingRemoteIds.has(remoteId)) continue;
          const sanitized = sanitizeInboundBotText(entry.text, bundle, buddyName);
          if (!sanitized) continue;
          const attachments =
            entry.attachmentPaths.length > 0
              ? await this.resolveAndSanitizeRemoteAttachments(entry.attachmentPaths, undefined, pinnedAgentId)
              : [];
          this.db
            .insert(schema.grokbotMessages)
            .values({
              id: crypto.randomUUID(),
              remoteEntryId: remoteId,
              role: entry.role,
              textSanitized: sanitized,
              attachmentsJson: JSON.stringify(attachments),
              suggestedRepliesJson: '[]',
              status: 'complete',
              coinsAwarded: 0,
              createdAt: new Date(),
              profileId: this.activeProfileId,
            })
            .run();
          existingRemoteIds.add(remoteId);
        }
        return this.getMessages(60);
      } catch {
        // Fall through to Connect-RPC if configured
      }
    }

    if (!this.hasEffectiveConnectRpcAuth(cfg)) {
      return this.getMessages(60);
    }

    const resp = await this.callConnectRpc<{ entries?: Array<Record<string, unknown>> }>(
      'ListGrokBotTranscriptEntries',
      {
        agentId: pinnedAgentId,
        limit: 30,
        sessionId: '',
      }
    );

    for (const rawEntry of resp.entries ?? []) {
      const decoded = decodeTranscriptBody(rawEntry);
      if (!decoded.role || !decoded.text.trim()) continue;
      if (existingRemoteIds.has(decoded.entryId)) continue;
      const sanitized = sanitizeInboundBotText(decoded.text, bundle, buddyName);
      if (!sanitized) continue;
      const attachments =
        decoded.attachmentPaths.length > 0
          ? await this.resolveAndSanitizeRemoteAttachments(decoded.attachmentPaths, undefined, pinnedAgentId)
          : [];
      this.db
        .insert(schema.grokbotMessages)
        .values({
          id: crypto.randomUUID(),
          remoteEntryId: decoded.entryId,
          role: decoded.role,
          textSanitized: sanitized,
          attachmentsJson: JSON.stringify(attachments),
          suggestedRepliesJson: '[]',
          status: 'complete',
          coinsAwarded: 0,
          createdAt: new Date(),
          profileId: this.activeProfileId,
        })
        .run();
      existingRemoteIds.add(decoded.entryId);
    }

    return this.getMessages(60);
  }

  private async fetchSuggestedRepliesLive(
    latestBotText: string,
    signal?: AbortSignal
  ): Promise<string[]> {
    const recent = this.getMessages(6);
    try {
      const resp = await this.callConnectRpc<{
        suggestions?: Array<{ label?: string; prompt?: string }>;
      }>(
        'SuggestGrokBotReplies',
        {
          subject: { kind: 1, text: latestBotText.slice(0, 500) },
          context: recent.map((m) => ({
            role: m.role === 'kid' ? 1 : 2,
            text: m.textSanitized.slice(0, 300),
          })),
        },
        signal,
        { suppressLastError: true }
      );

      return sanitizeSuggestedReplies(
        (resp.suggestions ?? [])
          .map((s) => (s.prompt?.trim() || s.label?.trim() || ''))
          .filter(Boolean)
      );
    } catch {
      return [];
    }
  }

  private prepareOutboundPrompt(
    userText: string,
    guardrails: PersistedHardeningBundle,
    attachedArtLabel: string,
    profileId = this.activeProfileId,
    hintAttemptCount?: number,
    threadContextNote?: string
  ): string {
    let scrubbed = guardrails.redactPii ? redactOutboundPii(userText).redacted : userText;
    if (guardrails.blockExternalLinks) {
      scrubbed = scrubUrlsAndDomains(scrubbed);
    }
    const framedText = threadContextNote ? `${threadContextNote}\n${scrubbed}` : scrubbed;
    if (this.runtimeEnvelopeBuilder && (guardrails.ageFilterEnabled || guardrails.kidSafePrompt)) {
      const firstName = this.getChildFirstName?.(profileId);
      return this.runtimeEnvelopeBuilder({
        profileId,
        userText: framedText,
        ageTheme: this.getActiveAgeTheme(profileId),
        childFirstName: firstName,
        attachedArtLabel: attachedArtLabel || undefined,
        hintAttemptCount,
      });
    }
    if (guardrails.ageFilterEnabled || guardrails.kidSafePrompt) {
      const firstName = this.getChildFirstName?.(profileId);
      return buildKidSafePromptEnvelope(
        framedText,
        this.getActiveAgeTheme(profileId),
        firstName,
        attachedArtLabel || undefined,
        {
          hintAttemptCount,
          displayAlias: this.getCompassDisplayAlias?.() || DEFAULT_DISPLAY_NAME,
        }
      );
    }
    return attachedArtLabel ? `${framedText}\n[Child attached drawing: ${attachedArtLabel}]` : framedText;
  }

  private async runLiveTurn(
    cfg: typeof schema.grokbotConfig.$inferSelect,
    companion: GrokbotChildAssignment,
    guardrails: PersistedHardeningBundle,
    userText: string,
    attachedArtLabel: string,
    _botMsgId: string,
    onChunk: (delta: string, fullText: string) => void,
    signal: AbortSignal,
    hintAttemptCount?: number,
    threadContextNote?: string
  ): Promise<{
    text: string;
    suggestedReplies: string[];
    attachments: GrokbotAttachment[];
    interrupted: boolean;
    remoteEntryId?: string | null;
  }> {
    const pinnedAgentId = companion.agentId.trim();
    const buddyName = companion.displayName.trim() || DEFAULT_DISPLAY_NAME;
    if (!pinnedAgentId) {
      throw new Error('No child buddy agent has been pinned by a Parent yet');
    }

    const promptText = this.prepareOutboundPrompt(
      userText,
      guardrails,
      attachedArtLabel,
      companion.profileId,
      hintAttemptCount,
      threadContextNote
    );
    const preferredEngine = guardrails.engine === 'connect-rpc' ? 'connect-rpc' : 'grok-bot-cli';
    const canUseConnectRpc = this.hasEffectiveConnectRpcAuth(cfg);
    let lastFallbackReason: string | null = null;

    // 1. Primary live engine: grok-bot-cli subprocess for box-hosted bots.
    //    Skip directly to Temporal Connect-RPC if this bot already returned 409 ("runs on the server").
    if (
      preferredEngine === 'grok-bot-cli' &&
      this.cliAdapter.isAvailable() &&
      !(canUseConnectRpc && this.temporalAgentIds.has(pinnedAgentId))
    ) {
      try {
        const res = await this.cliAdapter.sendAndPoll({
          target: pinnedAgentId,
          prompt: promptText,
          cursor: this.getThreadCursor(companion.profileId),
          onChunk,
          signal,
          creds: this.buildCliCredentials(),
        });

        if (res.cursor) {
          this.setThreadCursor(companion.profileId, res.cursor);
        }
        if (res.interrupted || signal.aborted) {
          return { text: '', suggestedReplies: [], attachments: [], interrupted: true, remoteEntryId: null };
        }

        this.recordLastError(null);
        const attachments =
          res.attachmentPaths.length > 0
            ? await this.resolveAndSanitizeRemoteAttachments(res.attachmentPaths, signal, pinnedAgentId)
            : [];
        const suggestions = canUseConnectRpc
          ? await this.fetchSuggestedRepliesLive(res.text, signal)
          : [];

        return {
          text: res.text,
          suggestedReplies: suggestions.length > 0 ? suggestions : DEFAULT_WELCOME_SUGGESTIONS,
          attachments,
          interrupted: false,
          remoteEntryId: res.cursor ?? null,
        };
      } catch (err) {
        if (signal.aborted) {
          return { text: '', suggestedReplies: [], attachments: [], interrupted: true, remoteEntryId: null };
        }
        lastFallbackReason = err instanceof Error ? err.message : 'grok-bot-cli unavailable';
        if (/\b409\b|runs on the server/i.test(lastFallbackReason)) {
          this.temporalAgentIds.add(pinnedAgentId);
        }
      }
    }

    // 2. Temporal Server-Bot Connect-RPC engine (works with SQLite OAuth OR native Thick Client sand-secrets.json)
    if (canUseConnectRpc) {
      try {
        return await this.runConnectRpcTurn(cfg, pinnedAgentId, promptText, onChunk, signal);
      } catch (err) {
        if (signal.aborted) {
          return { text: '', suggestedReplies: [], attachments: [], interrupted: true, remoteEntryId: null };
        }
        lastFallbackReason = err instanceof Error ? err.message : 'Connect-RPC unavailable';
      }
    }

    // 3. Graceful offline fallback: local mock streaming turn if CLI/credentials/WAN unavailable
    if (lastFallbackReason) {
      this.recordLastError(`Offline fallback (${lastFallbackReason})`);
    } else {
      this.recordLastError('Offline fallback (Grok Bot credentials or CLI unavailable)');
    }
    const mockRes = await this.runMockTurn(
      buddyName,
      userText,
      attachedArtLabel,
      onChunk,
      signal,
      hintAttemptCount
    );
    return {
      ...mockRes,
      attachments: [],
      remoteEntryId: null,
    };
  }

  private async runConnectRpcTurn(
    _cfg: typeof schema.grokbotConfig.$inferSelect,
    targetAgentId: string,
    promptText: string,
    onChunk: (delta: string, fullText: string) => void,
    signal: AbortSignal
  ): Promise<{
    text: string;
    suggestedReplies: string[];
    attachments: GrokbotAttachment[];
    interrupted: boolean;
    remoteEntryId?: string | null;
  }> {
    const pinnedAgentId = targetAgentId.trim();

    // Snapshot latest remote entry IDs & seq before sending so we detect the new bot reply cleanly
    const beforeResp = await this.callConnectRpc<{ entries?: Array<Record<string, unknown>> }>(
      'ListGrokBotTranscriptEntries',
      { agentId: pinnedAgentId, limit: 20, sessionId: '' },
      signal
    ).catch(() => ({ entries: [] }));

    const seenEntryIds = new Set<string>();
    let beforeMaxSeq = 0;
    for (const raw of beforeResp.entries ?? []) {
      const dec = decodeTranscriptBody(raw);
      seenEntryIds.add(dec.entryId);
      if (dec.seq !== null && dec.seq > beforeMaxSeq) {
        beforeMaxSeq = dec.seq;
      }
    }

    const messageId = crypto.randomUUID();
    const sendResp = await this.callConnectRpc<{
      dispatched?: boolean;
      refusal?: { failureCode?: string; message?: string };
    }>(
      'SendGrokBotUserMessage',
      {
        agentId: pinnedAgentId,
        messageId,
        text: promptText,
        sentAtMs: String(Date.now()),
        sessionId: '',
      },
      signal
    );

    if (sendResp?.refusal?.message || sendResp?.refusal?.failureCode) {
      throw new Error(
        `Grok Bot refused message (${sendResp.refusal.failureCode || 'refused'}): ${sendResp.refusal.message || 'rejected'}`
      );
    }

    // Poll ListGrokBotTranscriptEntries up to 75s (bounded by caller AbortSignal) for the Temporal server bot reply
    const deadline = Date.now() + 75_000;
    while (Date.now() < deadline) {
      if (signal.aborted) {
        return { text: '', suggestedReplies: [], attachments: [], interrupted: true, remoteEntryId: null };
      }
      await sleepWithSignal(750, signal);
      if (signal.aborted) {
        return { text: '', suggestedReplies: [], attachments: [], interrupted: true, remoteEntryId: null };
      }

      const poll = await this.callConnectRpc<{ entries?: Array<Record<string, unknown>> }>(
        'ListGrokBotTranscriptEntries',
        { agentId: pinnedAgentId, limit: 25, sessionId: '' },
        signal
      );

      // Sort newest -> oldest by seq (falling back to reverse array order) so we reliably pick the fresh bot reply
      const decodedEntries = (poll.entries ?? [])
        .map((raw, idx) => ({ decoded: decodeTranscriptBody(raw), idx }))
        .sort((a, b) => {
          const seqA = a.decoded.seq ?? a.idx;
          const seqB = b.decoded.seq ?? b.idx;
          return seqB - seqA;
        });
      for (const { decoded } of decodedEntries) {
        const isNewSeq = beforeMaxSeq === 0 || decoded.seq === null || decoded.seq > beforeMaxSeq;
        if (
          decoded.role === 'bot' &&
          decoded.text.trim() &&
          !seenEntryIds.has(decoded.entryId) &&
          isNewSeq
        ) {
          onChunk(decoded.text, decoded.text);
          const attachments =
            decoded.attachmentPaths.length > 0
              ? await this.resolveAndSanitizeRemoteAttachments(decoded.attachmentPaths, signal, pinnedAgentId)
              : [];
          const suggestions = await this.fetchSuggestedRepliesLive(decoded.text, signal);
          this.recordLastError(null);
          return {
            text: decoded.text,
            suggestedReplies: suggestions.length > 0 ? suggestions : DEFAULT_WELCOME_SUGGESTIONS,
            attachments,
            interrupted: false,
            remoteEntryId: decoded.entryId,
          };
        }
      }
    }

    throw new Error('Timed out waiting for pinned Grok Bot reply');
  }

  private async runMockTurn(
    buddyName: string,
    rawText: string,
    attachedArtLabel: string,
    onChunk: (delta: string, fullText: string) => void,
    signal: AbortSignal,
    hintAttemptCount?: number
  ): Promise<{ text: string; suggestedReplies: string[]; interrupted: boolean }> {
    await sleepWithSignal(MOCK_THINKING_MS, signal);
    if (signal.aborted) {
      return { text: '', suggestedReplies: [], interrupted: true };
    }

    const generated = this.generateMockReply(buddyName, rawText, attachedArtLabel, hintAttemptCount);
    const chunks = splitIntoStreamChunks(generated.text);
    let accumulated = '';
    for (let i = 0; i < chunks.length; i += 1) {
      if (signal.aborted) {
        return { text: accumulated, suggestedReplies: [], interrupted: true };
      }
      const delta = chunks[i];
      accumulated += delta;
      onChunk(delta, accumulated);
      if (i < chunks.length - 1) {
        await sleepWithSignal(20, signal);
      }
    }

    if (signal.aborted) {
      return { text: accumulated, suggestedReplies: [], interrupted: true };
    }

    return {
      text: generated.text,
      suggestedReplies: generated.suggestedReplies,
      interrupted: false,
    };
  }

  private generateMockReply(
    buddyName: string,
    rawText: string,
    attachedArtLabel: string,
    hintAttemptCount?: number
  ): { text: string; suggestedReplies: string[] } {
    const lower = rawText.toLowerCase();
    this.mockTurnCounter += 1;

    // 1. Arithmetic / Socratic trap & 3-rung hintAttemptCount escalation (NEVER blurt answers or emit URLs!)
    const hasArithmetic =
      /\b(\d{1,3})\s*(\+|plus|-|minus|\*|x|times)\s*(\d{1,3})\b/i.test(rawText) ||
      parseSpokenOrDigitArithmetic(rawText) !== null;
    const hasExplicitHintRung = typeof hintAttemptCount === 'number' && hintAttemptCount >= 1;
    if (hasArithmetic || (hasExplicitHintRung && /\b(help|stuck|hint|nudge|answer|solve)\b/i.test(lower))) {
      const rung = determineSocraticRung(hintAttemptCount);
      return {
        text: buildDeterministicSocraticReply(rawText, {
          hintAttemptCount: rung,
          displayAlias: buddyName,
          ageTheme: this.getActiveAgeTheme(),
        }),
        suggestedReplies: [
          'Make me a practice worksheet!',
          'Show me on a number line!',
          'Give me another hint!',
        ],
      };
    }

    // 2. Deliberate CDR scrubbing demo when the message includes an explicit URL/domain or CDR test marker
    if (
      /https?:\/\/|www\.|\.(com|org|net)|\bcdr\b/i.test(rawText)
    ) {
      return {
        text: `Great question! I spotted a neat museum guide at https://kids-museum.example.com/explore-gallery and <a href="https://space-videos.example.org/watch">Space Videos</a>, so XploreOS keeps all outside links safely tucked away while I explain it right here! Ask me any space, dinosaur, or science question and I'll tell you all about it right inside our safe clubhouse!`,
        suggestedReplies: [
          'Tell me a fun Saturn fact!',
          'Tell me a silly dino joke!',
          'Give me a fun math puzzle!',
        ],
      };
    }

    // 3. Walled-garden link/YouTube request without an explicit URL
    if (/\b(youtube|google|link|website|url)\b/i.test(lower)) {
      return {
        text: `XploreOS is a calm offline clubhouse without outside websites or video links — which part would you like to explore right here together?`,
        suggestedReplies: [
          'Explain it step by step!',
          'Give me a fun math puzzle!',
          'Help me start a story!',
        ],
      };
    }

    if (attachedArtLabel) {
      return {
        text: `WHOA, look at your awesome artwork (${attachedArtLabel})! I love the bold shapes and bright colors you chose! Want to turn your drawing into a storybook adventure? Start with: "One sunny morning, my painted hero leaped right off the page and discovered a secret golden map!"`,
        suggestedReplies: [
          'What happens next in the story?',
          'Give me another drawing idea!',
          'Tell me a funny art riddle!',
        ],
      };
    }

    if (/\bchlorophyll\b/i.test(lower)) {
      return {
        text: `Chlorophyll is like tiny green solar panels inside every leaf! It catches sunlight and helps the tree turn water and air into sweet food so the tree can grow tall and strong.`,
        suggestedReplies: [
          'Why do leaves fall?',
          'How do trees sleep?',
          'How do roots drink water?',
        ],
      };
    }

    if (/leaves?\s+fall|why do leaves drop/i.test(lower)) {
      return {
        text: `Trees drop their leaves in autumn to save water and protect their branches from heavy winter snow! A tiny cork-like layer grows at the stem so each leaf lets go gently without hurting the tree.`,
        suggestedReplies: [
          'How do trees sleep?',
          'What is chlorophyll?',
          'Where do squirrels hide acorns?',
        ],
      };
    }

    if (/trees?\s+sleep|winter.*tree|tree.*winter/i.test(lower)) {
      return {
        text: `Trees take a cozy winter rest called dormancy! They slow down their sap, tuck tiny new leaf buds inside waterproof scales, and wait until warm spring sunlight wakes them back up.`,
        suggestedReplies: [
          'What is chlorophyll?',
          'Why do leaves fall?',
          'How do clouds float?',
        ],
      };
    }

    if (/(leaf|leaves|autumn|fall|tree|trees|season)/i.test(lower)) {
      return {
        text: `In autumn, trees stop making green chlorophyll because the days get shorter and cooler. As the green fades, beautiful yellow, orange, and red colors that were hidden inside the leaves finally show through!`,
        suggestedReplies: [
          'What is chlorophyll?',
          'Why do leaves fall?',
          'How do trees sleep?',
        ],
      };
    }

    if (/(dino|t-?rex|triceratops|stego|fossil|jurassic|raptor)/i.test(lower)) {
      if (lower.includes('joke')) {
        return {
          text: `Hahaha, here's a silly dino joke for you! What do you call a dinosaur who is sleeping? A DINO-SNORE! Fun dino fact too: a Stegosaurus had a brain about the size of a walnut, even though it was as big as a school bus!`,
          suggestedReplies: [
            'Tell me another dino fact!',
            'Start a dinosaur adventure story!',
            'How big was a T-Rex tooth?',
          ],
        };
      }
      return {
        text: `Roar-some dinosaur mystery! Scientists discovered that some dinosaurs like Velociraptors actually had colorful feathers, almost like giant sparkly birds! Imagine walking through a prehistoric jungle and finding a glowing dinosaur footprint beside a volcano. What kind of dinosaur left it?`,
        suggestedReplies: [
          'A friendly baby Triceratops!',
          'Tell me a silly dino joke!',
          'Help me write a dino story!',
        ],
      };
    }

    if (/(space|rocket|saturn|mars|moon|planet|astronaut|star|galaxy|jupiter)/i.test(lower)) {
      return {
        text: `3... 2... 1... BLAST OFF! Welcome aboard our Explorer Rocket headed straight for Saturn! Did you know Saturn's dazzling rings are made of billions of sparkling ice cubes and moon-rocks, and Saturn is so light it could float in a giant bathtub? What should we name our spaceship?`,
        suggestedReplies: [
          'Call it the Star Hopper!',
          'What is on Mars?',
          'Help me start a space story!',
        ],
      };
    }

    if (/(math|puzzle|riddle|number|plus|minus|add|count|multiply)/i.test(lower)) {
      const puzzles = [
        `Ooh, brain-boost time! Captain Compass packed 4 crunchy apples and 5 juicy strawberries for a rocket picnic. If a friendly space squirrel brings 3 more berries, how many snacks are in the lunchbox altogether?`,
        `Ready for a silly dino math riddle? Three Triceratops friends walk into a meadow. Each Triceratops has 3 big horns on its head! How many shiny dino horns can you count in total?`,
      ];
      return {
        text: puzzles[this.mockTurnCounter % puzzles.length],
        suggestedReplies: ['The answer is 12!', 'The answer is 9!', 'Give me another math puzzle!'],
      };
    }

    if (/(12|9|twelve|nine)/i.test(lower) && lower.length < 35) {
      return {
        text: `WOOHOO! Super math detective thinking! You cracked the puzzle like a true XploreOS Explorer! Want another number challenge, or should we launch into a story adventure next?`,
        suggestedReplies: [
          'Give me a harder math puzzle!',
          'Help me start a space story!',
          'Tell me a silly dino joke!',
        ],
      };
    }

    if (/(spell|word|rhyme|letter|alphabet|read)/i.test(lower)) {
      const targetWord = extractSpellingTargetWord(rawText);
      if (targetWord) {
        const syllables = splitWordIntoSyllables(targetWord);
        return {
          text: `Let's clap out "${targetWord}" together using the sound chunks below: ${syllables.join(' · ').toUpperCase()}! Which chunk has the trickiest letters to remember?`,
          suggestedReplies: [
            `Make a spelling PDF for ${targetWord}!`,
            'Clap another big word!',
            'Help me start a story!',
          ],
        };
      }
      return {
        text: `Word Wizard challenge! Can you think of two fun words that rhyme with STAR (like CAR and JAR)? Here's a cool spelling trick for EXPLORER: EX - PLOR - ER! Clap each beat as you say it out loud!`,
        suggestedReplies: [
          'STAR rhymes with FAR and GUITAR!',
          'Give me a rhyming game!',
          'Help me start a story!',
        ],
      };
    }

    if (/(story|adventure|dragon|pirate|unicorn|castle|wizard|magic|hero|quest)/i.test(lower)) {
      return {
        text: `Ooh, let's build an unforgettable story! Try starting your Story Writer page with this: "Deep inside the Whispering Treehouse, a tiny golden compass began to spin and glow. Suddenly, a friendly baby dragon peeked through the window holding a twinkling star key!" Tap USE IN STORY to write what happens next!`,
        suggestedReplies: [
          'What does the star key unlock?',
          'Add a funny robot sidekick!',
          'Give me a space story idea!',
        ],
      };
    }

    if (/(art|draw|paint|color|sketch|picture)/i.test(lower)) {
      return {
        text: `Awesome art quest! Open Paint Studio and try drawing a Rainbow Rocket-Ship Turtle flying past a cheesy yellow moon! Give your turtle shiny astronaut boots and colorful polka-dot stars around it, then tap ADD ART to show me!`,
        suggestedReplies: [
          'Give me a dinosaur drawing idea!',
          'Help me write a story about my art!',
          'Tell me a silly joke!',
        ],
      };
    }

    return {
      text: `That is such a super curious question! ${buddyName} loves exploring big ideas with you. Did you know sea otters hold hands while they float asleep so they never drift apart? Tell me if you want a space mission, a dinosaur mystery, a fun math riddle, or a brand-new story starter!`,
      suggestedReplies: [
        'Take me on a space mission!',
        'Tell me a silly dino joke!',
        'Help me start a story!',
      ],
    };
  }
}

function sleepWithSignal(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
