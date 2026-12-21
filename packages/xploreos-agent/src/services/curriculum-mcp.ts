/**
 * XploreOS v0.7 — Two-Plane Curriculum MCP Host.
 *
 * Plane A (`mcp:kid_tutor`): Socratic canvas co-pilot for the child's learning
 * apps. Strictly read/hint/stage only — NEVER mints coins, alters screen-time
 * budgets, self-approves homeschool records, mutates parent enrollments, or
 * spoils puzzle answers. Always works offline deterministically.
 *
 * Plane B (`mcp:parent_store`): Parent-authenticated Curriculum Store &
 * 41-week schedule planner. Every mutating tool stages a `ScheduleMutationDiff`
 * in `staged_mcp_proposals` and NEVER mutates until the parent hits Apply.
 */
import crypto from 'node:crypto';
import type {
  CanvasMcpCommand,
  CanvasStateSnapshot,
  CurriculumWeekday,
  ScheduleMutationDiff,
  ShellWsEvent,
} from '@xploreos/shared';
import type { SqlDb } from './screen-time.js';
import {
  FIRST_GRADE_KIT_ID,
  analyzeTelemetry,
  findCatalogCourseByTitle,
  findEnrollmentByTitle,
  listCatalog,
  listEnrollments,
  recordMcpAudit,
  recordProgress,
  stageProposal,
  type CurriculumAction,
} from './curriculum-store.js';
import { importBundledFixturePdf, importTimberdoodlePdf } from './curriculum-pdf-importer.js';
import { parseWhenText } from './curriculum-scheduler.js';

// ===========================================================================
// Strict Plane Tool Allowlists (Isolation Boundary)
// ===========================================================================

export const KID_TUTOR_TOOLS = [
  'canvas.get_state',
  'luk.inspect_mismatches',
  'luk.pulse_tiles',
  'phonogram.place_tiles',
  'phonogram.highlight_chunks',
  'mathbars.ghost_rod',
  'buglab.step_highlight',
  'timeline.focus_era',
  'narration.evaluate_retelling',
  'school.stage_submission',
  'scrunchmap.start_hunt',
  'compass.set_bearing',
  'planet.query_lore',
  'planet.generate_svg_stamp',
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
] as const;
export type ParentStoreToolName = (typeof PARENT_STORE_TOOLS)[number];
const PARENT_STORE_TOOL_SET = new Set<string>(PARENT_STORE_TOOLS);

// ===========================================================================
// Dependencies & Host Class
// ===========================================================================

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
  }) => Promise<string | null>;
  /** Optional mirror of `[mcp: ...]` audit tags into Ask Sparky's transcript so :8443 parents see them. */
  recordSparkyAuditEntry?: (profileId: string, text: string) => void;
  /** Extra roots when locating the bundled Maximilian PDF fixture. */
  fixtureRoots?: string[];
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
  now?: number;
}

export type KidAskResult =
  | {
      ok: true;
      mode: 'live' | 'offline_deterministic';
      command: CanvasMcpCommand;
      spokenHint: string;
      followUpQuestion?: string;
    }
  | { ok: false; error: string; blocked?: boolean };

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

