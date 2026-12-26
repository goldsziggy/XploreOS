export const EMUBROWSER_CONSOLE_IDS = [
  'snes',
  'nes',
  'gba',
  'gameboy',
  'n64',
  'genesis',
  'psx',
  'nds',
  'dos',
  'gamegear',
  'saturn',
  'atari2600',
  'virtualboy',
] as const;
export type EmuBrowserConsoleId = (typeof EMUBROWSER_CONSOLE_IDS)[number];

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
