import type {
  CatalogCourseTemplate,
  CatalogKitTemplate,
  ChildAcademicPlan,
  ChildCourseEnrollment,
  CurriculumDeliveryMode,
  CurriculumSubject,
  CurriculumWeekday,
  McpAuditEntry,
  PdfImportResult,
  ScheduleMutationDiff,
} from '@xploreos/shared';
import { apiRequest } from '../api';

/* ============================================================================
 * Parent Gateway (:8443) Curriculum Store, 41-Week Pacing & MCP Proposal API
 * ============================================================================ */

const BASE = '/api/admin/curriculum';

export const FIRST_GRADE_KIT_ID = 'kit-first-grade-2026';

export interface CurriculumCatalogResponse {
  ok: boolean;
  kits: CatalogKitTemplate[];
  courses: CatalogCourseTemplate[];
}

export interface CurriculumPlanResponse {
  ok: boolean;
  plan: ChildAcademicPlan | null;
  pendingProposal: ScheduleMutationDiff | null;
  audit: McpAuditEntry[];
}

export interface CurriculumPlanMutationResponse {
  ok: boolean;
  plan: ChildAcademicPlan | null;
  enrollment?: ChildCourseEnrollment;
}

export interface CurriculumCustomCourseInput {
  title: string;
  subject: CurriculumSubject;
  totalUnits: number | null;
  unitLabel: string;
  deliveryMode: CurriculumDeliveryMode;
  pacingModel?: 'finite_units' | 'unlimited_skill' | 'sequential_project';
  publisherHint?: string;
}

export interface CurriculumEnrollInput {
  profileId: string;
  courseId?: string;
  customCourse?: CurriculumCustomCourseInput;
  weeklyPace?: number;
  weekdays?: CurriculumWeekday[];
  rewardCoins?: number;
}

export interface CurriculumEnrollmentPatch {
  profileId?: string;
  weeklyPace?: number;
  weekdays?: CurriculumWeekday[];
  rewardCoins?: number;
  active?: boolean;
  projectOrder?: number;
  completedUnits?: number;
}

