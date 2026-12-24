import React from 'react';
import {
  Coins,
  FolderArchive,
  Gamepad2,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import {
  resolveLoopbackUrl,
} from '../../utils/api';
import {
  ParentEmuBrowserPanel,
} from '../ParentEmuBrowserPanel';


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
    addGameStep,
    setAddGameStep,
    addGameSource,
    setAddGameSource,
    stagedGameTitle,
    setStagedGameTitle,
    stagedGameSystem,
    setStagedGameSystem,
    setStagedZipFile,
    wizardUnlockCost,
    setWizardUnlockCost,
    wizardSessionMin,
    setWizardSessionMin,
    wizardCacheOffline,
    setWizardCacheOffline,
    wizardAccessRule,
    setWizardAccessRule,
    wizardPublishing,
    zipInputRef,
    reload,
    child,
    save,
    totalApps,
    allowedAppsCount,
    handlePublishWizardGame,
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
                  /* 2-Step Add Game or App Wizard (Mock 32 right) */
                  <div data-testid="pm-add-game-wizard" className="pm-subcard" style={{ gap: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontSize: 16 }}>Add Game or App</strong>
                      <button
                        type="button"
                        className="pm-icon-btn"
                        aria-label="Close wizard"
                        onClick={() => {
                          setShowAddGameWizard(false);
                          setAddGameStep(1);
                        }}
                      >
                        <X size={15} />
                      </button>
                    </div>

                    {/* Step 1 -> Step 2 Progress Pills */}
                    <div className="pm-box-grid-2">
                      <button
                        type="button"
                        className={`pm-step-badge ${addGameStep === 1 ? 'active' : ''}`}
                        style={{ justifyContent: 'center', padding: '10px 12px', cursor: 'pointer' }}
                        onClick={() => setAddGameStep(1)}
                      >
                        Step 1: .ZIP or Emu URL
                      </button>
                      <button
                        type="button"
                        className={`pm-step-badge ${addGameStep === 2 ? 'active' : ''}`}
                        style={{ justifyContent: 'center', padding: '10px 12px', cursor: 'pointer' }}
                        onClick={() => setAddGameStep(2)}
                      >
                        Step 2: Economy &amp; Cache
                      </button>
                    </div>

                    {addGameStep === 1 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div className="pm-box-grid-2">
                          <button
                            type="button"
                            className={`pm-box-btn ${addGameSource === 'zip' ? 'active-ok' : ''}`}
                            onClick={() => {
                              setAddGameSource('zip');
                              zipInputRef.current?.click();
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span className="pm-icon-sq sm accent-sky">
                                <FolderArchive size={15} />
                              </span>
                              <div>
                                <div style={{ fontWeight: 700, fontSize: 14 }}>Upload .ZIP Package</div>
                                <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  Offline HTML5 learning game or app
                                </div>
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            className={`pm-box-btn ${addGameSource === 'emu' ? 'active-ok' : ''}`}
                            onClick={() => setAddGameSource('emu')}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span className="pm-icon-sq sm accent-emerald">
                                <Gamepad2 size={15} />
                              </span>
                              <div>
                                <div style={{ fontWeight: 700, fontSize: 14 }}>Browse EmuBrowser Library</div>
                                <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  Verified SNES, NES, GBA, PS1 packages
                                </div>
                              </div>
                            </div>
                          </button>
                        </div>

                        {addGameSource === 'emu' ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <ParentEmuBrowserPanel
                              token={token}
                              apps={overview?.apps ?? []}
                              onStatus={(msg) => setStatusNote(msg)}
                              onError={(msg) => setError(msg)}
                              onCatalogChanged={async () => {
                                await reload();
                                onChanged();
                              }}
                            />
                            <button
                              type="button"
                              className="xploreos-pill-btn xploreos-pill-green"
                              style={{ alignSelf: 'flex-end' }}
                              onClick={() => {
                                if (!stagedGameTitle) {
                                  setStagedGameTitle('EmuBrowser Classic Package');
                                  setStagedGameSystem('Verified Emulation Package');
                                }
                                setAddGameStep(2);
                              }}
                            >
                              Continue to Step 2: Economy &amp; Cache →
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      /* Step 2: Economy & Cache (Mock 32 right) */
                      <div data-testid="pm-add-game-step-2" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div
                          style={{
                            padding: 12,
                            borderRadius: 12,
                            background: 'var(--xplore-surface-input, #171E2B)',
                            border: '1px solid rgba(16, 185, 129, 0.35)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 14.5, fontWeight: 750 }}>
                              {stagedGameTitle || 'Selected Game Package'}
                            </div>
                            <div style={{ fontSize: 12, color: '#10B981', fontWeight: 650 }}>
                              ✓ Verified Package · {stagedGameSystem}
                            </div>
                          </div>
                        </div>

                        <div className="pm-section-kicker">Economy &amp; Access Rules</div>

                        <div style={{ display: 'grid', gap: 8 }}>
                          {/* Unlock Cost Stepper */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'var(--xplore-surface-input, #171E2B)',
                            }}
                          >
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                              Unlock Cost: {wizardUnlockCost} Coins
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <button
                                type="button"
                                className="pm-icon-btn"
                                onClick={() => setWizardUnlockCost((c) => Math.max(0, c - 5))}
                              >
                                −
                              </button>
                              <span className="pm-tabular" style={{ minWidth: 28, textAlign: 'center', fontWeight: 700 }}>
                                {wizardUnlockCost}
                              </span>
                              <button
                                type="button"
                                className="pm-icon-btn"
                                onClick={() => setWizardUnlockCost((c) => Math.min(100, c + 5))}
                              >
                                +
                              </button>
                            </div>
                          </div>

                          {/* Session Minutes Stepper */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'var(--xplore-surface-input, #171E2B)',
                            }}
                          >
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                              Session: {wizardSessionMin} min
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <button
                                type="button"
                                className="pm-icon-btn"
                                onClick={() => setWizardSessionMin((m) => Math.max(5, m - 5))}
                              >
                                −
                              </button>
                              <span className="pm-tabular" style={{ minWidth: 48, textAlign: 'center', fontWeight: 700 }}>
                                {wizardSessionMin} min
                              </span>
                              <button
                                type="button"
                                className="pm-icon-btn"
                                onClick={() => setWizardSessionMin((m) => Math.min(60, m + 5))}
                              >
                                +
                              </button>
                            </div>
                          </div>

                          {/* Cache Offline Toggle */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'var(--xplore-surface-input, #171E2B)',
                            }}
                          >
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
                              Cache Offline · {wizardCacheOffline ? 'ON' : 'OFF'}
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={wizardCacheOffline}
                              className={`pm-switch ${wizardCacheOffline ? 'on' : ''}`}
                              onClick={() => setWizardCacheOffline((v) => !v)}
                            >
                              <span className="pm-switch-knob" />
                            </button>
                          </div>

                          {/* Access Rule */}
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '10px 12px',
                              borderRadius: 12,
                              background: 'var(--xplore-surface-input, #171E2B)',
                              gap: 10,
                            }}
                          >
                            <span style={{ fontSize: 13.5, fontWeight: 700 }}>Access Rule</span>
                            <select
                              className="pm-input"
                              value={wizardAccessRule}
                              onChange={(ev) => setWizardAccessRule(ev.target.value)}
                            >
                              <option value="Daily After School">Daily After School</option>
                              <option value="Weekends Only">Weekends Only</option>
                              <option value="Always Allowed">Always Allowed</option>
                              <option value="Learn Reward">Learn Reward</option>
                            </select>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid="pm-wizard-publish-btn"
                          disabled={wizardPublishing}
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ width: '100%', justifyContent: 'center', fontWeight: 750, minHeight: 44 }}
                          onClick={() => void handlePublishWizardGame()}
                        >
                          {wizardPublishing ? 'Publishing…' : `Publish to ${child?.displayName ?? 'Library'} →`}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Prominent + Add Game or App CTA (Mock 32 middle) */}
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

                        {/* 2-Col App Library Cards with Visibility Switches */}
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
