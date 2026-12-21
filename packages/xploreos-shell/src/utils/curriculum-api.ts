import type {
  CanvasMcpCommand,
  CanvasStateSnapshot,
  CatalogCourseTemplate,
  CatalogKitTemplate,
  ChildAcademicPlan,
  ChildCourseEnrollment,
  DailyAssignmentStatus,
  DailyBatchedAssignment,
  DictationState,
  McpAuditEntry,
  PdfImportResult,
  ScheduleMutationDiff,
  VisualTheme,
} from '@xploreos/shared';
import { AGENT_HTTP, agentFetch } from './api';

// ============================================================
// XploreOS v0.7 Curriculum + Compass MCP API client (loopback :4000)
// Shared by the shell desk (DailyChecklist, CompassCoPilotBar, curriculum
// windows) and the in-shell Parent Mode curriculum store.
// Every helper resolves (never throws) with `{ ok: false, error }` on failure.
// ============================================================

/** Shared props every built-in curriculum window (Phonogram, Chronicle, ScrunchMap, Maker Quest) receives. */
export interface CurriculumAppWindowProps {
  visualTheme: VisualTheme;
  aiDisplayName?: string;
  profileId?: string;
  enrollmentId?: string | null;
  mcpCommand?: CanvasMcpCommand | null;
  mcpLive?: boolean;
  dictation?: DictationState;
  onDictationTranscript?: (text: string, transcriptId?: string, preferredTarget?: HTMLElement | null) => void;
  onCoinsUpdated?: (newBalance: number, delta: number, note?: string) => void;
  onCurriculumUpdated?: () => void;
  onOpenApp?: (slug: string, initialDraft?: { title?: string; body?: string }) => void;
  onNotify: (msg: string) => void;
}

/** Built-in shell curriculum windows rendered natively (not iframes). */
export const BUILTIN_CURRICULUM_APP_SLUGS = [
  'phonogram-chunk-studio',
  'ancient-chronicle',
  'scrunchmap-caller',
  'maker-quest-snap',
] as const;
export type BuiltinCurriculumAppSlug = (typeof BUILTIN_CURRICULUM_APP_SLUGS)[number];

export function isBuiltinCurriculumAppSlug(slug: string | null | undefined): slug is BuiltinCurriculumAppSlug {
  return Boolean(slug) && (BUILTIN_CURRICULUM_APP_SLUGS as readonly string[]).includes(slug as string);
}

export const CURRICULUM_APP_TITLES: Record<string, string> = {
  'phonogram-chunk-studio': 'Phonogram & Chunk Studio',
  'ancient-chronicle': 'Ancient Chronicle',
  'scrunchmap-caller': 'ScrunchMap Radio Caller',
  'maker-quest-snap': 'Maker Quest Snap',
  'luk-logic-deck': 'Symmetry Deck 12',
  'wrap-ups-drill': 'Wrap-Ups Drill',
};

// ------------------------------------------------------------
// Internal fetch helpers
// ------------------------------------------------------------

type Json = Record<string, unknown>;

async function readJsonSafe(res: Response): Promise<Json> {
  try {
    const parsed = (await res.json()) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Json) : {};
  } catch {
    return {};
  }
}

function errorFrom(json: Json, fallback: string): string {
  return typeof json.error === 'string' && json.error ? json.error : fallback;
}

async function kidRequest<T extends Json>(
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
  fallbackError = 'XploreOS could not reach the learning service.'
): Promise<({ ok: true } & T) | { ok: false; error: string; offline?: boolean }> {
  try {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(body);
    }
    const res = await agentFetch(`${AGENT_HTTP}${path}`, init);
    const json = await readJsonSafe(res);
    if (!res.ok || json.ok === false) {
      return { ok: false, error: errorFrom(json, fallbackError) };
    }
    return { ...(json as T), ok: true };
  } catch {
    return { ok: false, error: fallbackError, offline: true };
  }
}

type ParentResult<T> = ({ ok: true; error?: undefined } & T) | ({ ok: false; error: string } & Partial<T>);

