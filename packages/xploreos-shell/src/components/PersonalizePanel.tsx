import React, { useState } from 'react';
import {
  AGE_THEMES,
  GUIDE_IDS,
  THEME_TOKENS,
  VISUAL_THEMES,
  VISUAL_THEME_META,
  type AgeTheme,
  type GuideId,
  type VisualTheme,
} from '@xploreos/shared';
import { Check, Command } from 'lucide-react';
import { updateProfilePreferences } from '../utils/api';
import type { GlassBlurMode } from '../utils/glass-capability';
import { uiSfx } from '../utils/sound-fx';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';

export type WallpaperId = string;

export interface PersonalizePanelProps {
  visualTheme: VisualTheme;
  wallpaper: string;
  guideId: string;
  theme: AgeTheme;
  macKeyboardMode: boolean;
  glassBlurMode?: GlassBlurMode;
  autoLowSpecGlass?: boolean;
  onChangeVisualTheme: (vt: VisualTheme) => void;
  onChangeWallpaper: (wp: string) => void;
  onChangeGuide: (guideId: GuideId) => void;
  onChangeTheme: (theme: AgeTheme) => void;
  onChangeMacKeyboardMode: (enabled: boolean) => void;
  onChangeGlassBlurMode?: (mode: GlassBlurMode) => void;
  onNotify?: (msg: string) => void;
}

