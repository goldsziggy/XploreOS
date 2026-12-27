import React from 'react';
import { FolderArchive, Gamepad2, X } from 'lucide-react';
import { ParentEmuBrowserPanel } from '../ParentEmuBrowserPanel';
import { useParentMode } from './ParentModeContext';

export const ParentAddGameWizard: React.FC = () => {
  const {
    token,
    onChanged,
    overview,
    setError,
    setStatusNote,
    setShowAddGameWizard,
    addGameStep,
    setAddGameStep,
    addGameSource,
    setAddGameSource,
    stagedGameTitle,
    setStagedGameTitle,
    stagedGameSystem,
    setStagedGameSystem,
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
    handlePublishWizardGame,
  } = useParentMode();

  return (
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
              <span style={{ fontSize: 13.5, fontWeight: 700 }}>Unlock Cost: {wizardUnlockCost} Coins</span>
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
              <span style={{ fontSize: 13.5, fontWeight: 700 }}>Session: {wizardSessionMin} min</span>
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
  );
};
