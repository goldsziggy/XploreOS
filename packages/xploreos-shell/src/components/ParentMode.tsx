import React, { useEffect, useState } from 'react';
import { AGE_THEMES, PROFILE_AVATARS, THEME_TOKENS, themeCssVars, type AgeTheme } from '@xploreos/shared';
import type { ParentOverview } from '../utils/api';
import { fetchParentOverview, parentJson } from '../utils/api';
import { LearningDesk } from './LearningDesk';
import { HomeschoolParent } from './HomeschoolParent';

export const ParentMode: React.FC<{
  token: string;
  onClose: () => void;
  onChanged: () => void;
}> = ({ token, onClose, onChanged }) => {
  const [overview, setOverview] = useState<ParentOverview | null>(null);
  const [selectedId, setSelectedId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [mailChild, setMailChild] = useState<Record<string, string>>({});

  const reload = async () => {
    const next = await fetchParentOverview(token);
    setOverview(next);
    if (next && !selectedId && next.children[0]) setSelectedId(next.children[0].id);
  };

  useEffect(() => {
    void reload();
  }, [token]);

  const child = overview?.children.find((item) => item.id === selectedId) ?? overview?.children[0];
  const previewTheme: AgeTheme = child?.theme ?? 'explorers';
  const tokens = THEME_TOKENS[previewTheme];

  const save = async (path: string, method: string, body: unknown) => {
    const result = await parentJson(token, path, method, body);
    if (!result.ok) setError(result.error ?? 'Could not save');
    else {
      setError(null);
      await reload();
      onChanged();
    }
  };

  return (
    <div data-testid="parent-mode" style={{ minHeight: '100vh', background: '#E7EEF8', color: '#1E293B', padding: 20 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: 1 }}>XPLOREOS</div>
          <h1 style={{ margin: 0, fontSize: 28 }}>Parent Mode</h1>
        </div>
        <button type="button" className="xploreos-pill-btn" onClick={onClose}>
          Back to profiles
        </button>
      </header>
      {error ? <p role="alert">{error}</p> : null}
      <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: 16, marginTop: 16 }}>
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {overview?.children.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              style={{
                textAlign: 'left',
                padding: 10,
                borderRadius: 12,
                border: item.id === child?.id ? '3px solid #3E5C86' : '1px solid #CBD5E1',
                background: '#fff',
                fontWeight: 800,
              }}
            >
              <img src={item.avatarUrl} alt="" width={42} height={42} style={{ borderRadius: '50%', verticalAlign: 'middle', marginRight: 8 }} />
              {item.displayName}
            </button>
          ))}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save('/api/kid/parent/children', 'POST', { displayName: name || 'Explorer', theme: 'explorers', dailyLimitMinutes: 90 });
              setName('');
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="New name" style={{ flex: 1 }} />
            <button type="submit">Add</button>
          </form>
        </aside>
        {child ? (
          <section
            data-testid="parent-child-editor"
            style={{ background: '#fff', borderRadius: 16, padding: 16, display: 'grid', gap: 12 }}
          >
            <h2 style={{ margin: 0 }}>{child.displayName}</h2>
            <div
              role="group"
              aria-label="Choose a picture"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 56px)', gap: 10, maxWidth: 386 }}
            >
              {PROFILE_AVATARS.map((avatar) => {
                const selected = child.avatarUrl === avatar.url;
                return (
                  <button
                    key={avatar.id}
                    type="button"
                    title={avatar.label}
                    aria-label={avatar.label}
                    aria-pressed={selected}
                    onClick={() => void save(`/api/kid/parent/children/${child.id}`, 'PATCH', { avatarUrl: avatar.url })}
                    style={{
                      width: 56,
                      height: 56,
                      padding: 0,
                      borderRadius: '50%',
                      border: selected ? '3px solid #3E5C86' : '3px solid transparent',
                      background: 'transparent',
                      overflow: 'hidden',
                      cursor: 'pointer',
                    }}
                  >
                    <img src={avatar.url} alt="" width={56} height={56} style={{ width: 56, height: 56, objectFit: 'cover', display: 'block' }} />
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {AGE_THEMES.map((theme) => (
                <button
                  key={theme}
                  type="button"
                  data-testid={`parent-theme-${theme}`}
                  onClick={() => void save(`/api/kid/parent/children/${child.id}`, 'PATCH', { theme })}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: child.theme === theme ? '3px solid #3E5C86' : '1px solid #CBD5E1',
                    background: THEME_TOKENS[theme].color.parchment,
                    color: THEME_TOKENS[theme].color.ink,
                  }}
                >
                  {THEME_TOKENS[theme].label}
                </button>
              ))}
            </div>
            <div
              data-testid="parent-theme-preview"
              style={{
                ...themeCssVars(previewTheme),
                background: tokens.color.bg,
                color: tokens.color.ink,
                borderRadius: tokens.radius.card,
                padding: tokens.space.pad,
                minHeight: 90,
              }}
            >
              <strong style={{ fontSize: tokens.type.title }}>{tokens.label}</strong>
              <div style={{ fontSize: tokens.type.body }}>{tokens.blurb}</div>
            </div>
            <label>
              Daily minutes ({child.dailyLimitMinutes})
              <input
                type="range"
                min={10}
                max={240}
                value={child.dailyLimitMinutes}
                onChange={(event) =>
                  void save(`/api/kid/parent/children/${child.id}`, 'PATCH', {
                    dailyLimitMinutes: Number(event.target.value),
                  })
                }
              />
            </label>
            <div>
              Coins: {child.balance ?? 0}
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                {[15, -10].map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => void save(`/api/kid/parent/children/${child.id}/coins`, 'POST', { delta, note: 'Parent Mode' })}
                  >
                    {delta > 0 ? `+${delta}` : delta}
                  </button>
                ))}
              </div>
            </div>
            <div>
              Extend today
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                {(['plus_15', 'plus_30', 'plus_60', 'until_bedtime'] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => void save(`/api/kid/parent/children/${child.id}/extend`, 'POST', { kind, source: 'parent_mode' })}
                  >
                    {kind === 'until_bedtime' ? 'Until bedtime' : kind.replace('plus_', '+')}
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 6, fontSize: 14 }}>
                {child.screenTime
                  ? `${child.screenTime.remainingMinutes} min left · ${child.screenTime.usedAwakeMinutes} awake used · ${child.screenTime.extensionMinutes} added today`
                  : 'Time loads with the child'}
              </div>
            </div>
            <div>
              Apps
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                {(overview?.apps ?? []).map((app) => {
                  const allowed = !child.appsRestricted || child.allowedAppSlugs.includes(app.slug);
                  return (
                    <label key={app.slug} style={{ fontSize: 14 }}>
                      <input
                        type="checkbox"
                        checked={allowed}
                        onChange={(event) => {
                          const known = (overview?.apps ?? []).map((item) => item.slug);
                          const current = child.appsRestricted ? child.allowedAppSlugs : known;
                          const next = event.target.checked
                            ? [...new Set([...current, app.slug])]
                            : current.filter((slug) => slug !== app.slug);
                          void save(`/api/kid/parent/children/${child.id}/apps`, 'PUT', { slugs: next });
                        }}
                      />{' '}
                      {app.title}
                    </label>
                  );
                })}
              </div>
            </div>
            <LearningDesk token={token} childId={child.id} />
            <HomeschoolParent token={token} childId={child.id} />
            <div>
              <h3 style={{ marginBottom: 6 }}>Mail waiting</h3>
              {(overview?.quarantine ?? []).length === 0 ? <p>No mail is waiting.</p> : null}
              {(overview?.quarantine ?? []).map((item) => (
                <div key={item.id} style={{ borderTop: '1px solid #E2E8F0', padding: '8px 0' }}>
                  <strong>{item.childName ? `${item.childName}: ` : ''}{item.subjectPlain}</strong>
                  <div style={{ fontSize: 14 }}>{item.reason}</div>
                  {!item.profileId && (overview?.children.length ?? 0) > 1 ? (
                    <label>
                      Deliver to{' '}
                      <select
                        value={mailChild[item.id] ?? overview?.children[0]?.id ?? ''}
                        onChange={(event) => setMailChild((prev) => ({ ...prev, [item.id]: event.target.value }))}
                      >
                        {overview?.children.map((explorer) => (
                          <option key={explorer.id} value={explorer.id}>
                            {explorer.displayName}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      void save(`/api/kid/parent/mail/${item.id}`, 'POST', {
                        action: 'approve_once',
                        profileId: item.profileId || mailChild[item.id] || overview?.children[0]?.id,
                      })
                    }
                  >
                    Approve once
                  </button>
                  <button type="button" onClick={() => void save(`/api/kid/parent/mail/${item.id}`, 'POST', { action: 'block' })}>
                    Block
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <p>Add an explorer to begin.</p>
        )}
      </div>
      <section data-testid="parent-cert" style={{ marginTop: 16, background: '#fff', borderRadius: 16, padding: 16 }}>
        <h2 style={{ marginTop: 0 }}>Device certificate</h2>
        <p>
          The parent dashboard is <strong>https://xploreos.local:8443</strong>. Phones warn the first time because this
          Mac signed its own certificate. Continue only when the SHA-256 fingerprint matches this screen.
        </p>
        <p>
          SHA-256{' '}
          <code data-testid="parent-cert-fingerprint" style={{ wordBreak: 'break-all' }}>
            {overview?.tls?.fingerprintSha256 || 'Waiting for the Mac…'}
          </code>
        </p>
        <p><strong>iPhone / iPad.</strong> Safari → Show Details → compare the fingerprint → Certificate Trust Settings → full trust.</p>
        <p><strong>Android.</strong> Chrome → Advanced → Proceed, then match the fingerprint before installing the certificate.</p>
        <p><strong>Mac.</strong> Safari → Show Details. Keychain Access can set Always Trust after the fingerprints match.</p>
        <p><strong>Windows.</strong> Edge or Chrome → Advanced → Continue. Match SHA-256, not only the SHA-1 thumbprint.</p>
      </section>
    </div>
  );
};
