import type { VisualThemeMeta } from './themes.js';

/**
 * Official XploreOS Logo-Matched Translucent Glass Theme (Mock 39).
 * Built around Deep Obsidian (#0E1117), Sky Blue (#38BDF8), Warm Orange (#F97316),
 * and Emerald (#10B981) with semi-transparent dark-slate glass windows (blur <= 18px).
 */
export const XPLORE_VISUAL_THEME_META: VisualThemeMeta = {
  id: 'xplore',
  label: 'XploreOS Logo Glass',
  tagline: 'Translucent Orbital Glass',
  description:
    'Semi-transparent dark-slate glass windows over glowing Sky Blue & Warm Orange orbital emblem arcs.',
  isDark: true,
  defaultWallpaper: 'orbital-emblem',
  wallpapers: [
    {
      id: 'orbital-emblem',
      label: 'Orbital Emblem',
      preview:
        'radial-gradient(ellipse at 74% 34%, rgba(249,115,22,0.44), transparent 56%), radial-gradient(ellipse at 26% 68%, rgba(56,189,248,0.48), transparent 58%), radial-gradient(circle at 50% 50%, rgba(249,115,22,0.22), transparent 44%), #0E1117',
    },
    {
      id: 'dual-aurora',
      label: 'Logo Dual Aurora',
      preview:
        'radial-gradient(circle at 28% 36%, rgba(56,189,248,0.46), transparent 60%), radial-gradient(circle at 72% 68%, rgba(249,115,22,0.44), transparent 60%), #0E1117',
    },
    {
      id: 'sky-orbit',
      label: 'Sky Blue Orbit',
      preview:
        'radial-gradient(circle at 34% 62%, rgba(56,189,248,0.50), transparent 64%), radial-gradient(circle at 68% 28%, rgba(16,185,129,0.28), transparent 58%), #0E1117',
    },
    {
      id: 'solar-flare',
      label: 'Warm Orange Flare',
      preview:
        'radial-gradient(circle at 66% 64%, rgba(249,115,22,0.48), transparent 62%), radial-gradient(circle at 30% 34%, rgba(56,189,248,0.34), transparent 60%), #0E1117',
    },
  ],
  previewPalette: {
    canvas: '#0E1117',
    chrome: 'rgba(14, 17, 23, 0.74)',
    chromeText: '#F3F4F6',
    window: 'rgba(16, 22, 31, 0.72)',
    titlebar: 'rgba(12, 17, 25, 0.78)',
    titlebarText: '#F8FAFC',
    accent: '#38BDF8',
    accentSecondary: '#F97316',
    ink: '#F3F4F6',
    inkMuted: '#94A3B8',
    border: 'rgba(56, 189, 248, 0.28)',
  },
  tokens: {
    '--xplore-canvas-bg': '#0e1117',
    '--xplore-surface-glass': 'rgba(18, 24, 34, 0.68)',
    '--xplore-surface-chrome': 'rgba(14, 17, 23, 0.74)',
    '--xplore-surface-window': 'rgba(16, 22, 31, 0.72)',
    '--xplore-surface-titlebar': 'rgba(12, 17, 25, 0.78)',
    '--xplore-surface-elevated': 'rgba(18, 24, 34, 0.76)',
    '--xplore-surface-tile': 'rgba(22, 31, 45, 0.58)',
    '--xplore-surface-tile-hover': 'rgba(32, 45, 65, 0.72)',
    '--xplore-surface-input': 'rgba(12, 17, 25, 0.68)',
    '--xplore-border-hairline': 'rgba(56, 189, 248, 0.22)',
    '--xplore-border-strong': 'rgba(56, 189, 248, 0.44)',
    '--xplore-paper-ivory': '#faf7f0',
    '--xplore-paper-ink': '#18181b',
    '--xplore-text-primary': '#f3f4f6',
    '--xplore-text-secondary': '#dbe4f0',
    '--xplore-text-muted': '#94a3b8',
    '--xplore-chrome-text': '#f3f4f6',
    '--xplore-chrome-muted': '#94a3b8',
    '--xplore-titlebar-text': '#f8fafc',
    '--xplore-titlebar-muted': '#94a3b8',
    '--xplore-accent-primary': '#38bdf8',
    '--xplore-accent-cyan': '#38bdf8',
    '--xplore-accent': '#38bdf8',
    '--xplore-semantic-ok': '#10b981',
    '--xplore-semantic-warn': '#f97316',
    '--xplore-semantic-stop': '#ef4444',
  },
};
