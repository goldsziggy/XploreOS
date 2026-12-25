import { XPLORE_VISUAL_THEME_META } from './themes-xplore.js';

export const AGE_THEMES = ['little', 'explorers', 'adventurers'] as const;
export type AgeTheme = (typeof AGE_THEMES)[number];

export const VISUAL_THEMES = ['obsidian', 'xplore', 'toybox', 'fieldcraft', 'maker'] as const;
export type VisualTheme = (typeof VISUAL_THEMES)[number];
export const DEFAULT_VISUAL_THEME: VisualTheme = 'obsidian';

export interface ThemeWallpaperOption {
  id: string;
  label: string;
  preview: string;
}

export interface VisualThemeMeta {
  id: VisualTheme;
  label: string;
  tagline: string;
  description: string;
  isDark: boolean;
  defaultWallpaper: string;
  wallpapers: ReadonlyArray<ThemeWallpaperOption>;
  previewPalette: {
    canvas: string;
    chrome: string;
    chromeText: string;
    window: string;
    titlebar: string;
    titlebarText: string;
    accent: string;
    accentSecondary: string;
    ink: string;
    inkMuted: string;
    border: string;
  };
  tokens: Record<string, string>;
}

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

export const VISUAL_THEME_META: Record<VisualTheme, VisualThemeMeta> = {
  xplore: XPLORE_VISUAL_THEME_META,
  obsidian: {
    id: 'obsidian',
    label: 'Obsidian',
    tagline: 'Flight-Deck Calm',
    description: 'Matte obsidian canvas, crisp translucent hairlines, and soft avionics acoustics.',
    isDark: true,
    defaultWallpaper: 'aurora',
    wallpapers: [
      {
        id: 'aurora',
        label: 'Obsidian Aurora',
        preview:
          'radial-gradient(circle at 65% 35%, rgba(196,128,62,0.42), transparent 62%), radial-gradient(circle at 30% 65%, rgba(44,108,138,0.45), transparent 65%), #0E1117',
      },
      {
        id: 'midnight',
        label: 'Deep Midnight',
        preview: 'radial-gradient(circle at 55% 32%, rgba(56,114,176,0.45), transparent 66%), #0E1117',
      },
      {
        id: 'horizon',
        label: 'Warm Horizon',
        preview:
          'radial-gradient(circle at 50% 78%, rgba(217,119,6,0.42), transparent 65%), radial-gradient(circle at 38% 24%, rgba(30,64,100,0.42), transparent 65%), #0E1117',
      },
      {
        id: 'nebula',
        label: 'Emerald Slate',
        preview:
          'radial-gradient(circle at 64% 40%, rgba(16,185,129,0.34), transparent 65%), radial-gradient(circle at 30% 52%, rgba(56,189,248,0.36), transparent 65%), #0E1117',
      },
    ],
    previewPalette: {
      canvas: '#0E1117',
      chrome: '#141922',
      chromeText: '#F3F4F6',
      window: '#121720',
      titlebar: '#1C2330',
      titlebarText: '#F3F4F6',
      accent: '#38BDF8',
      accentSecondary: '#10B981',
      ink: '#F3F4F6',
      inkMuted: '#9CA3AF',
      border: 'rgba(255, 255, 255, 0.14)',
    },
    tokens: {
      '--xplore-canvas-bg': '#0e1117',
      '--xplore-surface-glass': 'rgba(20, 25, 34, 0.86)',
      '--xplore-surface-chrome': 'rgba(16, 20, 28, 0.90)',
      '--xplore-surface-window': '#121720',
      '--xplore-surface-titlebar': '#1b2230',
      '--xplore-surface-elevated': '#151b26',
      '--xplore-surface-tile': '#1d2534',
      '--xplore-surface-tile-hover': '#283244',
      '--xplore-surface-input': '#171e2b',
      '--xplore-border-hairline': 'rgba(255, 255, 255, 0.11)',
      '--xplore-border-strong': 'rgba(255, 255, 255, 0.20)',
      '--xplore-paper-ivory': '#faf7f0',
      '--xplore-paper-ink': '#18181b',
      '--xplore-text-primary': '#f3f4f6',
      '--xplore-text-secondary': '#d1d5db',
      '--xplore-text-muted': '#9ca3af',
      '--xplore-chrome-text': '#f3f4f6',
      '--xplore-chrome-muted': '#9ca3af',
      '--xplore-titlebar-text': '#f3f4f6',
      '--xplore-titlebar-muted': '#9ca3af',
      '--xplore-semantic-ok': '#10b981',
      '--xplore-semantic-warn': '#f59e0b',
      '--xplore-semantic-stop': '#ef4444',
      '--xplore-accent-cyan': '#38bdf8',
      '--xplore-accent': '#38bdf8',
    },
  },
  toybox: {
    id: 'toybox',
    label: 'Toybox Pop',
    tagline: 'Playful Blockcraft',
    description: 'Sunny sky polka-dots, butter-yellow titlebars, bold navy ink lines, and marimba clicks.',
    isDark: false,
    defaultWallpaper: 'sky-dots',
    wallpapers: [
      {
        id: 'sky-dots',
        label: 'Sunny Sky Dots',
        preview: 'radial-gradient(circle, #ffffff 2.5px, transparent 2.8px) 0 0 / 16px 16px, #EEF6FF',
      },
      {
        id: 'mint-dots',
        label: 'Meadow Mint',
        preview: 'radial-gradient(circle, #ffffff 2.5px, transparent 2.8px) 0 0 / 16px 16px, #E9FBF2',
      },
      {
        id: 'butter-dots',
        label: 'Lemonade Dots',
        preview: 'radial-gradient(circle, #ffffff 2.5px, transparent 2.8px) 0 0 / 16px 16px, #FEF9DC',
      },
      {
        id: 'peach-dots',
        label: 'Coral Cloud',
        preview: 'radial-gradient(circle, #ffffff 2.5px, transparent 2.8px) 0 0 / 16px 16px, #FFF0EC',
      },
    ],
    previewPalette: {
      canvas: '#EEF6FF',
      chrome: '#FFFFFF',
      chromeText: '#0F172A',
      window: '#FFFFFF',
      titlebar: '#FEF08A',
      titlebarText: '#0F172A',
      accent: '#FB923C',
      accentSecondary: '#38BDF8',
      ink: '#0F172A',
      inkMuted: '#475569',
      border: '#1E293B',
    },
    tokens: {
      '--xplore-canvas-bg': '#eef6ff',
      '--xplore-surface-glass': '#ffffff',
      '--xplore-surface-chrome': '#ffffff',
      '--xplore-surface-window': '#ffffff',
      '--xplore-surface-titlebar': '#fef08a',
      '--xplore-surface-elevated': '#ffffff',
      '--xplore-surface-tile': '#f8fafc',
      '--xplore-surface-tile-hover': '#fef9c3',
      '--xplore-surface-input': '#ffffff',
      '--xplore-border-hairline': '#1e293b',
      '--xplore-border-strong': '#0f172a',
      '--xplore-paper-ivory': '#fffdf7',
      '--xplore-paper-ink': '#0f172a',
      '--xplore-text-primary': '#0f172a',
      '--xplore-text-secondary': '#1e293b',
      '--xplore-text-muted': '#475569',
      '--xplore-chrome-text': '#0f172a',
      '--xplore-chrome-muted': '#475569',
      '--xplore-titlebar-text': '#0f172a',
      '--xplore-titlebar-muted': '#475569',
      '--xplore-semantic-ok': '#16a34a',
      '--xplore-semantic-warn': '#ea580c',
      '--xplore-semantic-stop': '#e11d48',
      '--xplore-accent-cyan': '#0284c7',
      '--xplore-accent': '#fb923c',
    },
  },
  fieldcraft: {
    id: 'fieldcraft',
    label: 'Fieldcraft Atlas',
    tagline: 'Naturalist Study',
    description: 'Oat-linen topographic maps, evergreen-pine chrome, cotton field notebooks, and kalimba cues.',
    isDark: false,
    defaultWallpaper: 'oat-topo',
    wallpapers: [
      {
        id: 'oat-topo',
        label: 'Oat Linen Topo',
        preview: 'repeating-radial-gradient(circle at 30% 40%, transparent 0 11px, rgba(96,86,68,0.16) 11px 12px), #E8E2D5',
      },
      {
        id: 'sage-topo',
        label: 'Meadow Sage',
        preview: 'repeating-radial-gradient(circle at 70% 35%, transparent 0 11px, rgba(45,82,64,0.15) 11px 12px), #DEE4D8',
      },
      {
        id: 'river-topo',
        label: 'River Stone',
        preview: 'repeating-radial-gradient(circle at 45% 65%, transparent 0 11px, rgba(66,78,76,0.15) 11px 12px), #DFE2DE',
      },
      {
        id: 'cedar-topo',
        label: 'Cedar Parchment',
        preview: 'repeating-radial-gradient(circle at 55% 45%, transparent 0 11px, rgba(122,88,52,0.16) 11px 12px), #EADFCF',
      },
    ],
    previewPalette: {
      canvas: '#E8E2D5',
      chrome: '#1C2A24',
      chromeText: '#F4F1EA',
      window: '#F7F4EC',
      titlebar: '#1C2A24',
      titlebarText: '#F4F1EA',
      accent: '#2D7A53',
      accentSecondary: '#C87D20',
      ink: '#1C2420',
      inkMuted: '#57635B',
      border: 'rgba(28, 42, 36, 0.22)',
    },
    tokens: {
      '--xplore-canvas-bg': '#e8e2d5',
      '--xplore-surface-glass': '#1c2a24',
      '--xplore-surface-chrome': '#1c2a24',
      '--xplore-surface-window': '#f7f4ec',
      '--xplore-surface-titlebar': '#1c2a24',
      '--xplore-surface-elevated': '#f4f0e6',
      '--xplore-surface-tile': '#ebe5d7',
      '--xplore-surface-tile-hover': '#e2dac8',
      '--xplore-surface-input': '#fbf9f3',
      '--xplore-border-hairline': 'rgba(28, 42, 36, 0.16)',
      '--xplore-border-strong': 'rgba(28, 42, 36, 0.30)',
      '--xplore-paper-ivory': '#fbf9f3',
      '--xplore-paper-ink': '#1c2420',
      '--xplore-text-primary': '#1c2420',
      '--xplore-text-secondary': '#34423b',
      '--xplore-text-muted': '#5b6860',
      '--xplore-chrome-text': '#f4f1ea',
      '--xplore-chrome-muted': '#b7c2b9',
      '--xplore-titlebar-text': '#f4f1ea',
      '--xplore-titlebar-muted': '#b7c2b9',
      '--xplore-semantic-ok': '#2d7a53',
      '--xplore-semantic-warn': '#c87d20',
      '--xplore-semantic-stop': '#b9382c',
      '--xplore-accent-cyan': '#2d7a53',
      '--xplore-accent': '#c87d20',
    },
  },
  maker: {
    id: 'maker',
    label: 'Maker Bench',
    tagline: 'Daylight Industrial STEM',
    description: 'Anodized silver micro-grid, graphite bezels, Signal Orange faders, and mechanical PBT clicks.',
    isDark: false,
    defaultWallpaper: 'aluminum-grid',
    wallpapers: [
      {
        id: 'aluminum-grid',
        label: 'Anodized Silver',
        preview: 'radial-gradient(circle, rgba(32,35,40,0.22) 1px, transparent 1.2px) 0 0 / 12px 12px, #D8DCE3',
      },
      {
        id: 'putty-grid',
        label: 'Braun Putty',
        preview: 'radial-gradient(circle, rgba(32,35,40,0.18) 1px, transparent 1.2px) 0 0 / 12px 12px, #E4E4E0',
      },
      {
        id: 'blueprint-grid',
        label: 'Drafting Slate',
        preview: 'radial-gradient(circle, rgba(37,99,235,0.25) 1px, transparent 1.2px) 0 0 / 12px 12px, #D6DFEC',
      },
      {
        id: 'graphite-grid',
        label: 'Lab Graphite',
        preview: 'radial-gradient(circle, rgba(255,255,255,0.16) 1px, transparent 1.2px) 0 0 / 12px 12px, #2B3038',
      },
    ],
    previewPalette: {
      canvas: '#D8DCE3',
      chrome: '#202328',
      chromeText: '#F3F4F6',
      window: '#F2F3F5',
      titlebar: '#E2E5EC',
      titlebarText: '#181B20',
      accent: '#FF5A1F',
      accentSecondary: '#2563EB',
      ink: '#181B20',
      inkMuted: '#5B6270',
      border: '#C4C9D2',
    },
    tokens: {
      '--xplore-canvas-bg': '#d8dce3',
      '--xplore-surface-glass': '#202328',
      '--xplore-surface-chrome': '#202328',
      '--xplore-surface-window': '#f2f3f5',
      '--xplore-surface-titlebar': '#e2e5ec',
      '--xplore-surface-elevated': '#eceef2',
      '--xplore-surface-tile': '#e5e8ee',
      '--xplore-surface-tile-hover': '#dbe0e9',
      '--xplore-surface-input': '#ffffff',
      '--xplore-border-hairline': '#c4c9d2',
      '--xplore-border-strong': '#9aa2b1',
      '--xplore-paper-ivory': '#ffffff',
      '--xplore-paper-ink': '#181b20',
      '--xplore-text-primary': '#181b20',
      '--xplore-text-secondary': '#343a46',
      '--xplore-text-muted': '#5b6270',
      '--xplore-chrome-text': '#f3f4f6',
      '--xplore-chrome-muted': '#9ca3af',
      '--xplore-titlebar-text': '#181b20',
      '--xplore-titlebar-muted': '#5b6270',
      '--xplore-semantic-ok': '#10b981',
      '--xplore-semantic-warn': '#ff5a1f',
      '--xplore-semantic-stop': '#dc2626',
      '--xplore-accent-cyan': '#2563eb',
      '--xplore-accent': '#ff5a1f',
    },
  },
};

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
    blurb: 'Oversized labels, spacious Dock, generous hit targets, and auto read-aloud.',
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
    blurb: 'Balanced desktop ergonomics with comfortable reading type and tactile shortcuts.',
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
    blurb: 'Dense desktop ergonomics with crisp telemetry, compact controls, and keyboard shortcuts.',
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

