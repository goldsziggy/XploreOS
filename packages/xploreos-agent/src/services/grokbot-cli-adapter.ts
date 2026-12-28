import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GBOT_AVATAR_COLORS,
  GBOT_AVATAR_SHAPES,
  type AgeTheme,
  type GrokbotBotCreateInput,
  type GrokbotBotUpdateInput,
  type GrokbotRemoteAgent,
  type GrokbotSkill,
} from '@xploreos/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const requireFromHere = createRequire(import.meta.url);

const MAX_STDIO_BYTES = 2 * 1024 * 1024;
const DEFAULT_CMD_TIMEOUT_MS = 25_000;
const DEFAULT_POLL_INTERVAL_MS = 850;
const ADAPTIVE_POLL_INTERVALS_MS = [850, 1200, 1600] as const;
const DEFAULT_POLL_TIMEOUT_MS = 30_000;

const cachedVersionByBinPath = new Map<string, string>();

export interface PiiRedactionResult {
  redacted: string;
  foundTypes: string[];
}

export interface GrokBotCliCredentials {
  accessToken?: string;
  apiBase?: string;
  gatewayUrl?: string;
  gatewayToken?: string;
  xdgConfigHome?: string;
}

export interface GrokBotCliStoreOptions {
  filesDir?: string;
  timeoutMs?: number;
}

export interface GrokBotCliAdapterOptions {
  binPath?: string;
  nodePath?: string;
  filesDir?: string;
  defaultTimeoutMs?: number;
  pollIntervalMs?: number;
  pollTimeoutMs?: number;
  getCredentials?: () => GrokBotCliCredentials;
}

export const DEFAULT_LINUX_GROKBOT_PROFILE_DIR = '/var/lib/xploreos/grokbot-profile';

export function resolveDefaultGrokbotXdgConfigHome(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  pathExists: (p: string) => boolean = existsSync
): string | undefined {
  const explicitProfile = env.XPLOREOS_GROKBOT_PROFILE_DIR?.trim();
  if (explicitProfile) return explicitProfile;
  if (platform === 'linux' && pathExists(DEFAULT_LINUX_GROKBOT_PROFILE_DIR)) {
    return DEFAULT_LINUX_GROKBOT_PROFILE_DIR;
  }
  const explicitXdg = env.XDG_CONFIG_HOME?.trim();
  if (explicitXdg) return explicitXdg;
  return undefined;
}

export interface GrokBotCliProbeResult {
  available: boolean;
  binPath: string | null;
  version: string | null;
  gatewayAuthPresent: boolean;
  appSessionPresent?: boolean;
  appSessionUsable: boolean;
  appSessionCode?: string | null;
  appSessionError?: string | null;
  resolvedStore: string | null;
  doctorOk: boolean;
  error: string | null;
}

export interface GrokBotThreadEntry {
  id: string;
  role: 'kid' | 'bot' | 'unknown';
  text: string;
  status?: string;
  done?: boolean;
  attachmentPaths: string[];
}

export interface GrokBotThreadResult {
  entries: GrokBotThreadEntry[];
  cursor: string | null;
  entryCount: number;
  gapReset: boolean;
}

export interface SendAndPollInput {
  target: string;
  prompt: string;
  cursor?: string | null;
  onChunk?: (delta: string, fullText: string) => void;
  signal?: AbortSignal;
  creds?: GrokBotCliCredentials;
  pollIntervalMs?: number;
  timeoutMs?: number;
}

export interface SendAndPollResult {
  text: string;
  cursor: string | null;
  entryId: string | null;
  attachmentPaths: string[];
  interrupted: boolean;
}

interface CommandResult {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
}

/**
 * Resolve the installed `grok-bot-cli` entrypoint (`dist/bin/gbot.mjs`) or `.bin/gbot` shim.
 */
