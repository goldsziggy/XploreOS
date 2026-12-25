import React from 'react';
import {
  AGE_THEMES,
  PROFILE_AVATARS,
  THEME_TOKENS,
  VISUAL_THEMES,
  VISUAL_THEME_META,
  resolveAvatarGuideId,
  resolveVisualTheme,
  themeCssVars,
  type AgeTheme,
  type AppManifest,
  type VisualTheme,
} from '@xploreos/shared';
import { Clock, Users } from 'lucide-react';
import type { DashboardChild } from '../api';
import { extendDashboardChild, setDashboardChildApps, updateDashboardChild } from '../api';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';

export const ChildThemeCard: React.FC<{
  apps: AppManifest[];
  childrenProfiles: DashboardChild[];
  selectedId: string;
  section?: 'all' | 'appearance' | 'profile' | 'limits';
  onSelect: (id: string) => void;
  onChanged: () => void;
  onToast: (kind: 'success' | 'error' | 'info', message: string) => void;
}> = ({ apps, childrenProfiles, selectedId, section = 'all', onSelect, onChanged, onToast }) => {
  const child = childrenProfiles.find((item) => item.id === selectedId) ?? childrenProfiles[0];
  if (!child) return null;
  const tokens = THEME_TOKENS[child.theme] ?? THEME_TOKENS.explorers;
  const activeVisualTheme = resolveVisualTheme(child.visualTheme);
  const visualMeta = VISUAL_THEME_META[activeVisualTheme];
  const palette = visualMeta.previewPalette;
  const isToybox = activeVisualTheme === 'toybox';
  const accentTextColor =
    activeVisualTheme === 'obsidian' || activeVisualTheme === 'xplore' || isToybox ? '#0F172A' : '#FFFFFF';

  const saveTheme = async (theme: AgeTheme) => {
    try {
      await updateDashboardChild(child.id, { theme });
      onToast('success', `${child.displayName} is now ${THEME_TOKENS[theme].label}.`);
      onChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save the theme');
    }
  };

  const saveVisualTheme = async (visualTheme: VisualTheme) => {
    try {
      await updateDashboardChild(child.id, { visualTheme });
      onToast('success', `${child.displayName}'s desk look is now ${VISUAL_THEME_META[visualTheme].label}.`);
      onChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save the visual theme');
    }
  };

  return (
    <section className="panel-card card child-theme-card" data-testid="dashboard-theme-picker">
      <header className="panel-head card-head">
        <div className="panel-title-group">
          <Users size={17} className="panel-icon" />
          <div>
            <h2 className="panel-title">Explorer Profiles, Themes &amp; Per-Child Limits</h2>
            <p className="panel-subtitle">
              Theme, daily screen budget, and allowed apps belong to each child. Bedtime stays device-wide.
            </p>
          </div>
        </div>

        <div className="child-tab-row">
          {childrenProfiles.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`btn btn-sm ${item.id === child.id ? 'btn-emerald' : 'btn-secondary'}`}
              onClick={() => onSelect(item.id)}
            >
              {item.displayName}
            </button>
          ))}
        </div>
      </header>

      <div className={section === 'all' ? 'bento-two-col' : 'stack-col'}>
        {(section === 'all' || section === 'appearance' || section === 'profile') && (
        <div className="stack-col">
          {(section === 'all' || section === 'profile') && (
          <div className="sub-panel">
            <div className="inset-metric-label" style={{ marginBottom: 8 }}>
              EXPLORER AVATAR
            </div>
            <div className="avatar-choice-grid" role="group" aria-label="Choose a picture">
              {PROFILE_AVATARS.map((avatar) => {
                const selected =
                  child.avatarUrl === avatar.url ||
                  resolveAvatarGuideId(child.avatarUrl) === avatar.guideId;
                return (
                  <button
                    key={avatar.id}
                    type="button"
                    className={`avatar-choice ${selected ? 'selected' : ''}`}
                    title={avatar.label}
                    aria-label={avatar.label}
                    aria-pressed={selected}
                    onClick={() => {
                      void updateDashboardChild(child.id, { avatarUrl: avatar.url })
                        .then(() => {
                          onToast('success', `${child.displayName} is now ${avatar.label}.`);
                          onChanged();
                        })
                        .catch((err: unknown) =>
                          onToast('error', err instanceof Error ? err.message : 'Could not save the picture')
                        );
                    }}
                  >
                    <GuideSpriteAvatar
                      guideId={avatar.guideId}
                      size={44}
                      radius={10}
                      animation={selected ? 'cheer' : 'idle'}
                      waveOnHover
                    />
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {(section === 'all' || section === 'appearance') && (
          <>
          <div className="sub-panel">
            <div className="inset-metric-label" style={{ marginBottom: 8 }}>
              VISUAL &amp; SOUND THEME
            </div>
            <div className="visual-theme-grid" role="group" aria-label="Visual and sound theme">
              {VISUAL_THEMES.map((vt) => {
                const meta = VISUAL_THEME_META[vt];
                const sw = meta.previewPalette;
                const active = activeVisualTheme === vt;
                return (
                  <button
                    key={vt}
                    type="button"
                    data-testid={`dashboard-visual-theme-${vt}`}
                    aria-pressed={active}
                    className={`visual-theme-choice ${active ? 'active' : ''}`}
                    onClick={() => void saveVisualTheme(vt)}
                  >
                    <div className="visual-theme-choice-top">
                      <span className="visual-theme-swatches" aria-hidden="true">
                        <span className="visual-swatch" style={{ background: sw.canvas }} title="Canvas" />
                        <span className="visual-swatch" style={{ background: sw.chrome }} title="Chrome" />
                        <span className="visual-swatch" style={{ background: sw.titlebar }} title="Titlebar" />
                        <span className="visual-swatch" style={{ background: sw.window }} title="Window" />
                        <span className="visual-swatch" style={{ background: sw.accent }} title="Accent" />
                      </span>
                      {active && <span className="visual-theme-active-dot" aria-hidden="true" />}
                    </div>
                    <span className="segment-choice-title">{meta.label}</span>
                    <span className="segment-choice-sub">{meta.tagline}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sub-panel">
            <div className="inset-metric-label" style={{ marginBottom: 8 }}>
              AGE TIER &amp; DESKTOP DENSITY
            </div>
            <div className="theme-choice-row">
              {AGE_THEMES.map((theme) => (
                <button
                  key={theme}
                  type="button"
                  data-testid={`dashboard-theme-${theme}`}
                  className={`segment-choice ${child.theme === theme ? 'active' : ''}`}
                  onClick={() => void saveTheme(theme)}
                >
                  <span className="segment-choice-title">{THEME_TOKENS[theme].label}</span>
                  <span className="segment-choice-sub">Ages {THEME_TOKENS[theme].ages}</span>
                </button>
              ))}
            </div>

            <div
              className="theme-live-preview"
              data-testid="dashboard-theme-preview"
              data-visual-theme={activeVisualTheme}
              data-age-theme={child.theme}
              style={{
                ...themeCssVars(child.theme, activeVisualTheme),
                background: visualMeta.wallpapers[0]?.preview ?? palette.canvas,
                color: palette.ink,
                border: `${isToybox ? 2 : 1}px solid ${palette.border}`,
                borderRadius: tokens.radius.card,
              }}
            >
              <div
                className="theme-preview-chrome"
                style={{
                  background: palette.chrome,
                  color: palette.chromeText,
                  borderBottom: `${isToybox ? 2 : 1}px solid ${palette.border}`,
                }}
              >
                <span className="theme-preview-chrome-title">{child.displayName}&apos;s Desk</span>
                <span
                  className="theme-preview-badge"
                  style={{
                    background: palette.accent,
                    color: accentTextColor,
                    borderRadius: Math.max(6, tokens.radius.control - 2),
                  }}
                >
                  {visualMeta.label}
                </span>
              </div>
              <div className="theme-preview-stage" style={{ padding: Math.max(10, Math.round(tokens.space.pad * 0.65)) }}>
                <div
                  className="theme-preview-window"
                  style={{
                    background: palette.window,
                    border: `${isToybox ? 2 : 1}px solid ${palette.border}`,
                    borderRadius: tokens.radius.control,
                  }}
                >
                  <div
                    className="theme-preview-titlebar"
                    style={{
                      background: palette.titlebar,
                      color: palette.titlebarText,
                      borderBottom: `${isToybox ? 2 : 1}px solid ${palette.border}`,
                    }}
                  >
                    <span className="theme-preview-dots" aria-hidden="true">
                      <span style={{ background: palette.accent }} />
                      <span style={{ background: palette.accentSecondary }} />
                    </span>
                    <span>
                      {tokens.label} · Ages {tokens.ages}
                    </span>
                  </div>
                  <div
                    className="theme-preview-body"
                    style={{ padding: Math.max(10, Math.round(tokens.space.pad * 0.6)) }}
                  >
                    <div style={{ fontSize: Math.min(22, tokens.type.title), fontWeight: 700, color: palette.ink }}>
                      {tokens.label}
                    </div>
                    <div
                      style={{
                        fontSize: `${Math.max(12, Math.min(15, tokens.type.body - 3))}px`,
                        color: palette.inkMuted,
                        marginTop: 4,
                      }}
                    >
                      {tokens.blurb}
                    </div>
                    <div
                      className="theme-preview-meta"
                      style={{
                        color: palette.inkMuted,
                        marginTop: 8,
                      }}
                    >
                      <span>
                        {child.displayName}&apos;s desk preview · {visualMeta.label} · min label {tokens.minLabelPx}px
                      </span>
                      <span
                        className="theme-preview-cta"
                        style={{
                          background: palette.accent,
                          color: accentTextColor,
                          borderRadius: Math.max(6, tokens.radius.control - 2),
                          fontSize: `${Math.max(11, Math.min(14, tokens.type.label - 4))}px`,
                        }}
                      >
                        Explore
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          </>
          )}
        </div>
        )}

        {(section === 'all' || section === 'limits' || section === 'profile') && (
        <div className="stack-col">
          {(section === 'all' || section === 'limits') && (
          <div className="sub-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <Clock size={14} /> Daily Budget &amp; Extensions
              </h3>
              {child.screenTime && (
                <span
                  className={`pill-badge ${
                    child.screenTime.timeUp
                      ? 'pill-crimson'
                      : child.screenTime.remainingMinutes <= 15
                        ? 'pill-amber'
                        : 'pill-emerald'
                  }`}
                >
                  {child.screenTime.remainingMinutes}m left
                </span>
              )}
            </div>

            <label className="field-label">
              <span className="field-label-spread">
                <span>Daily minutes for {child.displayName}</span>
                <strong className="mono-value">{child.dailyLimitMinutes} min</strong>
              </span>
              <input
                type="range"
                className="pill-slider"
                min={10}
                max={240}
                step={5}
                value={child.dailyLimitMinutes}
                onChange={(event) => {
                  const dailyLimitMinutes = Number(event.target.value);
                  void updateDashboardChild(child.id, { dailyLimitMinutes })
                    .then(() => onChanged())
                    .catch((err: unknown) =>
                      onToast('error', err instanceof Error ? err.message : 'Could not save the limit')
                    );
                }}
              />
            </label>

            <div className="extend-row" style={{ marginTop: 12 }}>
              <span className="muted-text" style={{ fontSize: '0.78rem' }}>
                Extend today:
              </span>
              {(['plus_15', 'plus_30', 'plus_60', 'until_bedtime'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => {
                    void extendDashboardChild(child.id, kind)
                      .then(() => {
                        onToast('success', `Added time for ${child.displayName}.`);
                        onChanged();
                      })
                      .catch((err: unknown) =>
                        onToast('error', err instanceof Error ? err.message : 'Could not extend today')
                      );
                  }}
                >
                  {kind === 'until_bedtime' ? 'Until bedtime' : `${kind.replace('plus_', '+')}m`}
                </button>
              ))}
            </div>

            {child.screenTime && (
              <div className="mono-muted" style={{ marginTop: 10 }}>
                {child.screenTime.usedAwakeMinutes}m used · {child.screenTime.extensionMinutes}m added today
              </div>
            )}
          </div>
          )}

          {(section === 'all' || section === 'profile') && (
          <div className="sub-panel">
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">Allowed Apps for {child.displayName}</h3>
              <span className="pill-badge pill-slate">
                {child.appsRestricted ? `${child.allowedAppSlugs.length} allowed` : 'All allowed'}
              </span>
            </div>
            <div className="child-apps-grid">
              {apps.map((app) => {
                const allowed = !child.appsRestricted || child.allowedAppSlugs.includes(app.slug);
                return (
                  <label key={app.slug} className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={allowed}
                      onChange={(event) => {
                        const known = apps.map((item) => item.slug);
                        const current = child.appsRestricted ? child.allowedAppSlugs : known;
                        const next = event.target.checked
                          ? [...new Set([...current, app.slug])]
                          : current.filter((slug) => slug !== app.slug);
                        void setDashboardChildApps(child.id, next)
                          .then(() => onChanged())
                          .catch((err: unknown) =>
                            onToast('error', err instanceof Error ? err.message : 'Could not save apps')
                          );
                      }}
                    />
                    <span>{app.title}</span>
                  </label>
                );
              })}
            </div>
          </div>
          )}
        </div>
        )}
      </div>
    </section>
  );
};