export const PersonalizePanel: React.FC<PersonalizePanelProps> = ({
  visualTheme,
  wallpaper,
  guideId,
  theme,
  macKeyboardMode,
  glassBlurMode = 'auto',
  autoLowSpecGlass = false,
  onChangeVisualTheme,
  onChangeWallpaper,
  onChangeGuide,
  onChangeTheme,
  onChangeMacKeyboardMode,
  onChangeGlassBlurMode,
  onNotify,
}) => {
  const [saving, setSaving] = useState(false);

  const activeMeta = VISUAL_THEME_META[visualTheme] ?? VISUAL_THEME_META.xplore;

  const handleSelectVisualTheme = async (vt: VisualTheme) => {
    const meta = VISUAL_THEME_META[vt];
    const defaultWp = meta.defaultWallpaper;
    onChangeVisualTheme(vt);
    setSaving(true);
    await updateProfilePreferences({ visualTheme: vt, wallpaper: defaultWp });
    setSaving(false);
    onNotify?.(`Switched theme to ${meta.label}`);
  };

  const savePref = async (patch: { wallpaper?: string; guideId?: GuideId; theme?: AgeTheme }, label: string) => {
    uiSfx.clickThunk();
    if (patch.wallpaper) onChangeWallpaper(patch.wallpaper);
    if (patch.guideId) onChangeGuide(patch.guideId);
    if (patch.theme) onChangeTheme(patch.theme);
    setSaving(true);
    await updateProfilePreferences(patch);
    setSaving(false);
    onNotify?.(`Updated ${label}`);
  };

  return (
    <div data-testid="personalize-window" style={{ display: 'flex', flexDirection: 'column', gap: 18, padding: 4 }}>
      {/* Visual & Sound Theme 5-Card Switcher */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--xplore-text-primary)' }}>
            Visual &amp; Sound Theme
          </span>
          {saving && <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>Saving...</span>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 8 }}>
          {VISUAL_THEMES.map((vt) => {
            const meta = VISUAL_THEME_META[vt];
            const p = meta.previewPalette;
            const active = visualTheme === vt;
            const isToyboxCard = vt === 'toybox';
            return (
              <button
                key={vt}
                type="button"
                data-testid={`personalize-visual-${vt}`}
                aria-pressed={active}
                onClick={() => void handleSelectVisualTheme(vt)}
                style={{
                  border: `2px solid ${active ? 'var(--xplore-accent)' : 'var(--xplore-border-hairline)'}`,
                  borderRadius: 13,
                  padding: 6,
                  background: active ? 'var(--xplore-surface-tile-hover)' : 'var(--xplore-surface-tile)',
                  color: 'var(--xplore-text-primary)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  textAlign: 'left',
                  transition: 'border-color 120ms ease, background 120ms ease, transform 90ms ease',
                }}
              >
                {/* Crisp Mini Desktop Preview Swatch */}
                <div
                  style={{
                    width: '100%',
                    height: 68,
                    borderRadius: 8,
                    background: meta.wallpapers[0]?.preview ?? p.canvas,
                    border: `1px solid ${p.border}`,
                    position: 'relative',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  {/* Mini Menubar */}
                  <div
                    style={{
                      height: 11,
                      background: p.chrome,
                      borderBottom: isToyboxCard ? '1px solid #1E293B' : `1px solid ${p.border}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0 4px',
                    }}
                  >
                    <span style={{ width: 16, height: 3, borderRadius: 2, background: p.chromeText, opacity: 0.78 }} />
                    <span style={{ display: 'inline-flex', gap: 2.5, alignItems: 'center' }}>
                      <span style={{ width: 7, height: 4, borderRadius: 2, background: p.accentSecondary }} />
                      <span style={{ width: 9, height: 4, borderRadius: 2, background: p.accent }} />
                    </span>
                  </div>

                  {/* Mini Window with Titlebar & Accent Dot */}
                  <div
                    style={{
                      width: '74%',
                      height: 36,
                      margin: '0 auto',
                      borderRadius: 5,
                      background: p.window,
                      border: isToyboxCard ? '1.5px solid #1E293B' : `1px solid ${p.border}`,
                      boxShadow: isToyboxCard ? '0 2px 0 #1E293B' : '0 3px 8px rgba(0, 0, 0, 0.22)',
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <div
                      style={{
                        height: 9,
                        background: p.titlebar,
                        borderBottom: isToyboxCard ? '1px solid #1E293B' : `1px solid ${p.border}`,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2.5,
                        padding: '0 4px',
                      }}
                    >
                      <span style={{ width: 3.5, height: 3.5, borderRadius: '50%', background: '#FF5F56' }} />
                      <span style={{ width: 3.5, height: 3.5, borderRadius: '50%', background: '#FACC15' }} />
                      <span style={{ width: 3.5, height: 3.5, borderRadius: '50%', background: '#22C55E' }} />
                    </div>
                    <div
                      style={{
                        flex: 1,
                        padding: '4px 5px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 4,
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1 }}>
                        <span style={{ width: '82%', height: 3, borderRadius: 2, background: p.ink, opacity: 0.72 }} />
                        <span style={{ width: '56%', height: 2.5, borderRadius: 2, background: p.inkMuted, opacity: 0.65 }} />
                      </div>
                      <span
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: '50%',
                          background: p.accent,
                          border: isToyboxCard ? '1px solid #1E293B' : 'none',
                          flexShrink: 0,
                        }}
                      />
                    </div>
                  </div>

                  {/* Mini Dock */}
                  <div
                    style={{
                      width: '54%',
                      height: 7,
                      margin: '0 auto 3px',
                      borderRadius: 4,
                      background: p.chrome,
                      border: isToyboxCard ? '1px solid #1E293B' : `1px solid ${p.border}`,
                    }}
                  />

                  {active && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 13,
                        right: 4,
                        width: 17,
                        height: 17,
                        borderRadius: '50%',
                        background: 'var(--xplore-semantic-ok)',
                        color: '#ffffff',
                        display: 'grid',
                        placeItems: 'center',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                      }}
                    >
                      <Check size={10} strokeWidth={3} />
                    </span>
                  )}
                </div>

                <div style={{ padding: '0 2px' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.22 }}>{meta.label}</div>
                  <div style={{ fontSize: 10.5, color: 'var(--xplore-text-muted)', lineHeight: 1.3 }}>
                    {meta.tagline}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        {visualTheme === 'xplore' && onChangeGlassBlurMode && (
          <div
            data-testid="personalize-glass-blur-row"
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
              padding: '7px 10px', borderRadius: 11, background: 'var(--xplore-surface-tile)', border: '1px solid var(--xplore-border-hairline)',
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--xplore-text-secondary)' }}>
              Glass Blur{' '}
              <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--xplore-text-muted)' }}>
                {autoLowSpecGlass ? '(Low-Power Auto)' : '(Glass Active)'}
              </span>
            </span>
            <div style={{ display: 'inline-flex', gap: 5 }}>
              {([{ id: 'auto', label: 'Auto' }, { id: 'on', label: 'On' }, { id: 'off', label: 'Low-Power' }] as const).map((opt) => {
                const active = glassBlurMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`personalize-glass-${opt.id}`}
                    aria-pressed={active}
                    className={`xploreos-pill-btn ${active ? 'xploreos-pill-blue' : ''}`}
                    style={{ padding: '4px 10px', fontSize: 11.5 }}
                    onClick={() => {
                      uiSfx.clickThunk();
                      onChangeGlassBlurMode(opt.id);
                      onNotify?.(`Glass Blur set to ${opt.label}`);
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Active Theme Backdrop Wallpaper Variants */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--xplore-text-primary)' }}>
          Backdrop Atmosphere · {activeMeta.label}
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
          {activeMeta.wallpapers.map((wp) => {
            const active = wallpaper === wp.id;
            return (
              <button
                key={wp.id}
                type="button"
                data-testid={`personalize-wp-${wp.id}`}
                aria-pressed={active}
                onClick={() => void savePref({ wallpaper: wp.id }, wp.label)}
                style={{
                  border: `1.5px solid ${active ? 'var(--xplore-semantic-ok)' : 'var(--xplore-border-hairline)'}`,
                  borderRadius: 12,
                  padding: 6,
                  background: active ? 'var(--xplore-surface-tile-hover)' : 'var(--xplore-surface-tile)',
                  color: 'var(--xplore-text-primary)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  alignItems: 'center',
                }}
              >
                <div
                  style={{
                    width: '100%',
                    height: 46,
                    borderRadius: 8,
                    background: wp.preview,
                    border: '1px solid var(--xplore-border-hairline)',
                    position: 'relative',
                  }}
                >
                  {active && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 5,
                        right: 5,
                        width: 17,
                        height: 17,
                        borderRadius: '50%',
                        background: 'var(--xplore-semantic-ok)',
                        color: '#ffffff',
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <Check size={10} strokeWidth={3} />
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 11.5, fontWeight: 600, textAlign: 'center' }}>{wp.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Guide Portrait Selection */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--xplore-text-primary)' }}>
          Today Guide Companion
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10 }}>
          {GUIDE_IDS.map((id) => {
            const active = guideId === id;
            const name = id[0].toUpperCase() + id.slice(1);
            return (
              <button
                key={id}
                type="button"
                data-testid={`personalize-guide-${id}`}
                aria-pressed={active}
                onClick={() => void savePref({ guideId: id }, `${name} guide`)}
                style={{
                  border: `1.5px solid ${active ? 'var(--xplore-semantic-warn)' : 'var(--xplore-border-hairline)'}`,
                  borderRadius: 12,
                  padding: 8,
                  background: active ? 'var(--xplore-surface-tile-hover)' : 'var(--xplore-surface-tile)',
                  color: 'var(--xplore-text-primary)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <GuideSpriteAvatar
                  guideId={id}
                  size={52}
                  radius={12}
                  animation={active ? 'cheer' : 'idle'}
                  waveOnHover
                  alt={name}
                />
                <span style={{ fontSize: 12, fontWeight: 600 }}>{name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Ergonomics & Text Comfort Tier */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--xplore-text-primary)' }}>
          Text Size &amp; Workspace Comfort
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {AGE_THEMES.map((t) => {
            const tok = THEME_TOKENS[t];
            const active = theme === t;
            return (
              <button
                key={t}
                type="button"
                data-testid={`personalize-theme-${t}`}
                aria-pressed={active}
                onClick={() => void savePref({ theme: t }, `${tok.label} layout`)}
                style={{
                  border: `1.5px solid ${active ? 'var(--xplore-accent-cyan)' : 'var(--xplore-border-hairline)'}`,
                  borderRadius: 12,
                  padding: '10px 12px',
                  background: active ? 'var(--xplore-surface-tile-hover)' : 'var(--xplore-surface-tile)',
                  color: 'var(--xplore-text-primary)',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{tok.label}</div>
                <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>
                  Ages {tok.ages} · {tok.minLabelPx}px+ labels
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Mac Keyboard Shortcuts Toggle Card */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--xplore-text-primary)' }}>
          Keyboard Mode
        </span>
        <button
          type="button"
          data-testid="personalize-mac-keys-toggle"
          aria-pressed={macKeyboardMode}
          onClick={() => {
            uiSfx.clickThunk();
            onChangeMacKeyboardMode(!macKeyboardMode);
          }}
          style={{
            border: `1.5px solid ${macKeyboardMode ? 'var(--xplore-accent-cyan)' : 'var(--xplore-border-hairline)'}`,
            borderRadius: 12,
            padding: '12px 14px',
            background: macKeyboardMode ? 'var(--xplore-surface-tile-hover)' : 'var(--xplore-surface-tile)',
            color: 'var(--xplore-text-primary)',
            textAlign: 'left',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            transition: 'border-color 120ms ease, background 120ms ease',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                display: 'grid',
                placeItems: 'center',
                background: macKeyboardMode ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.12)',
                color: macKeyboardMode ? 'var(--xplore-accent-cyan)' : 'var(--xplore-text-muted)',
                flexShrink: 0,
              }}
            >
              <Command size={17} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>Command Keyboard Shortcuts (⌘ + Arrows)</div>
              <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)', lineHeight: 1.35 }}>
                {macKeyboardMode
                  ? 'On — ⌘+←/→ jump line, ⌥+←/→ jump word, ⌘+C/V/Z edit (Right ⌘ stays Talk)'
                  : 'Off — Standard PC / Linux Ctrl keyboard shortcuts'}
              </div>
            </div>
          </div>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '4px 10px',
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 700,
              flexShrink: 0,
              background: macKeyboardMode ? 'rgba(56, 189, 248, 0.18)' : 'var(--xplore-surface-elevated)',
              border: `1px solid ${macKeyboardMode ? 'var(--xplore-accent-cyan)' : 'var(--xplore-border-hairline)'}`,
              color: macKeyboardMode ? 'var(--xplore-accent-cyan)' : 'var(--xplore-text-muted)',
            }}
          >
            {macKeyboardMode && <Check size={11} strokeWidth={3} />}
            {macKeyboardMode ? 'Mac On' : 'PC Mode'}
          </span>
        </button>
      </section>
    </div>
  );
};
