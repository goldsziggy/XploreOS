import type { AgeTheme, DesignTokens } from './themes.js';

export const SUBJECTS = ['math', 'reading', 'writing', 'bible', 'science', 'logic', 'typing'] as const;
export type Subject = (typeof SUBJECTS)[number];

export const GRADE_PACKS = ['K', '1', '2'] as const;
export type GradePack = (typeof GRADE_PACKS)[number];

export const GUIDE_IDS = ['tumble', 'wren', 'juniper', 'bramble', 'pebble'] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

export const GUIDE_ANIMATIONS = ['idle', 'talk', 'wave', 'cheer', 'think', 'walk'] as const;
export type GuideAnimation = (typeof GUIDE_ANIMATIONS)[number];

export const TYPING_STAGES = [
  'K0',
  'K1',
  'K2',
  'K3',
  'K4',
  'W1',
  'W2',
  'W3',
  'W4',
  'W5',
  'S1',
  'S2',
  'S3',
  'S4',
  'S5',
] as const;
export type TypingStageId = (typeof TYPING_STAGES)[number];

export const WPM_MODES = ['off', 'best', 'live'] as const;
export type WpmMode = (typeof WPM_MODES)[number];

export interface SpriteFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteAnimation {
  fps: number;
  loop?: boolean;
  frames: SpriteFrame[];
}

/** JSON atlas shipped beside a sprite sheet. Empty or missing sheets fall back to the portrait. */
export interface GuideAtlas {
  image: string;
  animations: Partial<Record<GuideAnimation, SpriteAnimation>>;
}

export interface GuideLines {
  greet: string[];
  cheer: string[];
  hint: string[];
  think: string[];
  timeup: string[];
  mistake: string[];
  comingSoon: string[];
  places: Record<string, string>;
  subjects?: Partial<Record<Subject, string[]>>;
}

export interface GuideVoiceClip {
  file: string;
  template: string;
  spoken: string;
  duration?: number;
}

export interface GuidePack {
  id: GuideId;
  name: string;
  creature: string;
  catchphrase: string;
  portrait: string;
  sprites: { sheet: string; atlas: string };
  /** Recorded lines. `manifest` is voices.json: line id -> clip. */
  voices?: { manifest: string };
  themes: Record<AgeTheme, { presence: string; voice: string; panel: string }>;
  lines: GuideLines;
}

export interface AttemptReport {
  skillId: string;
  itemId: string;
  correct: boolean;
  firstTry: boolean;
  hints: number;
  ms: number;
  at: number;
  extra?: { key?: string; expected?: string };
}

export interface KidGameContext {
  displayName: string;
  theme: AgeTheme;
  tokens: DesignTokens;
  gradeBySubject: Record<string, GradePack>;
  readAloud: boolean;
  reducedMotion: boolean;
  showWpm: WpmMode;
  guideId: GuideId;
  stageStart: TypingStageId;
  coins: number;
  minutesLeft: number;
  verses: AssignedVerse[];
  earnedStickers: string[];
}

export interface AssignedVerse {
  id: string;
  reference: string;
  translationLabel: string;
  text: string;
  recitalStatus: 'none' | 'pending' | 'approved' | 'try_again';
}

export interface VerseRecord {
  id: string;
  reference: string;
  translationLabel: string;
  text: string;
  createdAt: string;
  assignedProfileIds: string[];
}

export interface RecitalRecord {
  id: string;
  profileId: string;
  verseId: string;
  reference: string;
  text: string;
  status: 'pending' | 'approved' | 'try_again';
  createdAt: string;
  decidedAt: string | null;
}