async function parentRequest<T extends Json>(
  token: string,
  path: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
  fallbackError = 'Request failed',
  timeoutMs?: number
): Promise<ParentResult<T>> {
  try {
    const headers: Record<string, string> = { 'X-Parent-Token': token };
    // Bodyless GET/DELETE omit Content-Type so Fastify never rejects an empty JSON body.
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const init: RequestInit = {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    };
    if (timeoutMs && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      init.signal = AbortSignal.timeout(timeoutMs);
    }
    const res = await agentFetch(`${AGENT_HTTP}/api/kid/parent/curriculum${path}`, init);
    const json = await readJsonSafe(res);
    if (!res.ok || json.ok === false) {
      return { ...(json as Partial<T>), ok: false, error: errorFrom(json, fallbackError) } as ParentResult<T>;
    }
    return { ...(json as T), ok: true } as ParentResult<T>;
  } catch {
    return { ok: false, error: 'XploreOS could not reach the curriculum service.' } as ParentResult<T>;
  }
}

function query(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    sp.set(key, String(value));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

// ------------------------------------------------------------
// Kid helpers (loopback, signed-in child via x-xplore-profile)
// ------------------------------------------------------------

export interface KidCurriculumToday {
  ok: boolean;
  profileId?: string;
  weekNumber: number;
  weekLabel: string;
  isBreakWeek: boolean;
  assignments: DailyBatchedAssignment[];
  mcpLive: boolean;
  offline?: boolean;
  error?: string;
}

export async function fetchKidCurriculumToday(): Promise<KidCurriculumToday> {
  const res = await kidRequest<Json>('/api/kid/curriculum/today', 'GET');
  if (!res.ok) {
    return {
      ok: false,
      weekNumber: 0,
      weekLabel: '',
      isBreakWeek: false,
      assignments: [],
      mcpLive: false,
      offline: res.offline ?? true,
      error: res.error,
    };
  }
  return {
    ok: true,
    profileId: typeof res.profileId === 'string' ? res.profileId : undefined,
    weekNumber: typeof res.weekNumber === 'number' ? res.weekNumber : 0,
    weekLabel: typeof res.weekLabel === 'string' ? res.weekLabel : '',
    isBreakWeek: Boolean(res.isBreakWeek),
    assignments: Array.isArray(res.assignments) ? (res.assignments as DailyBatchedAssignment[]) : [],
    mcpLive: Boolean(res.mcpLive),
  };
}

export interface KidCurriculumProgressPayload {
  enrollmentId: string;
  unitsDelta?: number;
  unitNumber?: number;
  status?: DailyAssignmentStatus;
  notes?: string;
  transcript?: string;
  artFilename?: string;
}

export interface KidCurriculumProgressResult {
  ok: boolean;
  assignment?: DailyBatchedAssignment;
  coinsAwarded?: number;
  balance?: number;
  submissionId?: string;
  error?: string;
  offline?: boolean;
}

export async function postKidCurriculumProgress(
  payload: KidCurriculumProgressPayload
): Promise<KidCurriculumProgressResult> {
  const res = await kidRequest<Json>('/api/kid/curriculum/progress', 'POST', payload, 'XploreOS could not save that progress yet.');
  if (!res.ok) return { ok: false, error: res.error, offline: res.offline };
  return {
    ok: true,
    assignment: res.assignment as DailyBatchedAssignment | undefined,
    coinsAwarded: typeof res.coinsAwarded === 'number' ? res.coinsAwarded : 0,
    balance: typeof res.balance === 'number' ? res.balance : undefined,
    submissionId: typeof res.submissionId === 'string' ? res.submissionId : undefined,
  };
}

export async function postKidCanvasState(snapshot: CanvasStateSnapshot): Promise<{ ok: boolean; error?: string }> {
  const res = await kidRequest<Json>('/api/kid/mcp/canvas-state', 'POST', {
    ...snapshot,
    updatedAt: snapshot.updatedAt || new Date().toISOString(),
  });
  return res.ok ? { ok: true } : { ok: false, error: res.error };
}

export interface KidMcpAskPayload {
  appSlug: string;
  prompt?: string;
  nudge?: boolean;
  hintAttemptCount?: number;
  state?: Record<string, unknown>;
  enrollmentId?: string;
}

export interface KidMcpAskResult {
  ok: boolean;
  mode?: 'live' | 'offline_deterministic';
  command?: CanvasMcpCommand;
  spokenHint?: string;
  followUpQuestion?: string;
  error?: string;
}

const LOCAL_SOCRATIC_HINTS: Record<string, { toolName: string; args: Record<string, unknown>; hint: string }> = {
  'luk-logic-deck': {
    toolName: 'luk.inspect_mismatches',
    args: {},
    hint: 'Pick one tile and look at its corners. What happens if it turns one quarter-step?',
  },
  'phonogram-chunk-studio': {
    toolName: 'phonogram.highlight_chunks',
    args: {},
    hint: 'Say the word slowly. Which sound team do you hear in the middle?',
  },
  'ancient-chronicle': {
    toolName: 'timeline.focus_era',
    args: {},
    hint: 'Who was the leader in this chapter? What is one thing they built or changed?',
  },
  'scrunchmap-caller': {
    toolName: 'compass.set_bearing',
    args: {},
    hint: 'Find north on your map first. Which way would you turn to head toward the sea?',
  },
  'maker-quest-snap': {
    toolName: 'planet.query_lore',
    args: {},
    hint: 'Look at what you made. What is one part you could explain to a grown-up?',
  },
  'wrap-ups-drill': {
    toolName: 'mathbars.ghost_rod',
    args: {},
    hint: 'Start with the bigger number. How many more steps do you need to count on?',
  },
  'clockwork-bug-bot': {
    toolName: 'buglab.step_highlight',
    args: {},
    hint: 'Walk the bot one step at a time. Where does it go a different way than you planned?',
  },
  'story-writer': {
    toolName: 'writer.insert_margin_seed',
    args: {
      question: 'What surprising sound or sight could your character notice next?',
      wordBank: ['suddenly', 'whispered', 'glowing'],
    },
    hint: 'What surprising sound or sight could your character notice next?',
  },
};

/** Deterministic, spoiler-free local tutor hint used when the agent itself is unreachable. */
export function buildLocalCoPilotCommand(appSlug: string, prompt?: string): CanvasMcpCommand {
  const preset = LOCAL_SOCRATIC_HINTS[appSlug] ?? {
    toolName: 'canvas.get_state',
    args: {},
    hint: 'Tell me what you tried so far. What is the very next small step?',
  };
  const now = new Date().toISOString();
  void prompt;
  return {
    commandId: `local-${appSlug}-${Date.now().toString(36)}`,
    appSlug,
    toolName: preset.toolName,
    args: preset.args,
    spokenHint: preset.hint,
    displayTag: `[mcp: ${preset.toolName}()]`,
    createdAt: now,
  };
}

export async function askKidMcpCoPilot(payload: KidMcpAskPayload): Promise<KidMcpAskResult> {
  const enrichedPayload: KidMcpAskPayload =
    typeof payload.hintAttemptCount === 'number'
      ? {
          ...payload,
          state: {
            ...(payload.state ?? {}),
            hintAttemptCount: payload.hintAttemptCount,
          },
        }
      : payload;
  const res = await kidRequest<Json>('/api/kid/mcp/ask', 'POST', enrichedPayload, 'Compass is resting right now.');
  if (!res.ok) {
    // Offline-first: the agent is unreachable, so answer with a deterministic local Socratic hint.
    const command = buildLocalCoPilotCommand(payload.appSlug, payload.prompt);
    return {
      ok: true,
      mode: 'offline_deterministic',
      command,
      spokenHint: command.spokenHint,
      error: res.error,
    };
  }
  const command = res.command as CanvasMcpCommand | undefined;
  return {
    ok: true,
    mode: res.mode === 'live' ? 'live' : 'offline_deterministic',
    command,
    spokenHint: typeof res.spokenHint === 'string' ? res.spokenHint : command?.spokenHint,
    followUpQuestion: typeof res.followUpQuestion === 'string' ? res.followUpQuestion : undefined,
  };
}

// ------------------------------------------------------------
// Parent-token-gated helpers (mirrored :4000 /api/kid/parent/curriculum/*)
// ------------------------------------------------------------

export interface ParentCurriculumCatalogPayload extends Json {
  kits: CatalogKitTemplate[];
  courses: CatalogCourseTemplate[];
}

export interface ParentCurriculumPlanPayload extends Json {
  plan: ChildAcademicPlan | null;
  pendingProposal: ScheduleMutationDiff | null;
  audit: McpAuditEntry[];
}

export interface ParentCurriculumPlanMutationPayload extends Json {
  plan: ChildAcademicPlan;
  enrollment?: ChildCourseEnrollment;
}

export interface ParentCurriculumImportPayload extends Json {
  importResult: PdfImportResult;
}

export interface ParentCurriculumProposalPayload extends Json {
  proposal: ScheduleMutationDiff;
  plan?: ChildAcademicPlan;
}

export function fetchParentCurriculumCatalog(
  token: string,
  params?: { subject?: string; grade?: string; q?: string }
): Promise<ParentResult<ParentCurriculumCatalogPayload>> {
  return parentRequest<ParentCurriculumCatalogPayload>(
    token,
    `/catalog${query({ subject: params?.subject, grade: params?.grade, q: params?.q })}`,
    'GET',
    undefined,
    'Could not load the curriculum store'
  );
}

export function fetchParentCurriculumPlan(
  token: string,
  profileId?: string,
  week?: number
): Promise<ParentResult<ParentCurriculumPlanPayload>> {
  return parentRequest<ParentCurriculumPlanPayload>(
    token,
    `/plan${query({ profileId, week })}`,
    'GET',
    undefined,
    'Could not load the school plan'
  );
}

export function enrollParentCurriculumKit(
  token: string,
  kitId: string,
  payload: { profileId?: string; startDate?: string; breakWeeks?: number[] }
): Promise<ParentResult<ParentCurriculumPlanMutationPayload>> {
  return parentRequest<ParentCurriculumPlanMutationPayload>(
    token,
    `/kits/${encodeURIComponent(kitId)}/enroll`,
    'POST',
    payload,
    'Could not enroll that kit'
  );
}

export function enrollParentCurriculumCourse(
  token: string,
  payload: Record<string, unknown>
): Promise<ParentResult<ParentCurriculumPlanMutationPayload>> {
  return parentRequest<ParentCurriculumPlanMutationPayload>(token, '/enroll', 'POST', payload, 'Could not add that course');
}

export function updateParentCurriculumEnrollment(
  token: string,
  id: string,
  payload: Record<string, unknown>
): Promise<ParentResult<ParentCurriculumPlanMutationPayload>> {
  return parentRequest<ParentCurriculumPlanMutationPayload>(
    token,
    `/enrollments/${encodeURIComponent(id)}`,
    'PATCH',
    payload,
    'Could not update that course'
  );
}

export function deleteParentCurriculumEnrollment(
  token: string,
  id: string,
  profileId?: string
): Promise<ParentResult<ParentCurriculumPlanMutationPayload>> {
  return parentRequest<ParentCurriculumPlanMutationPayload>(
    token,
    `/enrollments/${encodeURIComponent(id)}${query({ profileId })}`,
    'DELETE',
    undefined,
    'Could not remove that course'
  );
}

export function toggleParentCurriculumBreakWeek(
  token: string,
  weekNumber: number,
  payload: { profileId?: string; isBreakWeek: boolean; breakReason?: string }
): Promise<ParentResult<ParentCurriculumPlanMutationPayload>> {
  return parentRequest<ParentCurriculumPlanMutationPayload>(
    token,
    `/weeks/${encodeURIComponent(String(weekNumber))}/break`,
    'POST',
    payload,
    'Could not update that week'
  );
}

export function importParentCurriculumPdf(
  token: string,
  payload: { profileId?: string; filename?: string; pdfBase64?: string; useBundledFixture?: boolean }
): Promise<ParentResult<ParentCurriculumImportPayload>> {
  return parentRequest<ParentCurriculumImportPayload>(
    token,
    '/import-pdf',
    'POST',
    payload,
    'Could not read that curriculum PDF',
    45_000
  );
}

export function proposeParentCurriculumMcp(
  token: string,
  payload: { profileId?: string; commandText?: string; toolName?: string; args?: Record<string, unknown> }
): Promise<ParentResult<ParentCurriculumProposalPayload>> {
  return parentRequest<ParentCurriculumProposalPayload>(
    token,
    '/mcp/propose',
    'POST',
    payload,
    'Compass could not draft that schedule change',
    45_000
  );
}

export function applyParentCurriculumProposal(
  token: string,
  proposalId: string
): Promise<ParentResult<ParentCurriculumProposalPayload>> {
  return parentRequest<ParentCurriculumProposalPayload>(
    token,
    `/mcp/proposals/${encodeURIComponent(proposalId)}/apply`,
    'POST',
    {},
    'Could not apply that change'
  );
}

export function cancelParentCurriculumProposal(
  token: string,
  proposalId: string
): Promise<ParentResult<ParentCurriculumProposalPayload>> {
  return parentRequest<ParentCurriculumProposalPayload>(
    token,
    `/mcp/proposals/${encodeURIComponent(proposalId)}/cancel`,
    'POST',
    {},
    'Could not cancel that change'
  );
}