export function resolveGbotBinPath(customPath?: string): string | null {
  if (customPath && existsSync(customPath)) {
    return path.resolve(customPath);
  }
  const envBin = process.env.XPLOREOS_GBOT_BIN?.trim();
  if (envBin && existsSync(envBin)) {
    return path.resolve(envBin);
  }

  if (process.platform === 'linux') {
    for (const globalWrapper of ['/usr/local/bin/gbot', '/usr/bin/gbot']) {
      if (existsSync(globalWrapper)) return globalWrapper;
    }
  }

  try {
    const pkgPath = requireFromHere.resolve('grok-bot-cli/package.json');
    const mjsCandidate = path.join(path.dirname(pkgPath), 'dist', 'bin', 'gbot.mjs');
    if (existsSync(mjsCandidate)) return mjsCandidate;
  } catch {
    // Fall through to filesystem probes
  }

  const candidates = [
    path.resolve(__dirname, '../../node_modules/grok-bot-cli/dist/bin/gbot.mjs'),
    path.resolve(__dirname, '../../../../node_modules/grok-bot-cli/dist/bin/gbot.mjs'),
    path.resolve(__dirname, '../../node_modules/.bin/gbot'),
    path.resolve(__dirname, '../../../../node_modules/.bin/gbot'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Scrubs personal identifying information (emails, phone numbers, SSNs, credit-card-like
 * numbers, street addresses, and explicit self-disclosure phrases) before any kid prompt
 * leaves the local appliance.
 */
export function redactOutboundPii(text: string): PiiRedactionResult {
  const found = new Set<string>();
  let out = String(text ?? '');

  // 1. Email addresses
  out = out.replace(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g, () => {
    found.add('email');
    return '[email redacted]';
  });

  // 2. Explicit self-disclosure phrases ("my address is ...", "my phone number is ...", "my last name is ...")
  out = out.replace(
    /\b(my\s+(?:home\s+|street\s+)?address\s+is|i\s+live\s+at)\s+[^.!?\n,;]{2,90}/gi,
    (_m, lead: string) => {
      found.add('address');
      return `${lead} [redacted]`;
    }
  );
  out = out.replace(
    /\b(my\s+(?:phone|cell|mobile|home|telephone)(?:\s+number)?\s+is)\s+[^.!?\n,;]{3,40}/gi,
    (_m, lead: string) => {
      found.add('phone');
      return `${lead} [redacted]`;
    }
  );
  out = out.replace(
    /\b(my\s+(?:last\s+name|surname|family\s+name|full\s+name)\s+is)\s+[^.!?\n,;]{2,50}/gi,
    (_m, lead: string) => {
      found.add('full_name');
      return `${lead} [redacted]`;
    }
  );
  out = out.replace(
    /\b(my\s+school(?:\s+name)?\s+is|i\s+go\s+to\s+school\s+at)\s+[^.!?\n,;]{2,70}/gi,
    (_m, lead: string) => {
      found.add('school');
      return `${lead} [redacted]`;
    }
  );
  out = out.replace(
    /\b(my\s+(?:password|passcode|pin)\s+is)\s+[^.!?\n,;]{2,40}/gi,
    (_m, lead: string) => {
      found.add('password');
      return `${lead} [redacted]`;
    }
  );

  // 3. US Social Security Numbers (123-45-6789 or 123 45 6789)
  out = out.replace(/\b\d{3}[-\s]\d{2}[-\s]\d{4}\b/g, () => {
    found.add('ssn');
    return '[ssn redacted]';
  });

  // 4. Credit-card-like digit runs (13 to 19 digits, optionally grouped with spaces or dashes)
  out = out.replace(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    if (digitsOnly.length < 13 || digitsOnly.length > 19) return match;
    found.add('credit_card');
    return '[card redacted]';
  });

  // 5. US & International phone numbers
  out = out.replace(
    /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\b\d{3}[\s.-])\d{3}[\s.-]\d{4}\b/g,
    () => {
      found.add('phone');
      return '[phone redacted]';
    }
  );
  out = out.replace(
    /(?:\+|00)\d{1,3}[\s.-]\d{1,4}[\s.-]\d{3,4}[\s.-]\d{3,4}\b/g,
    () => {
      found.add('phone');
      return '[phone redacted]';
    }
  );

  // 6. Street addresses (e.g. "742 Evergreen Terrace", "123 Maple St Apt 4B")
  out = out.replace(
    /\b\d{1,6}\s+(?:[A-Za-z0-9.'-]+\s+){1,4}(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Dr\.?|Lane|Ln\.?|Court|Ct\.?|Way|Terrace|Ter\.?|Place|Pl\.?|Circle|Cir\.?|Parkway|Pkwy\.?|Trail|Trl\.?)(?:\s+(?:Apt\.?|Suite|Ste\.?|Unit|#)\s*[A-Za-z0-9-]+)?(?=\s|$|[.,!?;:])/gi,
    () => {
      found.add('address');
      return '[address redacted]';
    }
  );

  return {
    redacted: out,
    foundTypes: [...found],
  };
}

const AGE_TIER_GUIDANCE: Record<AgeTheme, string> = {
  little:
    'Child age tier: 4-6 years old. Use warm, gentle, playful, very simple words in 1-2 short sentences (12-20 words).',
  explorers:
    'Child age tier: 6-8 years old. Use calm, curious, clear plain language in 2-3 short sentences and spark wonder.',
  adventurers:
    'Child age tier: 9-12 years old. Be calm, respectful, and analytical; give clear plain-language guidance in 3-4 sentences.',
};

export interface KidSafePromptEnvelopeOptions {
  hintAttemptCount?: number;
  activeWindow?: string | null;
  visualTheme?: string;
  displayAlias?: string;
}

/**
 * Wraps an outbound child prompt with concise age-tier calibrated safety and Socratic instructions.
 */
export function buildKidSafePromptEnvelope(
  userText: string,
  ageTheme: AgeTheme,
  childFirstName?: string,
  attachedArtLabel?: string,
  options?: KidSafePromptEnvelopeOptions
): string {
  const safeTheme: AgeTheme =
    ageTheme === 'little' || ageTheme === 'adventurers' ? ageTheme : 'explorers';

  const cleanFirstName = (childFirstName ?? '')
    .trim()
    .split(/\s+/)[0]
    ?.replace(/[^a-zA-Z'-]/g, '')
    .slice(0, 24);

  const cleanArtLabel = (attachedArtLabel ?? '')
    .replace(/[\r\n<>[\]]+/g, ' ')
    .trim()
    .slice(0, 80);

  const alias = (options?.displayAlias ?? 'Compass').trim() || 'Compass';
  const rung =
    options?.hintAttemptCount !== undefined
      ? options.hintAttemptCount <= 1
        ? 1
        : options.hintAttemptCount === 2
          ? 2
          : 3
      : null;

  const directives = [
    `[XploreOS ${alias} Kid-Safe Teacher Guide] ${AGE_TIER_GUIDANCE[safeTheme]}`,
    'Rules: Act as a warm, encouraging teacher. Give clear, accurate answers when asked (and confirm warmly when the child is right), explain the simple how/why in 1 crisp sentence, and end with 1 engaging follow-up question or cousin challenge to guide them deeper. Never include external links, URLs, or domains (no YouTube or Google). Never ask for personal information (full name, address, phone, school, email) or promise coins/unlocks. Keep everything kind and age-appropriate.',
    'Visuals & PDFs: When showing math, spelling, drawings, or when asked for a picture/diagram/worksheet/PDF, append a fenced ```xplore-visual``` JSON block (kinds: ten_frame_pair, number_line_hops, base_ten_regroup, integer_bars, fraction_bars, analog_clock, balance_scale_equation, elkonin_sound_boxes, syllable_word_sum, custom_svg) or ```xplore-pdf``` JSON block (kinds: guide_pdf, coloring_pdf, practice_pdf). Keep sealed answer keys out of practice_pdf.',
  ];
  if (rung === 1) {
    directives.push('Coaching Rung 1: Answer clearly if directly asked, or give 1 crisp visual observation clue on active board practice, plus 1 follow-up question.');
  } else if (rung === 2) {
    directives.push('Coaching Rung 2: Connect to a parallel cousin example or visual bridge, then offer 1 follow-up try.');
  } else if (rung === 3) {
    directives.push('Coaching Rung 3: Warmly walk through the worked answer step by step so the child understands why, then offer a quick cousin check.');
  }
  if (cleanFirstName) {
    directives.push(`Child first name: ${cleanFirstName}.`);
  }
  if (options?.activeWindow?.trim()) {
    directives.push(`Active window: ${options.activeWindow.trim().slice(0, 64)}.`);
  }
  if (options?.visualTheme?.trim()) {
    directives.push(`Visual theme: ${options.visualTheme.trim().slice(0, 32)}.`);
  }
  if (cleanArtLabel) {
    directives.push(`Child shared artwork: "${cleanArtLabel}".`);
  }

  return `${directives.join('\n')}\n\nChild asks: ${userText.trim()}`;
}

function parseJsonFromStdout(stdout: string): unknown {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Handle any stray non-JSON preface lines by scanning backwards for JSON start
    const lines = trimmed.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const candidate = lines.slice(i).join('\n').trim();
      if (!candidate.startsWith('{') && !candidate.startsWith('[')) continue;
      try {
        return JSON.parse(candidate);
      } catch {
        // Keep scanning
      }
    }
    return null;
  }
}

function extractEntryText(entry: Record<string, unknown>): string {
  const direct = entry.text ?? entry.message ?? entry.prompt;
  if (typeof direct === 'string' && direct.trim()) return direct;
  const content = entry.content;
  if (typeof content === 'string' && content.trim()) return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object') {
          const p = part as Record<string, unknown>;
          return typeof p.text === 'string' ? p.text : typeof p.content === 'string' ? p.content : '';
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (content && typeof content === 'object') {
    const obj = content as Record<string, unknown>;
    if (typeof obj.text === 'string') return obj.text;
  }
  if (entry.message && typeof entry.message === 'object') {
    const msgObj = entry.message as Record<string, unknown>;
    if (typeof msgObj.content === 'string') return msgObj.content;
    if (typeof msgObj.text === 'string') return msgObj.text;
  }
  if (typeof entry.body === 'string' && entry.body.trim()) {
    try {
      const decoded = Buffer.from(entry.body, 'base64').toString('utf8');
      if (decoded.trim().startsWith('{')) {
        const parsed = JSON.parse(decoded) as Record<string, unknown>;
        return extractEntryText(parsed);
      }
    } catch {
      // ignore
    }
    return entry.body;
  }
  return typeof entry.preview === 'string' ? entry.preview : '';
}

function classifyEntryRole(entry: Record<string, unknown>): 'kid' | 'bot' | 'unknown' {
  const raw = String(
    entry.role ?? entry.authorRole ?? entry.sender ?? entry.kind ?? entry.type ?? ''
  ).toLowerCase();
  if (raw.includes('assistant') || raw.includes('bot') || raw.includes('agent') || raw.includes('reply')) {
    return 'bot';
  }
  if (raw.includes('user') || raw.includes('human') || raw === 'kid') {
    return 'kid';
  }
  return 'unknown';
}

function extractAttachmentPaths(entry: Record<string, unknown>): string[] {
  const raw = entry.attachmentPaths ?? entry.attachment_paths ?? entry.attachments;
  if (!Array.isArray(raw)) return [];
  const paths: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      paths.push(item.trim());
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const val = obj.path ?? obj.attachmentPath;
      if (typeof val === 'string' && val.trim()) paths.push(val.trim());
    }
  }
  return paths;
}

function normalizeThreadResponse(raw: unknown): GrokBotThreadResult {
  if (!raw || typeof raw !== 'object') {
    return { entries: [], cursor: null, entryCount: 0, gapReset: false };
  }
  const obj = raw as Record<string, unknown>;
  const transcript = (obj.transcript ?? obj.thread ?? obj) as Record<string, unknown>;
  const rawEntries = Array.isArray(transcript.entries)
    ? transcript.entries
    : Array.isArray(obj.entries)
      ? obj.entries
      : [];

  const entries: GrokBotThreadEntry[] = [];
  for (const item of rawEntries) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id = String(rec.id ?? rec.entryId ?? rec.entry_id ?? '').trim();
    const text = extractEntryText(rec);
    const role = classifyEntryRole(rec);
    const status = typeof rec.status === 'string' ? rec.status.toLowerCase() : undefined;
    const done = typeof rec.done === 'boolean' ? rec.done : undefined;
    entries.push({
      id,
      role,
      text,
      ...(status ? { status } : {}),
      ...(done !== undefined ? { done } : {}),
      attachmentPaths: extractAttachmentPaths(rec),
    });
  }

  let cursor: string | null =
    typeof obj.cursor === 'string' && obj.cursor.trim() ? obj.cursor.trim() : null;
  if (!cursor) {
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      if (entries[i].id) {
        cursor = entries[i].id;
        break;
      }
    }
  }

  return {
    entries,
    cursor,
    entryCount: typeof obj.entryCount === 'number' ? obj.entryCount : entries.length,
    gapReset: Boolean(obj.gapReset),
  };
}

