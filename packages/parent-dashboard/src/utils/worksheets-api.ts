import {
  normalizeFollowUpMode,
  type CanonicalFollowUpMode,
  type WorksheetAdminDetail,
  type WorksheetAnswerKeyEntry,
  type WorksheetAttemptSummary,
  type WorksheetChallengeMode,
  type WorksheetFieldSpec,
  type WorksheetFollowUpMode,
  type WorksheetGradeBand,
} from '@xploreos/shared';
import { apiRequest } from '../api';

/* ============================================================================
 * Parent Gateway (:8443) Worksheets Admin API Client
 * Uses `apiRequest` (auto-attaches session cookie / Bearer token).
 * ============================================================================ */

const BASE = '/api/admin/worksheets';

export interface WorksheetsListResponse {
  worksheets: WorksheetAdminDetail[];
  attempts: WorksheetAttemptSummary[];
}

export interface WorksheetIngestFileInput {
  filename: string;
  mimeType: string;
  dataBase64: string;
}

export interface WorksheetIngestPayload {
  profileId: string;
  filename: string;
  mimeType: string;
  files: WorksheetIngestFileInput[];
  title?: string;
  subject?: string;
  gradeBand?: WorksheetGradeBand;
  rewardCoins?: number;
}

export interface WorksheetFieldsPatchPayload {
  title?: string;
  subject?: string;
  gradeBand?: WorksheetGradeBand;
  skillTag?: string;
  rewardCoins?: number;
  fields?: WorksheetFieldSpec[];
  answerKey?: WorksheetAnswerKeyEntry[];
}

export interface WorksheetAssignPayload {
  rewardCoins?: number;
  title?: string;
  addToChecklist?: boolean;
}

export interface WorksheetApprovePayload {
  attemptId?: string;
  coins?: number;
  note?: string;
  stickerId?: string;
}

export interface WorksheetFollowupPayload {
  attemptId?: string;
  mode: WorksheetFollowUpMode;
  parentNote?: string;
}

export interface ChallengeTierMeta {
  canonical: CanonicalFollowUpMode;
  label: 'Easier' | 'More Like This' | 'Harder';
  badge: 'Easier · Scaffolded' | 'More Like This · Twin' | 'Harder · Level Up';
  tone: 'emerald' | 'amber' | 'blue';
}

export function formatChallengeTierMeta(
  mode?: WorksheetFollowUpMode | WorksheetChallengeMode | string | null
): ChallengeTierMeta {
  const canonical = normalizeFollowUpMode(mode);
  if (canonical === 'easier') {
    return {
      canonical,
      label: 'Easier',
      badge: 'Easier · Scaffolded',
      tone: 'emerald',
    };
  }
  if (canonical === 'same_challenge') {
    return {
      canonical,
      label: 'More Like This',
      badge: 'More Like This · Twin',
      tone: 'amber',
    };
  }
  return {
    canonical,
    label: 'Harder',
    badge: 'Harder · Level Up',
    tone: 'blue',
  };
}

