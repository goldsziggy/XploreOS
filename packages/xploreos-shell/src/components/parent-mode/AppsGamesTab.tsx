import React from 'react';
import { Plus } from 'lucide-react';
import { resolveLoopbackUrl } from '../../utils/api';
import { GlyphkinUpdateBanner } from './GlyphkinUpdateBanner';
import { ParentAddGameWizard } from './ParentAddGameWizard';
import { useParentMode } from './ParentModeContext';

export const AppsGamesTab: React.FC = () => {
  const {
    token,
    onChanged,
    overview,
    setError,
    setStatusNote,
    showAddGameWizard,
    setShowAddGameWizard,
    setAddGameStep,
    setAddGameSource,
    setStagedGameTitle,
    setStagedGameSystem,
    setStagedZipFile,
    zipInputRef,
    reload,
    child,
    save,
    totalApps,
    allowedAppsCount,
  } = useParentMode();

  return (
    <div data-testid="pm-games-library" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        style={{ display: 'none' }}
        onChange={(ev) => {
          const picked = ev.target.files?.[0];
          if (picked) {
            setStagedZipFile(picked);
            setStagedGameTitle(picked.name.replace(/\.zip$/i, ''));
            setStagedGameSystem('Local WebApp (.ZIP)');
            setAddGameSource('zip');
            setAddGameStep(2);
          }
        }}
      />

      {showAddGameWizard ? (
        <ParentAddGameWizard />
      ) : (
        <>
          <button
            type="button"
            data-testid="pm-add-game-btn"
            className="xploreos-pill-btn"
            style={{
              width: '100%',
              justifyContent: 'center',
              minHeight: 46,
              fontSize: 14.5,
              fontWeight: 750,
              borderColor: 'rgba(16, 185, 129, 0.5)',
            }}
            onClick={() => {
              setShowAddGameWizard(true);
              setAddGameStep(1);
            }}
          >
            <Plus size={16} />
            Add Game or App
          </button>

          <GlyphkinUpdateBanner
            token={token}
            onStatus={(msg) => setStatusNote(msg)}
            onError={(msg) => setError(msg)}
            onUpdated={async () => {
              await reload();
              onChanged();
            }}
          />

          {!child ? (
            <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span className="pm-section-kicker">
                  Current Library ({allowedAppsCount}/{totalApps} Enabled for {child.displayName})
                </span>
                <button
                  type="button"
                  className="xploreos-pill-btn"
                  style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                  onClick={() => {
                    const known = (overview?.apps ?? []).map((item) => item.slug);
                    const nextSlugs = child.appsRestricted
                      ? known
                      : known.filter((slug) => {
                          const app = overview?.apps.find((a) => a.slug === slug);
                          return app?.economyTier !== 'play';
                        });
                    void save(
                      `/api/kid/parent/children/${child.id}/apps`,
                      'PUT',
                      { slugs: nextSlugs },
                      child.appsRestricted
                        ? `Enabled all apps for ${child.displayName}.`
                        : `Switched ${child.displayName} to Learn-only allowlist.`
                    );
                  }}
                >
                  {child.appsRestricted ? 'Allow All Apps' : 'Learn-Only Mode'}
                </button>
              </div>

              <div className="pm-bento-2">
                {(overview?.apps ?? []).map((app) => {
                  const allowed = !child.appsRestricted || child.allowedAppSlugs.includes(app.slug);
                  const econLabel =
                    app.economyTier === 'play'
                      ? `${app.unlockCostCoins ?? 20}c / ${app.sessionBlockMinutes ?? 15}m`
                      : app.earnCoinsPer15Min
                        ? `+${app.earnCoinsPer15Min}c`
                        : 'Free';
                  return (
                    <div
                      key={app.slug}
                      className="pm-subcard"
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        borderColor: allowed ? 'rgba(16, 185, 129, 0.35)' : undefined,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <img
                          src={resolveLoopbackUrl(app.iconUrl)}
                          alt=""
                          width={38}
                          height={38}
                          style={{ borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 750, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {app.title}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            {econLabel} · {app.economyTier}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={allowed}
                        aria-label={`Toggle ${app.title}`}
                        className={`pm-switch ${allowed ? 'on' : ''}`}
                        onClick={() => {
                          const known = (overview?.apps ?? []).map((item) => item.slug);
                          const current = child.appsRestricted ? child.allowedAppSlugs : known;
                          const next = !allowed
                            ? [...new Set([...current, app.slug])]
                            : current.filter((slug) => slug !== app.slug);
                          void save(`/api/kid/parent/children/${child.id}/apps`, 'PUT', { slugs: next });
                        }}
                      >
                        <span className="pm-switch-knob" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
