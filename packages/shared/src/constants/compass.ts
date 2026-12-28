import type { CompassAiConfig } from '../compass.js';

export const COMPASS_DEFAULT_ALIAS = 'Compass';
export const COMPASS_SKILL_PACK_ID = 'xploreos-compass';
export const COMPASS_SKILL_PACK_VERSION = '1.1.0';

export const COMPASS_DEFAULT_MODULE_IDS = [
  '00-core-identity-and-rails',
  '01-socratic-pedagogy',
  '02-mcp-canvas-choreography',
  '03-creative-desk-bridges',
  '04-hybrid-physical-tutor',
  '05-parent-ops-and-scheduling',
  '08-visual-explanations-and-pdfs',
  '09-homeschool-classroom-teacher',
] as const;

export const DEFAULT_COMPASS_AI_CONFIG: CompassAiConfig = {
  activeBotId: null,
  botName: COMPASS_DEFAULT_ALIAS,
  displayAlias: COMPASS_DEFAULT_ALIAS,
  provisionMode: 'create',
  hasBackup: false,
  backupFile: null,
  backupCreatedAt: null,
  activeSkillPackId: COMPASS_SKILL_PACK_ID,
  activeSkillPackVersion: COMPASS_SKILL_PACK_VERSION,
  enabledSkillModules: [...COMPASS_DEFAULT_MODULE_IDS],
  customFamilyRules: [],
  injectedAt: null,
};