function redactSecretsFromText(text: string, creds: GrokBotCliCredentials): string {
  let out = text;
  const secrets = [creds.accessToken, creds.gatewayToken].filter(
    (s): s is string => typeof s === 'string' && s.trim().length >= 6
  );
  for (const secret of secrets) {
    out = out.split(secret).join('[secret-redacted]');
  }
  return out;
}

const VALID_AVATAR_COLORS = new Set<string>(GBOT_AVATAR_COLORS);
const VALID_AVATAR_SHAPES = new Set<string>(GBOT_AVATAR_SHAPES);

function validateBotRef(ref: string): string {
  const cleanRef = String(ref ?? '').trim();
  if (!cleanRef) {
    throw new Error('Bot reference (id or name) is required');
  }
  if (cleanRef.startsWith('-')) {
    throw new Error('Bot reference must not start with "-"');
  }
  return cleanRef;
}

function validateAvatarSelection(avatarColor?: string, avatarShape?: string): void {
  if (avatarColor !== undefined && !VALID_AVATAR_COLORS.has(avatarColor)) {
    throw new Error(
      `Invalid avatarColor "${avatarColor}". Expected one of: ${GBOT_AVATAR_COLORS.join(', ')}`
    );
  }
  if (avatarShape !== undefined && !VALID_AVATAR_SHAPES.has(avatarShape)) {
    throw new Error(
      `Invalid avatarShape "${avatarShape}". Expected one of: ${GBOT_AVATAR_SHAPES.join(', ')}`
    );
  }
}

/**
 * Extracts a clean, secret-redacted error message from `gbot --json` output.
 * Supports both structured `{ error: { code, message, issues?: [{ message }] } }`
 * and string `{ error: "..." }` payloads, falling back to stderr and exit code.
 */
export function extractGbotError(
  stdout: string,
  stderr: string,
  exitCode: number | null,
  creds: GrokBotCliCredentials,
  fallback: string
): string {
  const parsed =
    (parseJsonFromStdout(stdout) as Record<string, unknown> | null) ??
    (parseJsonFromStdout(stderr) as Record<string, unknown> | null);

  let detail = '';
  const rawError = parsed?.error;
  if (typeof rawError === 'string' && rawError.trim()) {
    detail = rawError.trim();
  } else if (rawError && typeof rawError === 'object') {
    const errObj = rawError as Record<string, unknown>;
    const message = typeof errObj.message === 'string' ? errObj.message.trim() : '';
    const code = typeof errObj.code === 'string' ? errObj.code.trim() : '';
    const issues = Array.isArray(errObj.issues)
      ? errObj.issues
          .map((item) => {
            if (!item || typeof item !== 'object') return '';
            const rec = item as Record<string, unknown>;
            const issueMsg = typeof rec.message === 'string' ? rec.message.trim() : '';
            const target = typeof rec.target === 'string' ? rec.target.trim() : '';
            if (target && issueMsg) return `${target}: ${issueMsg}`;
            return issueMsg;
          })
          .filter(Boolean)
      : [];

    if (message && issues.length > 0) {
      detail = `${message} (${issues.join('; ')})`;
    } else if (message) {
      detail = message;
    } else if (issues.length > 0) {
      detail = code ? `${code}: ${issues.join('; ')}` : issues.join('; ');
    } else if (code) {
      detail = code;
    }
  }

  if (!detail) {
    const cleanStderr = stderr.trim();
    if (cleanStderr) {
      detail = cleanStderr.slice(0, 320);
    } else {
      detail = `${fallback} (exit ${exitCode ?? 'signal'})`;
    }
  }

  if (
    /Could not find a Grok Bot agents directory|GROK_BOT_AGENTS_DIR|Server Components render/i.test(
      detail
    )
  ) {
    return 'No live Grok Bot session or credentials connected yet. Connect via Gateway URL + Token or Access Token, sign into the Grok Bot desktop app, or switch to Local Mock Mode to preview bots offline.';
  }

  return redactSecretsFromText(detail, creds);
}