const ANCIENT_ERAS: Array<{ chapter: number; era: string; year: number; label: string; keywords: string[]; question: string }> = [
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
  { chunk: 'igh', word: 'night', swaps: ['light', 'right', 'bright'] },
  { chunk: 'ea', word: 'leaf', swaps: ['read', 'sea', 'dream'] },
  { chunk: 'oa', word: 'boat', swaps: ['coat', 'goat', 'float'] },
  { chunk: 'ai', word: 'rain', swaps: ['train', 'chain', 'snail'] },
  { chunk: 'sh', word: 'ship', swaps: ['shell', 'shine', 'fish'] },
  { chunk: 'ch', word: 'chin', swaps: ['chest', 'chimp', 'bench'] },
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

function buildSvgStamp(kind: 'planet' | 'flora' | 'fauna', seed: number): string {
  const palettes = [
    ['#0E7490', '#F59E0B', '#FEF3C7'],
    ['#7C3AED', '#34D399', '#EDE9FE'],
    ['#C2410C', '#38BDF8', '#FFEDD5'],
    ['#0F766E', '#FB7185', '#CCFBF1'],
  ];
  const [primary, accent, bg] = palettes[Math.abs(seed) % palettes.length];
  if (kind === 'flora') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="18" fill="${bg}"/><path d="M48 78 V38" stroke="${primary}" stroke-width="5" stroke-linecap="round"/><ellipse cx="34" cy="54" rx="13" ry="7" transform="rotate(-24 34 54)" fill="${primary}"/><ellipse cx="62" cy="48" rx="13" ry="7" transform="rotate(24 62 48)" fill="${primary}"/><circle cx="48" cy="30" r="14" fill="${accent}"/><circle cx="48" cy="30" r="6" fill="${bg}"/></svg>`;
  }
  if (kind === 'fauna') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="18" fill="${bg}"/><circle cx="48" cy="54" r="22" fill="${primary}"/><polygon points="30,38 24,20 42,32" fill="${accent}"/><polygon points="66,38 72,20 54,32" fill="${accent}"/><circle cx="40" cy="50" r="3.5" fill="#FFFFFF"/><circle cx="56" cy="50" r="3.5" fill="#FFFFFF"/><path d="M42 61 Q48 66 54 61" stroke="#FFFFFF" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="18" fill="${bg}"/><circle cx="48" cy="48" r="22" fill="${primary}"/><ellipse cx="48" cy="48" rx="38" ry="10" transform="rotate(-18 48 48)" fill="none" stroke="${accent}" stroke-width="5"/><circle cx="40" cy="42" r="4" fill="${accent}" opacity="0.8"/><circle cx="58" cy="56" r="3" fill="${bg}" opacity="0.7"/></svg>`;
}

function numberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => Math.floor(Number(v))).filter((n) => Number.isFinite(n) && n > 0);
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v).trim()).filter(Boolean);
}

function sanitizeHintNoSpoil(hint: string, fallback: string): string {
  const clean = hint.replace(/\s+/g, ' ').trim().slice(0, 320);
  if (!clean) return fallback;
  // Never let a live LLM hint leak direct puzzle answers or mention coins/approval bypasses.
  if (/\b(the answer is|put tile \d+ on \d+|equals \d+|mint(?:ed)? \d+ coins)\b/i.test(clean)) {
    return fallback;
  }
  return clean;
}

// ===========================================================================
// Host Implementation
// ===========================================================================

export class CurriculumMcpHost {
  private readonly canvasStates = new Map<string, CanvasStateSnapshot>();

  constructor(private readonly deps: CurriculumMcpDeps) {}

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

