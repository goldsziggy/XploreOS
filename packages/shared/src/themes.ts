export const AGE_THEMES = ['little', 'explorers', 'adventurers'] as const;
export type AgeTheme = (typeof AGE_THEMES)[number];

/** SpaceX / xAI obsidian-glass visual design system tokens shared by shell & dashboard. */
export const XPLORE_V3_TOKENS = {
  canvasBg: '#0E1117',
  surfaceGlass: 'rgba(20, 25, 34, 0.82)',
  surfaceElevated: 'rgba(28, 35, 48, 0.90)',
  borderHairline: 'rgba(255, 255, 255, 0.11)',
  paperIvory: '#FAF7F0',
  paperInk: '#18181B',
  textPrimary: '#F3F4F6',
  textMuted: '#9CA3AF',
  semanticOk: '#10B981',
  semanticWarn: '#F59E0B',
  semanticStop: '#EF4444',
} as const;

export interface DesignTokens {
  id: AgeTheme;
  label: string;
  ages: string;
  blurb: string;
  /** Minimum size for kid-facing labels in this theme. */
  minLabelPx: number;
  color: {
    bg: string;
    bgAccent: string;
    parchment: string;
    ink: string;
    inkMuted: string;
    gold: string;
    goldDeep: string;
    dock: string;
    accent: string;
    danger: string;
  };
  type: {
    label: number;
    body: number;
    title: number;
  };
  radius: {
    card: number;
    control: number;
    dock: number;
  };
  space: {
    pad: number;
    gap: number;
    dockPad: number;
  };
  layout: 'picture-map' | 'desk' | 'dense-desk';
  showMapDock: boolean;
  showKeyboardHints: boolean;
}

export const THEME_TOKENS: Record<AgeTheme, DesignTokens> = {
  little: {
    id: 'little',
    label: 'Little Explorers',
    ages: '4–6',
    blurb: 'Calm obsidian desk with oversized labels, spacious Dock, and auto read-aloud.',
    minLabelPx: 20,
    color: {
      bg: XPLORE_V3_TOKENS.canvasBg,
      bgAccent: '#182030',
      parchment: XPLORE_V3_TOKENS.paperIvory,
      ink: XPLORE_V3_TOKENS.textPrimary,
      inkMuted: XPLORE_V3_TOKENS.textMuted,
      gold: XPLORE_V3_TOKENS.semanticWarn,
      goldDeep: '#B45309',
      dock: XPLORE_V3_TOKENS.surfaceGlass,
      accent: XPLORE_V3_TOKENS.semanticOk,
      danger: XPLORE_V3_TOKENS.semanticStop,
    },
    type: { label: 20, body: 20, title: 34 },
    radius: { card: 20, control: 14, dock: 26 },
    space: { pad: 22, gap: 16, dockPad: 14 },
    layout: 'desk',
    showMapDock: false,
    showKeyboardHints: false,
  },
  explorers: {
    id: 'explorers',
    label: 'Explorers',
    ages: '6–8',
    blurb: 'Balanced obsidian-glass desktop with warm ivory writing sheets and tactile shortcuts.',
    minLabelPx: 18,
    color: {
      bg: XPLORE_V3_TOKENS.canvasBg,
      bgAccent: '#171E2C',
      parchment: XPLORE_V3_TOKENS.paperIvory,
      ink: XPLORE_V3_TOKENS.textPrimary,
      inkMuted: XPLORE_V3_TOKENS.textMuted,
      gold: XPLORE_V3_TOKENS.semanticWarn,
      goldDeep: '#B45309',
      dock: XPLORE_V3_TOKENS.surfaceGlass,
      accent: XPLORE_V3_TOKENS.semanticOk,
      danger: XPLORE_V3_TOKENS.semanticStop,
    },
    type: { label: 18, body: 18, title: 26 },
    radius: { card: 16, control: 12, dock: 22 },
    space: { pad: 16, gap: 12, dockPad: 10 },
    layout: 'desk',
    showMapDock: false,
    showKeyboardHints: true,
  },
  adventurers: {
    id: 'adventurers',
    label: 'Adventurers',
    ages: '9–12',
    blurb: 'Dense obsidian desktop with crisp telemetry, compact controls, and keyboard shortcuts.',
    minLabelPx: 14,
    color: {
      bg: XPLORE_V3_TOKENS.canvasBg,
      bgAccent: '#141A24',
      parchment: XPLORE_V3_TOKENS.paperIvory,
      ink: XPLORE_V3_TOKENS.textPrimary,
      inkMuted: XPLORE_V3_TOKENS.textMuted,
      gold: XPLORE_V3_TOKENS.semanticWarn,
      goldDeep: '#92400E',
      dock: XPLORE_V3_TOKENS.surfaceGlass,
      accent: XPLORE_V3_TOKENS.semanticOk,
      danger: XPLORE_V3_TOKENS.semanticStop,
    },
    type: { label: 14, body: 15, title: 22 },
    radius: { card: 12, control: 8, dock: 18 },
    space: { pad: 12, gap: 8, dockPad: 8 },
    layout: 'dense-desk',
    showMapDock: false,
    showKeyboardHints: true,
  },
};

export function isAgeTheme(value: unknown): value is AgeTheme {
  return value === 'little' || value === 'explorers' || value === 'adventurers';
}

/** CSS custom properties shared by the kid shell and the parent dashboard. */
export function themeCssVars(theme: AgeTheme): Record<string, string> {
  const t = THEME_TOKENS[theme];
  return {
    '--xplore-canvas-bg': XPLORE_V3_TOKENS.canvasBg,
    '--xplore-surface-glass': XPLORE_V3_TOKENS.surfaceGlass,
    '--xplore-surface-elevated': XPLORE_V3_TOKENS.surfaceElevated,
    '--xplore-border-hairline': XPLORE_V3_TOKENS.borderHairline,
    '--xplore-paper-ivory': XPLORE_V3_TOKENS.paperIvory,
    '--xplore-paper-ink': XPLORE_V3_TOKENS.paperInk,
    '--xplore-text-primary': XPLORE_V3_TOKENS.textPrimary,
    '--xplore-text-muted': XPLORE_V3_TOKENS.textMuted,
    '--xplore-semantic-ok': XPLORE_V3_TOKENS.semanticOk,
    '--xplore-semantic-warn': XPLORE_V3_TOKENS.semanticWarn,
    '--xplore-semantic-stop': XPLORE_V3_TOKENS.semanticStop,
    '--xplore-bg': t.color.bg,
    '--xplore-bg-accent': t.color.bgAccent,
    '--xplore-parchment': t.color.parchment,
    '--xplore-ink': t.color.ink,
    '--xplore-ink-muted': t.color.inkMuted,
    '--xplore-gold': t.color.gold,
    '--xplore-gold-deep': t.color.goldDeep,
    '--xplore-dock': t.color.dock,
    '--xplore-accent': t.color.accent,
    '--xplore-danger': t.color.danger,
    '--xplore-label-min': `${t.minLabelPx}px`,
    '--xplore-type-label': `${t.type.label}px`,
    '--xplore-type-body': `${t.type.body}px`,
    '--xplore-type-title': `${t.type.title}px`,
    '--xplore-radius-card': `${t.radius.card}px`,
    '--xplore-radius-control': `${t.radius.control}px`,
    '--xplore-radius-dock': `${t.radius.dock}px`,
    '--xplore-space-pad': `${t.space.pad}px`,
    '--xplore-space-gap': `${t.space.gap}px`,
    '--xplore-space-dock': `${t.space.dockPad}px`,
  };
}
