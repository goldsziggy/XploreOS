import type {
  EducationCenterSnapshot,
  EducationGradeBand,
  EducationSubjectSlug,
  KidPracticeQuotaStatus,
  KidPracticeRequest,
  WorksheetDocument,
} from '@xploreos/shared';
import { AGENT_HTTP, agentFetch, readJson } from './core';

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