export function inferWorksheetMimeType(file: { name: string; type?: string }): string {
  if (file.type && file.type.trim()) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.heic')) return 'image/heic';
  if (lower.endsWith('.heif')) return 'image/heif';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export async function fetchAdminWorksheets(profileId: string): Promise<WorksheetsListResponse> {
  const qs = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
  const raw = await apiRequest<Partial<WorksheetsListResponse>>(`${BASE}${qs}`);
  return {
    worksheets: Array.isArray(raw.worksheets) ? raw.worksheets : [],
    attempts: Array.isArray(raw.attempts) ? raw.attempts : [],
  };
}

export async function fetchAdminWorksheetDetail(id: string): Promise<WorksheetAdminDetail> {
  return apiRequest<WorksheetAdminDetail>(`${BASE}/${encodeURIComponent(id)}`);
}

export async function ingestAdminWorksheet(
  payload: WorksheetIngestPayload
): Promise<WorksheetAdminDetail> {
  return apiRequest<WorksheetAdminDetail>(`${BASE}/ingest`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminWorksheetFields(
  id: string,
  payload: WorksheetFieldsPatchPayload
): Promise<WorksheetAdminDetail> {
  return apiRequest<WorksheetAdminDetail>(`${BASE}/${encodeURIComponent(id)}/fields`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function assignAdminWorksheet(
  id: string,
  payload: WorksheetAssignPayload = { addToChecklist: true }
): Promise<{ ok: boolean; detail: WorksheetAdminDetail }> {
  return apiRequest<{ ok: boolean; detail: WorksheetAdminDetail }>(
    `${BASE}/${encodeURIComponent(id)}/assign`,
    {
      method: 'POST',
      body: JSON.stringify({ addToChecklist: true, ...payload }),
    }
  );
}

export async function approveAdminWorksheet(
  id: string,
  payload: WorksheetApprovePayload = {}
): Promise<{ ok: boolean; detail: WorksheetAdminDetail; balance: number }> {
  return apiRequest<{ ok: boolean; detail: WorksheetAdminDetail; balance: number }>(
    `${BASE}/${encodeURIComponent(id)}/approve`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function generateAdminWorksheetFollowup(
  id: string,
  payload: WorksheetFollowupPayload
): Promise<WorksheetAdminDetail> {
  return apiRequest<WorksheetAdminDetail>(
    `${BASE}/${encodeURIComponent(id)}/generate-followup`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteAdminWorksheet(id: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`${BASE}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

/**
 * Natural-language follow-up helper used by CommandPill:
 * Tries `/api/admin/mcp/command` first; falls back to generating from the child's
 * most recent submitted/assigned worksheet via `/api/admin/worksheets/:id/generate-followup`.
 */
export async function runWorksheetFollowupCommand(params: {
  profileId: string;
  mode: WorksheetFollowUpMode;
  parentNote?: string;
  commandText: string;
}): Promise<WorksheetAdminDetail> {
  try {
    const mcpRes = await apiRequest<{
      ok?: boolean;
      detail?: WorksheetAdminDetail;
      worksheet?: WorksheetAdminDetail['worksheet'];
      answerKey?: WorksheetAdminDetail['answerKey'];
    }>('/api/admin/mcp/command', {
      method: 'POST',
      body: JSON.stringify({
        profileId: params.profileId,
        commandText: params.commandText,
        toolName: 'worksheet.generate_followup',
        args: {
          mode: params.mode,
          ...(params.parentNote ? { parentNote: params.parentNote } : {}),
        },
      }),
    });
    if (mcpRes.detail?.worksheet) return mcpRes.detail;
    if (mcpRes.worksheet) {
      return {
        worksheet: mcpRes.worksheet,
        answerKey: Array.isArray(mcpRes.answerKey) ? mcpRes.answerKey : [],
        latestAttempt: null,
        warnings: [],
      };
    }
  } catch {
    // Fallback to direct worksheet follow-up endpoint below.
  }

  const list = await fetchAdminWorksheets(params.profileId);
  const candidateAttempt = list.attempts[0];
  const candidateWorksheet =
    list.worksheets.find((w) => w.worksheet.status === 'submitted' || w.worksheet.status === 'approved') ??
    list.worksheets[0];

  const sourceWorksheetId = candidateAttempt?.worksheetId ?? candidateWorksheet?.worksheet.id;
  if (!sourceWorksheetId) {
    throw new Error('No worksheet found for this explorer yet. Snap or upload a worksheet first.');
  }

  return generateAdminWorksheetFollowup(sourceWorksheetId, {
    attemptId: candidateAttempt?.attemptId,
    mode: params.mode,
    parentNote: params.parentNote,
  });
}

export function withDashboardToken(url: string): string {
  try {
    const token = sessionStorage.getItem('xploreos.dashboardToken');
    if (!token || /[?&]token=/.test(url)) return url;
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}token=${encodeURIComponent(token)}`;
  } catch {
    return url;
  }
}

export function worksheetPageImageUrl(id: string, pageIndex = 0): string {
  return withDashboardToken(`${BASE}/${encodeURIComponent(id)}/page/${pageIndex}.png`);
}

export function worksheetPdfUrl(id: string): string {
  return withDashboardToken(`${BASE}/${encodeURIComponent(id)}/pdf`);
}

export function worksheetPrintPdfUrl(id: string, includeKey = true): string {
  return withDashboardToken(`${BASE}/${encodeURIComponent(id)}/print-pdf?includeKey=${includeKey ? '1' : '0'}`);
}

export function formatWorksheetFilename(title: string, deskRelativePath?: string): string {
  if (deskRelativePath) {
    const leaf = deskRelativePath.split('/').pop();
    if (leaf && leaf.trim()) return leaf.trim();
  }
  const clean = title
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${clean || 'Worksheet'}.pdf`;
}

export function inferNextSkillLabel(skillTag?: string, subject?: string): string {
  const tag = (skillTag ?? '').toLowerCase();
  if (tag.includes('bridging') || tag.includes('make_ten') || tag.includes('ten')) {
    return 'Regrouping';
  }
  if (tag.includes('regroup') || tag.includes('carry')) {
    return '3-Digit & Stories';
  }
  if (tag.includes('add') || tag.includes('sub')) {
    return '2-Digit Challenge';
  }
  if (tag.includes('mult') || tag.includes('array')) {
    return 'Division & Area';
  }
  if (tag.includes('phon') || tag.includes('vowel') || tag.includes('digraph')) {
    return 'Multi-Syllable';
  }
  if (tag.includes('clock') || tag.includes('time')) {
    return 'Elapsed Time';
  }
  if (tag.includes('frac')) {
    return 'Equivalent Parts';
  }
  const subj = (subject ?? '').toLowerCase();
  if (subj.includes('math')) return 'Regrouping';
  if (subj.includes('read') || subj.includes('lang') || subj.includes('phon')) return 'Next Phonics';
  return 'Next Tier';
}
