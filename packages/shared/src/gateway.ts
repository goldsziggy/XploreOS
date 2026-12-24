import { z } from 'zod';

/**
 * XploreOS v0.9 — Canonical 8-Tile Parent Gateway Segment Contracts.
 *
 * Enforces the Zero Horizontal Tab Creep invariant across both :8443 (`@xploreos/parent-dashboard`)
 * and on-Mac `ParentMode.tsx` (`@xploreos/shell`): every tile is capped at <= 3 fixed segments.
 */

export const GATEWAY_CANONICAL_TILE_KEYS = [
  'today_school',
  'ask_compass',
  'games_apps',
  'screen_time',
  'piggy_bank',
  'clubhouse_mail',
  'theme_keys',
  'mac_tailscale',
] as const;

export const GatewayCanonicalTileKeySchema = z.enum(GATEWAY_CANONICAL_TILE_KEYS);
export type GatewayCanonicalTileKey = z.infer<typeof GatewayCanonicalTileKeySchema>;

export const AddGameWizardStepSchema = z.union([z.literal(1), z.literal(2)]);
export type AddGameWizardStep = z.infer<typeof AddGameWizardStepSchema>;

export const WorksheetLabStepSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type WorksheetLabStep = z.infer<typeof WorksheetLabStepSchema>;

export const WorksheetLabCreationDoorSchema = z.enum(['generate', 'snap_upload']);
export type WorksheetLabCreationDoor = z.infer<typeof WorksheetLabCreationDoorSchema>;

export const TODAY_SCHOOL_SEGMENTS = ['today', 'catalog_compass', 'worksheet_lab'] as const;
export type TodaySchoolSegment = (typeof TODAY_SCHOOL_SEGMENTS)[number];

export const ASK_COMPASS_SEGMENTS = ['transcript', 'safety_skills'] as const;
export type AskCompassSegment = (typeof ASK_COMPASS_SEGMENTS)[number];

export const GAMES_APPS_SEGMENTS = ['library'] as const;
export type GamesAppsSegment = (typeof GAMES_APPS_SEGMENTS)[number];

export const SCREEN_TIME_SEGMENTS = ['live_controls', 'schedule_budgets'] as const;
export type ScreenTimeSegment = (typeof SCREEN_TIME_SEGMENTS)[number];

export const PIGGY_BANK_SEGMENTS = ['coins_ledger', 'reward_store', 'quest_bounties'] as const;
export type PiggyBankSegment = (typeof PIGGY_BANK_SEGMENTS)[number];

export const CLUBHOUSE_MAIL_SEGMENTS = ['hold_queue', 'family_contacts'] as const;
export type ClubhouseMailSegment = (typeof CLUBHOUSE_MAIL_SEGMENTS)[number];

export const THEME_KEYS_SEGMENTS = ['look_guide', 'grade_input'] as const;
export type ThemeKeysSegment = (typeof THEME_KEYS_SEGMENTS)[number];

export const MAC_TAILSCALE_SEGMENTS = ['hardware_fans', 'remote_access', 'logs_cli'] as const;
export type MacTailscaleSegment = (typeof MAC_TAILSCALE_SEGMENTS)[number];

export type GatewaySegmentId =
  | TodaySchoolSegment
  | AskCompassSegment
  | GamesAppsSegment
  | ScreenTimeSegment
  | PiggyBankSegment
  | ClubhouseMailSegment
  | ThemeKeysSegment
  | MacTailscaleSegment;

export interface GatewaySegmentSpec<T extends string = string> {
  id: T;
  label: string;
}

export interface GatewayTileSegmentDefinition<T extends string = string> {
  key: GatewayCanonicalTileKey;
  tileId:
    | 'today-school'
    | 'ask-compass'
    | 'games'
    | 'screen-time'
    | 'piggy-bank'
    | 'clubhouse-mail'
    | 'theme-keys'
    | 'mac-tailscale';
  defaultSegment: T;
  segments: readonly GatewaySegmentSpec<T>[];
}

export const MAX_GATEWAY_SEGMENTS_PER_TILE = 3 as const;

