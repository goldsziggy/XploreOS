export const VALID_VISUAL_THEMES = ['obsidian', 'xplore', 'toybox', 'fieldcraft', 'maker'];

export const VISUAL_THEME_TOKENS = {
  xplore: {
    color: {
      bg: '#0E1117',
      bgAccent: '#10161F',
      parchment: '#FAF7F0',
      ink: '#F3F4F6',
      inkMuted: '#94A3B8',
      gold: '#F97316',
      goldDeep: '#C2410C',
      dock: '#0E1117',
      accent: '#38BDF8',
      danger: '#EF4444',
    },
    palette: {
      canvas: '#0E1117',
      chrome: 'rgba(14, 17, 23, 0.74)',
      titlebar: 'rgba(12, 17, 25, 0.78)',
      window: 'rgba(16, 22, 31, 0.72)',
      accent: '#38BDF8',
      border: 'rgba(56, 189, 248, 0.22)',
    },
  },
  obsidian: {
    color: {
      bg: '#0E1117',
      bgAccent: '#121720',
      parchment: '#FAF7F0',
      ink: '#F3F4F6',
      inkMuted: '#9CA3AF',
      gold: '#F59E0B',
      goldDeep: '#B45309',
      dock: '#141922',
      accent: '#38BDF8',
      danger: '#EF4444',
    },
    palette: {
      canvas: '#0E1117',
      chrome: '#141922',
      titlebar: '#1C2330',
      window: '#121720',
      accent: '#38BDF8',
      border: 'rgba(255, 255, 255, 0.14)',
    },
  },
  toybox: {
    color: {
      bg: '#EEF6FF',
      bgAccent: '#FFFFFF',
      parchment: '#FFFDF7',
      ink: '#0F172A',
      inkMuted: '#475569',
      gold: '#EA580C',
      goldDeep: '#C2410C',
      dock: '#FFFFFF',
      accent: '#FB923C',
      danger: '#E11D48',
    },
    palette: {
      canvas: '#EEF6FF',
      chrome: '#FFFFFF',
      titlebar: '#FEF08A',
      window: '#FFFFFF',
      accent: '#FB923C',
      border: '#1E293B',
    },
  },
  fieldcraft: {
    color: {
      bg: '#E8E2D5',
      bgAccent: '#F7F4EC',
      parchment: '#FBF9F3',
      ink: '#1C2420',
      inkMuted: '#57635B',
      gold: '#C87D20',
      goldDeep: '#92400E',
      dock: '#1C2A24',
      accent: '#2D7A53',
      danger: '#B9382C',
    },
    palette: {
      canvas: '#E8E2D5',
      chrome: '#1C2A24',
      titlebar: '#1C2A24',
      window: '#F7F4EC',
      accent: '#2D7A53',
      border: 'rgba(28, 42, 36, 0.22)',
    },
  },
  maker: {
    color: {
      bg: '#D8DCE3',
      bgAccent: '#F2F3F5',
      parchment: '#FFFFFF',
      ink: '#181B20',
      inkMuted: '#5B6270',
      gold: '#FF5A1F',
      goldDeep: '#C2410C',
      dock: '#202328',
      accent: '#FF5A1F',
      danger: '#DC2626',
    },
    palette: {
      canvas: '#D8DCE3',
      chrome: '#202328',
      titlebar: '#E2E5EC',
      window: '#F2F3F5',
      accent: '#FF5A1F',
      border: '#C4C9D2',
    },
  },
};

export function resolveVisualTheme(value) {
  return typeof value === 'string' && VALID_VISUAL_THEMES.includes(value) ? value : 'obsidian';
}

export function buildVisualThemeTokens(ageTheme, visualTheme) {
  const vt = resolveVisualTheme(visualTheme);
  const base = VISUAL_THEME_TOKENS[vt];
  const minLabelPx = ageTheme === 'little' ? 20 : ageTheme === 'adventurers' ? 14 : 18;
  return {
    visualTheme: vt,
    minLabelPx,
    color: { ...base.color },
    palette: { ...base.palette },
  };
}

export function applyThemeToDocument(payload) {
  if (typeof document === 'undefined') return;
  const visualTheme = resolveVisualTheme(payload?.visualTheme);
  const root = document.documentElement;
  if (root) {
    root.dataset.visualTheme = visualTheme;
    if (payload?.theme) root.dataset.theme = payload.theme;
  }
  if (document.body) {
    document.body.dataset.visualTheme = visualTheme;
    if (payload?.theme) document.body.dataset.theme = payload.theme;
  }
  const tokens = payload?.tokens;
  if (!tokens || typeof tokens !== 'object' || !root) return;
  for (const [key, value] of Object.entries(tokens)) {
    if (key.startsWith('--') && typeof value === 'string') {
      root.style.setProperty(key, value);
    }
  }
  if (tokens.color && typeof tokens.color === 'object') {
    const c = tokens.color;
    if (c.bg) root.style.setProperty('--bg', c.bg);
    if (c.bgAccent) root.style.setProperty('--bg-accent', c.bgAccent);
    if (c.parchment) root.style.setProperty('--parchment', c.parchment);
    if (c.ink) root.style.setProperty('--ink', c.ink);
    if (c.inkMuted) root.style.setProperty('--muted', c.inkMuted);
    if (c.gold) root.style.setProperty('--gold', c.gold);
    if (c.goldDeep) root.style.setProperty('--gold-deep', c.goldDeep);
    if (c.accent) root.style.setProperty('--good', c.accent);
    if (c.danger) root.style.setProperty('--bad', c.danger);
  }
  if (tokens.palette && typeof tokens.palette === 'object') {
    const p = tokens.palette;
    if (p.canvas) root.style.setProperty('--xplore-canvas-bg', p.canvas);
    if (p.chrome) root.style.setProperty('--xplore-surface-chrome', p.chrome);
    if (p.titlebar) root.style.setProperty('--xplore-surface-titlebar', p.titlebar);
    if (p.window) root.style.setProperty('--xplore-surface-window', p.window);
    if (p.accent) root.style.setProperty('--xplore-accent', p.accent);
    if (p.border) root.style.setProperty('--xplore-border-hairline', p.border);
  }
  if (Number.isFinite(Number(tokens.minLabelPx))) {
    root.style.setProperty('--label', `${Number(tokens.minLabelPx)}px`);
  }
}
