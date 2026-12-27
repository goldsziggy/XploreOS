import type {
  ClassroomBoardKind,
  ClassroomQuickChoice,
  EducationGradeBand,
  EducationSubjectSlug,
  InteractiveBoardSpec,
  LessonPhase,
} from '@xploreos/shared';

export interface LessonStepTemplate {
  stepId: string;
  phase: Exclude<LessonPhase, 'homeroom' | 'dismissed'>;
  teacherPrompt: string;
  spokenScript: string;
  board: InteractiveBoardSpec;
  quickChoices: ClassroomQuickChoice[];
  /** Sealed server-side check values (NEVER serialized to kid plane). */
  acceptedAnswers: string[];
  answerMode: 'exact_number' | 'normalized_text' | 'board_target' | 'open_reflection';
  targetMovedDots?: number;
  targetNumberLinePos?: number;
  targetElkoninTiles?: string[];
  socraticHints: [string, string, string];
  companionAppSlug?: string | null;
  suggestedBellMinutes: number;
  eyesOffScreen?: boolean;
  misconceptionTag: string;
}

export interface ClassroomLessonTemplate {
  templateId: string;
  title: string;
  subtitle: string;
  gradeBand: EducationGradeBand;
  subject: EducationSubjectSlug;
  skillSlug: string;
  durationMinutes: number;
  boardKind: ClassroomBoardKind;
  companionAppSlug: string | null;
  eyesOffScreen: boolean;
  steps: LessonStepTemplate[];
}