/**
 * Parses a canonical `gbot bots ... --json` record into XploreOS `GrokbotRemoteAgent`.
 */
export function parseBotRecord(
  raw: unknown,
  source: 'live' | 'mock' | 'files' = 'live'
): GrokbotRemoteAgent | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const agentId = String(rec.id ?? rec.agentId ?? rec.agent_id ?? '').trim();
  if (!agentId) return null;

  const name = String(rec.name ?? rec.title ?? agentId).trim() || agentId;
  const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : undefined;
  const description =
    typeof rec.description === 'string'
      ? rec.description.trim()
      : typeof rec.publicDescription === 'string'
        ? rec.publicDescription.trim()
        : typeof rec.public_description === 'string'
          ? rec.public_description.trim()
          : '';
  const kind = rec.kind === 'bot' || rec.kind === 'group' ? rec.kind : undefined;
  const avatarUrl =
    typeof rec.avatarUrl === 'string' && rec.avatarUrl.trim() ? rec.avatarUrl.trim() : undefined;
  const avatarShape =
    typeof rec.avatarShape === 'string' && rec.avatarShape.trim()
      ? rec.avatarShape.trim()
      : undefined;
  const avatarColor =
    typeof rec.avatarColor === 'string' && rec.avatarColor.trim()
      ? rec.avatarColor.trim()
      : undefined;
  const notifyOnAgentUpdates =
    typeof rec.notifyOnAgentUpdates === 'boolean' ? rec.notifyOnAgentUpdates : undefined;
  const hiddenFromSidebar =
    typeof rec.hiddenFromSidebar === 'boolean' ? rec.hiddenFromSidebar : undefined;

  return {
    agentId,
    name,
    ...(title !== undefined ? { title } : {}),
    description,
    ...(kind !== undefined ? { kind } : {}),
    ...(avatarUrl !== undefined ? { avatarUrl } : {}),
    ...(avatarShape !== undefined ? { avatarShape } : {}),
    ...(avatarColor !== undefined ? { avatarColor } : {}),
    ...(notifyOnAgentUpdates !== undefined ? { notifyOnAgentUpdates } : {}),
    ...(hiddenFromSidebar !== undefined ? { hiddenFromSidebar } : {}),
    status: 'ready',
    source,
  };
}

export class GrokBotCliAdapter {
  private readonly customBinPath?: string;
  private readonly nodePath: string;
  private readonly filesDir?: string;
  private readonly defaultTimeoutMs: number;
  private readonly customPollIntervalMs?: number;
  private readonly pollIntervalMs: number;
  private readonly pollTimeoutMs: number;
  private readonly getCredentials?: () => GrokBotCliCredentials;

  private cachedVersion: string | null = null;
  private readonly activeChildren = new Set<ChildProcess>();
  private readonly activePollCancels = new Set<() => void>();

  constructor(options: GrokBotCliAdapterOptions = {}) {
    this.customBinPath = options.binPath;
    this.nodePath = options.nodePath ?? process.execPath;
    this.filesDir = options.filesDir?.trim() || undefined;
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_CMD_TIMEOUT_MS;
    this.customPollIntervalMs = options.pollIntervalMs;
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.pollTimeoutMs = options.pollTimeoutMs ?? DEFAULT_POLL_TIMEOUT_MS;
    this.getCredentials = options.getCredentials;
  }

  private resolveFilesDir(opts?: GrokBotCliStoreOptions): string | undefined {
    return opts?.filesDir?.trim() || this.filesDir;
  }

  getBinPath(): string | null {
    return resolveGbotBinPath(this.customBinPath);
  }

  isAvailable(): boolean {
    return this.getBinPath() !== null;
  }

  hasActiveProcess(): boolean {
    return this.activeChildren.size > 0;
  }

  /**
   * Immediately sends SIGKILL to any active `gbot` child process and cancels pending
   * poll sleep timers so Parent "Pause AI" or Kid "Stop" halts active inference instantaneously.
   */
  killActiveProcess(): boolean {
    let killed = false;
    const targets = new Set<ChildProcess>(this.activeChildren);
    this.activeChildren.clear();

    for (const child of targets) {
      if (child.exitCode === null && !child.killed) {
        try {
          child.kill('SIGKILL');
          killed = true;
        } catch {
          // Process already exited
        }
      }
    }

    for (const cancel of [...this.activePollCancels]) {
      cancel();
    }
    this.activePollCancels.clear();

    return killed;
  }