export const GATEWAY_SEGMENT_CONFIG = {
  today_school: {
    key: 'today_school',
    tileId: 'today-school',
    defaultSegment: 'today',
    segments: [
      { id: 'today', label: 'Today' },
      { id: 'catalog_compass', label: 'Catalog & Compass' },
      { id: 'worksheet_lab', label: 'Worksheets' },
    ],
  },
  ask_compass: {
    key: 'ask_compass',
    tileId: 'ask-compass',
    defaultSegment: 'safety_skills',
    segments: [
      { id: 'transcript', label: 'Transcript' },
      { id: 'safety_skills', label: 'Safety & Skills' },
    ],
  },
  games_apps: {
    key: 'games_apps',
    tileId: 'games',
    defaultSegment: 'library',
    segments: [{ id: 'library', label: 'Library' }],
  },
  screen_time: {
    key: 'screen_time',
    tileId: 'screen-time',
    defaultSegment: 'live_controls',
    segments: [
      { id: 'live_controls', label: 'Live Controls' },
      { id: 'schedule_budgets', label: 'Schedule & Budgets' },
    ],
  },
  piggy_bank: {
    key: 'piggy_bank',
    tileId: 'piggy-bank',
    defaultSegment: 'coins_ledger',
    segments: [
      { id: 'coins_ledger', label: 'Coins & Ledger' },
      { id: 'reward_store', label: 'Reward Store' },
      { id: 'quest_bounties', label: 'Quest Bounties' },
    ],
  },
  clubhouse_mail: {
    key: 'clubhouse_mail',
    tileId: 'clubhouse-mail',
    defaultSegment: 'hold_queue',
    segments: [
      { id: 'hold_queue', label: 'Hold Queue' },
      { id: 'family_contacts', label: 'Family Contacts' },
    ],
  },
  theme_keys: {
    key: 'theme_keys',
    tileId: 'theme-keys',
    defaultSegment: 'look_guide',
    segments: [
      { id: 'look_guide', label: 'Look & Guide' },
      { id: 'grade_input', label: 'Grade & Input' },
    ],
  },
  mac_tailscale: {
    key: 'mac_tailscale',
    tileId: 'mac-tailscale',
    defaultSegment: 'hardware_fans',
    segments: [
      { id: 'hardware_fans', label: 'Hardware & Fans' },
      { id: 'remote_access', label: 'Remote Access' },
      { id: 'logs_cli', label: 'Logs & CLI' },
    ],
  },
} as const satisfies Record<GatewayCanonicalTileKey, GatewayTileSegmentDefinition>;

export type GatewaySegmentConfig = typeof GATEWAY_SEGMENT_CONFIG;

export const GATEWAY_SEGMENT_IDS_BY_KEY: Record<GatewayCanonicalTileKey, readonly string[]> = {
  today_school: TODAY_SCHOOL_SEGMENTS,
  ask_compass: ASK_COMPASS_SEGMENTS,
  games_apps: GAMES_APPS_SEGMENTS,
  screen_time: SCREEN_TIME_SEGMENTS,
  piggy_bank: PIGGY_BANK_SEGMENTS,
  clubhouse_mail: CLUBHOUSE_MAIL_SEGMENTS,
  theme_keys: THEME_KEYS_SEGMENTS,
  mac_tailscale: MAC_TAILSCALE_SEGMENTS,
};

export function toCanonicalTileKey(tileId: string | null | undefined): GatewayCanonicalTileKey | null {
  switch ((tileId ?? '').trim().toLowerCase()) {
    case 'today-school':
    case 'today_school':
      return 'today_school';
    case 'ask-compass':
    case 'ask_compass':
    case 'ask-sparky':
    case 'ask_sparky':
      return 'ask_compass';
    case 'games':
    case 'games-apps':
    case 'games_apps':
      return 'games_apps';
    case 'screen-time':
    case 'screen_time':
      return 'screen_time';
    case 'piggy-bank':
    case 'piggy_bank':
      return 'piggy_bank';
    case 'clubhouse-mail':
    case 'clubhouse_mail':
      return 'clubhouse_mail';
    case 'theme-keys':
    case 'theme_keys':
      return 'theme_keys';
    case 'mac-tailscale':
    case 'mac_tailscale':
      return 'mac_tailscale';
    default:
      return null;
  }
}

