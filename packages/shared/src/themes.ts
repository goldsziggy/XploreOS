export const AGE_THEMES = ['little', 'explorers', 'adventurers'] as const;
export type AgeTheme = (typeof AGE_THEMES)[number];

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
    blurb: 'A picture map home with big labels.',
    minLabelPx: 20,
    color: {
      bg: '#7EC8F0',
      bgAccent: '#B6E37A',
      parchment: '#FFF8E8',
      ink: '#3B2412',
      inkMuted: '#6B4630',
      gold: '#F6C453',
      goldDeep: '#C4842A',
      dock: 'rgba(255, 250, 240, 0.96)',
      accent: '#2F9E5A',
      danger: '#D4534A',
    },
    type: { label: 20, body: 20, title: 36 },
    radius: { card: 32, control: 22, dock: 32 },
    space: { pad: 24, gap: 18, dockPad: 16 },
    layout: 'picture-map',
    showMapDock: false,
    showKeyboardHints: false,
  },
  explorers: {
    id: 'explorers',
    label: 'Explorers',
    ages: '6–8',
    blurb: 'The parchment desk, plus a Map in the dock.',
    minLabelPx: 18,
    color: {
      bg: '#E7C98A',
      bgAccent: '#F6E7C3',
      parchment: '#FFFDF6',
      ink: '#4A2B0B',
      inkMuted: '#7A5424',
      gold: '#E6B85C',
      goldDeep: '#9C6B1F',
      dock: 'rgba(253, 244, 218, 0.94)',
      accent: '#1F9E59',
      danger: '#DC3F37',
    },
    type: { label: 18, body: 18, title: 28 },
    radius: { card: 22, control: 16, dock: 24 },
    space: { pad: 18, gap: 14, dockPad: 12 },
    layout: 'desk',
    showMapDock: true,
    showKeyboardHints: false,
  },
  adventurers: {
    id: 'adventurers',
    label: 'Adventurers',
    ages: '9–12',
    blurb: 'A dusk desk with a denser layout and keyboard hints.',
    minLabelPx: 14,
    color: {
      bg: '#141A30',
      bgAccent: '#243056',
      parchment: '#1E2744',
      ink: '#F6E7C1',
      inkMuted: '#C9B48A',
      gold: '#E0B15A',
      goldDeep: '#8C6230',
      dock: 'rgba(22, 28, 48, 0.94)',
      accent: '#6EE7B7',
      danger: '#F0A3A0',
    },
    type: { label: 14, body: 15, title: 22 },
    radius: { card: 12, control: 8, dock: 14 },
    space: { pad: 10, gap: 8, dockPad: 6 },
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
