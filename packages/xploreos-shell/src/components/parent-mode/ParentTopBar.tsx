import React from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  Plus,
  Printer,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ageTierShortLabel } from './helpers';

import { useParentMode } from './ParentModeContext';

export const ParentTopBar: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const {
    onClose,
    overview,
    setSelectedId,
    error,
    setError,
    statusNote,
    setStatusNote,
    showAddChild,
    setShowAddChild,
    newChildName,
    setNewChildName,
    showPinChange,
    setShowPinChange,
    currentPinDraft,
    setCurrentPinDraft,
    newPinDraft,
    setNewPinDraft,
    pinBusy,
    child,
    save,
    handleChangePin,
  } = useParentMode();

  return (
    <>
      {/* Always-Visible Top Bar */}
      <header className="pm-topbar">
        <div className="pm-topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              data-testid="pm-brand-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '5px 12px 5px 8px',
                borderRadius: 11,
                background: 'var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534))',
                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.12))',
                fontSize: 11.5,
                fontWeight: 800,
                letterSpacing: '0.11em',
                color: 'var(--xplore-text-secondary, #D1D5DB)',
              }}
            >
              <img
                src="/assets/branding/xploreos-mark.svg"
                alt="XploreOS"
                width={20}
                height={20}
                style={{ display: 'block', flexShrink: 0 }}
              />
              XPLOREOS · PARENT MODE
            </div>
          </div>

          {/* Center: Sibling Switcher + Add Explorer + PIN */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {(overview?.children ?? []).map((item) => {
              const isSelected = item.id === child?.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`pm-child-pill ${isSelected ? 'active' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: isSelected ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)',
                    }}
                  />
                  <span>{item.displayName}</span>
                  <span style={{ opacity: 0.72, fontSize: 11.5 }}>· {ageTierShortLabel(item.theme)}</span>
                </button>
              );
            })}

            {showAddChild ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const clean = newChildName.trim() || 'Explorer';
                  void save(
                    '/api/kid/parent/children',
                    'POST',
                    { displayName: clean, theme: 'explorers', dailyLimitMinutes: 90 },
                    `Added explorer ${clean}.`
                  ).then((ok) => {
                    if (ok) {
                      setNewChildName('');
                      setShowAddChild(false);
                    }
                  });
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <input
                  value={newChildName}
                  onChange={(event) => setNewChildName(event.target.value)}
                  placeholder="Explorer name"
                  aria-label="New explorer name"
                  autoFocus
                  className="pm-input"
                  style={{ width: 132, fontSize: 12.5 }}
                />
                <button type="submit" className="xploreos-pill-btn xploreos-pill-green" style={{ fontSize: 12.5 }}>
                  Add
                </button>
                <button
                  type="button"
                  className="pm-icon-btn"
                  aria-label="Cancel add explorer"
                  onClick={() => {
                    setShowAddChild(false);
                    setNewChildName('');
                  }}
                >
                  <X size={14} />
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="pm-child-pill"
                onClick={() => setShowAddChild(true)}
                title="Add another sibling profile"
              >
                <Plus size={13} />
                Add
              </button>
            )}

            <button
              type="button"
              data-testid="pm-pin-change-btn"
              className={`pm-child-pill ${showPinChange ? 'active' : ''}`}
              onClick={() => setShowPinChange((v) => !v)}
              title="Change Parent PIN on this Mac"
            >
              <KeyRound size={13} />
              PIN
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="parentmode-print-btn"
              className="xploreos-pill-btn"
              style={{ fontSize: 13, fontWeight: 700, minHeight: 44 }}
              aria-label="Print this page"
              title="Print this page"
              onClick={() => window.print()}
            >
              <Printer size={14} />
              Print
            </button>

            <button
              type="button"
              data-testid="parent-lock-close-btn"
              className="xploreos-pill-btn"
              style={{ fontSize: 13, fontWeight: 700, minHeight: 44 }}
              onClick={onClose}
            >
              <Lock size={14} />
              Lock &amp; Return to Kid Desktop
            </button>
          </div>
        </div>
      </header>

      <main className="pm-main">
        {/* Local On-Mac PIN Change Popover */}
        {showPinChange ? (
          <form
            data-testid="pm-pin-change-form"
            className="pm-strip"
            onSubmit={(ev) => void handleChangePin(ev)}
          >
            <div className="pm-strip-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <KeyRound size={16} color="var(--xplore-accent-cyan, #38BDF8)" />
                <strong style={{ fontSize: 14 }}>Change Parent PIN</strong>
              </div>
              <button
                type="button"
                className="pm-icon-btn"
                aria-label="Close PIN change"
                onClick={() => setShowPinChange(false)}
              >
                <X size={14} />
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="password"
                inputMode="numeric"
                className="pm-input"
                placeholder="Current PIN (optional)"
                value={currentPinDraft}
                onChange={(ev) => setCurrentPinDraft(ev.target.value.replace(/\D/g, '').slice(0, 8))}
                style={{ width: 170 }}
              />
              <input
                type="password"
                inputMode="numeric"
                className="pm-input"
                placeholder="New 4–8 digit PIN"
                value={newPinDraft}
                onChange={(ev) => setNewPinDraft(ev.target.value.replace(/\D/g, '').slice(0, 8))}
                style={{ width: 170 }}
              />
              <button
                type="submit"
                disabled={pinBusy || newPinDraft.length < 4}
                className="xploreos-pill-btn xploreos-pill-green"
              >
                {pinBusy ? 'Saving…' : 'Update PIN'}
              </button>
            </div>
          </form>
        ) : null}

        {/* Global Error / Status Banners */}
        {error ? (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--xplore-pill-danger-bg, rgba(239, 68, 68, 0.14))',
              border: '1px solid var(--xplore-pill-danger-border, rgba(239, 68, 68, 0.42))',
              color: 'var(--xplore-pill-danger-ink, #EF4444)',
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={16} />
              {error}
            </span>
            <button type="button" className="pm-icon-btn" onClick={() => setError(null)} aria-label="Dismiss error">
              <X size={15} />
            </button>
          </div>
        ) : null}

        {statusNote ? (
          <div
            role="status"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.13))',
              border: '1px solid var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.36))',
              color: 'var(--xplore-pill-ok-ink, #10B981)',
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={16} />
              {statusNote}
            </span>
            <button type="button" className="pm-icon-btn" onClick={() => setStatusNote(null)} aria-label="Dismiss status">
              <X size={15} />
            </button>
          </div>
        ) : null}
        {children}
      </main>
    </>
  );
};
