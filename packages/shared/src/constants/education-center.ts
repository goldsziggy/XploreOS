export const EDUCATION_GRADE_BANDS = ['K', '1', '2', '3', '4'] as const;
export type EducationGradeBand = (typeof EDUCATION_GRADE_BANDS)[number];

export const EDUCATION_GRADE_LABELS: Record<EducationGradeBand, string> = {
  K: 'K',
  '1': 'Grade 1',
  '2': 'Grade 2',
  '3': 'Grade 3',
  '4': 'Grade 4',
};

export const EDUCATION_SUBJECT_SLUGS = [
  'math',
  'reading_ela',
  'writing',
  'science',
  'history_geo',
  'logic_coding',
] as const;
export type EducationSubjectSlug = (typeof EDUCATION_SUBJECT_SLUGS)[number];

export interface EducationSubjectMeta {
  slug: EducationSubjectSlug;
  label: string;
  shortLabel: string;
  kidLabel: string;
  accentColor: string;
  icon: string;
}

export const EDUCATION_SUBJECT_META: Record<EducationSubjectSlug, EducationSubjectMeta> = {
  math: {
    slug: 'math',
    label: 'Math',
    shortLabel: 'Math',
    kidLabel: 'Math',
    accentColor: '#38bdf8',
    icon: 'math',
  },
  reading_ela: {
    slug: 'reading_ela',
    label: 'Reading & ELA',
    shortLabel: 'Reading',
    kidLabel: 'Reading & Phonics',
    accentColor: '#f59e0b',
    icon: 'reading',
  },
  writing: {
    slug: 'writing',
    label: 'Writing',
    shortLabel: 'Writing',
    kidLabel: 'Writing',
    accentColor: '#a78bfa',
    icon: 'writing',
  },
  science: {
    slug: 'science',
    label: 'Science',
    shortLabel: 'Science',
    kidLabel: 'Science',
    accentColor: '#10b981',
    icon: 'science',
  },
  history_geo: {
    slug: 'history_geo',
    label: 'History & Maps',
    shortLabel: 'History',
    kidLabel: 'History & Maps',
    accentColor: '#f97316',
    icon: 'history',
  },
  logic_coding: {
    slug: 'logic_coding',
    label: 'Logic & Coding',
    shortLabel: 'Logic',
    kidLabel: 'Logic & Coding',
    accentColor: '#22d3ee',
    icon: 'logic',
  },
};

export function normalizeEducationSubjectSlug(raw: unknown): EducationSubjectSlug {
  const s = String(raw ?? '').trim().toLowerCase();
  if ((EDUCATION_SUBJECT_SLUGS as readonly string[]).includes(s)) {
    return s as EducationSubjectSlug;
  }
  if (s === 'ela_reading' || s === 'language_arts' || s === 'reading' || s === 'phonics' || s === 'ela') {
    return 'reading_ela';
  }
  if (s === 'logic_cs' || s === 'logic' || s === 'coding' || s === 'stem' || s === 'thinking_skills' || s === 'cs') {
    return 'logic_coding';
  }
  if (s === 'history' || s === 'geography' || s === 'social_studies' || s === 'maps') {
    return 'history_geo';
  }
  if (s.includes('writ') || s.includes('grammar') || s.includes('spell')) {
    return 'writing';
  }
  if (s.includes('sci') || s.includes('lab') || s.includes('bio') || s.includes('earth')) {
    return 'science';
  }
  return 'math';
}

export const COMPASS_QUICK_RULE_IDS = [
  'ten_frames',
  'integer_bars',
  'no_borrowing',
  'mixed_equals_sign',
  'decodable_only',
  'elkonin_boxes',
  'short_stories_15w',
  'svg_diagrams',
  'honors_stretch_star',
] as const;
export type CompassQuickRuleId = (typeof COMPASS_QUICK_RULE_IDS)[number];

export interface CompassQuickRuleMeta {
  id: CompassQuickRuleId;
  label: string;
  shortLabel: string;
  directive: string;
  subjects: EducationSubjectSlug[];
}

export const COMPASS_QUICK_RULES_META: Record<CompassQuickRuleId, CompassQuickRuleMeta> = {
  ten_frames: {
    id: 'ten_frames',
    label: 'Ten-Frames',
    shortLabel: 'Ten-Frames',
    directive: 'Include vector double ten-frame diagrams to scaffold Make-a-Ten grouping.',
    subjects: ['math'],
  },
  integer_bars: {
    id: 'integer_bars',
    label: 'Integer Bars',
    shortLabel: 'Integer Bars',
    directive: 'Use Math-U-See style color-coded integer bar visuals alongside number problems.',
    subjects: ['math'],
  },
  no_borrowing: {
    id: 'no_borrowing',
    label: 'No Borrowing',
    shortLabel: 'No Borrowing',
    directive: 'Do not include multi-digit subtraction with borrowing/regrouping unless explicitly bridging within 20.',
    subjects: ['math'],
  },
  mixed_equals_sign: {
    id: 'mixed_equals_sign',
    label: 'Mixed = Sign',
    shortLabel: 'Mixed = Sign',
    directive: 'Vary equals-sign placement (e.g., 14 = [ ] + 6 and 9 + 4 = 10 + [ ]) to teach relational equivalence.',
    subjects: ['math'],
  },
  decodable_only: {
    id: 'decodable_only',
    label: 'Decodable Only',
    shortLabel: 'Decodable Only',
    directive: 'Enforce Science of Reading decodable text aligned to UFLI/CKLA phonics scope; zero picture-guessing prompts.',
    subjects: ['reading_ela', 'writing'],
  },
  elkonin_boxes: {
    id: 'elkonin_boxes',
    label: 'Elkonin Boxes',
    shortLabel: 'Elkonin Boxes',
    directive: 'Render vector phoneme-grapheme Elkonin sound boxes for orthographic mapping.',
    subjects: ['reading_ela', 'writing'],
  },
  short_stories_15w: {
    id: 'short_stories_15w',
    label: 'Short Stories',
    shortLabel: 'Short Stories',
    directive: 'Keep word problems and narrative prompts concise (<= 15 words per sentence).',
    subjects: ['math', 'reading_ela', 'writing', 'science', 'history_geo', 'logic_coding'],
  },
  svg_diagrams: {
    id: 'svg_diagrams',
    label: 'Simple Diagrams',
    shortLabel: 'Diagram Labels',
    directive: 'Include clean labeled vector SVG diagrams (ray paths, maps, tape models, or logic gates).',
    subjects: ['math', 'science', 'history_geo', 'logic_coding'],
  },
  honors_stretch_star: {
    id: 'honors_stretch_star',
    label: 'Honors ★ Stretch',
    shortLabel: 'Honors ★',
    directive: 'Include a final non-routine ★ Honors Stretch transfer problem at the bottom of the sheet.',
    subjects: ['math', 'reading_ela', 'writing', 'science', 'history_geo', 'logic_coding'],
  },
};
