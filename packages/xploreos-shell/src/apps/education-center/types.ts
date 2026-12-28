import type {
  AgeTheme,
  AllowedSkillChip,
  ChildGradeCuration,
  DictationState,
  EducationAssignedItem,
  EducationGradeBand,
  EducationSubjectSlug,
  VisualTheme,
  WorksheetDocument,
} from '@xploreos/shared';

export interface EducationCenterMenuCommand {
  action: 'select-grade' | 'select-subject' | 'focus-practice' | 'read-aloud' | 'refresh';
  gradeBand?: EducationGradeBand;
  subject?: EducationSubjectSlug;
  nonce: number;
}

export interface EducationCenterNavState {
  activeGrades: ChildGradeCuration[];
  enabledSubjects: EducationSubjectSlug[];
  selectedGrade: EducationGradeBand | null;
  selectedSubject: EducationSubjectSlug | null;
}

export interface EducationCenterDictationEvent {
  text: string;
  transcriptId?: string;
  nonce: number;
}

export interface EducationCenterProps {
  theme: AgeTheme;
  visualTheme: VisualTheme;
  aiDisplayName?: string;
  focused: boolean;
  refreshNonce?: number;
  menuCommand?: EducationCenterMenuCommand | null;
  dictation?: DictationState;
  dictationEvent?: EducationCenterDictationEvent | null;
  onTitleChange?: (title: string) => void;
  onNavStateChange?: (state: EducationCenterNavState) => void;
  onOpenWorksheet: (worksheet: WorksheetDocument) => void;
  onOpenWorksheetById: (worksheetId: string, title?: string) => void;
  onLaunchApp: (launchTarget: string, title?: string, enrollmentId?: string) => void;
  onOpenClassroom?: (opts?: { templateId?: string; funTwist?: string }) => void;
  onNotify: (msg: string) => void;
}

export type PracticeFormatOption = '5pdf' | '10pdf' | 'drill';

export const SUBJECT_DISPLAY_ORDER: readonly EducationSubjectSlug[] = [
  'math',
  'reading_ela',
  'writing',
  'logic_coding',
  'science',
  'history_geo',
];

export const QUICK_TWIST_THEMES: ReadonlyArray<{ id: string; label: string; emoji?: string; prompt: string }> = [
  { id: 'trains', label: 'Trains', prompt: 'Trains' },
  { id: 'space-dinos', label: 'Space Dinos', emoji: '🦖', prompt: 'Space Dinos' },
  { id: 'ocean', label: 'Ocean', emoji: '🐋', prompt: 'Ocean' },
  { id: 'robots', label: 'Robots', emoji: '🤖', prompt: 'Robots' },
];

export const FALLBACK_SKILLS_BY_SUBJECT: Record<EducationSubjectSlug, AllowedSkillChip[]> = {
  math: [
    { slug: 'make_10_sums', label: 'Make-10 Sums', oerStandardCode: '1.OA.C.6' },
    { slug: 'coins', label: 'Coins', oerStandardCode: '1.MD.B' },
    { slug: 'clocks', label: 'Clocks', oerStandardCode: '1.MD.B.3' },
  ],
  reading_ela: [
    { slug: 'digraphs', label: 'Digraphs (sh, ch, th)', oerStandardCode: 'RF.1.3.A' },
    { slug: 'vowel_teams', label: 'Vowel Teams', oerStandardCode: 'RF.1.3.C' },
  ],
  writing: [
    { slug: 'sentence_builders', label: 'Sentence Builders', oerStandardCode: 'L.1.1' },
    { slug: 'story_details', label: 'Story Details', oerStandardCode: 'W.1.3' },
  ],
  logic_coding: [
    { slug: 'pattern_sequences', label: 'Pattern Sequences', oerStandardCode: 'CSTA.1A-AP-10' },
    { slug: 'debug_steps', label: 'Debug the Steps', oerStandardCode: 'CSTA.1A-AP-14' },
  ],
  science: [
    { slug: 'light_and_sound', label: 'Light & Sound', oerStandardCode: '1-PS4-1' },
    { slug: 'habitats', label: 'Habitats & Weather', oerStandardCode: '1-LS1-1' },
  ],
  history_geo: [
    { slug: 'map_compass_directions', label: 'Map & Compass', oerStandardCode: 'D2.Geo.2' },
    { slug: 'timelines', label: 'Timelines & Landmarks', oerStandardCode: 'D2.His.1' },
  ],
};

export function isItemPending(item: EducationAssignedItem): boolean {
  return item.status === 'todo' || item.status === 'in_progress';
}