export interface CurriculumProposeInput {
  profileId: string;
  commandText?: string;
  toolName?: string;
  args?: Record<string, unknown>;
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    sp.set(key, String(value));
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export async function fetchCurriculumCatalog(params?: {
  subject?: string;
  grade?: string;
  q?: string;
}): Promise<CurriculumCatalogResponse> {
  const raw = await apiRequest<Partial<CurriculumCatalogResponse>>(
    `${BASE}/catalog${qs({ subject: params?.subject, grade: params?.grade, q: params?.q })}`
  );
  return {
    ok: raw.ok !== false,
    kits: Array.isArray(raw.kits) ? raw.kits : [],
    courses: Array.isArray(raw.courses) ? raw.courses : [],
  };
}

export async function fetchCurriculumPlan(
  profileId: string,
  week?: number
): Promise<CurriculumPlanResponse> {
  const raw = await apiRequest<Partial<CurriculumPlanResponse>>(
    `${BASE}/plan${qs({ profileId, week })}`
  );
  return {
    ok: raw.ok !== false,
    plan: raw.plan ?? null,
    pendingProposal: raw.pendingProposal ?? null,
    audit: Array.isArray(raw.audit) ? raw.audit : [],
  };
}

export async function enrollCurriculumKit(
  kitId: string,
  payload: { profileId: string; startDate?: string; breakWeeks?: number[] }
): Promise<CurriculumPlanMutationResponse> {
  const raw = await apiRequest<Partial<CurriculumPlanMutationResponse>>(
    `${BASE}/kits/${encodeURIComponent(kitId)}/enroll`,
    { method: 'POST', body: JSON.stringify(payload) }
  );
  return { ok: raw.ok !== false, plan: raw.plan ?? null };
}

export async function enrollCurriculumCourse(
  payload: CurriculumEnrollInput
): Promise<CurriculumPlanMutationResponse> {
  const raw = await apiRequest<Partial<CurriculumPlanMutationResponse>>(`${BASE}/enroll`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { ok: raw.ok !== false, plan: raw.plan ?? null, enrollment: raw.enrollment };
}

export async function updateCurriculumEnrollment(
  enrollmentId: string,
  patch: CurriculumEnrollmentPatch
): Promise<CurriculumPlanMutationResponse> {
  const raw = await apiRequest<Partial<CurriculumPlanMutationResponse>>(
    `${BASE}/enrollments/${encodeURIComponent(enrollmentId)}`,
    { method: 'PATCH', body: JSON.stringify(patch) }
  );
  return { ok: raw.ok !== false, plan: raw.plan ?? null, enrollment: raw.enrollment };
}

export async function deleteCurriculumEnrollment(
  enrollmentId: string,
  profileId: string
): Promise<CurriculumPlanMutationResponse> {
  const raw = await apiRequest<Partial<CurriculumPlanMutationResponse>>(
    `${BASE}/enrollments/${encodeURIComponent(enrollmentId)}${qs({ profileId })}`,
    { method: 'DELETE' }
  );
  return { ok: raw.ok !== false, plan: raw.plan ?? null };
}

export async function setCurriculumBreakWeek(
  weekNumber: number,
  payload: { profileId: string; isBreakWeek: boolean; breakReason?: string }
): Promise<CurriculumPlanMutationResponse> {
  const raw = await apiRequest<Partial<CurriculumPlanMutationResponse>>(
    `${BASE}/weeks/${encodeURIComponent(String(weekNumber))}/break`,
    { method: 'POST', body: JSON.stringify(payload) }
  );
  return { ok: raw.ok !== false, plan: raw.plan ?? null };
}

export async function importCurriculumPdf(payload: {
  profileId: string;
  filename?: string;
  pdfBase64?: string;
  useBundledFixture?: boolean;
}): Promise<{ ok: boolean; importResult: PdfImportResult | null }> {
  const raw = await apiRequest<{ ok?: boolean; importResult?: PdfImportResult }>(
    `${BASE}/import-pdf`,
    { method: 'POST', body: JSON.stringify(payload) }
  );
  return { ok: raw.ok !== false, importResult: raw.importResult ?? null };
}

export async function proposeCurriculumMcp(
  payload: CurriculumProposeInput
): Promise<{ ok: boolean; proposal: ScheduleMutationDiff | null }> {
  const raw = await apiRequest<{ ok?: boolean; proposal?: ScheduleMutationDiff }>(
    `${BASE}/mcp/propose`,
    { method: 'POST', body: JSON.stringify(payload) }
  );
  return { ok: raw.ok !== false, proposal: raw.proposal ?? null };
}

export async function applyCurriculumProposal(
  proposalId: string
): Promise<{ ok: boolean; proposal: ScheduleMutationDiff | null; plan: ChildAcademicPlan | null }> {
  const raw = await apiRequest<{
    ok?: boolean;
    proposal?: ScheduleMutationDiff;
    plan?: ChildAcademicPlan;
  }>(`${BASE}/mcp/proposals/${encodeURIComponent(proposalId)}/apply`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return { ok: raw.ok !== false, proposal: raw.proposal ?? null, plan: raw.plan ?? null };
}

export async function cancelCurriculumProposal(
  proposalId: string
): Promise<{ ok: boolean; proposal: ScheduleMutationDiff | null }> {
  const raw = await apiRequest<{ ok?: boolean; proposal?: ScheduleMutationDiff }>(
    `${BASE}/mcp/proposals/${encodeURIComponent(proposalId)}/cancel`,
    { method: 'POST', body: JSON.stringify({}) }
  );
  return { ok: raw.ok !== false, proposal: raw.proposal ?? null };
}

/** Persist the values chosen in `CourseEnrollSheet` (add catalog course, custom book/kit, or edit). */
export async function saveEnrollSheetValues(params: {
  profileId: string;
  mode: 'add' | 'edit' | 'custom';
  courseId?: string;
  enrollmentId?: string;
  values: {
    weeklyPace: number;
    weekdays: CurriculumWeekday[];
    rewardCoins: number;
    customCourse?: CurriculumCustomCourseInput;
  };
}): Promise<CurriculumPlanMutationResponse> {
  const { profileId, mode, courseId, enrollmentId, values } = params;
  if (mode === 'edit' && enrollmentId) {
    return updateCurriculumEnrollment(enrollmentId, {
      profileId,
      weeklyPace: values.weeklyPace,
      weekdays: values.weekdays,
      rewardCoins: values.rewardCoins,
    });
  }
  return enrollCurriculumCourse({
    profileId,
    courseId: mode === 'custom' ? undefined : courseId,
    customCourse: mode === 'custom' ? values.customCourse : undefined,
    weeklyPace: values.weeklyPace,
    weekdays: values.weekdays,
    rewardCoins: values.rewardCoins,
  });
}

/** Read a picked `.pdf` File as a bare base64 string (no `data:` prefix). */
export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

/* ============================================================================
 * Lightweight cross-component stores (Store ↔ Pacing ↔ CommandPill)
 * ============================================================================ */

export interface StagedProposalState {
  proposal: ScheduleMutationDiff | null;
  source: 'pdf' | 'balance' | 'command' | 'server' | null;
}

let stagedState: StagedProposalState = { proposal: null, source: null };
const stagedListeners = new Set<() => void>();

export function getStagedProposal(): StagedProposalState {
  return stagedState;
}

export function setStagedProposal(
  proposal: ScheduleMutationDiff | null,
  source: StagedProposalState['source'] = null
): void {
  const next = proposal && proposal.status === 'pending' ? proposal : null;
  if (next?.proposalId === stagedState.proposal?.proposalId && next === stagedState.proposal) return;
  stagedState = { proposal: next, source: next ? source : null };
  stagedListeners.forEach((fn) => fn());
}

export function subscribeStagedProposal(listener: () => void): () => void {
  stagedListeners.add(listener);
  return () => {
    stagedListeners.delete(listener);
  };
}

type PlanListener = (profileId: string, plan: ChildAcademicPlan | null) => void;
const planListeners = new Set<PlanListener>();

/** Broadcast a fresh plan (after enroll / break / apply) so every open view re-renders. */
export function publishCurriculumPlan(profileId: string, plan: ChildAcademicPlan | null): void {
  planListeners.forEach((fn) => fn(profileId, plan));
}

export function subscribeCurriculumPlan(listener: PlanListener): () => void {
  planListeners.add(listener);
  return () => {
    planListeners.delete(listener);
  };
}

/* ============================================================================
 * Presentation helpers shared by Store, Sheet & Pacing
 * ============================================================================ */

export const WEEKDAY_LABELS: Record<CurriculumWeekday, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
};

export const WEEKDAY_ORDER: readonly CurriculumWeekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];

export function formatWeeklyPace(pace: number): string {
  if (!Number.isFinite(pace) || pace <= 0) return 'As needed';
  if (pace < 1) {
    const perMonth = Math.round(pace * 4);
    return perMonth <= 1 ? '1/month' : `${perMonth}/month`;
  }
  return `${Number.isInteger(pace) ? pace : pace.toFixed(1)}/wk`;
}

export function formatUnits(totalUnits: number | null, unitLabel: string): string {
  if (totalUnits === null || totalUnits === undefined) return 'Unlimited';
  return `${totalUnits} ${unitLabel}`;
}

export function deliveryBadge(mode: CurriculumDeliveryMode): {
  label: string;
  tone: 'emerald' | 'amber' | 'purple';
} {
  if (mode === 'hybrid_companion') return { label: 'HYBRID', tone: 'amber' };
  if (mode === 'maker_quest') return { label: 'MAKER', tone: 'purple' };
  return { label: 'OS APP', tone: 'emerald' };
}

export function formatWeekStart(iso: string | undefined | null): string {
  if (!iso) return '';
  const datePart = iso.slice(0, 10);
  const [y, m, d] = datePart.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return iso;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** Strip any leading `mcp:` so callers can render a consistent `+ mcp: …` prefix. */
export function normalizeMcpCall(call: string): string {
  return call.replace(/^\s*\+?\s*(\[\s*)?mcp:\s*/i, '').replace(/\]\s*$/, '').trim();
}

export function isFridayProject(enrollment: ChildCourseEnrollment): boolean {
  return (
    enrollment.projectSlot === 'friday-craft' || enrollment.pacingModel === 'sequential_project'
  );
}
