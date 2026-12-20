import React, { useEffect, useState } from 'react';
import { AGE_THEMES, PROFILE_AVATARS, THEME_TOKENS, themeCssVars, type AgeTheme } from '@xploreos/shared';
import { ShieldOff, Sparkles } from 'lucide-react';
import type { ParentOverview } from '../utils/api';
import { clearParentLocks, fetchParentOverview, parentJson, setParentFreeExplore } from '../utils/api';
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
  const [statusNote, setStatusNote] = useState<string | null>(null);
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
  const freeExplore = Boolean(overview?.policies?.freeExploreMode);

  const save = async (path: string, method: string, body: unknown) => {
    const result = await parentJson(token, path, method, body);
    if (!result.ok) setError(result.error ?? 'Could not save');
    else {
      setError(null);
      await reload();
      onChanged();
    }
  };

  const handleToggleFreeExplore = async () => {
    const nextEnabled = !freeExplore;
    const res = await setParentFreeExplore(token, nextEnabled);
    if (!res.ok) {
      setError(res.error ?? 'Could not update Free Explore Mode');
      return;
    }
    setError(null);
    setStatusNote(nextEnabled ? 'Free Explore Mode enabled — all Play locks and timers bypassed.' : 'Free Explore Mode turned off.');
    await reload();
    onChanged();
  };

  const handleClearAllLocks = async () => {
    const res = await clearParentLocks(token, child?.id);
    if (!res.ok) {
      setError(res.error ?? 'Could not clear locks');
      return;
    }
    setError(null);
    setStatusNote('All locks cleared: frozen apps resumed, Time-Up dismissed, Play tier unlocked.');
    await reload();
    onChanged();
  };

  return (
    <div
      data-testid="parent-mode"
      style={{
        height: '100vh',
        overflowY: 'auto',
        background: '#0E1117',
        color: '#F3F4F6',
        padding: 24,
      }}
    >
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, maxWidth: 1120, margin: '0 auto' }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.14em', color: '#9CA3AF' }}>XPLOREOS · LOCAL ADMIN</div>
          <h1 style={{ margin: '4px 0 0', fontSize: 26, fontWeight: 700 }}>Parent Mode</h1>
        </div>
        <button type="button" className="xploreos-pill-btn" onClick={onClose}>
          Back to profiles
        </button>
      </header>

      <div style={{ maxWidth: 1120, margin: '16px auto 0', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Master Override Controls (1-Click Free Explore + Clear All Locks) */}
        <section
          data-testid="parent-master-overrides"
          className="xploreos-cc-tile"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            padding: '14px 16px',
            borderColor: freeExplore ? 'rgba(16, 185, 129, 0.45)' : 'rgba(255,255,255,0.12)',
          }}
        >
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Instant Walled-Garden Overrides</div>
            <div style={{ fontSize: 12.5, color: '#9CA3AF', marginTop: 2 }}>
              Hardware air-gap stays active while giving kids zero-friction exploration whenever you choose.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="parent-free-explore-toggle"
              className={`xploreos-pill-btn ${freeExplore ? 'xploreos-pill-green' : ''}`}
              style={{ padding: '8px 14px', fontSize: 13.5 }}
              onClick={() => void handleToggleFreeExplore()}
            >
              <Sparkles size={15} />
              Free Explore Mode: {freeExplore ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              data-testid="parent-clear-all-locks-btn"
              className="xploreos-pill-btn xploreos-pill-amber"
              style={{ padding: '8px 14px', fontSize: 13.5 }}
              onClick={() => void handleClearAllLocks()}
            >
              <ShieldOff size={15} />
              Clear All Locks
            </button>
          </div>
        </section>

        {error ? (
          <div role="alert" style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.16)', color: '#FCA5A5', fontSize: 13.5 }}>
            {error}
          </div>
        ) : null}
        {statusNote ? (
          <div role="status" style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.16)', color: '#6EE7B7', fontSize: 13.5 }}>
            {statusNote}
          </div>
        ) : null}

        <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: 16 }}>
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
                  border: item.id === child?.id ? '1.5px solid #38BDF8' : '1px solid rgba(255,255,255,0.11)',
                  background: item.id === child?.id ? 'rgba(56,189,248,0.14)' : 'rgba(20, 25, 34, 0.85)',
                  color: '#F3F4F6',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <img src={item.avatarUrl} alt="" width={38} height={38} style={{ borderRadius: '50%', objectFit: 'cover' }} />
                <span>{item.displayName}</span>
              </button>
            ))}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void save('/api/kid/parent/children', 'POST', { displayName: name || 'Explorer', theme: 'explorers', dailyLimitMinutes: 90 });
                setName('');
              }}
              style={{ display: 'flex', gap: 6, marginTop: 4 }}
            >
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="New explorer"
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '6px 9px',
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.14)',
                  background: 'rgba(20,25,34,0.9)',
                  color: '#F3F4F6',
                }}
              />
              <button type="submit" className="xploreos-pill-btn">Add</button>
            </form>
          </aside>

          {child ? (
            <section
              data-testid="parent-child-editor"
              className="xploreos-cc-tile"
              style={{ padding: 18, gap: 16 }}
            >
              <h2 style={{ margin: 0, fontSize: 20 }}>{child.displayName}</h2>

              <div
                role="group"
                aria-label="Choose a picture"
                style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 54px)', gap: 10, maxWidth: 380 }}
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
                        width: 54,
                        height: 54,
                        padding: 0,
                        borderRadius: '50%',
                        border: selected ? '2.5px solid #38BDF8' : '2px solid transparent',
                        background: 'transparent',
                        overflow: 'hidden',
                        cursor: 'pointer',
                      }}
                    >
                      <img src={avatar.url} alt="" width={54} height={54} style={{ width: 54, height: 54, objectFit: 'cover', display: 'block' }} />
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
                    className={`xploreos-pill-btn ${child.theme === theme ? 'xploreos-pill-blue' : ''}`}
                    onClick={() => void save(`/api/kid/parent/children/${child.id}`, 'PATCH', { theme })}
                  >
                    {THEME_TOKENS[theme].label}
                  </button>
                ))}
              </div>

              <div
                data-testid="parent-theme-preview"
                style={{
                  ...themeCssVars(previewTheme),
                  background: '#0E1117',
                  color: '#F3F4F6',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: tokens.radius.card,
                  padding: tokens.space.pad,
                }}
              >
                <strong style={{ fontSize: tokens.type.title }}>{tokens.label}</strong>
                <div style={{ fontSize: tokens.type.body, color: '#9CA3AF', marginTop: 4 }}>{tokens.blurb}</div>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5 }}>
                <span>Daily screen minutes: <strong>{child.dailyLimitMinutes}m</strong></span>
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
                <div style={{ fontSize: 13.5 }}>Coins: <strong>{child.balance ?? 0}</strong></div>
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  {[15, -10].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      className="xploreos-pill-btn"
                      onClick={() => void save(`/api/kid/parent/children/${child.id}/coins`, 'POST', { delta, note: 'Parent Mode' })}
                    >
                      {delta > 0 ? `+${delta}` : delta}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 13.5 }}>Extend today</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                  {(['plus_15', 'plus_30', 'plus_60', 'until_bedtime'] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className="xploreos-pill-btn"
                      onClick={() => void save(`/api/kid/parent/children/${child.id}/extend`, 'POST', { kind, source: 'parent_mode' })}
                    >
                      {kind === 'until_bedtime' ? 'Until bedtime' : kind.replace('plus_', '+')}
                    </button>
                  ))}
                </div>
                <div style={{ marginTop: 6, fontSize: 12.5, color: '#9CA3AF' }}>
                  {child.screenTime
                    ? `${child.screenTime.remainingMinutes} min left · ${child.screenTime.usedAwakeMinutes} awake used · ${child.screenTime.extensionMinutes} added today`
                    : 'Time loads with the child'}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>Allowed Apps</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                  {(overview?.apps ?? []).map((app) => {
                    const allowed = !child.appsRestricted || child.allowedAppSlugs.includes(app.slug);
                    return (
                      <label key={app.slug} style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 8 }}>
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
                        />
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
                {(overview?.quarantine ?? []).length === 0 ? <p style={{ color: '#9CA3AF', fontSize: 13.5 }}>No mail is waiting.</p> : null}
                {(overview?.quarantine ?? []).map((item) => (
                  <div key={item.id} style={{ borderTop: '1px solid rgba(255,255,255,0.1)', padding: '8px 0' }}>
                    <strong>{item.childName ? `${item.childName}: ` : ''}{item.subjectPlain}</strong>
                    <div style={{ fontSize: 13, color: '#9CA3AF' }}>{item.reason}</div>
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
                    <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                      <button
                        type="button"
                        className="xploreos-pill-btn xploreos-pill-green"
                        onClick={() =>
                          void save(`/api/kid/parent/mail/${item.id}`, 'POST', {
                            action: 'approve_once',
                            profileId: item.profileId || mailChild[item.id] || overview?.children[0]?.id,
                          })
                        }
                      >
                        Approve once
                      </button>
                      <button
                        type="button"
                        className="xploreos-pill-btn xploreos-pill-danger"
                        onClick={() => void save(`/api/kid/parent/mail/${item.id}`, 'POST', { action: 'block' })}
                      >
                        Block
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <p style={{ color: '#9CA3AF' }}>Add an explorer to begin.</p>
          )}
        </div>

        <section data-testid="parent-cert" className="xploreos-cc-tile" style={{ padding: 18 }}>
          <h2 style={{ marginTop: 0, fontSize: 17 }}>Device Certificate &amp; Parent Console</h2>
          <p style={{ margin: '0 0 6px', fontSize: 13.5, color: '#D1D5DB' }}>
            Remote Parent Console: <strong>https://xploreos.local:8443</strong>
          </p>
          <p style={{ margin: 0, fontSize: 12.5, color: '#9CA3AF' }}>
            SHA-256{' '}
            <code data-testid="parent-cert-fingerprint" style={{ wordBreak: 'break-all', fontFamily: 'var(--xplore-font-mono)', color: '#F3F4F6' }}>
              {overview?.tls?.fingerprintSha256 || 'Waiting for Mac…'}
            </code>
          </p>
        </section>
      </div>
    </div>
  );
};