    // 1. Strict Plane Isolation & Socratic Safety Check
    if (input.toolName) {
      const requestedTool = input.toolName.trim();
      if (!KID_TUTOR_TOOL_SET.has(requestedTool)) {
        const reason = PARENT_STORE_TOOL_SET.has(requestedTool)
          ? `Tool "${requestedTool}" belongs to the Parent Store plane and is blocked on the Kid Tutor plane.`
          : `Tool "${requestedTool}" is not permitted on the Kid Tutor plane (cannot mint coins, change budgets, or self-approve work).`;
        recordMcpAudit(this.deps.sqlite, {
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

    // 2. Choose the right Socratic canvas tool for this app & state
    const toolName = (input.toolName as KidTutorToolName | undefined) ?? this.pickKidTool(appSlug, prompt, mergedState);
    const built = this.executeDeterministicKidTool({
      profileId: input.profileId,
      appSlug,
      toolName,
      prompt,
      state: mergedState,
      args: input.args ?? {},
      enrollmentId,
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
        });
        if (enhanced && enhanced.trim().length > 0) {
          spokenHint = sanitizeHintNoSpoil(enhanced, built.spokenHint);
          mode = 'live';
        }
      } catch {
        mode = 'offline_deterministic';
      }
    }

    const command: CanvasMcpCommand = {
      commandId: `cmd-${crypto.randomUUID()}`,
      appSlug,
      toolName,
      args: built.args,
      spokenHint,
      displayTag: built.displayTag,
      createdAt: new Date(now).toISOString(),
    };

    // 4. Broadcast on /ws/kid, log to curriculum_mcp_audit, and mirror to Ask Sparky transcript
    this.deps.broadcastShellEvent({ type: 'MCP_CANVAS_COMMAND', command });
    recordMcpAudit(this.deps.sqlite, {
      plane: 'kid_tutor',
      profileId: input.profileId,
      appSlug,
      toolName,
      displayTag: command.displayTag,
      summary: spokenHint,
      args: command.args,
      mode,
      now,
    });
    try {
      this.deps.recordSparkyAuditEntry?.(input.profileId, `${command.displayTag} ${spokenHint}`);
    } catch {
      // Never block kid tutoring if transcript mirror is unavailable.
    }

    return {
      ok: true,
      mode,
      command,
      spokenHint,
      ...(built.followUpQuestion ? { followUpQuestion: built.followUpQuestion } : {}),
    };
  }

  private pickKidTool(appSlug: string, prompt: string, state: Record<string, unknown>): KidTutorToolName {
    const low = prompt.toLowerCase();
    if (appSlug === 'luk-logic-deck') {
      return low.includes('inspect') || low.includes('check') ? 'luk.inspect_mismatches' : 'luk.pulse_tiles';
    }
    if (appSlug === 'phonogram-chunk-studio') {
      const isPoem = state.mode === 'poem' || state.tab === 'poem' || low.includes('poem') || low.includes('chunk') || low.includes('vowel');
      return isPoem ? 'phonogram.highlight_chunks' : 'phonogram.place_tiles';
    }
    if (appSlug === 'wrap-ups-drill') {
      return 'mathbars.ghost_rod';
    }
    if (appSlug === 'clockwork-bug-bot') {
      return 'buglab.step_highlight';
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
    if (appSlug === 'maker-quest-snap') {
      if (low.includes('stamp') || low.includes('draw') || low.includes('badge') || state.requestStamp) {
        return 'planet.generate_svg_stamp';
      }
      return 'planet.query_lore';
    }
    return 'canvas.get_state';
  }

  private executeDeterministicKidTool(ctx: {
    profileId: string;
    appSlug: string;
    toolName: KidTutorToolName;
    prompt: string;
    state: Record<string, unknown>;
    args: Record<string, unknown>;
    enrollmentId: string | null;
    now: number;
  }): { args: Record<string, unknown>; displayTag: string; spokenHint: string; followUpQuestion?: string } {
    const { toolName, state, args, prompt } = ctx;

    switch (toolName) {
      case 'canvas.get_state': {
        const snap = this.getCanvasState(ctx.profileId, ctx.appSlug);
        return {
          args: { hasSnapshot: Boolean(snap), keys: Object.keys(state).slice(0, 12) },
          displayTag: `[mcp: canvas.get_state("${ctx.appSlug}")]`,
          spokenHint:
            ctx.appSlug === 'dispatch-desk'
              ? 'Scan one row at a time from left to right and look for the matching roof color first!'
              : 'Look closely at the clues already on your board — what pattern stands out first?',
        };
      }

      case 'luk.inspect_mismatches':
      case 'luk.pulse_tiles': {
        const explicit = numberArray(args.tiles);
        const fromState =
          numberArray(state.mismatches).length > 0
            ? numberArray(state.mismatches)
            : numberArray(state.wrongTiles);
        const tiles = (explicit.length > 0 ? explicit : fromState.length > 0 ? fromState : [4, 9]).slice(0, 4);
        const list = tiles.join(', ');
        return {
          args: { tiles },
          displayTag: `[mcp: ${toolName}(${list})]`,
          spokenHint:
            tiles.length === 1
              ? `Look closely at tile ${tiles[0]} — flip its direction in your mind and compare the small corner shape!`
              : `Two amber tiles (${tiles.slice(0, 2).join(' and ')}) look almost like twins! Check which way each shape faces before you swap them.`,
        };
      }

      case 'phonogram.place_tiles': {
        const requestedChunk = String(args.chunk ?? state.targetChunk ?? '').trim();
        const pick =
          PHONOGRAM_CHUNKS.find((p) => p.chunk === requestedChunk) ??
          PHONOGRAM_CHUNKS[Math.abs(String(state.word ?? prompt).length) % PHONOGRAM_CHUNKS.length];
        const word = String(args.word ?? state.targetWord ?? pick.word);
        return {
          args: { chunk: pick.chunk, word },
          displayTag: `[mcp: phonogram.place_tiles("${pick.chunk}")]`,
          spokenHint: `These letters work together as one sound team: "${pick.chunk}". Slide it into place and blend the word slowly from left to right!`,
        };
      }

      case 'phonogram.highlight_chunks': {
        const chunks =
          stringArray(args.chunks).length > 0
            ? stringArray(args.chunks)
            : stringArray(state.chunks).length > 0
              ? stringArray(state.chunks)
              : ['ea', 'igh', 'sh'];
        const formatted = chunks.map((c) => `"${c}"`).join(', ');
        return {
          args: { chunks },
          displayTag: `[mcp: phonogram.highlight_chunks(${formatted})]`,
          spokenHint: `Spot the glowing vowel teams and digraphs (${chunks.join(', ')}) before you read the line aloud!`,
        };
      }

      case 'mathbars.ghost_rod': {
        const explicitVal = Math.floor(Number(args.value ?? args.rod));
        const target = Number(state.target ?? 10);
        const current = Number(state.currentSum ?? state.placedSum ?? 7);
        const derived = Number.isFinite(target) && Number.isFinite(current) && target > current ? Math.min(10, Math.max(1, Math.round(target - current))) : 3;
        const value = Number.isFinite(explicitVal) && explicitVal >= 1 && explicitVal <= 10 ? explicitVal : derived;
        return {
          args: { value },
          displayTag: `[mcp: mathbars.ghost_rod(${value})]`,
          spokenHint: `Compare the gap left on the mat with your colored rods — how many more steps do you count up to match the bar?`,
        };
      }

      case 'buglab.step_highlight': {
        const explicitStep = Math.floor(Number(args.step ?? state.bugIndex ?? state.bugStep));
        const step = Number.isFinite(explicitStep) && explicitStep >= 0 ? explicitStep : 2;
        return {
          args: { step },
          displayTag: `[mcp: buglab.step_highlight(${step})]`,
          spokenHint: `Pause the bot right at step ${step + 1} — which way is the arrow pointing before the bot takes that move?`,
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
        const yearTag = year < 0 ? `${Math.abs(year)}_BCE` : `${year}_CE`;
        return {
          args: { era, year, chapter: eraObj.chapter },
          displayTag: `[mcp: timeline.focus_era(${yearTag})]`,
          spokenHint: `Let's travel to ${era} (${yearTag.replace('_', ' ')}). Listen to the chapter card and picture what daily life sounded like there!`,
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
            ? `Great start! Tell me one more detail about what happened during ${eraObj.era}.`
            : eraObj.question;
        return {
          args: { wordCount: words.length, keywordsHit, followUpQuestion },
          displayTag: `[mcp: narration.evaluate_retelling(${words.length}_words)]`,
          spokenHint:
            words.length < 5
              ? `I heard you start your story! ${followUpQuestion}`
              : `Awesome storytelling — you remembered ${keywordsHit.length > 0 ? keywordsHit.join(', ') : 'great details'}! Here is one wonder question: ${followUpQuestion}`,
          followUpQuestion,
        };
      }

      case 'school.stage_submission': {
        const enrollmentId = String(args.enrollmentId ?? ctx.enrollmentId ?? '').trim();
        if (!enrollmentId) {
          return {
            args: { staged: false },
            displayTag: '[mcp: school.stage_submission(no_enrollment)]',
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
            transcript: typeof args.transcript === 'string' ? args.transcript : typeof state.transcript === 'string' ? state.transcript : undefined,
            notes: typeof args.notes === 'string' ? args.notes : undefined,
            artFilename: typeof args.artFilename === 'string' ? args.artFilename : undefined,
          },
          { now: ctx.now }
        );
        if (!res.ok) {
          return {
            args: { enrollmentId, staged: false },
            displayTag: '[mcp: school.stage_submission(skipped)]',
            spokenHint: res.error,
          };
        }
        return {
          args: { enrollmentId, submissionId: res.submissionId ?? null, coinsAwarded: 0 },
          displayTag: `[mcp: school.stage_submission("${res.submissionId ?? 'staged'}")]`,
          spokenHint: 'Your work is tucked neatly into the Parent Review tray — +15 Coins once your Guide checks it!',
        };
      }

      case 'scrunchmap.start_hunt': {
        const idx = Math.abs(Math.floor(Number(state.huntIndex ?? state.round ?? 0))) % SCRUNCHMAP_HUNTS.length;
        const hunt = SCRUNCHMAP_HUNTS[idx];
        const huntPrompt = String(args.prompt ?? hunt.prompt);
        const region = String(args.region ?? hunt.region);
        return {
          args: { prompt: huntPrompt, region, deg: hunt.deg, label: hunt.label },
          displayTag: `[mcp: scrunchmap.start_hunt("${region}")]`,
          spokenHint: huntPrompt,
        };
      }

      case 'compass.set_bearing': {
        const idx = Math.abs(Math.floor(Number(state.huntIndex ?? 0))) % SCRUNCHMAP_HUNTS.length;
        const rawDeg = Number(args.deg ?? state.targetDeg ?? SCRUNCHMAP_HUNTS[idx].deg);
        const deg = Number.isFinite(rawDeg) ? ((Math.round(rawDeg) % 360) + 360) % 360 : 135;
        const label = compassLabel(deg);
        return {
          args: { deg, label },
          displayTag: `[mcp: compass.set_bearing(${deg})]`,
          spokenHint: `Spin your finger along ${label} on your desk map — what coastline or mountain range do you meet first?`,
        };
      }

      case 'planet.query_lore': {
        const topic = String(args.topic ?? state.topic ?? prompt ?? 'world').trim().slice(0, 60) || 'world';
        const low = topic.toLowerCase();
        const matchedKey = Object.keys(PLANET_LORE).find((k) => k !== 'default' && low.includes(k)) ?? 'default';
        const lore = PLANET_LORE[matchedKey];
        return {
          args: { topic, lore },
          displayTag: `[mcp: planet.query_lore("${matchedKey}")]`,
          spokenHint: `${lore} What unusual name would you give this place on your planet?`,
        };
      }

      case 'planet.generate_svg_stamp': {
        const rawKind = String(args.kind ?? state.stampKind ?? 'planet').toLowerCase();
        const kind: 'planet' | 'flora' | 'fauna' =
          rawKind === 'flora' ? 'flora' : rawKind === 'fauna' ? 'fauna' : 'planet';
        const seed = Number.isFinite(Number(args.seed)) ? Math.floor(Number(args.seed)) : Math.floor(ctx.now / 1000) % 997;
        const svg = buildSvgStamp(kind, seed);
        return {
          args: { kind, seed, svg },
          displayTag: `[mcp: planet.generate_svg_stamp("${kind}")]`,
          spokenHint: `I stamped a fresh ${kind} crest onto your Planet Codex! Add two facts about how it survives on your world.`,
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
    const resolved = input.toolName
      ? { toolName: input.toolName.trim(), args: input.args ?? {} }
      : this.parseNaturalCommand(profileId, String(input.commandText ?? ''));

    if (!PARENT_STORE_TOOLS.includes(resolved.toolName as ParentStoreToolName)) {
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
        this.recordAndNotifyParent(profileId, toolName, `[mcp: store.search_catalog("${q}")]`, summary, args, staged.proposal, now);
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
              breakWeeks: Array.isArray(args.breakWeeks) ? args.breakWeeks.map((n) => Number(n)).filter(Number.isFinite) : undefined,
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
          this.recordAndNotifyParent(profileId, toolName, `[mcp: store.enroll("${kitId}")]`, summary, args, staged.proposal, now);
          return { ok: true, proposal: staged.proposal };
        }

        const customCourse = args.customCourse && typeof args.customCourse === 'object' ? (args.customCourse as Record<string, unknown>) : null;
        let courseId = typeof args.courseId === 'string' ? args.courseId.trim() : '';
        if (!courseId && typeof args.title === 'string') {
          courseId = findCatalogCourseByTitle(this.deps.sqlite, args.title)?.id ?? '';
        }
        if (!courseId && !customCourse) {
          return { ok: false, error: 'Specify a catalog courseId, course title, kitId, or customCourse to stage enrollment' };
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
        this.recordAndNotifyParent(profileId, toolName, `[mcp: store.enroll("${label}")]`, summary, args, staged.proposal, now);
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
        this.recordAndNotifyParent(profileId, toolName, `[mcp: store.unenroll("${found.slug}")]`, summary, args, staged.proposal, now);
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
          `[mcp: store.parse_curriculum_plan]`,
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
        const weeks = [...new Set(weeksRaw.map((w) => Math.floor(Number(w))).filter((w) => Number.isFinite(w) && w >= 1 && w <= 60))];
        if (weeks.length === 0) return { ok: false, error: 'Pick at least one week number (1–41) to update' };
        const isBreakWeek = args.isBreakWeek !== false;
        const reason = typeof args.reason === 'string' ? args.reason : typeof args.breakReason === 'string' ? args.breakReason : 'Family break';
        const actions: CurriculumAction[] = weeks.map((weekNumber) => ({ kind: 'set_break', weekNumber, isBreakWeek, reason }));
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
        this.recordAndNotifyParent(profileId, toolName, `[mcp: schedule.set_break(${weeks.join(',')})]`, summary, args, staged.proposal, now);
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
        this.recordAndNotifyParent(profileId, toolName, '[mcp: schedule.balance_days()]', summary, args, staged.proposal, now);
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
        this.recordAndNotifyParent(profileId, toolName, '[mcp: schedule.queue_projects]', summary, args, staged.proposal, now);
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
        this.recordAndNotifyParent(profileId, toolName, '[mcp: curriculum.analyze_telemetry()]', summary, args, staged.proposal, now);
        return { ok: true, proposal: staged.proposal, data: { telemetry } };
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
    recordMcpAudit(this.deps.sqlite, {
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
  private parseNaturalCommand(profileId: string, commandText: string): { toolName: string; args: Record<string, unknown> } {
    const raw = commandText.trim();
    const low = raw.toLowerCase();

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
          reason: reasonMatch?.[1]?.trim() || (/winter|christmas/i.test(low) ? 'Winter break' : /spring/i.test(low) ? 'Spring break' : 'Family break'),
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
      const order = mentioned.length >= 2 && mentioned[0].idx !== -1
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
      const target = raw.replace(/^.*?\b(enroll|add)\b\s*/i, '').replace(/\bon\s+(mon|tue|wed|thu|fri).*$/i, '').trim();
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