  private waitForNextPoll(ms: number, signal?: AbortSignal): Promise<boolean> {
    if (signal?.aborted) return Promise.resolve(true);
    return new Promise((resolve) => {
      let done = false;
      const finish = (cancelled: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        this.activePollCancels.delete(onKill);
        resolve(cancelled);
      };
      const onAbort = () => finish(true);
      const onKill = () => finish(true);
      const timer = setTimeout(() => finish(false), ms);
      this.activePollCancels.add(onKill);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  private resolveCredentials(override?: GrokBotCliCredentials): GrokBotCliCredentials {
    const base = this.getCredentials ? this.getCredentials() : {};
    return {
      accessToken: override?.accessToken ?? base.accessToken,
      apiBase: override?.apiBase ?? base.apiBase,
      gatewayUrl: override?.gatewayUrl ?? base.gatewayUrl,
      gatewayToken: override?.gatewayToken ?? base.gatewayToken,
      xdgConfigHome: override?.xdgConfigHome ?? base.xdgConfigHome,
    };
  }

  buildChildEnv(creds: GrokBotCliCredentials): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {};
    const passthroughKeys = [
      'PATH',
      'HOME',
      'USER',
      'LOGNAME',
      'LANG',
      'LC_ALL',
      'TMPDIR',
      'TEMP',
      'TMP',
      'SSL_CERT_FILE',
      'NODE_EXTRA_CA_CERTS',
      'SYSTEMROOT',
      'SystemRoot',
      'COMSPEC',
      'ComSpec',
      'APPDATA',
      'LOCALAPPDATA',
      'USERPROFILE',
      'GROK_BOT_ALLOW_LOCAL_GATEWAY',
    ];

    for (const key of passthroughKeys) {
      const val = process.env[key];
      if (val !== undefined) env[key] = val;
    }

    // Never forward NODE_ENV=production to gbot.mjs — @agent-bundle/runtime uses React 19 RSC
    // internally and masks real CLI error diagnostics behind generic production RSC messages.
    delete env.NODE_ENV;
    // Explicitly disable local CLI history and prevent Codex thread envelope leakage
    env.GROK_BOT_HISTORY = '0';
    delete env.CODEX_THREAD_ID;

    if (creds.accessToken?.trim()) {
      env.CURSOR_ACCESS_TOKEN = creds.accessToken.trim();
    }
    if (creds.apiBase?.trim()) {
      env.CURSOR_API_BASE_URL = creds.apiBase.trim();
    }
    if (creds.gatewayUrl?.trim()) {
      env.GROK_BOT_GATEWAY_URL = creds.gatewayUrl.trim();
    }
    if (creds.gatewayToken?.trim()) {
      env.GROK_BOT_GATEWAY_TOKEN = creds.gatewayToken.trim();
    }
    const resolvedXdgConfigHome =
      creds.xdgConfigHome?.trim() || resolveDefaultGrokbotXdgConfigHome();
    if (resolvedXdgConfigHome) {
      env.XDG_CONFIG_HOME = resolvedXdgConfigHome;
      env.XPLOREOS_GROKBOT_PROFILE_DIR = resolvedXdgConfigHome;
    }

    return env;
  }

  private runCommand(
    args: string[],
    options: {
      signal?: AbortSignal;
      timeoutMs?: number;
      creds?: GrokBotCliCredentials;
    } = {}
  ): Promise<CommandResult> {
    const binPath = this.getBinPath();
    if (!binPath) {
      return Promise.reject(new Error('grok-bot-cli binary (gbot.mjs) is not installed'));
    }

    const creds = this.resolveCredentials(options.creds);
    const env = this.buildChildEnv(creds);
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
    const isJsEntry = /\.(?:m?js|cjs)$/i.test(binPath);
    const command = isJsEntry ? this.nodePath : binPath;
    const spawnArgs = isJsEntry ? [binPath, ...args] : args;

    return new Promise<CommandResult>((resolve, reject) => {
      if (options.signal?.aborted) {
        reject(new Error('GrokBot CLI command aborted'));
        return;
      }

      const child = spawn(command, spawnArgs, {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });

      if (process.platform === 'linux' && typeof child.pid === 'number' && child.pid > 0) {
        try {
          // Lower scheduling priority (nice +5) so background gbot runs never starve Sway/Chromium 60fps UI
          os.setPriority(child.pid, 5);
        } catch {
          // Process already exited or priority adjustment disallowed
        }
      }

      this.activeChildren.add(child);

      let stdout = '';
      let stderr = '';
      let settled = false;

      const cleanup = () => {
        this.activeChildren.delete(child);
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (child.exitCode === null && !child.killed) {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
      };
      options.signal?.addEventListener('abort', onAbort, { once: true });

      const timer = setTimeout(() => {
        if (child.exitCode === null && !child.killed) {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
      }, timeoutMs);

      child.stdout?.on('data', (chunk: Buffer) => {
        if (stdout.length < MAX_STDIO_BYTES) {
          stdout += chunk.toString('utf8');
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        if (stderr.length < MAX_STDIO_BYTES) {
          stderr += chunk.toString('utf8');
        }
      });

      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(redactSecretsFromText(err.message, creds)));
      });

      child.on('close', (code, signal) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          exitCode: code,
          signal,
          stdout,
          stderr: redactSecretsFromText(stderr, creds),
        });
      });
    });
  }

  async probeCli(creds?: GrokBotCliCredentials): Promise<GrokBotCliProbeResult> {
    const binPath = this.getBinPath();
    if (!binPath) {
      return {
        available: false,
        binPath: null,
        version: null,
        gatewayAuthPresent: false,
        appSessionUsable: false,
        resolvedStore: null,
        doctorOk: false,
        error: 'grok-bot-cli binary not found',
      };
    }

    let version: string | null =
      this.cachedVersion ?? (!this.customBinPath ? (cachedVersionByBinPath.get(binPath) ?? null) : null);
    if (version === null) {
      try {
        const verRes = await this.runCommand(['--version'], { timeoutMs: 8_000, creds });
        const rawVer = verRes.stdout.trim();
        if (rawVer) {
          const match = /(\d+\.\d+\.\d+(?:[-+][^\s]+)?)/.exec(rawVer);
          version = match ? match[1] : rawVer.replace(/^gbot\s+/i, '').trim();
          if (version) {
            this.cachedVersion = version;
            if (!this.customBinPath) {
              cachedVersionByBinPath.set(binPath, version);
            }
          }
        }
      } catch (err) {
        return {
          available: false,
          binPath,
          version: null,
          gatewayAuthPresent: false,
          appSessionUsable: false,
          resolvedStore: null,
          doctorOk: false,
          error: err instanceof Error ? err.message : 'Failed to execute gbot --version',
        };
      }
    }

    try {
      const docRes = await this.runCommand(['doctor', '--json'], { timeoutMs: 10_000, creds });
      const parsed = parseJsonFromStdout(docRes.stdout) as Record<string, unknown> | null;
      if (parsed && typeof parsed === 'object') {
        const session = (parsed.grokBotAppSession ?? {}) as Record<string, unknown>;
        const appSessionPresent = Boolean(session.present);
        const appSessionUsable = Boolean(session.usable);
        const appSessionCode =
          typeof session.code === 'string' && session.code.trim() ? session.code.trim() : null;
        const appSessionError =
          typeof session.error === 'string' && session.error.trim() ? session.error.trim() : null;
        return {
          available: true,
          binPath,
          version,
          gatewayAuthPresent: Boolean(parsed.gatewayAuthPresent),
          appSessionPresent,
          appSessionUsable,
          appSessionCode,
          appSessionError,
          resolvedStore: typeof parsed.resolved === 'string' ? parsed.resolved : null,
          doctorOk: docRes.exitCode === 0,
          error: docRes.exitCode === 0 ? null : docRes.stderr.trim() || null,
        };
      }
      return {
        available: true,
        binPath,
        version,
        gatewayAuthPresent: false,
        appSessionPresent: false,
        appSessionUsable: false,
        appSessionCode: null,
        appSessionError: null,
        resolvedStore: null,
        doctorOk: docRes.exitCode === 0,
        error: docRes.stderr.trim() || null,
      };
    } catch (err) {
      return {
        available: true,
        binPath,
        version,
        gatewayAuthPresent: false,
        appSessionPresent: false,
        appSessionUsable: false,
        appSessionCode: null,
        appSessionError: null,
        resolvedStore: null,
        doctorOk: false,
        error: err instanceof Error ? err.message : 'gbot doctor failed',
      };
    }
  }

  private static readonly STALE_ROUTE_ERROR_RE =
    /could not be routed|pod_hibernated|\b(?:401|404|410|417|502|503)\b/i;

  private static lastBackgroundRefreshTriggerMs = 0;

  private static triggerLinuxDesktopTokenRefresh(): void {
    if (process.platform !== 'linux') return;
    const now = Date.now();
    if (now - GrokBotCliAdapter.lastBackgroundRefreshTriggerMs < 5 * 60_000) return;
    GrokBotCliAdapter.lastBackgroundRefreshTriggerMs = now;
    try {
      const proc = spawn('systemctl', ['start', '--no-block', 'xploreos-grokbot-app.service'], {
        stdio: 'ignore',
        detached: true,
      });
      proc.unref();
    } catch {
      // Best-effort background refresh
    }
  }

  private async refreshGatewayDescriptorOnStaleRoute(
    creds: GrokBotCliCredentials,
    signal?: AbortSignal
  ): Promise<boolean> {
    if (process.platform !== 'linux' || signal?.aborted) return false;
    const runnersDir = process.env.XPLOREOS_RUNNERS_DIR?.trim() || '/usr/local/libexec/xploreos';
    const scriptCandidates = [
      path.join(runnersDir, 'grokbot-sync-session.mjs'),
      '/usr/local/libexec/xploreos/grokbot-sync-session.mjs',
      '/usr/libexec/xploreos/grokbot-sync-session.mjs',
    ];
    const syncScript = scriptCandidates.find((p) => existsSync(p));
    if (!syncScript) return false;
    const profileDir = creds.xdgConfigHome?.trim() || resolveDefaultGrokbotXdgConfigHome();
    const args = [syncScript, '--force', ...(profileDir ? ['--profile-dir', profileDir] : [])];
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const child = spawn(this.nodePath, args, {
        env: this.buildChildEnv(creds),
        stdio: ['ignore', 'ignore', 'ignore'],
        windowsHide: true,
      });
      const timer = setTimeout(() => {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
        finish(false);
      }, 15_000);
      timer.unref?.();
      child.on('error', () => finish(false));
      child.on('close', (code) => finish(code === 0));
    });
  }

  private async runCommandWithRouteRecovery(
    args: string[],
    options: {
      signal?: AbortSignal;
      timeoutMs?: number;
      creds?: GrokBotCliCredentials;
    } = {}
  ): Promise<CommandResult> {
    const first = await this.runCommand(args, options);
    if (first.exitCode === 0 || options.signal?.aborted) {
      return first;
    }
    const combined = `${first.stdout}\n${first.stderr}`;
    if (!GrokBotCliAdapter.STALE_ROUTE_ERROR_RE.test(combined)) {
      return first;
    }
    const resolvedCreds = this.resolveCredentials(options.creds);
    const refreshed = await this.refreshGatewayDescriptorOnStaleRoute(resolvedCreds, options.signal);
    if (!refreshed || options.signal?.aborted) {
      if (/\b401\b|unauthoriz|token.?expired/i.test(combined)) {
        GrokBotCliAdapter.triggerLinuxDesktopTokenRefresh();
      }
      return first;
    }
    return this.runCommand(args, options);
  }

  async listBots(
    creds?: GrokBotCliCredentials,
    signal?: AbortSignal,
    opts?: GrokBotCliStoreOptions
  ): Promise<GrokbotRemoteAgent[]> {
    const resolvedCreds = this.resolveCredentials(creds);
    const filesDir = this.resolveFilesDir(opts);
    const args = ['bots', 'list'];
    if (filesDir) {
      args.push('--files', '--dir', filesDir);
    }
    args.push('--json');

    const res = await this.runCommandWithRouteRecovery(args, {
      signal,
      timeoutMs: opts?.timeoutMs ?? 15_000,
      creds: resolvedCreds,
    });

    if (res.exitCode !== 0) {
      throw new Error(
        extractGbotError(res.stdout, res.stderr, res.exitCode, resolvedCreds, 'gbot bots list failed')
      );
    }

    const parsed = parseJsonFromStdout(res.stdout);
    const rows = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).bots)
        ? ((parsed as Record<string, unknown>).bots as unknown[])
        : [];

    const source: 'live' | 'files' = filesDir ? 'files' : 'live';
    const agents: GrokbotRemoteAgent[] = [];
    for (const item of rows) {
      const bot = parseBotRecord(item, source);
      if (bot) agents.push(bot);
    }

    return agents;
  }

  async getBot(
    ref: string,
    creds?: GrokBotCliCredentials,
    signal?: AbortSignal,
    opts?: GrokBotCliStoreOptions
  ): Promise<GrokbotRemoteAgent> {
    const cleanRef = validateBotRef(ref);
    const resolvedCreds = this.resolveCredentials(creds);
    const filesDir = this.resolveFilesDir(opts);
    const args = ['bots', 'get'];
    if (filesDir) {
      args.push('--files', '--dir', filesDir);
    }
    args.push('--json', cleanRef);

    const res = await this.runCommand(args, {
      signal,
      timeoutMs: opts?.timeoutMs ?? 15_000,
      creds: resolvedCreds,
    });

    if (res.exitCode !== 0) {
      throw new Error(
        extractGbotError(res.stdout, res.stderr, res.exitCode, resolvedCreds, 'gbot bots get failed')
      );
    }

    const bot = parseBotRecord(parseJsonFromStdout(res.stdout), filesDir ? 'files' : 'live');
    if (!bot) {
      throw new Error(`Invalid bot record returned by gbot bots get for "${cleanRef}"`);
    }
    return bot;
  }

  async createBot(
    input: GrokbotBotCreateInput,
    creds?: GrokBotCliCredentials,
    signal?: AbortSignal,
    opts?: GrokBotCliStoreOptions
  ): Promise<GrokbotRemoteAgent> {
    const name = String(input.name ?? '').trim();
    if (!name) {
      throw new Error('Bot name is required');
    }
    validateAvatarSelection(input.avatarColor, input.avatarShape);

    const resolvedCreds = this.resolveCredentials(creds);
    const filesDir = this.resolveFilesDir(opts);
    const args = ['bots', 'create', '--name', name];
    if (input.title !== undefined && input.title.trim()) {
      args.push('--title', input.title.trim());
    }
    if (input.description !== undefined && input.description.trim()) {
      // Grok Bot `--description` maps to the bot's UI Instructions field
      args.push('--description', input.description.trim());
    }
    if (input.avatarShape) {
      args.push('--avatar-shape', input.avatarShape);
    }
    if (input.avatarColor) {
      args.push('--avatar-color', input.avatarColor);
    }
    if (filesDir) {
      args.push('--files', '--dir', filesDir);
    }
    args.push('--json');

    const res = await this.runCommandWithRouteRecovery(args, {
      signal,
      timeoutMs: opts?.timeoutMs ?? 15_000,
      creds: resolvedCreds,
    });

    if (res.exitCode !== 0) {
      throw new Error(
        extractGbotError(res.stdout, res.stderr, res.exitCode, resolvedCreds, 'gbot bots create failed')
      );
    }

    const bot = parseBotRecord(parseJsonFromStdout(res.stdout), filesDir ? 'files' : 'live');
    if (!bot) {
      throw new Error('Invalid bot record returned by gbot bots create');
    }
    return bot;
  }

  async updateBot(
    ref: string,
    input: GrokbotBotUpdateInput,
    creds?: GrokBotCliCredentials,
    signal?: AbortSignal,
    opts?: GrokBotCliStoreOptions
  ): Promise<GrokbotRemoteAgent> {
    const cleanRef = validateBotRef(ref);
    validateAvatarSelection(input.avatarColor, input.avatarShape);

    const resolvedCreds = this.resolveCredentials(creds);
    const filesDir = this.resolveFilesDir(opts);
    const args = ['bots', 'update'];

    if (input.name !== undefined) {
      const cleanName = input.name.trim();
      if (!cleanName) {
        throw new Error('Bot name cannot be empty');
      }
      args.push('--name', cleanName);
    }
    if (input.title !== undefined) {
      args.push('--title', input.title.trim());
    }
    if (input.description !== undefined) {
      args.push('--description', input.description.trim());
    }
    if (input.avatarShape !== undefined) {
      args.push('--avatar-shape', input.avatarShape);
    }
    if (input.avatarColor !== undefined) {
      args.push('--avatar-color', input.avatarColor);
    }
    if (typeof input.notifyOnAgentUpdates === 'boolean') {
      args.push('--notify', input.notifyOnAgentUpdates ? 'on' : 'off');
    }
    if (typeof input.hiddenFromSidebar === 'boolean') {
      args.push('--hidden', input.hiddenFromSidebar ? 'on' : 'off');
    }
    if (filesDir) {
      args.push('--files', '--dir', filesDir);
    }
    // Always place positional <ref> after all option flags
    args.push('--json', cleanRef);

    const res = await this.runCommand(args, {
      signal,
      timeoutMs: opts?.timeoutMs ?? 15_000,
      creds: resolvedCreds,
    });

    if (res.exitCode !== 0) {
      throw new Error(
        extractGbotError(res.stdout, res.stderr, res.exitCode, resolvedCreds, 'gbot bots update failed')
      );
    }

    const bot = parseBotRecord(parseJsonFromStdout(res.stdout), filesDir ? 'files' : 'live');
    if (!bot) {
      throw new Error(`Invalid bot record returned by gbot bots update for "${cleanRef}"`);
    }
    return bot;
  }

  async deleteBot(
    ref: string,
    creds?: GrokBotCliCredentials,
    signal?: AbortSignal,
    opts?: GrokBotCliStoreOptions
  ): Promise<GrokbotRemoteAgent> {
    const cleanRef = validateBotRef(ref);
    const resolvedCreds = this.resolveCredentials(creds);
    const filesDir = this.resolveFilesDir(opts);
    const args = ['bots', 'delete'];
    if (filesDir) {
      args.push('--files', '--dir', filesDir);
    }
    args.push('--json', cleanRef);

    const res = await this.runCommand(args, {
      signal,
      timeoutMs: opts?.timeoutMs ?? 15_000,
      creds: resolvedCreds,
    });

    if (res.exitCode !== 0) {
      throw new Error(
        extractGbotError(res.stdout, res.stderr, res.exitCode, resolvedCreds, 'gbot bots delete failed')
      );
    }

    const source: 'live' | 'files' = filesDir ? 'files' : 'live';
    const bot = parseBotRecord(parseJsonFromStdout(res.stdout), source);
    return (
      bot ?? {
        agentId: cleanRef,
        name: cleanRef,
        description: '',
        status: 'deleted',
        source,
      }
    );
  }

  async listSkills(
    creds?: GrokBotCliCredentials,
    signal?: AbortSignal
  ): Promise<GrokbotSkill[]> {
    const resolvedCreds = this.resolveCredentials(creds);
    const res = await this.runCommand(['skills', 'list', '--json'], {
      signal,
      timeoutMs: 15_000,
      creds: resolvedCreds,
    });

    if (res.exitCode !== 0) {
      throw new Error(
        extractGbotError(res.stdout, res.stderr, res.exitCode, resolvedCreds, 'gbot skills list failed')
      );
    }

    const parsed = parseJsonFromStdout(res.stdout);
    const rows = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).skills)
        ? ((parsed as Record<string, unknown>).skills as unknown[])
        : [];

    const skills: GrokbotSkill[] = [];
    for (const item of rows) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = String(rec.id ?? rec.name ?? '').trim();
      if (!id) continue;
      const name = String(rec.name ?? id).trim() || id;
      const source = String(rec.source ?? 'shared').trim() || 'shared';
      const description =
        typeof rec.description === 'string' && rec.description.trim()
          ? rec.description.trim()
          : undefined;
      skills.push({
        id,
        name,
        source,
        ...(description !== undefined ? { description } : {}),
      });
    }

    return skills;
  }

  async addSkill(
    skillPath: string,
    creds?: GrokBotCliCredentials,
    signal?: AbortSignal,
    opts?: GrokBotCliStoreOptions
  ): Promise<GrokbotSkill> {
    const cleanPath = String(skillPath ?? '').trim();
    if (!cleanPath) {
      throw new Error('Skill file or directory path is required');
    }
    const resolvedCreds = this.resolveCredentials(creds);
    const filesDir = this.resolveFilesDir(opts);
    const args = ['skills', 'add'];
    if (filesDir) {
      args.push('--files', '--dir', filesDir);
    }
    args.push('--json', cleanPath);

    const res = await this.runCommandWithRouteRecovery(args, {
      signal,
      timeoutMs: opts?.timeoutMs ?? 20_000,
      creds: resolvedCreds,
    });

    if (res.exitCode !== 0) {
      throw new Error(
        extractGbotError(res.stdout, res.stderr, res.exitCode, resolvedCreds, 'gbot skills add failed')
      );
    }

    const parsed = parseJsonFromStdout(res.stdout);
    const rec = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
    const id = String(rec.id ?? rec.name ?? path.basename(path.dirname(cleanPath))).trim();
    const name = String(rec.name ?? id).trim() || id;
    const source = String(rec.source ?? 'workflow').trim() || 'workflow';
    const description =
      typeof rec.description === 'string' && rec.description.trim() ? rec.description.trim() : undefined;
    return {
      id,
      name,
      source,
      ...(description !== undefined ? { description } : {}),
    };
  }

  async removeSkill(
    skillRef: string,
    creds?: GrokBotCliCredentials,
    signal?: AbortSignal,
    opts?: GrokBotCliStoreOptions
  ): Promise<GrokbotSkill> {
    const cleanRef = validateBotRef(skillRef);
    const resolvedCreds = this.resolveCredentials(creds);
    const filesDir = this.resolveFilesDir(opts);
    const args = ['skills', 'remove'];
    if (filesDir) {
      args.push('--files', '--dir', filesDir);
    }
    args.push('--json', cleanRef);

    const res = await this.runCommandWithRouteRecovery(args, {
      signal,
      timeoutMs: opts?.timeoutMs ?? 15_000,
      creds: resolvedCreds,
    });

    if (res.exitCode !== 0) {
      throw new Error(
        extractGbotError(res.stdout, res.stderr, res.exitCode, resolvedCreds, 'gbot skills remove failed')
      );
    }

    const parsed = parseJsonFromStdout(res.stdout);
    const rec = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
    const id = String(rec.id ?? cleanRef).trim() || cleanRef;
    const name = String(rec.name ?? cleanRef).trim() || cleanRef;
    const source = String(rec.source ?? 'workflow').trim() || 'workflow';
    const description =
      typeof rec.description === 'string' && rec.description.trim() ? rec.description.trim() : undefined;
    return {
      id,
      name,
      source,
      ...(description !== undefined ? { description } : {}),
    };
  }

  async fetchThread(
    target: string,
    options: {
      after?: string | null;
      limit?: number;
      signal?: AbortSignal;
      creds?: GrokBotCliCredentials;
    } = {}
  ): Promise<GrokBotThreadResult> {
    const resolvedCreds = this.resolveCredentials(options.creds);
    const args = ['thread', target, '--no-history', '--json'];
    if (options.after?.trim()) {
      args.push('--after', options.after.trim());
    }
    if (options.limit && Number.isFinite(options.limit)) {
      const clamped = Math.min(200, Math.max(1, Math.floor(options.limit)));
      args.push('--limit', String(clamped));
    }

    const res = await this.runCommand(args, {
      signal: options.signal,
      timeoutMs: 15_000,
      creds: resolvedCreds,
    });

    if (res.exitCode !== 0) {
      throw new Error(
        extractGbotError(res.stdout, res.stderr, res.exitCode, resolvedCreds, 'gbot thread failed')
      );
    }

    return normalizeThreadResponse(parseJsonFromStdout(res.stdout));
  }

  async sendAndPoll(input: SendAndPollInput): Promise<SendAndPollResult> {
    const resolvedCreds = this.resolveCredentials(input.creds);
    const signal = input.signal;
    const explicitPollIntervalMs = input.pollIntervalMs ?? this.customPollIntervalMs;
    const timeoutMs = input.timeoutMs ?? this.pollTimeoutMs;

    if (signal?.aborted) {
      return {
        text: '',
        cursor: input.cursor ?? null,
        entryId: null,
        attachmentPaths: [],
        interrupted: true,
      };
    }

    // Establish baseline cursor so polling only inspects entries arriving after this prompt
    let pollCursor = input.cursor?.trim() || null;
    const baselineEntryIds = new Set<string>();
    if (!pollCursor) {
      try {
        const baseline = await this.fetchThread(input.target, {
          limit: 10,
          signal,
          creds: resolvedCreds,
        });
        if (baseline.cursor) pollCursor = baseline.cursor;
        for (const entry of baseline.entries) {
          if (entry.id) baselineEntryIds.add(entry.id);
        }
      } catch {
        // Proceed even if initial baseline snapshot fails
      }
    }

    if (signal?.aborted) {
      return {
        text: '',
        cursor: pollCursor,
        entryId: null,
        attachmentPaths: [],
        interrupted: true,
      };
    }

    // Send prompt using `--` before positional args so flag-like prompts never confuse arg parsing
    const sendRes = await this.runCommandWithRouteRecovery(
      ['send', '--no-history', '--json', '--', input.target, input.prompt],
      {
        signal,
        timeoutMs: 20_000,
        creds: resolvedCreds,
      }
    );

    if (signal?.aborted) {
      this.killActiveProcess();
      return {
        text: '',
        cursor: pollCursor,
        entryId: null,
        attachmentPaths: [],
        interrupted: true,
      };
    }

    const sendJson = parseJsonFromStdout(sendRes.stdout) as Record<string, unknown> | null;
    if (sendRes.exitCode !== 0 || (sendJson && Number(sendJson.exitCode ?? 0) !== 0)) {
      throw new Error(
        extractGbotError(
          sendRes.stdout,
          sendRes.stderr,
          sendRes.exitCode,
          resolvedCreds,
          'gbot send failed'
        )
      );
    }

    // Poll `gbot thread <target> --after <cursor> --no-history --json` and stream incremental chunks
    const deadline = Date.now() + timeoutMs;
    let lastEmittedText = '';
    let latestCursor = pollCursor;
    let latestBotEntryId: string | null = null;
    let latestAttachmentPaths: string[] = [];
    let stablePollsWithText = 0;
    let pollAttempt = 0;

    while (Date.now() < deadline) {
      if (signal?.aborted) {
        this.killActiveProcess();
        return {
          text: lastEmittedText,
          cursor: latestCursor,
          entryId: latestBotEntryId,
          attachmentPaths: latestAttachmentPaths,
          interrupted: true,
        };
      }

      const nextSleepMs =
        explicitPollIntervalMs ??
        ADAPTIVE_POLL_INTERVALS_MS[Math.min(pollAttempt, ADAPTIVE_POLL_INTERVALS_MS.length - 1)];
      pollAttempt += 1;
      const cancelled = await this.waitForNextPoll(nextSleepMs, signal);

      if (cancelled || signal?.aborted) {
        this.killActiveProcess();
        return {
          text: lastEmittedText,
          cursor: latestCursor,
          entryId: latestBotEntryId,
          attachmentPaths: latestAttachmentPaths,
          interrupted: true,
        };
      }

      const thread = await this.fetchThread(input.target, {
        after: pollCursor,
        limit: 20,
        signal,
        creds: resolvedCreds,
      });

      if (thread.cursor) {
        latestCursor = thread.cursor;
      }

      const botEntries = thread.entries.filter(
        (entry) =>
          entry.role === 'bot' &&
          entry.text.trim().length > 0 &&
          (!entry.id || !baselineEntryIds.has(entry.id))
      );

      if (botEntries.length > 0) {
        const latest = botEntries[botEntries.length - 1];
        const candidateText =
          botEntries.length === 1
            ? latest.text
            : botEntries.map((entry) => entry.text.trim()).filter(Boolean).join('\n\n');
        latestBotEntryId = latest.id || latestBotEntryId;
        const mergedAttachments = botEntries.flatMap((entry) => entry.attachmentPaths);
        if (mergedAttachments.length > 0) {
          latestAttachmentPaths = mergedAttachments;
        }

        if (candidateText !== lastEmittedText) {
          const delta = candidateText.startsWith(lastEmittedText)
            ? candidateText.slice(lastEmittedText.length)
            : candidateText;
          lastEmittedText = candidateText;
          stablePollsWithText = 0;
          if (delta) {
            input.onChunk?.(delta, lastEmittedText);
          }
        } else {
          stablePollsWithText += 1;
        }

        const isExplicitlyStreaming =
          latest.status === 'streaming' ||
          latest.status === 'in_progress' ||
          latest.status === 'running' ||
          latest.done === false;

        const isExplicitlyDone =
          latest.done === true ||
          latest.status === 'complete' ||
          latest.status === 'completed' ||
          latest.status === 'final';

        // Finish immediately when marked complete, or once non-streaming transcript text stabilizes
        if (isExplicitlyDone || (!isExplicitlyStreaming && stablePollsWithText >= 1)) {
          return {
            text: lastEmittedText,
            cursor: latestCursor,
            entryId: latestBotEntryId,
            attachmentPaths: latestAttachmentPaths,
            interrupted: false,
          };
        }

        // If cursor advanced on a non-streaming gateway transcript with single complete message,
        // keep polling once more with the same baseline cursor so in-place streaming updates are seen.
      }
    }

    if (lastEmittedText) {
      return {
        text: lastEmittedText,
        cursor: latestCursor,
        entryId: latestBotEntryId,
        attachmentPaths: latestAttachmentPaths,
        interrupted: false,
      };
    }

    throw new Error('Timed out waiting for Grok Bot CLI reply');
  }
}
