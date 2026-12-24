import type {
  GameControlMapping,
  GameManualPage,
  GameMediaType,
} from '@xploreos/shared';

export const PROFILE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
export const SLUG_RE = /^[a-z0-9-]{1,80}$/;
export const SLOT_ID_RE = /^[a-zA-Z0-9_-]{1,48}$/;

export interface PackageSynthesisHints {
  platform?: string;
  mediaType?: GameMediaType;
  frontCoverUrl?: string;
  releaseYear?: number;
  genre?: string;
  platformLabel?: string;
  tagline?: string;
  backScreenshots?: string[];
  featureBullets?: string[];
  accentColor?: string;
  boxCode?: string;
  controlsMap?: GameControlMapping[];
  manualPages?: GameManualPage[];
  cachedOffline?: boolean;
}

export interface StoredSlotRecord {
  slotId: string;
  label: string;
  updatedAt: string;
  playMinutes: number;
  summary: string;
  thumbFile?: string | null;
  tier?: 'core' | 'medium' | 'hard';
}

export const CONSOLE_META: Record<
  GameMediaType,
  {
    platformLabel: string;
    defaultYear: number;
    defaultGenre: string;
    accentColor: string;
    codePrefix: string;
    controls: GameControlMapping[];
  }
> = {
  'snes-cart': {
    platformLabel: 'Super 16-Bit Cart',
    defaultYear: 1994,
    defaultGenre: '16-Bit Arcade & Adventure',
    accentColor: '#7C3AED',
    codePrefix: 'SNS',
    controls: [
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Move character / aim' },
      { keys: 'Z / X', gamepad: 'B / A', action: 'Jump & Primary Action' },
      { keys: 'A / S', gamepad: 'Y / X', action: 'Dash / Special Tool' },
      { keys: 'Return', gamepad: 'Start', action: 'Pause & Status Menu' },
    ],
  },
  'nes-cart': {
    platformLabel: '8-Bit Classic Cart',
    defaultYear: 1989,
    defaultGenre: '8-Bit Classic',
    accentColor: '#DC2626',
    codePrefix: 'NES',
    controls: [
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Move & climb' },
      { keys: 'Z', gamepad: 'B', action: 'Run / Action' },
      { keys: 'X', gamepad: 'A', action: 'Jump / Confirm' },
      { keys: 'Return', gamepad: 'Start', action: 'Start / Pause' },
    ],
  },
  'gba-cart': {
    platformLabel: 'Pocket Advance Cart',
    defaultYear: 2003,
    defaultGenre: 'Handheld Quest',
    accentColor: '#4F46E5',
    codePrefix: 'AGB',
    controls: [
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Move & browse menus' },
      { keys: 'Z / X', gamepad: 'B / A', action: 'Cancel / Confirm & Jump' },
      { keys: 'A / S', gamepad: 'L / R', action: 'Shoulder Ability / Page Flip' },
      { keys: 'Return', gamepad: 'Start', action: 'Menu & Save' },
    ],
  },
  'n64-cart': {
    platformLabel: '64-Bit 3D Cart',
    defaultYear: 1998,
    defaultGenre: '3D Adventure',
    accentColor: '#0284C7',
    codePrefix: 'NUS',
    controls: [
      { keys: 'Arrow Keys', gamepad: 'Control Stick', action: '3D Movement' },
      { keys: 'Z / X', gamepad: 'B / A', action: 'Action / Jump' },
      { keys: 'A / S', gamepad: 'Z-Trig / R', action: 'Crouch / Camera Center' },
      { keys: 'Return', gamepad: 'Start', action: 'Pause & Map' },
    ],
  },
  'genesis-cart': {
    platformLabel: 'Mega 16-Bit Cart',
    defaultYear: 1993,
    defaultGenre: '16-Bit Action',
    accentColor: '#1D4ED8',
    codePrefix: 'MK',
    controls: [
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Run & steer' },
      { keys: 'Z / X / A', gamepad: 'A / B / C', action: 'Spin, Jump & Action' },
      { keys: 'Return', gamepad: 'Start', action: 'Pause Game' },
      { keys: 'Space', gamepad: 'Mode', action: 'Quick Restart / Boost' },
    ],
  },
  'cd-jewel': {
    platformLabel: '90s Interactive CD-ROM',
    defaultYear: 1997,
    defaultGenre: 'Classic Discovery CD-ROM',
    accentColor: '#0EA5E9',
    codePrefix: 'XCD',
    controls: [
      { keys: 'Trackpad / Click', gamepad: 'Pointer / A', action: 'Explore scenes & click objects' },
      { keys: 'Space / Return', gamepad: 'Start / A', action: 'Confirm or skip cutscene' },
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Navigate menus & mini-games' },
      { keys: 'F12', gamepad: 'Home', action: 'Return to XploreOS Desk' },
    ],
  },
  'xplore-module': {
    platformLabel: 'XploreOS Lab Module',
    defaultYear: 2026,
    defaultGenre: 'Interactive Learning Lab',
    accentColor: '#10B981',
    codePrefix: 'XPL',
    controls: [
      { keys: 'Trackpad / Click', gamepad: 'D-Pad + A', action: 'Select cards, tiles & switches' },
      { keys: 'Arrow Keys', gamepad: 'D-Pad', action: 'Move focus or navigate grid' },
      { keys: 'Return / Space', gamepad: 'A / Start', action: 'Submit answer or run test' },
      { keys: 'Right Cmd', gamepad: 'Mic Hold', action: 'Speak answers or notes aloud' },
    ],
  },
};
