import type { HomeroomBrief, InteractiveBoardSpec, SkillMasteryEntry } from '@xploreos/shared';
import { determineSocraticRung } from '../grokbot-skill-injector.js';
import type { ClassroomLessonTemplate, LessonStepTemplate } from './lessons.js';

export interface BoardInteractionInput {
  movedDots?: number;
  currentAt?: number;
  placedTiles?: string[];
  answerText?: string;
  requestNudge?: boolean;
}

export interface StepEvaluationResult {
  correct: boolean;
  shouldAdvance: boolean;
  socraticRung: 1 | 2 | 3;
  teacherReply: string;
  updatedBoard: InteractiveBoardSpec;
  misconceptionTag?: string;
}

function normText(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractLeadingNumber(raw: string): string | null {
  const m = /-?\d+(?:\.\d+)?/.exec(String(raw ?? ''));
  return m ? String(Number(m[0])) : null;
}

export function applyBoardStatePatch(
  base: InteractiveBoardSpec,
  input: BoardInteractionInput
): InteractiveBoardSpec {
  return {
    ...base,
    ...(typeof input.movedDots === 'number'
      ? { movedDots: Math.max(0, Math.min(base.secondCount ?? 10, Math.floor(input.movedDots))) }
      : {}),
    ...(typeof input.currentAt === 'number' ? { currentAt: Math.round(input.currentAt) } : {}),
    ...(Array.isArray(input.placedTiles) ? { placedTiles: input.placedTiles.slice(0, 7) } : {}),
  };
}

function formatTwistLabel(raw?: string): string {
  const clean = String(raw ?? '').trim();
  if (!clean) return '';
  return clean.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function isAskingForAnswer(normalized: string): boolean {
  return /\b(tell me|show me|what is the answer|what s the answer|give me the answer|just tell|i do not know|i don t know|idk|help me solve)\b/i.test(
    normalized
  );
}

function buildWorkedAnswerWalkthrough(step: LessonStepTemplate, childName: string): string {
  const explanation = step.socraticHints[1] ?? step.socraticHints[0] ?? 'Check the board step by step.';
  if (step.answerMode === 'open_reflection') {
    const sample = step.quickChoices[0]?.label;
    return sample
      ? `Here is one clear way to explain it, ${childName}: "${sample}." ${explanation} Tap a card or say your own spin to finish!`
      : `Let us put it into words together, ${childName}! ${explanation}`;
  }
  const canonical =
    step.targetElkoninTiles && step.targetElkoninTiles.length > 0
      ? step.targetElkoninTiles.join(' · ')
      : step.quickChoices.find((c) =>
          step.acceptedAnswers.some((a) => normText(a) === normText(c.value))
        )?.label ??
        step.acceptedAnswers[0] ??
        '';
  if (!canonical) {
    return `Let us walk through this together, ${childName}! ${explanation}`;
  }
  return `Let us solve this one together, ${childName}! The answer is ${canonical} — ${explanation} Tap ${canonical} to lock it in, and let us take that trick deeper on the next step!`;
}

export function evaluateClassroomStep(opts: {
  step: LessonStepTemplate;
  currentBoard: InteractiveBoardSpec;
  input: BoardInteractionInput;
  priorHints: number;
  childName: string;
  funTwist?: string;
  whisperInstruction?: string | null;
}): StepEvaluationResult {
  const { step, input, priorHints, childName } = opts;
  const updatedBoard = applyBoardStatePatch(opts.currentBoard, input);
  const nextAttempt = priorHints + 1;
  const rung = determineSocraticRung(nextAttempt);

  if (input.requestNudge) {
    const hintText =
      rung >= 3
        ? buildWorkedAnswerWalkthrough(step, childName)
        : step.socraticHints[rung - 1] ?? step.socraticHints[0];
    return {
      correct: false,
      shouldAdvance: false,
      socraticRung: rung,
      teacherReply: hintText,
      updatedBoard,
      misconceptionTag: step.misconceptionTag,
    };
  }

  const rawAnswer = String(input.answerText ?? '').trim();
  const normalized = normText(rawAnswer);

  if (normalized && isAskingForAnswer(normalized)) {
    return {
      correct: false,
      shouldAdvance: false,
      socraticRung: 3,
      teacherReply: buildWorkedAnswerWalkthrough(step, childName),
      updatedBoard,
      misconceptionTag: step.misconceptionTag,
    };
  }

  if (step.answerMode === 'open_reflection') {
    if (normalized.length >= 4) {
      return {
        correct: true,
        shouldAdvance: true,
        socraticRung: 1,
        teacherReply: `I love how you explained that, ${childName}! You put the strategy into your own clear words.`,
        updatedBoard,
      };
    }
    return {
      correct: false,
      shouldAdvance: false,
      socraticRung: rung,
      teacherReply: step.socraticHints[rung - 1],
      updatedBoard,
    };
  }

  let matched = false;
  if (step.answerMode === 'exact_number') {
    const num = extractLeadingNumber(rawAnswer);
    matched =
      (num !== null && step.acceptedAnswers.some((a) => extractLeadingNumber(a) === num)) ||
      step.acceptedAnswers.some((a) => normText(a) === normalized);
    if (!matched && typeof step.targetNumberLinePos === 'number' && typeof input.currentAt === 'number' && !rawAnswer) {
      matched = input.currentAt === step.targetNumberLinePos;
    }
  } else if (step.answerMode === 'board_target') {
    const expectedSeq = (step.targetElkoninTiles ?? []).map((t) => normText(t)).join('-');
    const placedSeq = (updatedBoard.placedTiles ?? []).map((t) => normText(t)).join('-');
    matched =
      (expectedSeq.length > 0 && placedSeq === expectedSeq) ||
      step.acceptedAnswers.some((a) => normText(a) === normalized);
  } else {
    matched = step.acceptedAnswers.some((a) => normText(a) === normalized);
  }

  if (matched) {
    const twistClean = formatTwistLabel(opts.funTwist);
    const usedBridge =
      typeof step.targetMovedDots === 'number' &&
      step.targetMovedDots > 0 &&
      (updatedBoard.movedDots ?? 0) >= step.targetMovedDots;
    const bridgePraise = usedBridge
      ? `Awesome ten-frame bridge, ${childName} — you built a friendly 10 first!`
      : `Spot on, ${childName}! Your model and reasoning line up cleanly.`;
    const twistFlourish = twistClean ? ` Your ${twistClean} mission powers forward!` : '';
    const gentleSpeedNote =
      opts.whisperInstruction && /short|tired|gentle|easy/i.test(opts.whisperInstruction)
        ? ' Steady, calm pace — ready for the next quick step!'
        : ' Let us roll deeper into the next board step!';
    return {
      correct: true,
      shouldAdvance: true,
      socraticRung: 1,
      teacherReply: `${bridgePraise}${twistFlourish}${gentleSpeedNote}`,
      updatedBoard,
    };
  }

  // Give 1-2 gentle visual nudges first; by Rung 3 warmly walk through the worked answer so kids never get stuck!
  if (rung >= 3) {
    return {
      correct: false,
      shouldAdvance: false,
      socraticRung: 3,
      teacherReply: buildWorkedAnswerWalkthrough(step, childName),
      updatedBoard,
      misconceptionTag: step.misconceptionTag,
    };
  }
  const hint = step.socraticHints[rung - 1] ?? step.socraticHints[0];
  return {
    correct: false,
    shouldAdvance: false,
    socraticRung: rung,
    teacherReply: `Good try, ${childName} — let us check the board together! ${hint}`,
    updatedBoard,
    misconceptionTag: step.misconceptionTag,
  };
}

export function computeUpdatedMastery(
  prior: SkillMasteryEntry | null,
  params: {
    profileId: string;
    template: ClassroomLessonTemplate;
    correctChecks: number;
    totalChecks: number;
    hintsUsed: number;
    misconceptionTags: string[];
    nowMs: number;
  }
): SkillMasteryEntry {
  const accuracy = params.totalChecks > 0 ? params.correctChecks / params.totalChecks : 1;
  const rawScore = Math.round(Math.max(25, Math.min(100, accuracy * 100 - params.hintsUsed * 6)));
  const blendedScore = prior ? Math.round(prior.masteryScore * 0.45 + rawScore * 0.55) : rawScore;
  const streak = accuracy >= 0.75 ? (prior?.streak ?? 0) + 1 : 0;
  const attempts = (prior?.attempts ?? 0) + 1;
  const avgHint = Math.max(
    1,
    Math.min(3, Number((1 + params.hintsUsed / Math.max(1, params.totalChecks)).toFixed(2)))
  );
  // Spaced-repetition interval: low mastery -> review tomorrow (1d), strong -> 3d..7d
  const reviewDays = blendedScore < 65 ? 1 : blendedScore < 85 ? 3 : Math.min(7, 3 + streak);
  const nextReviewAt = new Date(params.nowMs + reviewDays * 24 * 60 * 60 * 1000).toISOString();
  const mergedTags = Array.from(new Set([...(prior?.misconceptionTags ?? []), ...params.misconceptionTags])).slice(-5);

  return {
    profileId: params.profileId,
    subject: params.template.subject,
    gradeBand: params.template.gradeBand,
    skillSlug: params.template.skillSlug,
    skillTitle: params.template.title,
    masteryScore: blendedScore,
    streak,
    attempts,
    avgHintRung: avgHint,
    misconceptionTags: mergedTags,
    lastPracticedAt: new Date(params.nowMs).toISOString(),
    nextReviewAt,
  };
}

export function buildHomeroomBrief(params: {
  sessionId: string;
  profileId: string;
  template: ClassroomLessonTemplate;
  durationMinutes: number;
  correctChecks: number;
  totalChecks: number;
  hintsUsed: number;
  misconceptionTags: string[];
  exitTicketResponse?: string;
  linkedWorksheetId?: string | null;
  completedAt: string;
}): HomeroomBrief {
  const whatClicked =
    params.correctChecks >= Math.max(1, params.totalChecks - 1)
      ? `Navigated ${params.template.title} smoothly (${params.correctChecks}/${Math.max(1, params.totalChecks)} board checks) with clear visual reasoning.`
      : `Completed ${params.template.title} and worked steadily through guided visual steps.`;

  const uniqueTags = Array.from(new Set(params.misconceptionTags));
  const whatWobbled =
    params.hintsUsed === 0
      ? 'No major snags — solved checks independently on the first try.'
      : `Used ${params.hintsUsed} Socratic nudge${params.hintsUsed === 1 ? '' : 's'} around ${uniqueTags.slice(0, 2).join(', ').replace(/_/g, ' ') || 'guided steps'}.`;

  const nextWarmupSuggestion =
    params.hintsUsed >= 2
      ? `Open next class with a 2-minute spiral warm-up on ${params.template.title} before advancing.`
      : `Ready to level up with an Honors stretch or independent practice sheet in ${params.template.subject.replace(/_/g, ' ')}.`;

  return {
    sessionId: params.sessionId,
    profileId: params.profileId,
    lessonTitle: params.template.title,
    subject: params.template.subject,
    gradeBand: params.template.gradeBand,
    skillSlug: params.template.skillSlug,
    durationMinutes: Math.max(1, params.durationMinutes),
    whatClicked,
    whatWobbled,
    nextWarmupSuggestion,
    ...(params.exitTicketResponse ? { exitTicketResponse: params.exitTicketResponse } : {}),
    linkedWorksheetId: params.linkedWorksheetId ?? null,
    completedAt: params.completedAt,
  };
}