export function isVisualTheme(value: unknown): value is VisualTheme {
  return (
    value === 'obsidian' ||
    value === 'xplore' ||
    value === 'toybox' ||
    value === 'fieldcraft' ||
    value === 'maker'
  );
}

export function resolveVisualTheme(value: unknown): VisualTheme {
  return isVisualTheme(value) ? value : DEFAULT_VISUAL_THEME;
}

export function visualThemeCssVars(visualTheme: VisualTheme): Record<string, string> {
  const meta = VISUAL_THEME_META[resolveVisualTheme(visualTheme)];
  return { ...meta.tokens };
}

/** CSS custom properties shared by the kid shell, starter games SDK, and parent dashboard. */
export function themeCssVars(
  theme: AgeTheme,
  visualTheme: VisualTheme = DEFAULT_VISUAL_THEME
): Record<string, string> {
  const t = THEME_TOKENS[theme];
  const visual = VISUAL_THEME_META[resolveVisualTheme(visualTheme)];
  const p = visual.previewPalette;
  return {
    ...visual.tokens,
    '--xplore-bg': p.canvas,
    '--xplore-bg-accent': p.window,
    '--xplore-parchment': visual.tokens['--xplore-paper-ivory'] ?? XPLORE_V3_TOKENS.paperIvory,
    '--xplore-ink': p.ink,
    '--xplore-ink-muted': p.inkMuted,
    '--xplore-gold': visual.tokens['--xplore-semantic-warn'] ?? t.color.gold,
    '--xplore-gold-deep': t.color.goldDeep,
    '--xplore-dock': p.chrome,
    '--xplore-accent': p.accent,
    '--xplore-danger': visual.tokens['--xplore-semantic-stop'] ?? t.color.danger,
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
