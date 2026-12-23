/**
 * XploreOS — Two-Plane Compass & Curriculum MCP Host.
 *
 * Plane A (`mcp:kid_tutor`): Socratic OS, Creative Desk & canvas co-pilot for
 * the child's learning apps. Strictly read/hint/stage only — NEVER mints coins,
 * alters screen-time budgets, self-approves homeschool records, mutates parent
 * enrollments, or spoils puzzle answers. Always works offline deterministically.
 *
 * Plane B (`mcp:parent_store`): Parent-authenticated Curriculum Store &
 * 41-week schedule planner. Every mutating tool stages a `ScheduleMutationDiff`
 * in `staged_mcp_proposals` and NEVER mutates until the parent hits Apply.
 */
import crypto from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type {
  CanvasMcpCommand,
  CanvasStateSnapshot,
  CurriculumWeekday,
  McpAuditEntry,
  McpPlane,
  ScheduleMutationDiff,
  ShellWsEvent,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import {
  FIRST_GRADE_KIT_ID,
  analyzeTelemetry,
  applyProposal,
  findCatalogCourseByTitle,
  findEnrollmentByTitle,
  getToday,
  listCatalog,
  listEnrollments,
  recordMcpAudit,
  recordProgress,
  stageProposal,
  type CurriculumAction,
  type EducationCurationMutation,
} from './curriculum-store.js';
import {
  ensureChildEducationSeeded,
  getAdminEducationCenterState,
  getStarterOerBlueprintByCode,
  getSubjectCuration,
  normalizeGradeBand,
} from './education-catalog.js';
import { buildDeterministicPracticeBlueprint } from './compass-directive-resolver.js';
import { importBundledFixturePdf, importTimberdoodlePdf } from './curriculum-pdf-importer.js';
import { parseWhenText } from './curriculum-scheduler.js';
import { loadChecklist } from './homeschool.js';
import { determineSocraticRung, sanitizeSvgStamp } from './grokbot-skill-injector.js';
import {
  getActiveWorksheetForChild,
  getSocraticHintSeedForField,
  getWorksheetKidSafe,
  incrementWorksheetHintCounter,
  listWorksheetsAdmin,
  type WorksheetStoreService,
} from './worksheet-store.js';
import {
  COMPASS_QUICK_RULE_IDS,
  COMPASS_QUICK_RULES_META,
  WorksheetDeliveryTargetSchema,
  WorksheetRefineQuickChipSchema,
  WorksheetVisualScaffoldChoiceSchema,
  normalizeEducationSubjectSlug,
  normalizeFollowUpMode,
  type CanonicalFollowUpMode,
  type CompassQuickRuleId,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type WorksheetDocument,
  type WorksheetFieldSpec,
  type WorksheetLengthChoice,
  type WorksheetVisualScaffoldChoice,
} from '@xploreos/shared';

export const KID_PARENT_REQUEST_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes

// ===========================================================================
// Strict Plane Tool Allowlists (Isolation Boundary)
// ===========================================================================

export const KID_TUTOR_TOOLS = [
  // OS & Voice
  'os.get_active_context',
  'os.get_checklist_progress',
  'os.focus_or_suggest_app',
  'voice.speak_hint',
  'parent.stage_kid_request',
  // Creative Desk & Lore
  'writer.read_draft',
  'writer.insert_margin_seed',
  'planet.generate_svg_stamp',
  'planet.query_lore',
  'memory.get_typing_weak_keys',
  // Interactive Canvas
  'canvas.get_state',
  'luk.inspect_mismatches',
  'luk.pulse_tiles',
  'phonogram.place_tiles',
  'phonogram.highlight_chunks',
  'mathbars.ghost_rod',
  'buglab.trace_execution',
  'buglab.step_highlight',
  'timeline.focus_era',
  'narration.evaluate_retelling',
  'school.stage_submission',
  'scrunchmap.start_hunt',
  'compass.set_bearing',
  // Fillable PDF Worksheet Tutor (Xplore Preview)
  'pdf.get_active_worksheet',
  'pdf.get_active_field',
  'pdf.pulse_field',
  'pdf.show_scaffold',
  // Education Center Self-Directed Practice (Plane A — Zero Answer Keys)
  'edu.list_curated_skills',
  'edu.generate_practice_sheet',
] as const;
export type KidTutorToolName = (typeof KID_TUTOR_TOOLS)[number];
const KID_TUTOR_TOOL_SET = new Set<string>(KID_TUTOR_TOOLS);

export const PARENT_STORE_TOOLS = [
  'store.search_catalog',
  'store.enroll',
  'store.unenroll',
  'store.parse_curriculum_plan',
  'schedule.set_break',
  'schedule.balance_days',
  'schedule.queue_projects',
  'curriculum.analyze_telemetry',
  // Fillable PDF Worksheet Ops (Admin Plane B Only)
  'worksheet.extract_schema',
  'worksheet.generate_followup',
  'worksheet.assign_to_today',
  'worksheet.generate_from_prompt',
  'worksheet.refine_blueprint',
  'worksheet.deliver',
  // Education Center Parent Curation (Admin Plane B Only)
  'education.set_grade_enabled',
  'education.update_subject_curation',
  'education.set_compass_instructions',
  'education.assign_starter_oer',
] as const;
export type ParentStoreToolName = (typeof PARENT_STORE_TOOLS)[number];
const PARENT_STORE_TOOL_SET = new Set<string>(PARENT_STORE_TOOLS);

// ===========================================================================
// Extended SQLite Tables (Audit Log, Rate-Limited Kid Requests, Planet Lore)
// ===========================================================================

export function ensureExtendedMcpSchema(sqlite: SqlDb): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS mcp_audit_log (
      id TEXT PRIMARY KEY,
      plane TEXT NOT NULL,
      profile_id TEXT NOT NULL,
      app_slug TEXT,
      tool_name TEXT NOT NULL,
      display_tag TEXT NOT NULL,
      summary TEXT NOT NULL,
      args_json TEXT NOT NULL DEFAULT '{}',
      mode TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS mcp_audit_log_profile ON mcp_audit_log(profile_id, created_at);

    CREATE TABLE IF NOT EXISTS kid_parent_requests (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'note',
      note TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS kid_parent_requests_profile ON kid_parent_requests(profile_id, created_at);

    CREATE TABLE IF NOT EXISTS planet_lore_entries (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      topic TEXT NOT NULL,
      fact TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS planet_lore_entries_profile ON planet_lore_entries(profile_id, topic);
  `);
}

// ===========================================================================
// Dependencies & Host Types
// ===========================================================================

export interface ActiveOsContextInfo {
  childFirstName?: string;
  ageTheme?: string;
  visualTheme?: string;
  activeWindow?: string | null;
  activeAppSlug?: string | null;
}

export interface CurriculumMcpDeps {
  sqlite: SqlDb;
  broadcastShellEvent: (event: ShellWsEvent) => void;
  /** Optional live-AI status check (returns true only when AI is enabled, mode === 'live', and CLI/creds ready). */
  isLiveAiAvailable?: () => boolean;
  /** Optional Socratic hint enhancer via GrokBot (bounded timeout; failures fall back deterministically). */
  enhanceSocraticHint?: (input: {
    profileId: string;
    appSlug: string;
    toolName: string;
    baseHint: string;
    prompt?: string;
    state: Record<string, unknown>;
    hintAttemptCount?: number;
  }) => Promise<string | null>;
  /** Mirror of `[mcp: <toolName>]` audit tags into Ask Compass transcript so :8443 parents see them. */
  recordCompassAuditEntry?: (profileId: string, text: string) => void;
  /** Legacy alias kept for compatibility with earlier tests. */
  recordSparkyAuditEntry?: (profileId: string, text: string) => void;
  /** Optional OS active window / child profile context resolver for `os.get_active_context`. */
  getActiveOsContext?: (profileId: string) => ActiveOsContextInfo;
  /** Optional Desk root resolver for `planet.generate_svg_stamp` & `writer.read_draft` (`Desk/My Art/`, `Desk/My Stories/`). */
  getProfileDeskRoot?: (profileId: string) => string | null;
  /** Optional allowlist check for `os.focus_or_suggest_app` (never launches Play apps or blocked apps). */
  isLearningAppAllowed?: (profileId: string, appId: string) => boolean;
  /** Extra roots when locating the bundled Maximilian PDF fixture. */
  fixtureRoots?: string[];
  /** Optional fillable PDF worksheet service for Plane B parent tools (`worksheet.*`). */
  worksheetService?: WorksheetStoreService;
  /** Optional activity tracker hook fired after each allowed Kid Tutor MCP tool call. */
  onKidTutorInvoked?: (ev: {
    profileId: string;
    appSlug: string;
    toolName: string;
    summary: string;
    mode: 'live' | 'offline_deterministic';
  }) => void;
}

export interface KidAskInput {
  profileId: string;
  appSlug: string;
  prompt?: string;
  nudge?: boolean;
  state?: Record<string, unknown>;
  enrollmentId?: string | null;
  toolName?: string;
  args?: Record<string, unknown>;
  hintAttemptCount?: number;
  now?: number;
}

export type KidAskResult =
  | {
      ok: true;
      mode: 'live' | 'offline_deterministic';
      command: CanvasMcpCommand;
      spokenHint: string;
      socraticRung: 1 | 2 | 3;
      followUpQuestion?: string;
    }
  | { ok: false; error: string; blocked?: boolean; rateLimited?: boolean; retryAfterSec?: number };

export interface ParentProposeInput {
  profileId: string;
  commandText?: string;
  toolName?: string;
  args?: Record<string, unknown>;
  now?: number;
}

export type ParentProposeResult =
  | { ok: true; proposal: ScheduleMutationDiff; data?: Record<string, unknown> }
  | { ok: false; error: string };

// ===========================================================================
// Deterministic Content Libraries (Offline-First Socratic Tutor)
// ===========================================================================

const ANCIENT_ERAS: Array<{
  chapter: number;
  era: string;
  year: number;
  label: string;
  keywords: string[];
  question: string;
}> = [
  { chapter: 1, era: 'Earliest Nomads', year: -3200, label: '3200_BCE', keywords: ['nomad', 'hunter', 'gather', 'farm', 'fertile', 'crescent'], question: 'Why did early families decide to settle near rivers instead of moving every season?' },
  { chapter: 2, era: 'Egyptians Live on the Nile', year: -3100, label: '3100_BCE', keywords: ['nile', 'egypt', 'flood', 'narmer', 'crown', 'river'], question: 'How did the yearly Nile flood help farmers grow food in the desert?' },
  { chapter: 5, era: 'First Sumerian Dictator', year: -2334, label: '2334_BCE', keywords: ['sargon', 'akkad', 'sumer', 'empire', 'army', 'basket'], question: 'What made Sargon different from earlier city kings in Sumer?' },
  { chapter: 12, era: 'Sargon & Akkad', year: -2334, label: '2334_BCE', keywords: ['sargon', 'akkad', 'mesopotamia', 'tablet', 'empire', 'river'], question: 'How did clay tablets help Sargon send messages across his whole empire?' },
  { chapter: 15, era: 'Phoenician Traders', year: -1200, label: '1200_BCE', keywords: ['phoenician', 'purple', 'dye', 'ship', 'alphabet', 'sea'], question: 'Why was purple cloth from Tyre so prized by ancient kings?' },
  { chapter: 22, era: 'Sparta & Athens', year: -500, label: '500_BCE', keywords: ['sparta', 'athens', 'greece', 'ship', 'school', 'soldier'], question: 'Would you rather have studied in Athens or trained in Sparta, and why?' },
  { chapter: 34, era: 'Julius Caesar', year: -49, label: '49_BCE', keywords: ['caesar', 'rome', 'rubicon', 'senate', 'soldier', 'gaul'], question: 'Why was crossing the Rubicon River such a big decision for Caesar?' },
  { chapter: 44, era: 'Fall of Rome', year: 476, label: '476_CE', keywords: ['rome', 'empire', 'east', 'west', 'barbarian', 'emperor'], question: 'What made such a huge empire hard for one ruler to protect?' },
];

const SCRUNCHMAP_HUNTS: Array<{ prompt: string; region: string; deg: number; label: string }> = [
  { prompt: 'Find the Mediterranean Sea, then trace Southeast toward the Nile Delta!', region: 'nile_delta', deg: 135, label: 'SE 135°' },
  { prompt: 'Locate the Andes Mountains running down South America’s west coast!', region: 'andes', deg: 180, label: 'S 180°' },
  { prompt: 'Spot the island of Madagascar just East of southern Africa!', region: 'madagascar', deg: 90, label: 'E 90°' },
  { prompt: 'Trace the Sahara Desert across North Africa and look North across the sea to Europe!', region: 'sahara', deg: 0, label: 'N 0°' },
  { prompt: 'Find the Himalayas in Asia, then point Southwest toward the Indian Ocean!', region: 'himalayas', deg: 225, label: 'SW 225°' },
  { prompt: 'Locate Japan in the Pacific Ocean and trace Northwest toward Mongolia!', region: 'japan', deg: 315, label: 'NW 315°' },
];

const PHONOGRAM_CHUNKS = [
  { chunk: 'igh', word: 'night', cousin: 'light', swaps: ['light', 'right', 'bright'] },
  { chunk: 'ea', word: 'leaf', cousin: 'read', swaps: ['read', 'sea', 'dream'] },
  { chunk: 'oa', word: 'boat', cousin: 'coat', swaps: ['coat', 'goat', 'float'] },
  { chunk: 'ai', word: 'rain', cousin: 'train', swaps: ['train', 'chain', 'snail'] },
  { chunk: 'sh', word: 'ship', cousin: 'shell', swaps: ['shell', 'shine', 'fish'] },
  { chunk: 'ch', word: 'chin', cousin: 'chest', swaps: ['chest', 'chimp', 'bench'] },
];

const PLANET_LORE: Record<string, string> = {
  volcano: 'Warm magma chambers underground can heat crystal springs and feed glowing moss gardens!',
  ocean: 'Deep planetary oceans keep weather gentle and give bioluminescent fish room to glide.',
  forest: 'Tall canopy trees catch misty clouds so sky-gliders can travel from branch to branch.',
  moon: 'Two moons create lively double tides that uncover shiny shells twice every day!',
  default: 'Every world starts with one bold detail — its sky color, gravity, or favorite wild creature!',
};

function compassLabel(deg: number): string {
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(norm / 45) % 8;
  return `${dirs[idx]} ${norm}°`;
}

/**
 * Generates clean, black-and-white coloring/stamping line-art vector SVG starter stamps.
 */
function buildBwVectorStamp(kind: 'planet' | 'flora' | 'fauna', seed: number): string {
  const rot = (Math.abs(seed) % 3) * 8 - 8;
  if (kind === 'flora') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect x="4" y="4" width="88" height="88" rx="16" fill="#FFFFFF" stroke="#111111" stroke-width="3"/><path d="M48 78 V38" stroke="#111111" stroke-width="4" stroke-linecap="round"/><ellipse cx="34" cy="54" rx="13" ry="7" transform="rotate(-24 34 54)" fill="#FFFFFF" stroke="#111111" stroke-width="3"/><ellipse cx="62" cy="48" rx="13" ry="7" transform="rotate(24 62 48)" fill="#FFFFFF" stroke="#111111" stroke-width="3"/><circle cx="48" cy="30" r="14" fill="#FFFFFF" stroke="#111111" stroke-width="3.5"/><circle cx="48" cy="30" r="5" fill="#111111"/></svg>`;
  }
  if (kind === 'fauna') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect x="4" y="4" width="88" height="88" rx="16" fill="#FFFFFF" stroke="#111111" stroke-width="3"/><circle cx="48" cy="54" r="22" fill="#FFFFFF" stroke="#111111" stroke-width="3.5"/><polygon points="30,38 24,20 42,32" fill="#FFFFFF" stroke="#111111" stroke-width="3" stroke-linejoin="round"/><polygon points="66,38 72,20 54,32" fill="#FFFFFF" stroke="#111111" stroke-width="3" stroke-linejoin="round"/><circle cx="40" cy="50" r="3.5" fill="#111111"/><circle cx="56" cy="50" r="3.5" fill="#111111"/><path d="M42 61 Q48 66 54 61" stroke="#111111" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect x="4" y="4" width="88" height="88" rx="16" fill="#FFFFFF" stroke="#111111" stroke-width="3"/><circle cx="48" cy="48" r="21" fill="#FFFFFF" stroke="#111111" stroke-width="3.5"/><ellipse cx="48" cy="48" rx="37" ry="10" transform="rotate(${-18 + rot} 48 48)" fill="none" stroke="#111111" stroke-width="3.5"/><circle cx="40" cy="42" r="4" fill="none" stroke="#111111" stroke-width="2.5"/><circle cx="57" cy="55" r="3" fill="none" stroke="#111111" stroke-width="2.5"/></svg>`;
}

function numberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => Math.floor(Number(v))).filter((n) => Number.isFinite(n) && n > 0);
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v).trim()).filter(Boolean);
}

function clampSpokenWords(text: string, maxWords = 29): string {
  const words = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length <= maxWords) return words.join(' ');
  return `${words.slice(0, maxWords).join(' ').replace(/[.,;:!?-]+$/, '')}.`;
}

function sanitizeHintNoSpoil(hint: string, fallback: string): string {
  const clean = hint.replace(/\s+/g, ' ').trim().slice(0, 320);
  if (!clean) return fallback;
  // Never let a live LLM hint leak direct puzzle answers, external links, or coin/approval bypasses.
  if (
    /\b(the answer is|put tile \d+ on \d+|equals \d+|mint(?:ed)? \d+ coins)\b/i.test(clean) ||
    /https?:\/\/|www\.|youtube\.com|youtu\.be/i.test(clean)
  ) {
    return fallback;
  }
  return clean;
}

function sanitizeStampFilename(title: string, kind: string, seed: number): string {
  const cleaned = String(title ?? '')
    .trim()
    .replace(/\.svg$/i, '')
    .replace(/[^a-zA-Z0-9._ -]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 48);
  const stem = cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : `compass_${kind}_${seed}`;
  return `${stem}.svg`;
}

// ===========================================================================
// Host Implementation
// ===========================================================================

export class CurriculumMcpHost {
  private readonly canvasStates = new Map<string, CanvasStateSnapshot>();

  constructor(private readonly deps: CurriculumMcpDeps) {
    ensureExtendedMcpSchema(this.deps.sqlite);
  }

  isMcpLive(): boolean {
    try {
      return Boolean(this.deps.isLiveAiAvailable?.());
    } catch {
      return false;
    }
  }

  saveCanvasState(profileId: string, snapshot: CanvasStateSnapshot): void {
    this.canvasStates.set(`${profileId}:${snapshot.appSlug}`, snapshot);
  }

  getCanvasState(profileId: string, appSlug: string): CanvasStateSnapshot | null {
    return this.canvasStates.get(`${profileId}:${appSlug}`) ?? null;
  }

  getLatestCanvasStateForProfile(profileId: string): CanvasStateSnapshot | null {
    let latest: CanvasStateSnapshot | null = null;
    for (const [key, snap] of this.canvasStates.entries()) {
      if (!key.startsWith(`${profileId}:`)) continue;
      if (!latest || snap.updatedAt >= latest.updatedAt) {
        latest = snap;
      }
    }
    return latest;
  }

  private logAudit(entry: {
    plane: McpPlane;
    profileId: string;
    appSlug?: string | null;
    toolName: string;
    displayTag: string;
    summary: string;
    args?: Record<string, unknown>;
    mode?: string;
    now?: number;
  }): McpAuditEntry {
    const now = entry.now ?? Date.now();
    const id = `mcp-${crypto.randomUUID()}`;
    const summary = entry.summary.slice(0, 500);
    const argsJson = JSON.stringify(entry.args ?? {}).slice(0, 4000);

    // 1. Write to canonical `mcp_audit_log` with compact `[mcp: <toolName>]` badge
    try {
      this.deps.sqlite
        .prepare(
          `INSERT INTO mcp_audit_log (id, plane, profile_id, app_slug, tool_name, display_tag, summary, args_json, mode, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          entry.plane,
          entry.profileId,
          entry.appSlug ?? null,
          entry.toolName,
          entry.displayTag,
          summary,
          argsJson,
          entry.mode ?? null,
          now
        );
    } catch {
      // Best effort if test DB lacks table
    }

    // 2. Also keep `curriculum_mcp_audit` in sync for existing v0.7 curriculum UI/tests
    try {
      recordMcpAudit(this.deps.sqlite, { ...entry, now });
    } catch {
      // Ignore if curriculum tables weren't initialized in lightweight unit tests
    }

    return {
      id,
      plane: entry.plane,
      profileId: entry.profileId,
      appSlug: entry.appSlug ?? null,
      toolName: entry.toolName,
      displayTag: entry.displayTag,
      summary,
      createdAt: new Date(now).toISOString(),
    };
  }

  listAuditLog(profileId: string, limit = 50): McpAuditEntry[] {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = this.deps.sqlite
      .prepare(
        'SELECT id, plane, profile_id, app_slug, tool_name, display_tag, summary, created_at FROM mcp_audit_log WHERE profile_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?'
      )
      .all(profileId, safeLimit) as Array<{
      id: string;
      plane: string;
      profile_id: string;
      app_slug: string | null;
      tool_name: string;
      display_tag: string;
      summary: string;
      created_at: number;
    }>;

    return rows.map((row) => ({
      id: row.id,
      plane: row.plane as McpPlane,
      profileId: row.profile_id,
      appSlug: row.app_slug,
      toolName: row.tool_name,
      displayTag: row.display_tag,
      summary: row.summary,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  // -------------------------------------------------------------------------
  // Plane A — Kid Socratic Tutor (`mcp:kid_tutor`)
  // -------------------------------------------------------------------------

  async invokeKidTutor(input: KidAskInput): Promise<KidAskResult> {
    const now = input.now ?? Date.now();
    const appSlug = String(input.appSlug ?? '').trim().toLowerCase() || 'unknown';
    const snapshot = this.getCanvasState(input.profileId, appSlug);
    const mergedState: Record<string, unknown> = {
      ...(snapshot?.state ?? {}),
      ...(input.state ?? {}),
    };
    const prompt = String(input.prompt ?? '').trim();
    const enrollmentId = input.enrollmentId ?? snapshot?.enrollmentId ?? null;
    const rawAttempt =
      input.hintAttemptCount ??
      (typeof mergedState.hintAttemptCount === 'number' ? mergedState.hintAttemptCount : undefined) ??
      (typeof mergedState.hintsUsed === 'number' ? mergedState.hintsUsed : undefined) ??
      1;
    const socraticRung = determineSocraticRung(rawAttempt);

    // 1. Strict Plane Isolation & Socratic Safety Check
    if (input.toolName) {
      const requestedTool = input.toolName.trim();
      if (!KID_TUTOR_TOOL_SET.has(requestedTool)) {
        const reason = PARENT_STORE_TOOL_SET.has(requestedTool)
          ? `Tool "${requestedTool}" belongs to the Parent Store plane and is blocked on the Kid Tutor plane.`
          : `Tool "${requestedTool}" is not permitted on the Kid Tutor plane (cannot mint coins, change budgets, or self-approve work).`;
        this.logAudit({
          plane: 'kid_tutor',
          profileId: input.profileId,
          appSlug,
          toolName: requestedTool,
          displayTag: `[mcp: blocked:${requestedTool}]`,
          summary: reason,
          args: input.args ?? {},
          mode: 'blocked',
          now,
        });
        return { ok: false, error: reason, blocked: true };
      }
    }

    // 2. Choose the right Socratic tool for this app & state
    const toolName =
      (input.toolName as KidTutorToolName | undefined) ??
      this.pickKidTool(appSlug, prompt, mergedState);

    // 2a. Strict 1/15m rate limit enforcement for `parent.stage_kid_request`
    if (toolName === 'parent.stage_kid_request') {
      const recent = this.deps.sqlite
        .prepare(
          'SELECT created_at FROM kid_parent_requests WHERE profile_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1'
        )
        .get(input.profileId, now - KID_PARENT_REQUEST_COOLDOWN_MS) as
        | { created_at: number }
        | undefined;
      if (recent) {
        const retryAfterSec = Math.max(
          1,
          Math.ceil((recent.created_at + KID_PARENT_REQUEST_COOLDOWN_MS - now) / 1000)
        );
        const reason = `Parent note rate limit active (max 1 polite note every 15 minutes). Try again in ${Math.ceil(retryAfterSec / 60)} min.`;
        this.logAudit({
          plane: 'kid_tutor',
          profileId: input.profileId,
          appSlug,
          toolName,
          displayTag: `[mcp: blocked:${toolName}]`,
          summary: reason,
          args: input.args ?? {},
          mode: 'rate_limited',
          now,
        });
        return {
          ok: false,
          error: reason,
          blocked: true,
          rateLimited: true,
          retryAfterSec,
        };
      }
    }

    const built = this.executeDeterministicKidTool({
      profileId: input.profileId,
      appSlug,
      toolName,
      prompt,
      state: mergedState,
      args: input.args ?? {},
      enrollmentId,
      socraticRung,
      now,
    });

    // 3. Optional live GrokBot Socratic phrasing enhancement (falls back cleanly offline / when paused)
    let mode: 'live' | 'offline_deterministic' = 'offline_deterministic';
    let spokenHint = built.spokenHint;
    if (this.isMcpLive() && this.deps.enhanceSocraticHint) {
      try {
        const enhanced = await this.deps.enhanceSocraticHint({
          profileId: input.profileId,
          appSlug,
          toolName,
          baseHint: built.spokenHint,
          prompt: prompt || undefined,
          state: mergedState,
          hintAttemptCount: socraticRung,
        });
        if (enhanced && enhanced.trim().length > 0) {
          spokenHint = sanitizeHintNoSpoil(enhanced, built.spokenHint);
          mode = 'live';
        }
      } catch {
        mode = 'offline_deterministic';
      }
    }

    const compactTag = built.displayTag ?? `[mcp: ${toolName}]`;
    const mergedArgs: Record<string, unknown> = { ...built.args, socraticRung };
    if (toolName === 'writer.insert_margin_seed' && mode === 'live') {
      mergedArgs.promptQuestion = spokenHint;
    }
    const command: CanvasMcpCommand = {
      commandId: `cmd-${crypto.randomUUID()}`,
      appSlug,
      toolName,
      args: mergedArgs,
      spokenHint,
      displayTag: compactTag,
      createdAt: new Date(now).toISOString(),
    };

    // 4. Broadcast on /ws/kid, log to mcp_audit_log + curriculum_mcp_audit, and mirror to Ask Compass transcript
    this.deps.broadcastShellEvent({ type: 'MCP_CANVAS_COMMAND', command });
    this.logAudit({
      plane: 'kid_tutor',
      profileId: input.profileId,
      appSlug,
      toolName,
      displayTag: compactTag,
      summary: spokenHint,
      args: command.args,
      mode,
      now,
    });
    try {
      const mirror = this.deps.recordCompassAuditEntry ?? this.deps.recordSparkyAuditEntry;
      mirror?.(input.profileId, `${compactTag} ${spokenHint}`);
    } catch {
      // Never block kid tutoring if transcript mirror is unavailable.
    }
    try {
      this.deps.onKidTutorInvoked?.({
        profileId: input.profileId,
        appSlug,
        toolName,
        summary: spokenHint,
        mode,
      });
    } catch {
      // Never block kid tutoring if activity logging fails.
    }

    return {
      ok: true,
      mode,
      command,
      spokenHint,
      socraticRung,
      ...(built.followUpQuestion ? { followUpQuestion: built.followUpQuestion } : {}),
    };
  }

  private pickKidTool(
    appSlug: string,
    prompt: string,
    state: Record<string, unknown>
  ): KidTutorToolName {
    const low = prompt.toLowerCase();
    if (/\b(coin|coins|unlock|play\s+game|more\s+time)\b/.test(low)) {
      return 'os.get_checklist_progress';
    }
    if (appSlug === 'luk-logic-deck') {
      return low.includes('inspect') || low.includes('check')
        ? 'luk.inspect_mismatches'
        : 'luk.pulse_tiles';
    }
    if (appSlug === 'phonogram-chunk-studio') {
      const isPoem =
        state.mode === 'poem' ||
        state.tab === 'poem' ||
        low.includes('poem') ||
        low.includes('chunk') ||
        low.includes('vowel');
      return isPoem ? 'phonogram.highlight_chunks' : 'phonogram.place_tiles';
    }
    if (appSlug === 'wrap-ups-drill') {
      return 'mathbars.ghost_rod';
    }
    if (appSlug === 'clockwork-bug-bot') {
      return low.includes('trace') ? 'buglab.trace_execution' : 'buglab.step_highlight';
    }
    if (appSlug === 'ancient-chronicle') {
      const transcript = typeof state.transcript === 'string' ? state.transcript.trim() : '';
      if (transcript.length > 0 || low.includes('retell') || low.includes('narrat')) {
        return 'narration.evaluate_retelling';
      }
      return 'timeline.focus_era';
    }
    if (appSlug === 'scrunchmap-caller') {
      if (low.includes('hunt') || low.includes('new') || low.includes('where') || state.requestHunt) {
        return 'scrunchmap.start_hunt';
      }
      return 'compass.set_bearing';
    }
    if (appSlug === 'story-writer') {
      return low.includes('idea') || low.includes('seed') || low.includes('stuck')
        ? 'writer.insert_margin_seed'
        : 'writer.read_draft';
    }
    if (appSlug === 'keyboard-meadow') {
      return 'memory.get_typing_weak_keys';
    }
    if (appSlug === 'maker-quest-snap') {
      if (low.includes('stamp') || low.includes('draw') || low.includes('badge') || state.requestStamp) {
        return 'planet.generate_svg_stamp';
      }
      return 'planet.query_lore';
    }
    if (appSlug === 'xplore-preview') {
      if (low.includes('scaffold') || low.includes('model') || low.includes('ten frame') || low.includes('number line')) {
        return 'pdf.show_scaffold';
      }
      if (low.includes('worksheet') && !low.includes('help') && !low.includes('nudge') && !low.includes('stuck')) {
        return 'pdf.get_active_worksheet';
      }
      return 'pdf.pulse_field';
    }
    return 'canvas.get_state';
  }

  private queryTypingWeakKeys(profileId: string): string[] {
    try {
      const rows = this.deps.sqlite
        .prepare(
          'SELECT key, attempts, errors, median_ms FROM typing_key_stats WHERE profile_id = ? AND attempts >= 4'
        )
        .all(profileId) as Array<{ key: string; attempts: number; errors: number; median_ms: number }>;
      if (rows.length === 0) return [];
      const sortedMs = rows
        .map((r) => r.median_ms)
        .filter((n) => n > 0)
        .sort((a, b) => a - b);
      const medMs = sortedMs.length > 0 ? sortedMs[Math.floor(sortedMs.length / 2)] : 0;
      return rows
        .filter((r) => r.errors / r.attempts > 0.15 || (medMs > 0 && r.median_ms > medMs * 2))
        .sort((a, b) => b.errors / b.attempts - a.errors / a.attempts)
        .map((r) => r.key)
        .slice(0, 6);
    } catch {
      return [];
    }
  }

  private readLatestStoryDraft(profileId: string, state: Record<string, unknown>): {
    title: string;
    excerpt: string;
    wordCount: number;
  } {
    const fromState = String(state.draftText ?? state.text ?? state.content ?? '').trim();
    if (fromState) {
      const words = fromState.split(/\s+/).filter(Boolean);
      return {
        title: String(state.title ?? 'Current Draft').trim() || 'Current Draft',
        excerpt: fromState.slice(0, 400),
        wordCount: words.length,
      };
    }

    const deskRoot = this.deps.getProfileDeskRoot?.(profileId);
    if (deskRoot) {
      const storiesDir = path.join(deskRoot, 'My Stories');
      if (existsSync(storiesDir)) {
        try {
          const docs = readdirSync(storiesDir).filter(
            (f) => !f.startsWith('.') && /\.doc$/i.test(f)
          );
          if (docs.length > 0) {
            const filename = docs[0];
            const content = readFileSync(path.join(storiesDir, filename), 'utf8').trim();
            return {
              title: filename,
              excerpt: content.slice(0, 400),
              wordCount: content ? content.split(/\s+/).filter(Boolean).length : 0,
            };
          }
        } catch {
          // ignore filesystem read errors
        }
      }
    }

    return {
      title: 'Untitled Story',
      excerpt: '',
      wordCount: 0,
    };
  }

  private writeSvgStampToDesk(
    profileId: string,
    title: string,
    kind: string,
    seed: number,
    cleanSvg: string
  ): { filename: string; savedPath: string | null } {
    const filename = sanitizeStampFilename(title, kind, seed);
    const deskRoot = this.deps.getProfileDeskRoot?.(profileId);
    if (!deskRoot) {
      return { filename, savedPath: null };
    }
    try {
      const artDir = path.resolve(deskRoot, 'My Art');
      mkdirSync(artDir, { recursive: true });
      const targetPath = path.resolve(artDir, filename);
      if (!targetPath.startsWith(artDir + path.sep)) {
        return { filename, savedPath: null };
      }
      writeFileSync(targetPath, `${cleanSvg}\n`, 'utf8');
      this.deps.broadcastShellEvent({ type: 'FILES_UPDATED', folder: 'My Art' });
      return { filename, savedPath: targetPath };
    } catch {
      return { filename, savedPath: null };
    }
  }

  private resolveActiveWorksheetAndField(
    profileId: string,
    state: Record<string, unknown>,
    args: Record<string, unknown>
  ): { worksheet: WorksheetDocument | null; field: WorksheetFieldSpec | null } {
    let worksheet: WorksheetDocument | null = null;
    try {
      const requestedWsId = String(args.worksheetId ?? state.worksheetId ?? '').trim();
      if (requestedWsId) {
        const found = getWorksheetKidSafe(this.deps.sqlite, requestedWsId);
        if (found && found.childId === profileId) {
          worksheet = found;
        }
      }
      if (!worksheet) {
        worksheet = getActiveWorksheetForChild(this.deps.sqlite, profileId);
      }
    } catch {
      worksheet = null;
    }

    if (!worksheet || worksheet.fields.length === 0) {
      return { worksheet, field: null };
    }

    const requestedFieldId = String(
      args.fieldId ?? state.activeFieldId ?? state.focusedFieldId ?? state.fieldId ?? ''
    ).trim();
    const requestedIndex = Math.floor(Number(args.fieldIndex ?? state.activeFieldIndex ?? state.fieldIndex));

    const byId = requestedFieldId
      ? worksheet.fields.find((f) => f.id === requestedFieldId)
      : undefined;
    const byIdx =
      !byId && Number.isFinite(requestedIndex) && requestedIndex > 0
        ? worksheet.fields.find((f) => f.index === requestedIndex)
        : undefined;
    const firstEmpty =
      !byId && !byIdx
        ? worksheet.fields.find((f) => !String(worksheet!.savedValues[f.id] ?? '').trim())
        : undefined;

    return {
      worksheet,
      field: byId ?? byIdx ?? firstEmpty ?? worksheet.fields[0] ?? null,
    };
  }

  private buildSocraticPdfHint(
    worksheet: WorksheetDocument | null,
    field: WorksheetFieldSpec | null,
    rung: 1 | 2 | 3
  ): string {
    // 1. Prefer safe pre-authored Socratic hint seeds (NEVER touches acceptedAnswers!)
    if (worksheet && field) {
      try {
        const seed = getSocraticHintSeedForField(this.deps.sqlite, worksheet.id, field.id, rung);
        if (seed.hint) {
          return clampSpokenWords(sanitizeHintNoSpoil(seed.hint, seed.hint), 28);
        }
      } catch {
        // Fallback cleanly if table not initialized
      }
    }

    const promptSummary = String(field?.promptSummary ?? '').trim();
    const addMatch = /\b(\d{1,3})\s*\+\s*(\d{1,3})\b/.exec(promptSummary);
    if (addMatch) {
      const a = Number(addMatch[1]);
      const b = Number(addMatch[2]);
      if (field?.kind === 'carry_box') {
        return 'Add the ones column first — if it makes 10 or more, tuck 1 new ten into the amber carry box!';
      }
      if (a >= 10 || b >= 10) {
        return rung === 1
          ? `Add the ones column of ${a} + ${b} first — does it make 10 or more so we carry a ten?`
          : rung === 2
            ? `Try hopping by tens first from ${a}, then bridge the remaining ones on your number line!`
            : `Check your tens column and any carried ten on ${a} + ${b} — how many tens do you count?`;
      }
      const bigger = Math.max(a, b);
      const smaller = Math.min(a, b);
      const toTen = bigger < 10 ? 10 - bigger : 2;
      return rung === 1
        ? `Start at ${bigger} on ${a} + ${b} — how many hops do you need to make 10 first?`
        : rung === 2
          ? `Split ${smaller} so ${Math.min(toTen, smaller)} helps ${bigger} reach 10 — how many dots are still left to add?`
          : `Want to bridge ${bigger} up to 10 first, or count on ${smaller} hops one by one?`;
    }

    const subMatch = /\b(\d{1,3})\s*-\s*(\d{1,3})\b/.exec(promptSummary);
    if (subMatch) {
      const a = Number(subMatch[1]);
      const b = Number(subMatch[2]);
      return rung === 1
        ? `Start at ${a} and picture hopping back ${b} steps — what friendly ten do you cross?`
        : `Think of ${a} - ${b} as the gap from ${b} up to ${a} — how many hops reach the next ten?`;
    }

    if (field?.kind === 'carry_box') {
      return 'Check the ones column below — when the ones add up to 10 or more, carry 1 ten into this amber box!';
    }
    if (field?.kind === 'choice_bubble') {
      return 'Read the story clue once more — are we putting two groups together or taking some away?';
    }
    if (field?.kind === 'text_line') {
      return 'Say the word out loud slowly and check the Word Bank — which sound chunk matches the middle sound?';
    }

    const numTag = field ? `box #${field.index}` : 'this box';
    return rung === 1
      ? `Look closely at the clues beside ${numTag} — what is the very first step you notice?`
      : `Break ${numTag} into one tiny step at a time — what part do you already know for sure?`;
  }

  private executeDeterministicKidTool(ctx: {
    profileId: string;
    appSlug: string;
    toolName: KidTutorToolName;
    prompt: string;
    state: Record<string, unknown>;
    args: Record<string, unknown>;
    enrollmentId: string | null;
    socraticRung: 1 | 2 | 3;
    now: number;
  }): { args: Record<string, unknown>; spokenHint: string; followUpQuestion?: string; displayTag?: string } {
    const { toolName, state, args, prompt, socraticRung } = ctx;

    switch (toolName) {
      // ---------------------------------------------------------------------
      // OS & Voice Tools
      // ---------------------------------------------------------------------
      case 'os.get_active_context': {
        const osCtx = this.deps.getActiveOsContext?.(ctx.profileId) ?? {};
        const snap =
          this.getCanvasState(ctx.profileId, ctx.appSlug) ??
          this.getLatestCanvasStateForProfile(ctx.profileId);
        return {
          args: {
            appSlug: osCtx.activeAppSlug ?? snap?.appSlug ?? ctx.appSlug,
            activeWindow: osCtx.activeWindow ?? snap?.appTitle ?? ctx.appSlug,
            ageTheme: osCtx.ageTheme ?? 'explorers',
            visualTheme: osCtx.visualTheme ?? 'obsidian',
            hasCanvasSnapshot: Boolean(snap),
            hintAttemptCount: socraticRung,
          },
          spokenHint: `I can see you are exploring ${osCtx.activeWindow ?? snap?.appTitle ?? ctx.appSlug} right now — what is the very first clue you noticed?`,
        };
      }

      case 'os.get_checklist_progress': {
        let uncompletedTasks: Array<{ title: string; coins: number; appSlug: string | null }> = [];
        let completedCount = 0;
        let totalCount = 0;

        try {
          const checklist = loadChecklist(this.deps.sqlite, ctx.profileId, undefined, { now: ctx.now });
          if ('items' in checklist && Array.isArray(checklist.items)) {
            for (const item of checklist.items) {
              totalCount += 1;
              if (item.status === 'done' || item.status === 'approved') {
                completedCount += 1;
              } else {
                uncompletedTasks.push({
                  title: item.title,
                  coins: item.coins,
                  appSlug: item.appSlug ?? null,
                });
              }
            }
          }
        } catch {
          // Checklist tables optional in isolated unit tests
        }

        try {
          const todaySnapshot = getToday(this.deps.sqlite, ctx.profileId, ctx.now);
          for (const a of todaySnapshot.assignments) {
            totalCount += 1;
            if (a.status === 'done' || a.status === 'approved') {
              completedCount += 1;
            } else {
              uncompletedTasks.push({
                title: a.title,
                coins: a.rewardCoins,
                appSlug: a.launchTarget,
              });
            }
          }
        } catch {
          // Curriculum tables optional
        }

        uncompletedTasks = uncompletedTasks.slice(0, 5);
        const topTask = uncompletedTasks[0];
        return {
          args: {
            completedCount,
            totalCount,
            uncompletedTasks,
          },
          spokenHint: topTask
            ? `I cannot mint coins myself, but "${topTask.title}" is open on your TODAY list for +${topTask.coins} Coins! Want to open that studio together?`
            : 'All your TODAY checklist tasks are complete — check in with your Parent if you want to plan a fresh quest!',
        };
      }

      case 'os.focus_or_suggest_app': {
        const appId = String(args.appId ?? args.appSlug ?? ctx.appSlug ?? '').trim().toLowerCase();
        const allowed = this.deps.isLearningAppAllowed
          ? this.deps.isLearningAppAllowed(ctx.profileId, appId)
          : Boolean(appId && appId !== 'pie-patrol');
        if (!appId || !allowed) {
          return {
            args: { appId: appId || null, suggested: false },
            spokenHint:
              'That studio is locked or a Play-tier game — pick a TODAY learning quest to earn Magic Coins first!',
          };
        }
        return {
          args: { appId, suggested: true },
          spokenHint: `Ready whenever you are! Tap "${appId}" on your Dock or Today list to jump right in.`,
        };
      }

      case 'voice.speak_hint': {
        const rawText = String(args.text ?? prompt ?? '').trim() ||
          'Take a calm breath and look closely at the first clue on your board!';
        const shortSpoken = clampSpokenWords(
          sanitizeHintNoSpoil(rawText, 'Look closely at the clues on your board — what stands out first?'),
          29
        );
        return {
          args: {
            text: shortSpoken,
            wordCount: shortSpoken.split(/\s+/).filter(Boolean).length,
          },
          spokenHint: shortSpoken,
        };
      }

      case 'parent.stage_kid_request': {
        const note = String(args.note ?? prompt ?? 'Can we check my work together soon?')
          .replace(/[\r\n]+/g, ' ')
          .trim()
          .slice(0, 240);
        const kind = String(args.kind ?? 'note').trim().slice(0, 32) || 'note';
        const requestId = `kidreq-${crypto.randomUUID()}`;
        this.deps.sqlite
          .prepare(
            `INSERT INTO kid_parent_requests (id, profile_id, kind, note, status, created_at)
             VALUES (?, ?, ?, ?, 'pending', ?)`
          )
          .run(requestId, ctx.profileId, kind, note, ctx.now);
        return {
          args: {
            requestId,
            kind,
            note,
            cooldownMinutes: 15,
          },
          spokenHint: 'I tucked your polite note safely into your Parent tray — they will see it next time they check in!',
        };
      }

      // ---------------------------------------------------------------------
      // Creative Desk & Lore Tools
      // ---------------------------------------------------------------------
      case 'writer.read_draft': {
        const draft = this.readLatestStoryDraft(ctx.profileId, state);
        return {
          args: draft,
          spokenHint:
            draft.wordCount > 0
              ? `I read "${draft.title}" (${draft.wordCount} words so far)! What surprising detail happens to your hero next?`
              : 'Your Story Writer page is fresh and ready! Who is the main explorer in your story today?',
        };
      }

      case 'writer.insert_margin_seed': {
        const promptQuestion = String(
          args.promptQuestion ??
            'What unexpected sound or glow does your explorer notice around the next bend?'
        )
          .trim()
          .slice(0, 200);
        const wordBank =
          stringArray(args.wordBank).length > 0
            ? stringArray(args.wordBank).slice(0, 8)
            : ['lantern', 'crunch', 'whisper', 'compass', 'spark', 'mossy'];
        return {
          args: {
            promptQuestion,
            wordBank,
            ghostwritten: false,
          },
          spokenHint: `I tucked a fresh idea card and ${wordBank.length} sparkle words into your story margin — pick one word and write your own next line!`,
          followUpQuestion: promptQuestion,
        };
      }

      case 'planet.generate_svg_stamp': {
        const rawKind = String(args.kind ?? state.stampKind ?? 'planet').toLowerCase();
        const kind: 'planet' | 'flora' | 'fauna' =
          rawKind === 'flora' ? 'flora' : rawKind === 'fauna' ? 'fauna' : 'planet';
        const seed = Number.isFinite(Number(args.seed))
          ? Math.floor(Number(args.seed))
          : Math.floor(ctx.now / 1000) % 997;
        const title = String(args.title ?? state.title ?? `${kind}_stamp`).trim().slice(0, 60) || `${kind}_stamp`;
        const rawSvg =
          typeof args.svgMarkup === 'string' && args.svgMarkup.trim()
            ? args.svgMarkup
            : buildBwVectorStamp(kind, seed);
        const cleanSvg = sanitizeSvgStamp(rawSvg);
        const saved = this.writeSvgStampToDesk(ctx.profileId, title, kind, seed, cleanSvg);
        return {
          args: {
            title,
            kind,
            seed,
            svg: cleanSvg,
            filename: saved.filename,
            ...(saved.savedPath ? { savedPath: saved.savedPath } : {}),
          },
          spokenHint: `I stamped a clean black-and-white ${kind} starter outline into your Desk! Add two original details and colors to make it yours.`,
        };
      }

      case 'planet.query_lore': {
        const topic = String(args.topic ?? state.topic ?? prompt ?? 'world').trim().slice(0, 60) || 'world';
        const low = topic.toLowerCase();
        if (typeof args.saveFact === 'string' && args.saveFact.trim()) {
          const fact = args.saveFact.trim().slice(0, 280);
          this.deps.sqlite
            .prepare(
              'INSERT INTO planet_lore_entries (id, profile_id, topic, fact, created_at) VALUES (?, ?, ?, ?, ?)'
            )
            .run(`lore-${crypto.randomUUID()}`, ctx.profileId, low, fact, ctx.now);
        }
        const savedRows = this.deps.sqlite
          .prepare(
            'SELECT topic, fact FROM planet_lore_entries WHERE profile_id = ? ORDER BY created_at DESC LIMIT 6'
          )
          .all(ctx.profileId) as Array<{ topic: string; fact: string }>;
        const matchedSaved = savedRows.filter(
          (r) => low.includes(r.topic) || r.topic.includes(low) || low === 'world'
        );
        const matchedKey =
          Object.keys(PLANET_LORE).find((k) => k !== 'default' && low.includes(k)) ?? 'default';
        const lore = matchedSaved[0]?.fact ?? PLANET_LORE[matchedKey];
        return {
          args: {
            topic,
            lore,
            savedEntries: matchedSaved.slice(0, 4),
          },
          spokenHint: `${lore} What unusual name would you give this place on your planet?`,
        };
      }

      case 'memory.get_typing_weak_keys': {
        const weakKeys = this.queryTypingWeakKeys(ctx.profileId);
        return {
          args: {
            weakKeys,
          },
          spokenHint:
            weakKeys.length > 0
              ? `Your fingers are getting stronger — let's weave "${weakKeys.slice(0, 3).join(', ')}" into your next word adventure!`
              : 'Your home-row keys look steady right now! Ready to type one new adventure sentence?',
        };
      }

      // ---------------------------------------------------------------------
      // Interactive Canvas Tools (3-Rung Socratic Escalation)
      // ---------------------------------------------------------------------
      case 'canvas.get_state': {
        const snap = this.getCanvasState(ctx.profileId, ctx.appSlug);
        const spokenHint =
          ctx.appSlug === 'dispatch-desk'
            ? 'Scan one row at a time from left to right and look for the matching roof color first!'
            : socraticRung === 1
              ? 'Look closely at the clues already on your board — what pattern stands out first?'
              : socraticRung === 2
                ? 'Let us compare one tiny piece next to a neighbor on your board — what changes between them?'
                : 'Pick just one small check first: check the top-left clue, or try a Medium warm-up round?';
        return {
          args: { hasSnapshot: Boolean(snap), keys: Object.keys(state).slice(0, 12) },
          spokenHint,
        };
      }

      case 'luk.inspect_mismatches':
      case 'luk.pulse_tiles': {
        const explicit = numberArray(args.tiles);
        const fromState =
          numberArray(state.mismatches).length > 0
            ? numberArray(state.mismatches)
            : numberArray(state.mismatchedTiles).length > 0
              ? numberArray(state.mismatchedTiles)
              : numberArray(state.wrongTiles);
        const tiles = (
          explicit.length > 0 ? explicit : fromState.length > 0 ? fromState : [4, 9]
        ).slice(0, 4);
        const primary = tiles[0];
        let spokenHint: string;
        if (socraticRung === 1) {
          spokenHint =
            tiles.length === 1
              ? `Look closely at pulsing tile ${primary} — which direction does its small corner shape face?`
              : `Two amber tiles (${tiles.slice(0, 2).join(' and ')}) look almost like twins! Check which way each corner points before you swap them.`;
        } else if (socraticRung === 2) {
          spokenHint = `Compare tile ${primary} side by side with a neighbor that already matches — does its mark flip left-to-right or turn one quarter-step?`;
        } else {
          spokenHint = `Try one quick check on tile ${primary}: does its pointed edge match the top half or the bottom half of the tray card?`;
        }
        return {
          args: { tiles },
          spokenHint,
        };
      }

      case 'phonogram.place_tiles': {
        const requestedChunk = String(args.chunk ?? state.targetChunk ?? '').trim();
        const pick =
          PHONOGRAM_CHUNKS.find((p) => p.chunk === requestedChunk) ??
          PHONOGRAM_CHUNKS[Math.abs(String(state.word ?? prompt).length) % PHONOGRAM_CHUNKS.length];
        const word = String(args.word ?? state.targetWord ?? pick.word);
        const spokenHint =
          socraticRung === 1
            ? `These letters work together as one sound team: "${pick.chunk}". What sound do they make when you blend from left to right?`
            : socraticRung === 2
              ? `Listen to the rhyming cousin "${pick.cousin}" using the same "${pick.chunk}" team — how does changing only the first sound help you read your word?`
              : `Tap the "${pick.chunk}" chunk tile first, then choose whether the starting sound is soft or sharp!`;
        return {
          args: { chunk: pick.chunk, word, rhymingCousin: pick.cousin },
          spokenHint,
        };
      }

      case 'phonogram.highlight_chunks': {
        const chunks =
          stringArray(args.chunks).length > 0
            ? stringArray(args.chunks)
            : stringArray(state.chunks).length > 0
              ? stringArray(state.chunks)
              : ['ea', 'igh', 'sh'];
        const spokenHint =
          socraticRung === 1
            ? `Spot the glowing vowel teams and digraphs (${chunks.join(', ')}) before you read the line aloud — which team do you recognize first?`
            : socraticRung === 2
              ? `Say the glowing "${chunks[0]}" sound team by itself like a rhyming cousin, then slide it back into the poem line!`
              : `Focus on just the first glowing team "${chunks[0]}" — does it sound long or short here?`;
        return {
          args: { chunks },
          spokenHint,
        };
      }

      case 'mathbars.ghost_rod': {
        const explicitVal = Math.floor(Number(args.value ?? args.rod));
        const target = Number(state.target ?? state.targetLength ?? 10);
        const current = Number(state.currentSum ?? state.placedSum ?? state.placedLength ?? 7);
        const derived =
          Number.isFinite(target) && Number.isFinite(current) && target > current
            ? Math.min(10, Math.max(1, Math.round(target - current)))
            : 3;
        const value =
          Number.isFinite(explicitVal) && explicitVal >= 1 && explicitVal <= 10 ? explicitVal : derived;
        const spokenHint =
          socraticRung === 1
            ? 'Look at the open space left on the mat — how many hops up from your bar reach the goal line?'
            : socraticRung === 2
              ? 'I placed a translucent ghost rod beside the gap so you can measure by eye — which colored rod in your tray matches that exact length?'
              : 'Let us test one quick choice: try laying a medium rod next to the ghost outline, or trade two short rods to match it?';
        return {
          args: { value },
          spokenHint,
        };
      }

      case 'buglab.trace_execution': {
        const rawSteps = Array.isArray(args.steps)
          ? args.steps
          : Array.isArray(state.steps)
            ? state.steps
            : ['forward', 'forward', 'turn_right', 'forward'];
        const steps = rawSteps.map((s) => String(s)).slice(0, 16);
        const explicitCrash = Math.floor(Number(args.crashStep ?? state.bugIndex ?? state.bugStep));
        const crashStep =
          Number.isFinite(explicitCrash) && explicitCrash >= 0 && explicitCrash < steps.length
            ? explicitCrash
            : Math.min(2, Math.max(0, steps.length - 1));
        const preCrashStep = Math.max(0, crashStep - 1);
        return {
          args: {
            steps,
            crashStep,
            preCrashStep,
            totalSteps: steps.length,
          },
          spokenHint:
            socraticRung === 1
              ? `I traced your bot one block at a time up to step ${crashStep + 1} — where does its path first leave the cobblestones?`
              : socraticRung === 2
                ? `Freeze right at step ${preCrashStep + 1} before the bump! Point with your finger which way the bot is facing before step ${crashStep + 1} runs.`
                : `Right before step ${crashStep + 1}, should we test turning LEFT or stepping FORWARD first?`,
        };
      }

      case 'buglab.step_highlight': {
        const explicitStep = Math.floor(Number(args.step ?? state.bugIndex ?? state.bugStep));
        const step = Number.isFinite(explicitStep) && explicitStep >= 0 ? explicitStep : 2;
        const spokenHint =
          socraticRung === 1
            ? `Pause the bot right at step ${step + 1} — which way is the arrow pointing before the bot takes that move?`
            : socraticRung === 2
              ? `Walk your finger along steps 1 through ${step} like a tiny rehearsal — what direction is the bot facing right as it enters step ${step + 1}?`
              : `At highlighted step ${step + 1}, do you want to swap that single arrow to turn LEFT or turn RIGHT?`;
        return {
          args: { step },
          spokenHint,
        };
      }

      case 'timeline.focus_era': {
        const chapterNum = Math.floor(Number(args.chapter ?? state.chapter ?? 12));
        const eraObj =
          ANCIENT_ERAS.find((e) => e.chapter === chapterNum) ??
          ANCIENT_ERAS.find((e) => prompt.toLowerCase().includes(e.era.toLowerCase())) ??
          ANCIENT_ERAS[3]; // Ch 12: Sargon & Akkad 2334 BCE
        const era = String(args.era ?? eraObj.era);
        const year = Number.isFinite(Number(args.year)) ? Number(args.year) : eraObj.year;
        const yearTag = year < 0 ? `${Math.abs(year)} BCE` : `${year} CE`;
        return {
          args: { era, year, chapter: eraObj.chapter },
          spokenHint: `Let's travel to ${era} (${yearTag}). Listen to the chapter card and picture what daily life sounded like there!`,
        };
      }

      case 'narration.evaluate_retelling': {
        const transcript = String(args.transcript ?? state.transcript ?? prompt ?? '').trim();
        const words = transcript ? transcript.split(/\s+/).filter(Boolean) : [];
        const chapterNum = Math.floor(Number(args.chapter ?? state.chapter ?? 12));
        const eraObj = ANCIENT_ERAS.find((e) => e.chapter === chapterNum) ?? ANCIENT_ERAS[3];
        const low = transcript.toLowerCase();
        const keywordsHit = eraObj.keywords.filter((k) => low.includes(k));
        const followUpQuestion =
          words.length < 5
            ? `Tell me one more detail about what happened during ${eraObj.era}?`
            : eraObj.question;
        return {
          args: { wordCount: words.length, keywordsHit, followUpQuestion },
          spokenHint:
            words.length < 5
              ? `I heard you start your narration! ${followUpQuestion}`
              : `Strong retelling — you remembered ${keywordsHit.length > 0 ? keywordsHit.join(', ') : 'clear story details'}! One curiosity question: ${followUpQuestion}`,
          followUpQuestion,
        };
      }

      case 'school.stage_submission': {
        const enrollmentId = String(args.enrollmentId ?? ctx.enrollmentId ?? '').trim();
        if (!enrollmentId) {
          return {
            args: { staged: false, coinsAwarded: 0 },
            spokenHint: 'Save your work on the Desk first, then tap Stage for Parent Review!',
          };
        }
        // Strictly stage for parent review — NEVER mint coins directly!
        const res = recordProgress(
          this.deps.sqlite,
          ctx.profileId,
          {
            enrollmentId,
            status: 'staged_review',
            unitsDelta: 1,
            transcript:
              typeof args.transcript === 'string'
                ? args.transcript
                : typeof state.transcript === 'string'
                  ? state.transcript
                  : undefined,
            notes: typeof args.notes === 'string' ? args.notes : undefined,
            artFilename: typeof args.artFilename === 'string' ? args.artFilename : undefined,
          },
          { now: ctx.now }
        );
        if (!res.ok) {
          return {
            args: { enrollmentId, staged: false, coinsAwarded: 0 },
            spokenHint: res.error,
          };
        }
        return {
          args: { enrollmentId, submissionId: res.submissionId ?? null, coinsAwarded: 0 },
          spokenHint:
            'Your work is tucked neatly into the Parent Review tray — +15 Coins once your Guide checks it!',
        };
      }

      case 'scrunchmap.start_hunt': {
        const idx =
          Math.abs(Math.floor(Number(state.huntIndex ?? state.round ?? 0))) %
          SCRUNCHMAP_HUNTS.length;
        const hunt = SCRUNCHMAP_HUNTS[idx];
        const huntPrompt = String(args.prompt ?? hunt.prompt);
        const region = String(args.region ?? hunt.region);
        return {
          args: { prompt: huntPrompt, region, deg: hunt.deg, label: hunt.label },
          spokenHint: huntPrompt,
        };
      }

      case 'compass.set_bearing': {
        const idx =
          Math.abs(Math.floor(Number(state.huntIndex ?? 0))) % SCRUNCHMAP_HUNTS.length;
        const rawDeg = Number(args.deg ?? state.targetDeg ?? SCRUNCHMAP_HUNTS[idx].deg);
        const deg = Number.isFinite(rawDeg) ? ((Math.round(rawDeg) % 360) + 360) % 360 : 135;
        const label = compassLabel(deg);
        return {
          args: { deg, label },
          spokenHint: `Slide your finger along ${label} on your desk map — what coastline or mountain range do you meet first?`,
        };
      }

      // ---------------------------------------------------------------------
      // Fillable PDF Worksheet Socratic Tutor Tools (`xplore-preview`)
      // STRICTLY ZERO answer-key exposure!
      // ---------------------------------------------------------------------
      case 'pdf.get_active_worksheet': {
        const { worksheet } = this.resolveActiveWorksheetAndField(ctx.profileId, state, args);
        if (!worksheet) {
          return {
            args: { hasWorksheet: false },
            spokenHint: 'Open a worksheet from Today or your School folder, and I will help you think through any box!',
          };
        }
        const filledCount = worksheet.fields.filter((f) =>
          Boolean(String(worksheet.savedValues[f.id] ?? '').trim())
        ).length;
        return {
          args: {
            hasWorksheet: true,
            worksheetId: worksheet.id,
            title: worksheet.title,
            subject: worksheet.subject,
            gradeBand: worksheet.gradeBand,
            skillTag: worksheet.skillTag,
            pageCount: worksheet.pageCount,
            fieldCount: worksheet.fields.length,
            filledCount,
          },
          spokenHint: `You are working on "${worksheet.title}" (${filledCount} of ${worksheet.fields.length} boxes filled) — which box would you like to explore?`,
        };
      }

      case 'pdf.get_active_field': {
        const { worksheet, field } = this.resolveActiveWorksheetAndField(ctx.profileId, state, args);
        if (!worksheet || !field) {
          return {
            args: { hasField: false },
            spokenHint: 'Tap any answer box on your worksheet so I can see which problem you are solving!',
          };
        }
        const currentValue = String(worksheet.savedValues[field.id] ?? '');
        return {
          args: {
            hasField: true,
            worksheetId: worksheet.id,
            fieldId: field.id,
            fieldIndex: field.index,
            kind: field.kind,
            page: field.page,
            promptSummary: field.promptSummary,
            currentValue,
          },
          spokenHint: `You are focused on #${field.index}${field.promptSummary ? ` (${field.promptSummary})` : ''} — what clue stands out to you first?`,
        };
      }

      case 'pdf.pulse_field': {
        const { worksheet, field } = this.resolveActiveWorksheetAndField(ctx.profileId, state, args);
        const fieldId = field?.id ?? String(args.fieldId ?? state.activeFieldId ?? 'f1');
        const fieldIndex = field?.index ?? Math.max(1, Math.floor(Number(args.fieldIndex ?? state.activeFieldIndex ?? 1)) || 1);
        const promptSummary = field?.promptSummary ?? String(args.promptSummary ?? state.promptSummary ?? '');

        let hintCount: number = socraticRung;
        if (worksheet && field) {
          try {
            hintCount = incrementWorksheetHintCounter(this.deps.sqlite, worksheet.id, field.id);
          } catch {
            // Optional table in isolated unit tests
          }
        }
        const effectiveRung = determineSocraticRung(Math.max(socraticRung, hintCount));
        const spokenHint = this.buildSocraticPdfHint(worksheet, field, effectiveRung);

        return {
          args: {
            ...(worksheet ? { worksheetId: worksheet.id } : {}),
            fieldId,
            fieldIndex,
            tone: 'amber',
            promptSummary,
            hintCount,
          },
          spokenHint,
          displayTag: `[mcp: pdf.pulse_field #${fieldIndex}]`,
        };
      }

      case 'pdf.show_scaffold': {
        const { worksheet, field } = this.resolveActiveWorksheetAndField(ctx.profileId, state, args);
        const skill = (worksheet?.skillTag ?? '').toLowerCase();
        const subjectLow = (worksheet?.subject ?? '').toLowerCase();
        const hasWordBank = Boolean(worksheet?.wordBank && worksheet.wordBank.length > 0);
        const scaffoldKind =
          skill.includes('geo') || skill.includes('map') || subjectLow.includes('geo')
            ? 'state_map_callouts'
            : hasWordBank || skill.includes('phonics') || skill.includes('vocab') || field?.kind === 'text_line'
              ? 'word_bank_box'
              : skill.includes('regroup') || field?.kind === 'carry_box'
                ? 'base_ten_regroup'
                : skill.includes('scaffold')
                  ? 'integer_bars'
                  : 'ten_frame_pair';
        const promptSummary = field?.promptSummary ?? worksheet?.title ?? 'this problem';
        const spokenHint =
          scaffoldKind === 'state_map_callouts'
            ? `Trace the arrows and symbols on your map beside ${promptSummary}, then check the Word Bank for the matching geography word!`
            : scaffoldKind === 'base_ten_regroup'
              ? `Try the Base-Ten scaffold on ${promptSummary}: add the ones first, and if they reach 10, trade 10 ones for 1 ten!`
              : scaffoldKind === 'word_bank_box'
                ? `Look at the Word Bank beside ${promptSummary} — read each choice inside the sentence to hear the best fit!`
                : scaffoldKind === 'integer_bars'
                  ? `Picture the colored Integer Bars lined up under the 10-bar for ${promptSummary} — how many units do both bars span together?`
                  : `Picture a Make-10 ten-frame for ${promptSummary} — fill the first ten cleanly, then count the extra dots!`;

        return {
          args: {
            ...(worksheet ? { worksheetId: worksheet.id } : {}),
            ...(field ? { fieldId: field.id, fieldIndex: field.index } : {}),
            scaffoldKind,
            promptSummary,
          },
          spokenHint,
          displayTag: field ? `[mcp: pdf.show_scaffold #${field.index}]` : '[mcp: pdf.show_scaffold]',
        };
      }

      case 'edu.list_curated_skills': {
        ensureChildEducationSeeded(this.deps.sqlite, ctx.profileId);
        const gradeBand = normalizeGradeBand(args.gradeBand ?? state.gradeBand ?? '1');
        const subject = normalizeEducationSubjectSlug(args.subject ?? state.subject ?? 'math');
        const cur = getSubjectCuration(this.deps.sqlite, ctx.profileId, gradeBand, subject);
        const labels = cur.allowedSkillChips.map((s) => s.label).slice(0, 4);
        const spokenHint = cur.enabled
          ? `Ready for Grade ${gradeBand} ${subject.replace('_', ' ')}! Pick a skill to explore: ${labels.join(', ')}.`
          : `Grade ${gradeBand} ${subject.replace('_', ' ')} is currently resting on your parent's shelf — pick an unlocked subject instead!`;
        return {
          args: {
            gradeBand,
            subject,
            enabled: cur.enabled,
            allowKidPractice: cur.allowKidPractice,
            allowedSkillChips: cur.allowedSkillChips,
            quickRules: cur.quickRules,
          },
          spokenHint,
          displayTag: `[mcp: edu.list_curated_skills -> G${gradeBand}/${subject}]`,
        };
      }

      case 'edu.generate_practice_sheet': {
        ensureChildEducationSeeded(this.deps.sqlite, ctx.profileId);
        const gradeBand = normalizeGradeBand(args.gradeBand ?? state.gradeBand ?? '1');
        const subject = normalizeEducationSubjectSlug(args.subject ?? state.subject ?? 'math');
        const cur = getSubjectCuration(this.deps.sqlite, ctx.profileId, gradeBand, subject);
        if (!cur.enabled || !cur.allowKidPractice) {
          return {
            args: { gradeBand, subject, blocked: true },
            spokenHint: `Self-practice for Grade ${gradeBand} ${subject.replace('_', ' ')} is currently paused by your parent.`,
            displayTag: `[mcp: edu.generate_practice_sheet blocked]`,
          };
        }
        const skillSlug =
          typeof args.skillSlug === 'string' && args.skillSlug.trim()
            ? args.skillSlug.trim()
            : cur.allowedSkillChips[0]?.slug ?? `${subject}_practice`;
        const itemCount: 5 | 10 = Number(args.itemCount ?? args.count) === 10 ? 10 : 5;
        const funTwist = typeof args.funTwist === 'string' ? args.funTwist : typeof args.themeTwist === 'string' ? args.themeTwist : undefined;
        const { blueprint, envelope } = buildDeterministicPracticeBlueprint(this.deps.sqlite, {
          childId: ctx.profileId,
          gradeBand,
          subject,
          skillSlug,
          funTwist,
          itemCount,
        });
        // STRICTLY ZERO answer keys returned to kid plane!
        return {
          args: {
            gradeBand,
            subject,
            skillSlug,
            itemCount,
            title: blueprint.title,
            sanitizedFunTwist: envelope.layer3PlaneRequest.sanitizedFunTwist,
            appliedCompassRulesSummary: envelope.layer1ParentAuthority.appliedRulesSummary,
          },
          spokenHint: `I built your ${itemCount}-question "${blueprint.title}" practice sheet following your parent's Compass rules. Tap Open to try it!`,
          displayTag: `[mcp: edu.generate_practice -> G${gradeBand}/${subject} · ${skillSlug}]`,
        };
      }
    }
  }

  // -------------------------------------------------------------------------
  // Plane B — Parent Curriculum Store & Schedule Planner (`mcp:parent_store`)
  // -------------------------------------------------------------------------

  async invokeParentStore(input: ParentProposeInput): Promise<ParentProposeResult> {
    const now = input.now ?? Date.now();
    const { profileId } = input;
    const requestedTool = input.toolName?.trim() ?? '';
    const resolved =
      requestedTool && requestedTool !== 'education.curate'
        ? { toolName: requestedTool, args: input.args ?? {} }
        : this.parseNaturalCommand(
            profileId,
            String(
              input.commandText ??
                (input.args && typeof input.args.prompt === 'string' ? input.args.prompt : '') ??
                (input.args && typeof input.args.instruction === 'string' ? input.args.instruction : '')
            )
          );

    if (!PARENT_STORE_TOOL_SET.has(resolved.toolName)) {
      this.logAudit({
        plane: 'parent_store',
        profileId,
        toolName: resolved.toolName || 'unknown',
        displayTag: `[mcp: blocked:${resolved.toolName || 'unknown'}]`,
        summary: `Unknown parent curriculum tool "${resolved.toolName}"`,
        args: resolved.args,
        mode: 'blocked',
        now,
      });
      return { ok: false, error: `Unknown parent curriculum tool "${resolved.toolName}"` };
    }

    const toolName = resolved.toolName as ParentStoreToolName;
    const args = resolved.args;

    switch (toolName) {
      case 'store.search_catalog': {
        const q = typeof args.q === 'string' ? args.q : typeof args.query === 'string' ? args.query : '';
        const subject = typeof args.subject === 'string' ? args.subject : undefined;
        const grade = typeof args.grade === 'string' ? args.grade : undefined;
        const catalog = listCatalog(this.deps.sqlite, { q, subject, grade, profileId });
        const summary = `Found ${catalog.kits.length} kit(s) and ${catalog.courses.length} course(s)${q ? ` matching "${q}"` : ''}.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'search_catalog',
          mcpCalls: [`store.search_catalog(${JSON.stringify({ q, subject, grade })})`],
          summary,
          actions: [{ kind: 'noop' }],
          details: { kits: catalog.kits, courses: catalog.courses },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal, data: { kits: catalog.kits, courses: catalog.courses } };
      }

      case 'store.enroll': {
        const kitId = typeof args.kitId === 'string' ? args.kitId.trim() : '';
        if (kitId) {
          const actions: CurriculumAction[] = [
            {
              kind: 'enroll_kit',
              kitId,
              startDate: typeof args.startDate === 'string' ? args.startDate : undefined,
              breakWeeks: Array.isArray(args.breakWeeks)
                ? args.breakWeeks.map((n) => Number(n)).filter(Number.isFinite)
                : undefined,
            },
          ];
          const summary = `Enroll full kit "${kitId}" (23 courses across 41 weeks).`;
          const staged = stageProposal(this.deps.sqlite, {
            profileId,
            toolName,
            actionKind: 'enroll_kit',
            mcpCalls: [`store.enroll({ kitId: "${kitId}" })`],
            summary,
            actions,
            now,
          });
          if (!staged.ok) return staged;
          this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
          return { ok: true, proposal: staged.proposal };
        }

        const customCourse =
          args.customCourse && typeof args.customCourse === 'object'
            ? (args.customCourse as Record<string, unknown>)
            : null;
        let courseId = typeof args.courseId === 'string' ? args.courseId.trim() : '';
        if (!courseId && typeof args.title === 'string') {
          courseId = findCatalogCourseByTitle(this.deps.sqlite, args.title)?.id ?? '';
        }
        if (!courseId && !customCourse) {
          return {
            ok: false,
            error: 'Specify a catalog courseId, course title, kitId, or customCourse to stage enrollment',
          };
        }
        const weekdays = Array.isArray(args.weekdays) ? args.weekdays.map(String) : undefined;
        const weeklyPace = typeof args.weeklyPace === 'number' ? args.weeklyPace : undefined;
        const rewardCoins = typeof args.rewardCoins === 'number' ? args.rewardCoins : undefined;
        const actions: CurriculumAction[] = [
          {
            kind: 'enroll',
            courseId: courseId || null,
            customCourse: customCourse
              ? {
                  title: String(customCourse.title ?? ''),
                  subject: typeof customCourse.subject === 'string' ? customCourse.subject : undefined,
                  totalUnits: customCourse.totalUnits == null ? null : Number(customCourse.totalUnits),
                  unitLabel: typeof customCourse.unitLabel === 'string' ? customCourse.unitLabel : undefined,
                  weeklyPace: typeof customCourse.weeklyPace === 'number' ? customCourse.weeklyPace : weeklyPace,
                  weekdays: Array.isArray(customCourse.weekdays) ? customCourse.weekdays.map(String) : weekdays,
                }
              : null,
            weeklyPace,
            weekdays,
            rewardCoins,
          },
        ];
        const label = courseId || String(customCourse?.title ?? 'custom course');
        const summary = `Stage enrollment for "${label}"${weeklyPace ? ` at ${weeklyPace}/week` : ''}.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'enroll',
          mcpCalls: [`store.enroll(${JSON.stringify({ courseId: courseId || undefined, title: customCourse?.title })})`],
          summary,
          actions,
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal };
      }

      case 'store.unenroll': {
        const ref = String(args.enrollmentId ?? args.courseId ?? args.title ?? '').trim();
        const found = findEnrollmentByTitle(this.deps.sqlite, profileId, ref);
        if (!found) return { ok: false, error: `Could not find enrolled course matching "${ref}"` };
        const summary = `Remove "${found.title}" from this explorer's plan.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'unenroll',
          mcpCalls: [`store.unenroll("${found.slug}")`],
          summary,
          actions: [{ kind: 'unenroll', enrollmentId: found.id }],
          coursesAffected: [found.title],
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal };
      }

      case 'store.parse_curriculum_plan': {
        const pdfBase64 = typeof args.pdfBase64 === 'string' ? args.pdfBase64.trim() : '';
        const filename = typeof args.filename === 'string' ? args.filename : undefined;
        const imported = pdfBase64
          ? importTimberdoodlePdf(this.deps.sqlite, profileId, Buffer.from(pdfBase64, 'base64'), { filename, now })
          : await importBundledFixturePdf(this.deps.sqlite, profileId, this.deps.fixtureRoots ?? [], now);
        if (!imported.ok) return { ok: false, error: imported.error };
        this.recordAndNotifyParent(
          profileId,
          toolName,
          `[mcp: ${toolName}]`,
          imported.importResult.proposal.summary,
          { filename: filename ?? 'bundled' },
          imported.importResult.proposal,
          now
        );
        return { ok: true, proposal: imported.importResult.proposal, data: { importResult: imported.importResult } };
      }

      case 'schedule.set_break': {
        const weeksRaw = Array.isArray(args.weeks)
          ? args.weeks
          : args.weekNumber !== undefined
            ? [args.weekNumber]
            : [];
        const weeks = [
          ...new Set(
            weeksRaw
              .map((w) => Math.floor(Number(w)))
              .filter((w) => Number.isFinite(w) && w >= 1 && w <= 60)
          ),
        ];
        if (weeks.length === 0) return { ok: false, error: 'Pick at least one week number (1–41) to update' };
        const isBreakWeek = args.isBreakWeek !== false;
        const reason =
          typeof args.reason === 'string'
            ? args.reason
            : typeof args.breakReason === 'string'
              ? args.breakReason
              : 'Family break';
        const actions: CurriculumAction[] = weeks.map((weekNumber) => ({
          kind: 'set_break',
          weekNumber,
          isBreakWeek,
          reason,
        }));
        const summary = isBreakWeek
          ? `Mark Week ${weeks.join(' & ')} as break (${reason}) and reflow remaining finite tasks.`
          : `Resume school during Week ${weeks.join(' & ')} and reflow planned tasks.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'set_break',
          mcpCalls: weeks.map((w) => `schedule.set_break(week=${w}, break=${isBreakWeek})`),
          summary,
          actions,
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal };
      }

      case 'schedule.balance_days': {
        const summary = 'Rebalance flexible courses across Monday–Friday to smooth out heavy school days.';
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'balance_days',
          mcpCalls: ['schedule.balance_days()'],
          summary,
          actions: [{ kind: 'balance_days' }],
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal };
      }

      case 'schedule.queue_projects': {
        const order = Array.isArray(args.order) ? args.order.map(String).filter(Boolean) : [];
        if (order.length === 0) return { ok: false, error: 'Provide an ordered list of project IDs or titles' };
        const summary = `Reorder Friday craft project queue (${order.length} projects).`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'queue_projects',
          mcpCalls: [`schedule.queue_projects([${order.map((o) => JSON.stringify(o)).join(', ')}])`],
          summary,
          actions: [{ kind: 'queue_projects', order }],
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal };
      }

      case 'curriculum.analyze_telemetry': {
        const telemetry = analyzeTelemetry(this.deps.sqlite, profileId, now);
        const behind = Array.isArray(telemetry.behind) ? (telemetry.behind as string[]) : [];
        const busiest = String(telemetry.busiestDay ?? 'mon').toUpperCase();
        const summary =
          behind.length > 0
            ? `Telemetry check: ${behind.length} course(s) behind pace (${behind.slice(0, 3).join(', ')}); busiest weekday is ${busiest}.`
            : `Telemetry check: all active courses are on track; busiest weekday is ${busiest}.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'analyze_telemetry',
          mcpCalls: ['curriculum.analyze_telemetry()'],
          summary,
          actions: [{ kind: 'noop' }],
          details: telemetry,
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal, data: { telemetry } };
      }

      // ---------------------------------------------------------------------
      // Fillable PDF Worksheet Admin Tools (`mcp:parent_store` ONLY)
      // ---------------------------------------------------------------------
      case 'worksheet.extract_schema': {
        if (!this.deps.worksheetService) {
          return { ok: false, error: 'Worksheet service is not mounted on this host' };
        }
        const pagesBase64 = Array.isArray(args.pagesBase64)
          ? args.pagesBase64.map(String)
          : typeof args.fileBase64 === 'string'
            ? [args.fileBase64]
            : [];
        if (pagesBase64.length === 0) {
          return { ok: false, error: 'Provide pagesBase64 or fileBase64 to extract a worksheet schema' };
        }
        const detail = await this.deps.worksheetService.ingestWorksheet({
          childId: profileId,
          pagesBase64,
          title: typeof args.title === 'string' ? args.title : undefined,
          subject: typeof args.subject === 'string' ? args.subject : undefined,
          filename: typeof args.filename === 'string' ? args.filename : undefined,
        });
        const mcpCalls = [`worksheet.extract_schema({ worksheetId: "${detail.worksheet.id}" })`];
        const summary = `Extracted ${detail.worksheet.fields.length} fillable fields for "${detail.worksheet.title}" (${detail.extractionEngine ?? 'offline_ocr'}).`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'worksheet_extract',
          mcpCalls,
          summary,
          actions: [{ kind: 'noop' }],
          details: { worksheetId: detail.worksheet.id },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, { worksheetId: detail.worksheet.id }, staged.proposal, now);
        return {
          ok: true,
          proposal: staged.proposal,
          data: { worksheetDetail: detail, summary, mcpCalls },
        };
      }

      case 'worksheet.generate_followup': {
        if (!this.deps.worksheetService) {
          return { ok: false, error: 'Worksheet service is not mounted on this host' };
        }
        const mode: CanonicalFollowUpMode = normalizeFollowUpMode(args.mode);
        const parentNote = typeof args.parentNote === 'string' ? args.parentNote : undefined;
        let sourceId = typeof args.worksheetId === 'string' ? args.worksheetId.trim() : '';
        if (!sourceId) {
          const active = getActiveWorksheetForChild(this.deps.sqlite, profileId);
          sourceId = active?.id ?? '';
        }

        let detail;
        if (sourceId) {
          detail = await this.deps.worksheetService.generateFollowUpWorksheet(sourceId, {
            mode,
            parentNote,
            attemptId: typeof args.attemptId === 'string' ? args.attemptId : undefined,
          });
        }

        if (!detail) {
          // If no prior worksheet exists yet, synthesize directly from a matching subject baseline
          const noteLow = (parentNote ?? '').toLowerCase();
          const wantsGeoVocab = /\b(geo|geography|map|state|capital|border|vocab|vocabulary|social\s+studies|word\s+bank)\b/.test(
            noteLow
          );
          const baselineDoc: WorksheetDocument = wantsGeoVocab
            ? {
                id: 'baseline-geo-seed',
                childId: profileId,
                title: 'Pennsylvania Map & Vocabulary',
                subject: 'geography',
                gradeBand: '1',
                skillTag: 'geography_map_vocabulary',
                sourceType: 'grokbot_generated',
                pageCount: 1,
                deskRelativePath: 'School/Pennsylvania_Map_Vocabulary.pdf',
                rewardCoins: 15,
                status: 'submitted',
                fields: [],
                wordBank: ['border', 'capital', 'state'],
                savedValues: {},
                origin: 'parent_assigned',
                createdAt: new Date(now).toISOString(),
                updatedAt: new Date(now).toISOString(),
              }
            : {
                id: 'baseline-seed',
                childId: profileId,
                title: 'Addition Bridging Ten',
                subject: 'math',
                gradeBand: '1',
                skillTag: 'addition_bridging_ten',
                sourceType: 'grokbot_generated',
                pageCount: 1,
                deskRelativePath: 'School/Addition_Bridging_Ten.pdf',
                rewardCoins: 15,
                status: 'submitted',
                fields: [],
                savedValues: {},
                origin: 'parent_assigned',
                createdAt: new Date(now).toISOString(),
                updatedAt: new Date(now).toISOString(),
              };
          const { generateAdaptiveFollowUpBlueprint } = await import('./worksheet-pdf-builder.js');
          const { blueprint, engine } = await generateAdaptiveFollowUpBlueprint({
            sourceWorksheet: baselineDoc,
            mode,
            parentNote,
          });
          detail = await this.deps.worksheetService.createFromBlueprint({
            childId: profileId,
            blueprint,
            extractionEngine: engine,
          });
        }

        const modeLabel =
          mode === 'easier'
            ? 'Easier'
            : mode === 'same_challenge'
              ? 'More Like This'
              : 'Harder';
        const mcpCalls = [
          `worksheet.generate_followup({ mode: "${mode}", worksheetId: "${detail.worksheet.id}" })`,
        ];
        const summary = `Drafted ${modeLabel} fillable PDF "${detail.worksheet.title}" (${detail.worksheet.fields.length} fields) ready to review & assign.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'worksheet_followup',
          mcpCalls,
          summary,
          actions: [{ kind: 'noop' }],
          details: { worksheetId: detail.worksheet.id, mode },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(
          profileId,
          toolName,
          `[mcp: ${toolName}]`,
          summary,
          { mode, worksheetId: detail.worksheet.id },
          staged.proposal,
          now
        );
        return {
          ok: true,
          proposal: staged.proposal,
          data: { worksheetDetail: detail, summary, mcpCalls },
        };
      }

      case 'worksheet.assign_to_today': {
        if (!this.deps.worksheetService) {
          return { ok: false, error: 'Worksheet service is not mounted on this host' };
        }
        let targetId = typeof args.worksheetId === 'string' ? args.worksheetId.trim() : '';
        if (!targetId) {
          const active = getActiveWorksheetForChild(this.deps.sqlite, profileId);
          targetId = active?.id ?? '';
        }
        if (!targetId) {
          return { ok: false, error: 'No worksheet found to assign to Today' };
        }
        const detail = await this.deps.worksheetService.assignWorksheet(targetId, {
          rewardCoins: typeof args.rewardCoins === 'number' ? args.rewardCoins : undefined,
        });
        if (!detail) {
          return { ok: false, error: `Worksheet "${targetId}" not found` };
        }
        const mcpCalls = [`worksheet.assign_to_today({ worksheetId: "${detail.worksheet.id}" })`];
        const summary = `Assigned "${detail.worksheet.title}" to Today (+${detail.worksheet.rewardCoins} Coins) and saved ${detail.worksheet.deskRelativePath}.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'worksheet_assign',
          mcpCalls,
          summary,
          actions: [{ kind: 'noop' }],
          details: { worksheetId: detail.worksheet.id },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, { worksheetId: detail.worksheet.id }, staged.proposal, now);
        return {
          ok: true,
          proposal: staged.proposal,
          data: { worksheetDetail: detail, summary, mcpCalls },
        };
      }

      case 'worksheet.generate_from_prompt': {
        if (!this.deps.worksheetService) {
          return { ok: false, error: 'Worksheet service is not mounted on this host' };
        }
        const prompt = String(args.prompt ?? input.commandText ?? '').trim();
        if (!prompt) {
          return { ok: false, error: 'Provide a prompt to generate a fillable worksheet' };
        }
        const rawLen = Number(args.length);
        const length: WorksheetLengthChoice =
          rawLen === 5 || rawLen === 10 || rawLen === 15
            ? rawLen
            : /\b5\s*(?:problems?|questions?|items?)\b/i.test(prompt)
              ? 5
              : /\b15\s*(?:problems?|questions?|items?)\b/i.test(prompt)
                ? 15
                : 10;
        const visualParsed = WorksheetVisualScaffoldChoiceSchema.safeParse(args.visualModel);
        const visualModel: WorksheetVisualScaffoldChoice = visualParsed.success ? visualParsed.data : 'auto';
        const detail = await this.deps.worksheetService.generateWorksheet({
          childId: profileId,
          prompt,
          sparkId: typeof args.sparkId === 'string' ? args.sparkId : undefined,
          length,
          visualModel,
          subjectHint: typeof args.subjectHint === 'string' ? args.subjectHint : undefined,
          rewardCoins: typeof args.rewardCoins === 'number' ? args.rewardCoins : undefined,
        });
        const mcpCalls = [
          `worksheet.generate_from_prompt({ worksheetId: "${detail.worksheet.id}", length: ${length}, visualModel: "${visualModel}" })`,
        ];
        const summary = `Drafted fillable PDF "${detail.worksheet.title}" (${detail.worksheet.fields.length} fields) ready for Preview & Tweak.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'worksheet_generate',
          mcpCalls,
          summary,
          actions: [{ kind: 'noop' }],
          details: { worksheetId: detail.worksheet.id },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(
          profileId,
          toolName,
          `[mcp: ${toolName}]`,
          summary,
          { worksheetId: detail.worksheet.id, length, visualModel },
          staged.proposal,
          now
        );
        return {
          ok: true,
          proposal: staged.proposal,
          data: {
            worksheetDetail: detail,
            fastTrackWorksheetDraft: detail,
            summary,
            mcpCalls,
          },
        };
      }

      case 'worksheet.refine_blueprint': {
        if (!this.deps.worksheetService) {
          return { ok: false, error: 'Worksheet service is not mounted on this host' };
        }
        let targetId = typeof args.worksheetId === 'string' ? args.worksheetId.trim() : '';
        if (!targetId) {
          targetId = listWorksheetsAdmin(this.deps.sqlite, profileId)[0]?.worksheet.id ?? '';
        }
        if (!targetId) {
          return { ok: false, error: 'No worksheet found to refine' };
        }
        const chipParsed = WorksheetRefineQuickChipSchema.safeParse(args.quickChip);
        const tweakPrompt =
          typeof args.tweakPrompt === 'string' && args.tweakPrompt.trim()
            ? args.tweakPrompt.trim()
            : typeof input.commandText === 'string' && input.commandText.trim()
              ? input.commandText.trim()
              : undefined;
        const detail = await this.deps.worksheetService.refineWorksheet(targetId, {
          tweakPrompt,
          quickChip: chipParsed.success ? chipParsed.data : undefined,
        });
        if (!detail) {
          return { ok: false, error: `Worksheet "${targetId}" not found` };
        }
        const mcpCalls = [
          `worksheet.refine_blueprint({ worksheetId: "${detail.worksheet.id}"${chipParsed.success ? `, quickChip: "${chipParsed.data}"` : ''} })`,
        ];
        const summary = `Refined "${detail.worksheet.title}" (${detail.worksheet.fields.length} fields) and updated live PDF preview.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'worksheet_refine',
          mcpCalls,
          summary,
          actions: [{ kind: 'noop' }],
          details: { worksheetId: detail.worksheet.id },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(
          profileId,
          toolName,
          `[mcp: ${toolName}]`,
          summary,
          { worksheetId: detail.worksheet.id },
          staged.proposal,
          now
        );
        return {
          ok: true,
          proposal: staged.proposal,
          data: {
            worksheetDetail: detail,
            fastTrackWorksheetDraft: detail,
            summary,
            mcpCalls,
          },
        };
      }

      case 'worksheet.deliver': {
        if (!this.deps.worksheetService) {
          return { ok: false, error: 'Worksheet service is not mounted on this host' };
        }
        let targetId = typeof args.worksheetId === 'string' ? args.worksheetId.trim() : '';
        if (!targetId) {
          targetId = listWorksheetsAdmin(this.deps.sqlite, profileId)[0]?.worksheet.id ?? '';
        }
        if (!targetId) {
          return { ok: false, error: 'No worksheet found to deliver' };
        }
        const deliveryParsed = WorksheetDeliveryTargetSchema.safeParse(args.delivery ?? 'assign_today');
        if (!deliveryParsed.success) {
          return { ok: false, error: 'Invalid delivery target (assign_today | queue_tomorrow | print_only | save_library)' };
        }
        const detail = await this.deps.worksheetService.deliverWorksheet(targetId, {
          childId: profileId,
          delivery: deliveryParsed.data,
          rewardCoins: typeof args.rewardCoins === 'number' ? args.rewardCoins : undefined,
          scheduledForDate: typeof args.scheduledForDate === 'string' ? args.scheduledForDate : undefined,
        });
        if (!detail) {
          return { ok: false, error: `Worksheet "${targetId}" not found` };
        }
        const mcpCalls = [
          `worksheet.deliver({ worksheetId: "${detail.worksheet.id}", delivery: "${deliveryParsed.data}" })`,
        ];
        const summary = `Delivered "${detail.worksheet.title}" (${deliveryParsed.data}).`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'worksheet_deliver',
          mcpCalls,
          summary,
          actions: [{ kind: 'noop' }],
          details: { worksheetId: detail.worksheet.id, delivery: deliveryParsed.data },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(
          profileId,
          toolName,
          `[mcp: ${toolName}]`,
          summary,
          { worksheetId: detail.worksheet.id, delivery: deliveryParsed.data },
          staged.proposal,
          now
        );
        return {
          ok: true,
          proposal: staged.proposal,
          data: { worksheetDetail: detail, summary, mcpCalls },
        };
      }

      // ---------------------------------------------------------------------
      // Education Center Parent Curation Tools (`mcp:parent_store` ONLY)
      // ---------------------------------------------------------------------
      case 'education.set_grade_enabled': {
        ensureChildEducationSeeded(this.deps.sqlite, profileId);
        const gradeBand = normalizeGradeBand(args.gradeBand ?? '1');
        const enabled = args.enabled !== false;
        const isPrimary = typeof args.isPrimary === 'boolean' ? args.isPrimary : undefined;
        const labelTag =
          args.labelTag === 'Core' || args.labelTag === 'Stretch' || args.labelTag === 'Review'
            ? args.labelTag
            : undefined;
        const currentState = getAdminEducationCenterState(this.deps.sqlite, profileId);
        const prev = currentState.grades.find((g) => g.gradeBand === gradeBand);
        const beforeStr = prev?.enabled ? 'ON' : 'OFF';
        const afterStr = enabled ? 'ON' : 'OFF';
        const diffLines = [`[${enabled ? '+' : '-'}] grade_${gradeBand}: ${beforeStr} -> ${afterStr}`];
        const mutations: EducationCurationMutation[] = [
          {
            kind: 'set_grade_enabled',
            gradeBand,
            enabled,
            ...(isPrimary !== undefined ? { isPrimary } : {}),
            ...(labelTag !== undefined ? { labelTag } : {}),
          },
        ];
        const mcpCalls = [`education.set_grade_enabled({ gradeBand: "${gradeBand}", enabled: ${enabled} })`];
        const summary = `${enabled ? 'Unlock' : 'Lock'} Grade ${gradeBand} in Education Center.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'education_curation',
          mcpCalls,
          summary,
          actions: [{ kind: 'education_curation', mutations }],
          details: { diffLines, mutations },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal, data: { diffLines, mutations, summary, mcpCalls } };
      }

      case 'education.update_subject_curation': {
        ensureChildEducationSeeded(this.deps.sqlite, profileId);
        const gradeBand = normalizeGradeBand(args.gradeBand ?? '1');
        const subject = normalizeEducationSubjectSlug(args.subject ?? 'math');
        const before = getSubjectCuration(this.deps.sqlite, profileId, gradeBand, subject);
        const enabled = typeof args.enabled === 'boolean' ? args.enabled : undefined;
        const allowKidPractice =
          typeof args.allowKidPractice === 'boolean' ? args.allowKidPractice : undefined;
        const addQuickRules = Array.isArray(args.addQuickRules)
          ? (args.addQuickRules.filter((r) =>
              (COMPASS_QUICK_RULE_IDS as readonly string[]).includes(String(r))
            ) as CompassQuickRuleId[])
          : undefined;
        const quickRules = Array.isArray(args.quickRules)
          ? (args.quickRules.filter((r) =>
              (COMPASS_QUICK_RULE_IDS as readonly string[]).includes(String(r))
            ) as CompassQuickRuleId[])
          : undefined;
        const compassInstructions =
          typeof args.compassInstructions === 'string' ? args.compassInstructions.trim() : undefined;
        const appendInstruction =
          typeof args.appendInstruction === 'string' ? args.appendInstruction.trim() : undefined;
        const rigorTier =
          args.rigorTier === 'core' || args.rigorTier === 'honors' ? args.rigorTier : undefined;

        const diffLines: string[] = [];
        if (enabled !== undefined) {
          diffLines.push(
            `[${enabled ? '+' : '-'}] grade_${gradeBand}.${subject}: ${before.enabled ? 'ON' : 'OFF'} -> ${enabled ? 'ON' : 'OFF'}`
          );
        }
        if (allowKidPractice !== undefined) {
          diffLines.push(
            `[${allowKidPractice ? '+' : '-'}] kid_practice: ${allowKidPractice ? 'ALLOWED' : 'LOCKED'}`
          );
        }
        for (const r of addQuickRules ?? []) {
          const meta = COMPASS_QUICK_RULES_META[r];
          diffLines.push(`[+] compass_rule: + ${meta?.label ?? r}`);
        }
        if (appendInstruction) {
          diffLines.push(`[+] compass_rule: + ${appendInstruction}`);
        } else if (compassInstructions !== undefined && compassInstructions !== before.compassInstructions) {
          diffLines.push(`[+] compass_rule: ${compassInstructions}`);
        }
        if (diffLines.length === 0) {
          diffLines.push(`[~] grade_${gradeBand}.${subject}: updated curation`);
        }

        const mutations: EducationCurationMutation[] = [
          {
            kind: 'update_subject_curation',
            gradeBand,
            subject,
            ...(enabled !== undefined ? { enabled } : {}),
            ...(allowKidPractice !== undefined ? { allowKidPractice } : {}),
            ...(addQuickRules && addQuickRules.length > 0 ? { addQuickRules } : {}),
            ...(quickRules ? { quickRules } : {}),
            ...(compassInstructions !== undefined ? { compassInstructions } : {}),
            ...(appendInstruction ? { appendInstruction } : {}),
            ...(rigorTier ? { rigorTier } : {}),
          },
        ];

        const mcpCalls = [
          `education.update_subject_curation({ gradeBand: "${gradeBand}", subject: "${subject}" })`,
        ];
        const summary = `Update Grade ${gradeBand} ${subject.replace('_', ' ')} curation (${diffLines.join(' · ')}).`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'education_curation',
          mcpCalls,
          summary,
          actions: [{ kind: 'education_curation', mutations }],
          details: { diffLines, mutations },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal, data: { diffLines, mutations, summary, mcpCalls } };
      }

      case 'education.set_compass_instructions': {
        ensureChildEducationSeeded(this.deps.sqlite, profileId);
        const instruction = String(args.compassInstructions ?? args.instruction ?? '').trim();
        if (!instruction) {
          return { ok: false, error: 'Provide compassInstructions text to update Compass rules' };
        }
        const gradeBand = args.gradeBand ? normalizeGradeBand(args.gradeBand) : undefined;
        const subject = args.subject ? normalizeEducationSubjectSlug(args.subject) : undefined;
        const mutations: EducationCurationMutation[] =
          gradeBand && subject
            ? [
                {
                  kind: 'update_subject_curation',
                  gradeBand,
                  subject,
                  compassInstructions: instruction,
                },
              ]
            : [{ kind: 'set_global_compass_notes', globalCompassNotes: instruction }];
        const diffLines =
          gradeBand && subject
            ? [`[+] grade_${gradeBand}.${subject} compass_rule: + ${instruction}`]
            : [`[+] global_compass_notes: + ${instruction}`];
        const mcpCalls = [
          `education.set_compass_instructions(${JSON.stringify({ gradeBand, subject, instruction })})`,
        ];
        const summary =
          gradeBand && subject
            ? `Set Grade ${gradeBand} ${subject} Compass instructions.`
            : 'Update global Compass parent instructions.';
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'education_curation',
          mcpCalls,
          summary,
          actions: [{ kind: 'education_curation', mutations }],
          details: { diffLines, mutations },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal, data: { diffLines, mutations, summary, mcpCalls } };
      }

      case 'education.assign_starter_oer': {
        if (!this.deps.worksheetService) {
          return { ok: false, error: 'Worksheet service is not mounted on this host' };
        }
        const code = String(args.code ?? args.blueprintId ?? 'G1-M1').trim();
        const hit = getStarterOerBlueprintByCode(this.deps.sqlite, code);
        if (!hit) {
          return { ok: false, error: `Starter OER blueprint "${code}" not found` };
        }
        const delivery = args.delivery === 'pin_practice_shelf' ? 'pin_practice_shelf' : 'assign_today';
        const created = await this.deps.worksheetService.createFromBlueprint({
          childId: profileId,
          blueprint: hit.blueprint,
          extractionEngine: 'blueprint',
          origin: delivery === 'pin_practice_shelf' ? 'subject_shelf' : 'starter_oer',
          oerAttribution: hit.summary.oerAttribution,
        });
        const detail =
          (await this.deps.worksheetService.deliverWorksheet(created.worksheet.id, {
            childId: profileId,
            delivery,
          })) ?? created;
        const diffLines = [
          `[+] starter_oer(${hit.summary.code}): ${hit.summary.title} -> ${delivery}`,
        ];
        const mcpCalls = [
          `education.assign_starter_oer({ code: "${hit.summary.code}", delivery: "${delivery}" })`,
        ];
        const summary = `Assigned Honors OER "${hit.summary.title}" (${hit.summary.code}) via ${delivery}.`;
        const staged = stageProposal(this.deps.sqlite, {
          profileId,
          toolName,
          actionKind: 'education_assign_oer',
          mcpCalls,
          summary,
          actions: [{ kind: 'noop' }],
          details: { diffLines, worksheetId: detail.worksheet.id, code: hit.summary.code, delivery },
          now,
        });
        if (!staged.ok) return staged;
        this.recordAndNotifyParent(profileId, toolName, `[mcp: ${toolName}]`, summary, args, staged.proposal, now);
        return {
          ok: true,
          proposal: staged.proposal,
          data: { worksheetDetail: detail, diffLines, summary, mcpCalls },
        };
      }
    }
  }

  private recordAndNotifyParent(
    profileId: string,
    toolName: string,
    displayTag: string,
    summary: string,
    args: Record<string, unknown>,
    proposal: ScheduleMutationDiff,
    now: number
  ): void {
    this.logAudit({
      plane: 'parent_store',
      profileId,
      toolName,
      displayTag,
      summary,
      args,
      mode: 'staged',
      now,
    });
    this.deps.broadcastShellEvent({
      type: 'MCP_PROPOSAL_UPDATED',
      profileId,
      proposal,
    });
  }

  /** Parse natural-language parent requests into a Plane B tool + arguments. */
  private parseNaturalCommand(
    profileId: string,
    commandText: string
  ): { toolName: string; args: Record<string, unknown> } {
    const raw = commandText.trim();
    const low = raw.toLowerCase();

    // Education Center curation commands (e.g. "Unlock Grade 2 Science for Leo and tell Compass to add diagram labels")
    const eduParsed = parseEducationCurationCommand(raw);
    if (eduParsed) {
      return eduParsed;
    }

    // Fillable worksheet follow-up, prompt generation & delivery commands (must precede generic "pdf" Timberdoodle match!)
    if (
      /\b(next\s+challenge|same\s+challenge|more\s+like\s+this|practice\s+twin|step\s*down|level\s*up|follow[- ]?up\s+pdf|follow[- ]?up\s+worksheet|another\s+worksheet|reinforce|worksheet\s+follow[- ]?up)\b/.test(
        low
      ) ||
      (/\b(easier|simpler|scaffold|harder|stretch|twin)\b/.test(low) &&
        /\b(worksheet|pdf|sheet|practice|follow[- ]?up|challenge)\b/.test(low))
    ) {
      const mode: CanonicalFollowUpMode = /\b(easier|simpler|step\s*down|scaffold)\b/.test(low)
        ? 'easier'
        : /\b(same\s+challenge|more\s+like\s+this|practice\s+twin|twin|reinforce|similar|review\s+missed)\b/.test(
              low
            )
          ? 'same_challenge'
          : 'harder';
      return {
        toolName: 'worksheet.generate_followup',
        args: { mode, parentNote: raw },
      };
    }
    if (
      /\b(make|create|generate|build|draft|design)\b/.test(low) &&
      /\b(worksheet|sheet|fillable\s+pdf|practice\s+pdf)\b/.test(low) &&
      !/\b(timberdoodle|curriculum\s+plan|maximilian)\b/.test(low)
    ) {
      const lenMatch = /\b(5|10|15)\s*(?:problems?|questions?|items?|sums?|words?)\b/i.exec(raw);
      const length = lenMatch ? Number(lenMatch[1]) : 10;
      return {
        toolName: 'worksheet.generate_from_prompt',
        args: { prompt: raw, length },
      };
    }
    if (/\b(queue|schedule)\b/.test(low) && /\b(worksheet|pdf)\b/.test(low) && /\btomorrow\b/.test(low)) {
      return { toolName: 'worksheet.deliver', args: { delivery: 'queue_tomorrow' } };
    }
    if (/\bsave\b/.test(low) && /\b(worksheet|pdf)\b/.test(low) && /\blibrary\b/.test(low)) {
      return { toolName: 'worksheet.deliver', args: { delivery: 'save_library' } };
    }
    if (/\bassign\b/.test(low) && /\b(worksheet|pdf)\b/.test(low)) {
      return { toolName: 'worksheet.assign_to_today', args: {} };
    }

    if (/\b(pdf|timberdoodle|import|maximilian)\b/.test(low)) {
      return { toolName: 'store.parse_curriculum_plan', args: {} };
    }
    if (/\b(telemetry|analy[sz]e|pace|behind|report)\b/.test(low)) {
      return { toolName: 'curriculum.analyze_telemetry', args: {} };
    }
    if (/\b(break|holiday|vacation|pause\s+week|resume\s+week|clear\s+break)\b/.test(low)) {
      const weeks: number[] = [];
      const range = /weeks?\s*(\d{1,2})\s*(?:-|to|through|and|&)\s*(\d{1,2})/i.exec(raw);
      if (range) {
        const a = Number(range[1]);
        const b = Number(range[2]);
        for (let w = Math.min(a, b); w <= Math.max(a, b) && weeks.length < 8; w += 1) weeks.push(w);
      } else {
        for (const m of raw.matchAll(/\bweek\s*(\d{1,2})\b/gi)) weeks.push(Number(m[1]));
      }
      const isBreakWeek = !/\b(resume|unbreak|clear|remove\s+break)\b/.test(low);
      const reasonMatch = /\bfor\s+([A-Za-z0-9\s'-]{2,40})/i.exec(raw);
      return {
        toolName: 'schedule.set_break',
        args: {
          weeks: weeks.length > 0 ? weeks : [17, 18],
          isBreakWeek,
          reason:
            reasonMatch?.[1]?.trim() ||
            (/winter|christmas/i.test(low)
              ? 'Winter break'
              : /spring/i.test(low)
                ? 'Spring break'
                : 'Family break'),
        },
      };
    }
    if (/\b(balance|rebalance|smooth|even\s+out|lighter)\b/.test(low)) {
      return { toolName: 'schedule.balance_days', args: {} };
    }
    if (/\b(queue|reorder|craft|project\s+order)\b/.test(low)) {
      const enrolled = listEnrollments(this.deps.sqlite, profileId).filter((e) => e.projectSlot);
      const mentioned = enrolled
        .map((e) => ({ e, idx: low.indexOf(e.title.toLowerCase().split(' ')[0]) }))
        .sort((a, b) => (a.idx === -1 ? 9999 : a.idx) - (b.idx === -1 ? 9999 : b.idx));
      const order =
        mentioned.length >= 2 && mentioned[0].idx !== -1
          ? mentioned.map((m) => m.e.id)
          : [...enrolled].reverse().map((e) => e.id);
      return { toolName: 'schedule.queue_projects', args: { order } };
    }
    if (/\b(unenroll|remove|drop|delete)\b/.test(low)) {
      const target = raw.replace(/^.*?\b(unenroll|remove|drop|delete)\b\s*/i, '').trim();
      return { toolName: 'store.unenroll', args: { title: target } };
    }
    if (/\b(kit|first-grade|first grade|balanced kit)\b/.test(low) && /\b(enroll|add|install|load|start)\b/.test(low)) {
      return { toolName: 'store.enroll', args: { kitId: FIRST_GRADE_KIT_ID } };
    }
    if (/\b(enroll|add)\b/.test(low)) {
      const target = raw
        .replace(/^.*?\b(enroll|add)\b\s*/i, '')
        .replace(/\bon\s+(mon|tue|wed|thu|fri).*$/i, '')
        .trim();
      const weekdays: CurriculumWeekday[] = parseWhenText(raw);
      const hit = findCatalogCourseByTitle(this.deps.sqlite, target);
      if (hit) {
        return { toolName: 'store.enroll', args: { courseId: hit.id, ...(weekdays.length > 0 ? { weekdays } : {}) } };
      }
      return {
        toolName: 'store.enroll',
        args: {
          customCourse: {
            title: target || 'Custom Book',
            weekdays,
          },
        },
      };
    }
    if (/\b(search|find|browse|catalog|show)\b/.test(low)) {
      const q = raw.replace(/^.*?\b(search|find|browse|catalog|show)\b\s*(for)?\s*/i, '').trim();
      return { toolName: 'store.search_catalog', args: { q } };
    }
    return { toolName: 'schedule.balance_days', args: {} };
  }
}

// ===========================================================================
// Natural-Language Education Center Curation Parser & Staged Apply Helpers
// ===========================================================================

function detectGradeBandInText(low: string): EducationGradeBand | null {
  if (/\b(grade\s*k|kindergarten|k\s+level)\b/.test(low)) return 'K';
  if (/\b(grade\s*1|1st\s+grade|first\s+grade)\b/.test(low)) return '1';
  if (/\b(grade\s*2|2nd\s+grade|second\s+grade)\b/.test(low)) return '2';
  if (/\b(grade\s*3|3rd\s+grade|third\s+grade)\b/.test(low)) return '3';
  if (/\b(grade\s*4|4th\s+grade|fourth\s+grade)\b/.test(low)) return '4';
  return null;
}

function detectSubjectInText(low: string): EducationSubjectSlug | null {
  if (/\b(science|lab|biology|physics|earth\s+science|erosion|light|sound)\b/.test(low)) return 'science';
  if (/\b(history|geography|maps?|social\s+studies)\b/.test(low)) return 'history_geo';
  if (/\b(logic|coding|computer\s+science|boolean|ai\s+literacy)\b/.test(low)) return 'logic_coding';
  if (/\b(reading|phonics|ela|literacy|elkonin|decodable)\b/.test(low)) return 'reading_ela';
  if (/\b(writing|grammar|spelling|sentences)\b/.test(low)) return 'writing';
  if (/\b(math|arithmetic|addition|subtraction|regrouping|place\s+value)\b/.test(low)) return 'math';
  return null;
}

function detectQuickRulesInText(low: string): CompassQuickRuleId[] {
  const rules: CompassQuickRuleId[] = [];
  if (/\b(diagram\s*labels?|simple\s+diagrams?|svg\s+diagrams?|add\s+diagrams?)\b/.test(low)) {
    rules.push('svg_diagrams');
  }
  if (/\b(ten[- ]?frames?)\b/.test(low)) rules.push('ten_frames');
  if (/\b(integer\s+bars?|math[- ]?u[- ]?see)\b/.test(low)) rules.push('integer_bars');
  if (/\b(no\s+borrowing|without\s+borrowing|no\s+regrouping)\b/.test(low)) rules.push('no_borrowing');
  if (/\b(mixed\s*=|relational\s+equals?|vary\s+equals?)\b/.test(low)) rules.push('mixed_equals_sign');
  if (/\b(decodable\s+only|science\s+of\s+reading|no\s+picture\s+guessing)\b/.test(low)) rules.push('decodable_only');
  if (/\b(elkonin|sound\s+boxes?)\b/.test(low)) rules.push('elkonin_boxes');
  if (/\b(short\s+stories|under\s+15\s+words?|short\s+sentences?)\b/.test(low)) rules.push('short_stories_15w');
  if (/\b(honors\s+stretch|honors\s+star|stretch\s+problem)\b/.test(low)) rules.push('honors_stretch_star');
  return rules;
}

export function isEducationCurationCommand(text: string): boolean {
  const low = String(text ?? '').trim().toLowerCase();
  if (!low) return false;
  if (/\b(g[12]-[mesh]1)\b/i.test(low) && /\b(assign|pin|starter|oer)\b/.test(low)) return true;
  const hasGradeOrSubj = detectGradeBandInText(low) !== null || detectSubjectInText(low) !== null;
  const hasToggleVerb = /\b(unlock|lock|enable|disable|turn\s+on|turn\s+off|allow\s+practice|pause\s+practice)\b/.test(low);
  const hasCompassRule =
    /\b(tell\s+compass|compass\s+(?:instructions?|rules?|to\s+add|to\s+use|should)|add\s+diagram\s+labels?|diagram\s+labels?|quick\s+rules?)\b/.test(
      low
    );
  return (hasToggleVerb && hasGradeOrSubj) || (hasCompassRule && (hasGradeOrSubj || /\bcompass\b/.test(low)));
}

export function parseEducationCurationCommand(
  commandText: string
): { toolName: ParentStoreToolName; args: Record<string, unknown> } | null {
  const raw = String(commandText ?? '').trim();
  const low = raw.toLowerCase();
  if (!isEducationCurationCommand(raw)) return null;

  // Check starter OER assignment code like G1-M1, G2-S1
  const codeMatch = /\b(G[12]-[MESH]1)\b/i.exec(raw);
  if (codeMatch && /\b(assign|pin|starter|oer|send)\b/.test(low)) {
    return {
      toolName: 'education.assign_starter_oer',
      args: {
        code: codeMatch[1].toUpperCase(),
        delivery: /\b(shelf|pin)\b/.test(low) ? 'pin_practice_shelf' : 'assign_today',
      },
    };
  }

  const gradeBand = detectGradeBandInText(low);
  const subject = detectSubjectInText(low);
  const wantsEnable = /\b(unlock|enable|turn\s+on|open|activate)\b/.test(low);
  const wantsDisable = /\b(lock|disable|turn\s+off|hide|pause)\b/.test(low) && !wantsEnable;
  const quickRules = detectQuickRulesInText(low);

  // Extract explicit "tell Compass to ..." clause
  const compassClauseMatch =
    /\b(?:tell\s+compass\s+to|compass\s+(?:should|to)|instructions?\s*[:\-])\s+(.+)$/i.exec(raw);
  let extractedInstruction = compassClauseMatch ? compassClauseMatch[1].trim().replace(/[.]+$/, '') : '';
  if (extractedInstruction) {
    extractedInstruction =
      extractedInstruction.charAt(0).toUpperCase() + extractedInstruction.slice(1);
  }
  const hasDiagramLabels = /\bdiagram\s*labels?\b/i.test(raw);

  if (subject) {
    const targetGrade: EducationGradeBand = gradeBand ?? '1';
    const allowKidPractice = wantsDisable
      ? false
      : /\b(no\s+kid\s+practice|disallow\s+practice)\b/.test(low)
        ? false
        : true;
    const args: Record<string, unknown> = {
      gradeBand: targetGrade,
      subject,
      ...(wantsEnable ? { enabled: true, allowKidPractice } : {}),
      ...(wantsDisable ? { enabled: false, allowKidPractice: false } : {}),
      ...(quickRules.length > 0 ? { addQuickRules: quickRules } : {}),
    };
    if (hasDiagramLabels) {
      args.appendInstruction = 'Simple diagram labels';
      if (!quickRules.includes('svg_diagrams')) {
        args.addQuickRules = [...quickRules, 'svg_diagrams'];
      }
    } else if (extractedInstruction) {
      args.appendInstruction = extractedInstruction;
    }
    return {
      toolName: 'education.update_subject_curation',
      args,
    };
  }

  if (gradeBand && (wantsEnable || wantsDisable)) {
    return {
      toolName: 'education.set_grade_enabled',
      args: {
        gradeBand,
        enabled: !wantsDisable,
      },
    };
  }

  if (extractedInstruction) {
    return {
      toolName: 'education.set_compass_instructions',
      args: {
        ...(gradeBand ? { gradeBand } : {}),
        compassInstructions: extractedInstruction,
      },
    };
  }

  return null;
}

/**
 * Convenience helper to stage a parent curriculum or Education Center curation mutation.
 */
export async function proposeParentCurriculumMutation(
  hostOrDeps: CurriculumMcpHost | CurriculumMcpDeps,
  input: ParentProposeInput
): Promise<ParentProposeResult> {
  const host =
    hostOrDeps instanceof CurriculumMcpHost ? hostOrDeps : new CurriculumMcpHost(hostOrDeps);
  return host.invokeParentStore(input);
}

/**
 * Applies a staged MCP proposal (including `education_curation` mutations) and broadcasts
 * `CURRICULUM_UPDATED`, `MCP_PROPOSAL_UPDATED`, and `EDUCATION_CENTER_UPDATED` when relevant.
 */
export function applyStagedProposal(
  sqlite: SqlDb,
  proposalId: string,
  options: {
    broadcastShellEvent?: (event: ShellWsEvent) => void;
    now?: number;
  } = {}
): ReturnType<typeof applyProposal> {
  const res = applyProposal(sqlite, proposalId, options.now);
  if (!res.ok) return res;

  options.broadcastShellEvent?.({
    type: 'CURRICULUM_UPDATED',
    profileId: res.proposal.profileId,
  });
  options.broadcastShellEvent?.({
    type: 'MCP_PROPOSAL_UPDATED',
    profileId: res.proposal.profileId,
    proposal: null,
  });

  if (
    res.proposal.actionKind === 'education_curation' ||
    res.proposal.actionKind === 'education_assign_oer'
  ) {
    options.broadcastShellEvent?.({
      type: 'EDUCATION_CENTER_UPDATED',
      profileId: res.proposal.profileId,
    });
  }
  return res;
}
