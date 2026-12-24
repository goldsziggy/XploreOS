import React from 'react';
import {
  Coins,
  Mic,
  MinusCircle,
  Play,
} from 'lucide-react';
import {
  formatShortTime,
  tonePillStyle,
} from './helpers';
import { useParentMode } from './ParentModeContext';

export const EconomyLedgerPanel: React.FC = () => {
  const {
    setError,
    ledgerRows,
    showCustomCoinBox,
    setShowCustomCoinBox,
    customCoinDelta,
    setCustomCoinDelta,
    coinNote,
    setCoinNote,
    child,
    applyCoinGrant,
  } = useParentMode();

  if (!child) return null;

  return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Hero Balance */}
                  <div className="pm-subcard" style={{ gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <span className="pm-icon-sq accent-emerald">
                        <Coins size={19} />
                      </span>
                      <strong className="pm-tabular" style={{ fontSize: 34, lineHeight: 1.05 }}>
                        {child.balance ?? 0} Coins
                      </strong>
                      <span
                        style={{
                          ...tonePillStyle('ok'),
                          fontSize: 12,
                          fontWeight: 700,
                          padding: '3px 10px',
                          borderRadius: 999,
                        }}
                      >
                        {child.displayName}&apos;s Wallet
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Earned in Learn apps &amp; Worksheets · Redeemed for Play sessions.
                    </div>
                  </div>

                  {/* 2x2 Quick Grant Coins directly above Live Transaction Ledger (Mock 33) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="pm-section-kicker">Quick Grant Coins</div>
                    <div data-testid="pm-piggy-grants-grid" className="pm-box-grid-2">
                      {(
                        [
                          { delta: 10, label: '+10 Coins' },
                          { delta: 15, label: '+15 Coins' },
                          { delta: 25, label: '+25 Coins' },
                        ] as const
                      ).map((g) => (
                        <button
                          key={g.delta}
                          type="button"
                          className="pm-box-btn"
                          style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 10 }}
                          onClick={() => void applyCoinGrant(g.delta, 'Quick Parent Grant')}
                        >
                          <span className="pm-icon-sq sm accent-emerald">
                            <Coins size={14} />
                          </span>
                          <strong className="pm-tabular" style={{ fontSize: 14.5 }}>{g.label}</strong>
                        </button>
                      ))}

                      <button
                        type="button"
                        data-testid="pm-piggy-deduct-5"
                        className="pm-box-btn"
                        style={{
                          minHeight: 54,
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'flex-start',
                          gap: 10,
                          borderColor: 'rgba(244, 63, 94, 0.42)',
                        }}
                        onClick={() => void applyCoinGrant(-5, 'Parent Deduction')}
                      >
                        <span className="pm-icon-sq sm accent-rose">
                          <MinusCircle size={14} />
                        </span>
                        <strong className="pm-tabular" style={{ fontSize: 14.5, color: '#FB7185' }}>-5 Coins</strong>
                      </button>

                      <button
                        type="button"
                        data-testid="pm-piggy-custom-btn"
                        className={`pm-box-btn ${showCustomCoinBox ? 'active' : ''}`}
                        style={{
                          minHeight: 54,
                          gridColumn: '1 / -1',
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'flex-start',
                          gap: 10,
                        }}
                        onClick={() => setShowCustomCoinBox((v) => !v)}
                      >
                        <span className="pm-icon-sq sm accent-sky">
                          <Mic size={14} />
                        </span>
                        <strong style={{ fontSize: 14 }}>Custom + Voice Note</strong>
                      </button>
                    </div>

                    {showCustomCoinBox ? (
                      <form
                        className="pm-subcard"
                        onSubmit={(ev) => {
                          ev.preventDefault();
                          const parsed = Number.parseInt(customCoinDelta, 10);
                          if (!Number.isInteger(parsed) || parsed === 0) {
                            setError('Enter a non-zero integer coin amount (e.g., 15 or -10).');
                            return;
                          }
                          void applyCoinGrant(parsed, coinNote || 'Custom Parent Note');
                        }}
                      >
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <input
                            type="number"
                            className="pm-input"
                            style={{ width: 110 }}
                            value={customCoinDelta}
                            onChange={(ev) => setCustomCoinDelta(ev.target.value)}
                            aria-label="Custom coin amount"
                          />
                          <input
                            className="pm-input"
                            style={{ flex: 1, minWidth: 180 }}
                            value={coinNote}
                            onChange={(ev) => setCoinNote(ev.target.value)}
                            placeholder="Voice note or reason (e.g., Great reading today!)"
                          />
                          <button type="submit" className="xploreos-pill-btn xploreos-pill-green">
                            Apply
                          </button>
                        </div>
                      </form>
                    ) : null}
                  </div>

                  {/* Unified Live Transaction Ledger (same view — Mock 33) */}
                  <div data-testid="pm-piggy-ledger" className="pm-subcard" style={{ gap: 8 }}>
                    <div className="pm-section-kicker">Transaction Ledger</div>
                    {ledgerRows.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Recent coin rewards and Play redemptions appear here live as you grant or approve tasks.
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 6 }}>
                        {ledgerRows.slice(0, 12).map((row) => (
                          <div
                            key={row.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              padding: '8px 10px',
                              borderRadius: 10,
                              background: 'var(--xplore-surface-input, #171E2B)',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <strong
                                className="pm-tabular"
                                style={{
                                  minWidth: 46,
                                  color: row.delta >= 0 ? '#10B981' : '#FB7185',
                                }}
                              >
                                {row.delta >= 0 ? `+${row.delta}c` : `${row.delta}c`}
                              </strong>
                              <span style={{ fontSize: 13.5, fontWeight: 600 }}>{row.note}</span>
                            </div>
                            <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              {formatShortTime(row.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
  );
};