/**
 * Normalizes current or legacy v0.8 tab names onto the canonical <= 3 segment IDs for any tile.
 */
export function normalizeGatewaySegment(
  tileId: string,
  rawSegment: string | null | undefined
): string {
  const key = toCanonicalTileKey(tileId);
  if (!key) return rawSegment?.trim() || 'today';
  const def = GATEWAY_SEGMENT_CONFIG[key];
  const valid = GATEWAY_SEGMENT_IDS_BY_KEY[key];
  const cleaned = (rawSegment ?? '').trim().toLowerCase();
  if (!cleaned) return def.defaultSegment;
  if (valid.includes(cleaned)) return cleaned;

  switch (key) {
    case 'today_school':
      if (cleaned === 'review' || cleaned === 'checklist' || cleaned === 'queue') return 'today';
      if (
        cleaned === 'worksheets' ||
        cleaned === 'worksheet-lab' ||
        cleaned === 'lab' ||
        cleaned === 'generate' ||
        cleaned === 'snap'
      ) {
        return 'worksheet_lab';
      }
      if (
        cleaned === 'catalog' ||
        cleaned === 'compass' ||
        cleaned === 'catalog_compass' ||
        cleaned === 'catalog-compass' ||
        cleaned === 'store' ||
        cleaned === 'pacing' ||
        cleaned === 'typing' ||
        cleaned === 'records' ||
        cleaned === 'plan_records' ||
        cleaned === 'plan-records' ||
        cleaned === 'curriculum'
      ) {
        return 'catalog_compass';
      }
      return def.defaultSegment;

    case 'ask_compass':
      if (cleaned === 'transcript' || cleaned === 'chat' || cleaned === 'messages') {
        return 'transcript';
      }
      // setup, skill-packs, guardrails, bots, grokbot-auth, safety-skills -> safety_skills
      return 'safety_skills';

    case 'games_apps':
      return 'library';

    case 'screen_time':
      if (cleaned === 'overrides' || cleaned === 'live-controls' || cleaned === 'live') {
        return 'live_controls';
      }
      if (cleaned === 'limits' || cleaned === 'schedule' || cleaned === 'schedule-budgets') {
        return 'schedule_budgets';
      }
      return def.defaultSegment;

    case 'piggy_bank':
      if (cleaned === 'grant' || cleaned === 'ledger' || cleaned === 'coins-ledger' || cleaned === 'coins') {
        return 'coins_ledger';
      }
      if (cleaned === 'store' || cleaned === 'shop' || cleaned === 'rewards' || cleaned === 'reward-store' || cleaned === 'prizes') {
        return 'reward_store';
      }
      if (cleaned === 'quests' || cleaned === 'quest-bounties' || cleaned === 'bounties') {
        return 'quest_bounties';
      }
      return def.defaultSegment;

    case 'clubhouse_mail':
      if (cleaned === 'quarantine' || cleaned === 'hold-queue' || cleaned === 'hold') {
        return 'hold_queue';
      }
      if (cleaned === 'contacts' || cleaned === 'family-contacts' || cleaned === 'rules') {
        return 'family_contacts';
      }
      return def.defaultSegment;

    case 'theme_keys':
      if (cleaned === 'appearance' || cleaned === 'look-guide' || cleaned === 'theme' || cleaned === 'guide') {
        return 'look_guide';
      }
      if (
        cleaned === 'profile' ||
        cleaned === 'profiles' ||
        cleaned === 'input' ||
        cleaned === 'grade-input' ||
        cleaned === 'keys' ||
        cleaned === 'gamepads'
      ) {
        return 'grade_input';
      }
      return def.defaultSegment;

    case 'mac_tailscale':
      if (cleaned === 'hardware' || cleaned === 'hardware-fans' || cleaned === 'thermal' || cleaned === 'fans') {
        return 'hardware_fans';
      }
      if (cleaned === 'tailscale' || cleaned === 'remote-access' || cleaned === 'remote' || cleaned === 'pairing') {
        return 'remote_access';
      }
      if (cleaned === 'logs' || cleaned === 'logs-cli' || cleaned === 'cli' || cleaned === 'terminal') {
        return 'logs_cli';
      }
      return def.defaultSegment;
  }
}
