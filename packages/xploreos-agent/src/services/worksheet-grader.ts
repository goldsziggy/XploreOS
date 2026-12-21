/**
 * XploreOS v0.8 — Deterministic Worksheet Auto-Grader.
 *
 * Evaluates a submitted fillable worksheet against its isolated SQLite answer keys
 * strictly inside the daemon. Results are persisted for Admin :8443 Review and NEVER
 * leak answer keys back to the child plane (:4000 / mcp:kid_tutor).
 */
import type {
  WorksheetAnswerKeyEntry,
  WorksheetDocument,
  WorksheetFieldGradeResult,
  WorksheetGradingMode,
} from '@xploreos/shared';

export interface GradeWorksheetSubmissionInput {
  worksheet: Pick<WorksheetDocument, 'fields'>;
  answerKey: WorksheetAnswerKeyEntry[];
  savedValues: Record<string, string>;
  hintsByField?: Record<string, number>;
}

export interface GradeWorksheetSubmissionResult {
  autoGradableCount: number;
  correctCount: number;
  missedFieldIds: string[];
  missedPromptsSummary: string[];
  totalHintCount: number;
  hintsByField: Record<string, number>;
  fieldResults: WorksheetFieldGradeResult[];
}

export function normalizeExactNumber(raw: string): string | null {
  const stripped = String(raw ?? '')
    .trim()
    .replace(/[\s,]+/g, '');
  if (!stripped) return null;
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(stripped)) {
    return null;
  }
  const num = Number(stripped);
  if (!Number.isFinite(num)) return null;
  // Normalize -0 -> "0", strip leading zeros while preserving "0"
  return Object.is(num, -0) ? '0' : String(num);
}

export function normalizeTextAnswer(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.!?,;:]+$/g, '')
    .trim();
}

export function normalizeChoiceId(raw: string): string {
  return String(raw ?? '').trim().toLowerCase();
}

function matchesExpected(submitted: string, acceptedAnswers: string[], mode: WorksheetGradingMode): boolean {
  if (mode === 'exact_number') {
    const subNorm = normalizeExactNumber(submitted);
    if (subNorm === null) return false;
    return acceptedAnswers.some((ans) => {
      const expNorm = normalizeExactNumber(ans);
      return expNorm !== null && expNorm === subNorm;
    });
  }

  if (mode === 'normalized_text') {
    const subNorm = normalizeTextAnswer(submitted);
    if (!subNorm) return false;
    return acceptedAnswers.some((ans) => normalizeTextAnswer(ans) === subNorm);
  }

  if (mode === 'choice_id') {
    const subNorm = normalizeChoiceId(submitted);
    if (!subNorm) return false;
    return acceptedAnswers.some((ans) => normalizeChoiceId(ans) === subNorm);
  }

  return false;
}

export function gradeWorksheetSubmission(
  input: GradeWorksheetSubmissionInput
): GradeWorksheetSubmissionResult {
  const keyMap = new Map<string, WorksheetAnswerKeyEntry>(
    input.answerKey.map((entry) => [entry.fieldId, entry])
  );
  const rawHints = input.hintsByField ?? {};
  const cleanHintsByField: Record<string, number> = {};
  let totalHintCount = 0;

  for (const [fid, count] of Object.entries(rawHints)) {
    const n = Math.max(0, Math.floor(Number(count) || 0));
    if (n > 0) {
      cleanHintsByField[fid] = n;
      totalHintCount += n;
    }
  }

  let autoGradableCount = 0;
  let correctCount = 0;
  const missedFieldIds: string[] = [];
  const missedPromptsSummary: string[] = [];
  const fieldResults: WorksheetFieldGradeResult[] = [];

  const sortedFields = [...input.worksheet.fields].sort((a, b) => a.index - b.index);

  for (const field of sortedFields) {
    const keyEntry = keyMap.get(field.id);
    const gradingMode: WorksheetGradingMode = keyEntry?.gradingMode ?? 'parent_rubric';
    const expectedAnswers = keyEntry?.acceptedAnswers ?? [];
    const submittedValue = String(input.savedValues[field.id] ?? '').trim();
    const hintCount = cleanHintsByField[field.id] ?? 0;
    const promptLabel = (field.promptSummary || `#${field.index}`).trim();

    if (gradingMode === 'parent_rubric' || expectedAnswers.length === 0) {
      fieldResults.push({
        fieldId: field.id,
        index: field.index,
        promptSummary: promptLabel,
        submittedValue,
        expectedAnswers,
        gradingMode: 'parent_rubric',
        status: 'needs_parent_review',
        hintCount,
      });
      continue;
    }

    autoGradableCount += 1;

    if (!submittedValue) {
      missedFieldIds.push(field.id);
      missedPromptsSummary.push(promptLabel);
      fieldResults.push({
        fieldId: field.id,
        index: field.index,
        promptSummary: promptLabel,
        submittedValue: '',
        expectedAnswers,
        gradingMode,
        status: 'blank',
        hintCount,
      });
      continue;
    }

    const isCorrect = matchesExpected(submittedValue, expectedAnswers, gradingMode);
    if (isCorrect) {
      correctCount += 1;
      fieldResults.push({
        fieldId: field.id,
        index: field.index,
        promptSummary: promptLabel,
        submittedValue,
        expectedAnswers,
        gradingMode,
        status: 'correct',
        hintCount,
      });
    } else {
      missedFieldIds.push(field.id);
      missedPromptsSummary.push(promptLabel);
      fieldResults.push({
        fieldId: field.id,
        index: field.index,
        promptSummary: promptLabel,
        submittedValue,
        expectedAnswers,
        gradingMode,
        status: 'missed',
        hintCount,
      });
    }
  }

  return {
    autoGradableCount,
    correctCount,
    missedFieldIds,
    missedPromptsSummary,
    totalHintCount,
    hintsByField: cleanHintsByField,
    fieldResults,
  };
}
