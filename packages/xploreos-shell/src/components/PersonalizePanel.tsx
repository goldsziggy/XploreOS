import React, { useState } from 'react';
import { AGE_THEMES, GUIDE_IDS, THEME_TOKENS, type AgeTheme, type GuideId } from '@xploreos/shared';
import { Check } from 'lucide-react';
import { updateProfilePreferences } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

export type WallpaperId = 'aurora' | 'midnight' | 'horizon' | 'nebula';

const WALLPAPERS: Array<{ id: WallpaperId; label: string; preview: string }> = [
  {
    id: 'aurora',
    label: 'Obsidian Aurora',
    preview:
      'radial-gradient(circle at 65% 35%, rgba(196,128,62,0.42), transparent 62%), radial-gradient(circle at 30% 65%, rgba(44,108,138,0.45), transparent 65%), #0E1117',
  },
  {
    id: 'midnight',
    label: 'Deep Midnight',
    preview:
      'radial-gradient(circle at 55% 32%, rgba(56,114,176,0.45), transparent 66%), #0E1117',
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
];

export const PersonalizePanel: React.FC<{
  wallpaper: WallpaperId;
  guideId: string;
  theme: AgeTheme;
  onChangeWallpaper: (wp: WallpaperId) => void;
  onChangeGuide: (guideId: GuideId) => void;
  onChangeTheme: (theme: AgeTheme) => void;
  onNotify?: (msg: string) => void;
}> = ({ wallpaper, guideId, theme, onChangeWallpaper, onChangeGuide, onChangeTheme, onNotify }) => {
  const [saving, setSaving] = useState(false);

  const savePref = async (patch: { wallpaper?: WallpaperId; guideId?: GuideId; theme?: AgeTheme }, label: string) => {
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
      {/* Static Obsidian Atmospheric Wallpapers */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: '#F3F4F6' }}>Backdrop Atmosphere</span>
          {saving && <span style={{ fontSize: 11.5, color: '#9CA3AF' }}>Saving...</span>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
          {WALLPAPERS.map((wp) => {
            const active = wallpaper === wp.id;
            return (
              <button
                key={wp.id}
                type="button"
                data-testid={`personalize-wp-${wp.id}`}
                onClick={() => void savePref({ wallpaper: wp.id }, wp.label)}
                style={{
                  border: `1.5px solid ${active ? '#10B981' : 'rgba(255,255,255,0.12)'}`,
                  borderRadius: 12,
                  padding: 6,
                  background: 'rgba(20, 25, 34, 0.72)',
                  color: '#F3F4F6',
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
                    height: 52,
                    borderRadius: 8,
                    background: wp.preview,
                    position: 'relative',
                  }}
                >
                  {active && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 5,
                        right: 5,
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: '#10B981',
                        color: '#06281C',
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <Check size={11} strokeWidth={3} />
                    </span>
                  )}
                </div>
                <span style={{ fontSize: 12, fontWeight: 500 }}>{wp.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Guide Portrait Selection */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: '#F3F4F6' }}>Today Guide Companion</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 10 }}>
          {GUIDE_IDS.map((id) => {
            const active = guideId === id;
            const name = id[0].toUpperCase() + id.slice(1);
            return (
              <button
                key={id}
                type="button"
                data-testid={`personalize-guide-${id}`}
                onClick={() => void savePref({ guideId: id }, `${name} guide`)}
                style={{
                  border: `1.5px solid ${active ? '#F59E0B' : 'rgba(255,255,255,0.12)'}`,
                  borderRadius: 12,
                  padding: 8,
                  background: active ? 'rgba(245, 158, 11, 0.14)' : 'rgba(20, 25, 34, 0.72)',
                  color: '#F3F4F6',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <img
                  src={`/games/guides/${id}/portrait.jpg`}
                  alt={name}
                  style={{ width: 52, height: 52, borderRadius: 12, objectFit: 'cover' }}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/assets/avatar-fox.png';
                  }}
                />
                <span style={{ fontSize: 12, fontWeight: 600 }}>{name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Ergonomics & Text Comfort Tier */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: '#F3F4F6' }}>Text Size &amp; Workspace Comfort</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {AGE_THEMES.map((t) => {
            const tok = THEME_TOKENS[t];
            const active = theme === t;
            return (
              <button
                key={t}
                type="button"
                data-testid={`personalize-theme-${t}`}
                onClick={() => void savePref({ theme: t }, `${tok.label} layout`)}
                style={{
                  border: `1.5px solid ${active ? '#38BDF8' : 'rgba(255,255,255,0.12)'}`,
                  borderRadius: 12,
                  padding: '10px 12px',
                  background: active ? 'rgba(56, 189, 248, 0.14)' : 'rgba(20, 25, 34, 0.72)',
                  color: '#F3F4F6',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{tok.label}</div>
                <div style={{ fontSize: 11.5, color: '#9CA3AF' }}>
                  Ages {tok.ages} · {tok.minLabelPx}px+ labels
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
