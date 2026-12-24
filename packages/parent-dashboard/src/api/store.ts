import type {
  AdminEducationCenterState,
  AllowedSkillChip,
  CompassQuickRuleId,
  CompassSamplePreviewResult,
  EducationGradeBand,
  EducationSubjectSlug,
  RewardRedemption,
  RewardStoreCategory,
  RewardStoreItem,
  RewardStoreSnapshot,
  SubjectCompassCuration,
  WorksheetAdminDetail,
} from '@xploreos/shared';
import { apiRequest } from './core';

export async function fetchAdminStore(profileId?: string): Promise<RewardStoreSnapshot> {
  const qs = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
  const res = await apiRequest<{
    ok?: boolean;
    items?: RewardStoreItem[];
    redemptions?: RewardRedemption[];
    pendingCount?: number;
  }>(`/api/admin/store${qs}`);
  return {
    items: Array.isArray(res.items) ? res.items : [],
    redemptions: Array.isArray(res.redemptions) ? res.redemptions : [],
    pendingCount: Number(res.pendingCount ?? 0),
  };
}

export async function createAdminStoreItem(payload: {
  title: string;
  description?: string;
  priceCoins: number;
  category: RewardStoreCategory;
  icon?: string;
  repeatable?: boolean;
}) {
  return apiRequest<{ ok?: boolean; item?: RewardStoreItem }>('/api/admin/store/items', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminStoreItem(
  id: string,
  patch: Partial<{
    title: string;
    description: string;
    priceCoins: number;
    category: RewardStoreCategory;
    icon: string;
    active: boolean;
    repeatable: boolean;
  }>
) {
  return apiRequest<{ ok?: boolean; item?: RewardStoreItem }>(
    `/api/admin/store/items/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
}

export async function deleteAdminStoreItem(id: string) {
  return apiRequest<{ ok?: boolean; deletedId?: string }>(
    `/api/admin/store/items/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
}

export async function resolveAdminStoreRedemption(id: string, action: 'fulfill' | 'refund') {
  return apiRequest<{ ok?: boolean; redemption?: RewardRedemption; balance?: number }>(
    `/api/admin/store/redemptions/${encodeURIComponent(id)}`,
    {
      method: 'POST',
      body: JSON.stringify({ action }),
    }
  );
}


/* ============================================================================
 * XploreOS v0.9 — Education Center Admin API (:8443 /api/admin/education-center)
 * ============================================================================ */

export interface UpdateEducationGradesPayload {
  grades: Array<{
    gradeBand: EducationGradeBand;
    enabled: boolean;
    isPrimary?: boolean;
    labelTag?: 'Core' | 'Stretch' | 'Review';
  }>;
  globalCompassNotes?: string;
  dailyBonusMaxCount?: number;
  bonusCoinsPerSheet?: number;
}

export interface UpdateSubjectCurationPayload {
  enabled?: boolean;
  allowKidPractice?: boolean;
  quickRules?: CompassQuickRuleId[];
  compassInstructions?: string;
  allowedSkillChips?: AllowedSkillChip[];
  rigorTier?: 'core' | 'honors';
}

export interface PreviewCompassSamplePayload {
  gradeBand: EducationGradeBand;
  subject: EducationSubjectSlug;
  quickRules?: CompassQuickRuleId[];
  compassInstructions?: string;
}

export interface SeedStarterOerPayload {
  blueprintCode?: string;
  gradeBand?: EducationGradeBand;
  delivery?: 'assign_today' | 'pin_practice_shelf' | 'save_library';
  enrollSpine?: boolean;
}

function unwrapEducationCenterState(
  raw: Partial<AdminEducationCenterState> & { state?: AdminEducationCenterState }
): AdminEducationCenterState {
  const s = (raw.state ?? raw) as Partial<AdminEducationCenterState>;
  return {
    childId: String(s.childId ?? ''),
    grades: Array.isArray(s.grades) ? s.grades : [],
    curationsByGrade:
      s.curationsByGrade && typeof s.curationsByGrade === 'object' ? s.curationsByGrade : {},
    practiceQuota: s.practiceQuota ?? {
      dateKey: new Date().toISOString().slice(0, 10),
      bonusEarnedCount: 0,
      dailyBonusMaxCount: 2,
      bonusCoinsPerSheet: 5,
      remainingBonusSheets: 2,
    },
    recentPracticeFeed: Array.isArray(s.recentPracticeFeed) ? s.recentPracticeFeed : [],
    starterOerCatalog: Array.isArray(s.starterOerCatalog) ? s.starterOerCatalog : [],
    globalCompassNotes: typeof s.globalCompassNotes === 'string' ? s.globalCompassNotes : '',
  };
}

export async function fetchAdminEducationCenter(
  childId: string
): Promise<AdminEducationCenterState> {
  const raw = await apiRequest<
    Partial<AdminEducationCenterState> & { ok?: boolean; state?: AdminEducationCenterState }
  >(`/api/admin/education-center/${encodeURIComponent(childId)}`);
  return unwrapEducationCenterState(raw);
}

export async function updateAdminEducationGrades(
  childId: string,
  payload: UpdateEducationGradesPayload
): Promise<AdminEducationCenterState> {
  const raw = await apiRequest<
    Partial<AdminEducationCenterState> & { ok?: boolean; state?: AdminEducationCenterState }
  >(`/api/admin/education-center/${encodeURIComponent(childId)}/grades`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  const next = unwrapEducationCenterState(raw);
  publishEducationCenterState(childId, next);
  return next;
}

export async function updateAdminSubjectCuration(
  childId: string,
  gradeBand: EducationGradeBand,
  subject: EducationSubjectSlug,
  payload: UpdateSubjectCurationPayload
): Promise<{ curation: SubjectCompassCuration; state: AdminEducationCenterState }> {
  const raw = await apiRequest<{
    ok?: boolean;
    curation: SubjectCompassCuration;
    state?: AdminEducationCenterState;
  }>(
    `/api/admin/education-center/${encodeURIComponent(childId)}/subjects/${encodeURIComponent(
      gradeBand
    )}/${encodeURIComponent(subject)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
  const state = unwrapEducationCenterState(raw.state ?? {});
  publishEducationCenterState(childId, state);
  return { curation: raw.curation, state };
}

export async function previewCompassSample(
  childId: string,
  payload: PreviewCompassSamplePayload
): Promise<CompassSamplePreviewResult> {
  const raw = await apiRequest<{
    ok?: boolean;
    preview?: CompassSamplePreviewResult;
  }>(`/api/admin/education-center/${encodeURIComponent(childId)}/preview-sample`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (raw.preview) return raw.preview;
  throw new Error('Unexpected Compass sample preview response.');
}

export async function seedStarterOerWorksheet(
  childId: string,
  payload: SeedStarterOerPayload
): Promise<{
  ok: boolean;
  detail?: WorksheetAdminDetail;
  seededCount?: number;
  state?: AdminEducationCenterState;
}> {
  const raw = await apiRequest<{
    ok?: boolean;
    detail?: WorksheetAdminDetail;
    seededCount?: number;
    state?: AdminEducationCenterState;
  }>(`/api/admin/education-center/${encodeURIComponent(childId)}/seed-starter`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const state = raw.state ? unwrapEducationCenterState(raw.state) : undefined;
  if (state) publishEducationCenterState(childId, state);
  return {
    ok: raw.ok !== false,
    detail: raw.detail,
    seededCount: raw.seededCount,
    state,
  };
}

export async function saveKidPracticeToShelf(
  childId: string,
  worksheetId: string
): Promise<{
  ok: boolean;
  detail?: WorksheetAdminDetail;
  state?: AdminEducationCenterState;
}> {
  const raw = await apiRequest<{
    ok?: boolean;
    detail?: WorksheetAdminDetail;
    state?: AdminEducationCenterState;
  }>(
    `/api/admin/education-center/${encodeURIComponent(childId)}/practice-ledger/${encodeURIComponent(
      worksheetId
    )}/save-to-shelf`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  );
  const state = raw.state ? unwrapEducationCenterState(raw.state) : undefined;
  if (state) publishEducationCenterState(childId, state);
  return {
    ok: raw.ok !== false,
    detail: raw.detail,
    state,
  };
}

type EducationCenterListener = (childId: string, state: AdminEducationCenterState | null) => void;
const educationCenterListeners = new Set<EducationCenterListener>();

export function publishEducationCenterState(
  childId: string,
  state: AdminEducationCenterState | null
): void {
  educationCenterListeners.forEach((fn) => fn(childId, state));
}

export function subscribeEducationCenterState(listener: EducationCenterListener): () => void {
  educationCenterListeners.add(listener);
  return () => {
    educationCenterListeners.delete(listener);
  };
}
