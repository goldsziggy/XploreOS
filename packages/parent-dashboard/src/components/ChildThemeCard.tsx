import React from 'react';
import { AGE_THEMES, PROFILE_AVATARS, THEME_TOKENS, themeCssVars, type AgeTheme, type AppManifest } from '@xploreos/shared';
import type { DashboardChild } from '../api';
import { extendDashboardChild, setDashboardChildApps, updateDashboardChild } from '../api';

export const ChildThemeCard: React.FC<{
  apps: AppManifest[];
  childrenProfiles: DashboardChild[];
  selectedId: string;
  onSelect: (id: string) => void;
  onChanged: () => void;
  onToast: (kind: 'success' | 'error' | 'info', message: string) => void;
}> = ({ apps, childrenProfiles, selectedId, onSelect, onChanged, onToast }) => {
  const child = childrenProfiles.find((item) => item.id === selectedId) ?? childrenProfiles[0];
  if (!child) return null;
  const tokens = THEME_TOKENS[child.theme] ?? THEME_TOKENS.explorers;

  const saveTheme = async (theme: AgeTheme) => {
    try {
      await updateDashboardChild(child.id, { theme });
      onToast('success', `${child.displayName} is now ${THEME_TOKENS[theme].label}.`);
      onChanged();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save the theme');
    }
  };

  return (
    <section className="card child-theme-card" data-testid="dashboard-theme-picker">
      <header className="card-head">
        <h2>Explorers</h2>
        <p>Theme and today's minutes belong to one child. Bedtime stays for the whole Mac.</p>
      </header>
      <div className="child-tab-row">
        {childrenProfiles.map((item) => (
          <button
            key={item.id}
            type="button"
            className={item.id === child.id ? 'btn btn-gold btn-sm' : 'btn btn-cream btn-sm'}
            onClick={() => onSelect(item.id)}
          >
            {item.displayName}
          </button>
        ))}
      </div>
      <div className="avatar-choice-grid" role="group" aria-label="Choose a picture">
        {PROFILE_AVATARS.map((avatar) => {
          const selected = child.avatarUrl === avatar.url;
          return (
            <button
              key={avatar.id}
              type="button"
              className={selected ? 'avatar-choice selected' : 'avatar-choice'}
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
              <img src={avatar.url} alt="" width={56} height={56} />
            </button>
          );
        })}
      </div>
      <div className="theme-choice-row">
        {AGE_THEMES.map((theme) => (
          <button
            key={theme}
            type="button"
            data-testid={`dashboard-theme-${theme}`}
            className={child.theme === theme ? 'btn btn-gold' : 'btn btn-cream'}
            onClick={() => void saveTheme(theme)}
          >
            <strong>{THEME_TOKENS[theme].label}</strong>
            <span>{THEME_TOKENS[theme].ages}</span>
          </button>
        ))}
      </div>
      <div
        className="theme-live-preview"
        data-testid="dashboard-theme-preview"
        style={{
          ...themeCssVars(child.theme),
          background: tokens.color.bg,
          color: tokens.color.ink,
          borderRadius: tokens.radius.card,
          padding: tokens.space.pad,
        }}
      >
        <div style={{ fontSize: tokens.type.title, fontWeight: 900 }}>{tokens.label}</div>
        <div style={{ fontSize: tokens.type.body }}>{tokens.blurb}</div>
        <div style={{ marginTop: 8, fontSize: tokens.type.label }}>
          {child.displayName}'s desk preview
        </div>
      </div>
      <label className="field-label">
        Daily minutes for {child.displayName}: <strong>{child.dailyLimitMinutes}</strong>
        <input
          type="range"
          min={10}
          max={240}
          step={5}
          value={child.dailyLimitMinutes}
          onChange={(event) => {
            const dailyLimitMinutes = Number(event.target.value);
            void updateDashboardChild(child.id, { dailyLimitMinutes })
              .then(() => onChanged())
              .catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not save the limit'));
          }}
        />
      </label>
      <div className="extend-row">
        <span>Extend today</span>
        {(['plus_15', 'plus_30', 'plus_60', 'until_bedtime'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className="btn btn-cream btn-sm"
            onClick={() => {
              void extendDashboardChild(child.id, kind)
                .then(() => {
                  onToast('success', `Added time for ${child.displayName}. It ends at bedtime.`);
                  onChanged();
                })
                .catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not extend today'));
            }}
          >
            {kind === 'until_bedtime' ? 'Until bedtime' : kind.replace('plus_', '+')}
          </button>
        ))}
      </div>
      <div>
        <strong>Apps for {child.displayName}</strong>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
          {apps.map((app) => {
            const allowed = !child.appsRestricted || child.allowedAppSlugs.includes(app.slug);
            return (
              <label key={app.slug}>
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
                      .catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not save apps'));
                  }}
                />{' '}
                {app.title}
              </label>
            );
          })}
        </div>
      </div>
      {child.screenTime ? (
        <p>
          {child.screenTime.remainingMinutes} min left · {child.screenTime.usedAwakeMinutes} awake minutes used ·{' '}
          {child.screenTime.extensionMinutes} added today
        </p>
      ) : null}
    </section>
  );
};
