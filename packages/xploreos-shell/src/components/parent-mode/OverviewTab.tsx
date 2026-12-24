import React from 'react';
import {
  BatteryCharging,
  ChevronRight,
  Globe,
  Mic,
  RefreshCw,
  Zap,
} from 'lucide-react';
import { tonePillStyle } from './helpers';

import { useParentMode } from './ParentModeContext';

export const OverviewTab: React.FC = () => {
  const {
    overview,
    labSeedPrompt,
    setLabSeedPrompt,
    reload,
    child,
    effectiveTelemetry,
    openWorkspace,
    hubTiles,
    lanIp,
  } = useParentMode();

  return (
    <>
            <section data-testid="pm-hub-grid" className="pm-hub-grid" aria-label="Parent Gateway 8-Tile Hub">
              {hubTiles.map((tile) => {
                const alertClass =
                  tile.tone === 'alert' ? 'pm-tile-alert' : tile.tone === 'warn' ? 'pm-tile-warn' : '';
                return (
                  <button
                    key={tile.key}
                    type="button"
                    data-testid={`pm-tile-${tile.id}`}
                    className={`pm-tile ${alertClass}`}
                    onClick={() => openWorkspace(tile.id)}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ fontSize: 15.5, fontWeight: 750, lineHeight: 1.25 }}>{tile.title}</span>
                        <ChevronRight
                          size={15}
                          style={{ color: 'var(--xplore-text-muted, #9CA3AF)', flexShrink: 0, marginTop: 2 }}
                        />
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)', lineHeight: 1.35 }}>
                        {tile.subtitle}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginTop: 16,
                      }}
                    >
                      <span className={`pm-icon-sq accent-${tile.accent}`} aria-hidden="true">
                        {tile.icon}
                      </span>
                      <span
                        className="pm-tabular"
                        style={{
                          ...tonePillStyle(tile.tone),
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: '4px 10px',
                          borderRadius: 999,
                          whiteSpace: 'nowrap',
                          maxWidth: '75%',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {tile.badgeText}
                      </span>
                    </div>
                  </button>
                );
              })}
            </section>

            {/* Fast-Track Worksheet Lab Bar (Mock 29 bottom pill) */}
            <form
              className="pm-strip"
              style={{ borderColor: 'rgba(56, 189, 248, 0.35)' }}
              onSubmit={(ev) => {
                ev.preventDefault();
                if (!labSeedPrompt.trim()) return;
                openWorkspace('today-school', 'worksheet_lab');
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span className="pm-icon-sq sm accent-sky" aria-hidden="true">
                  <Mic size={15} />
                </span>
                <input
                  data-testid="pm-fasttrack-input"
                  className="pm-input"
                  style={{ flex: 1, minWidth: 220 }}
                  value={labSeedPrompt}
                  onChange={(ev) => setLabSeedPrompt(ev.target.value)}
                  placeholder={`Fast-track Worksheet Lab: "Make ${child?.displayName ?? 'Leo'} a 10-question dinosaur bridging-ten worksheet"`}
                />
                <button
                  type="submit"
                  className="xploreos-pill-btn xploreos-pill-green"
                  disabled={!labSeedPrompt.trim()}
                >
                  <Zap size={14} />
                  Open in Worksheet Lab
                </button>
              </div>
            </form>

            {/* Compact Device Glance Footer on Hub */}
            <footer
              className="pm-strip"
              style={{
                padding: '10px 16px',
                fontSize: 12.5,
                color: 'var(--xplore-text-muted, #9CA3AF)',
              }}
            >
              <div className="pm-strip-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Globe size={14} color="var(--xplore-accent-cyan, #38BDF8)" />
                    Remote Console:{' '}
                    <strong className="pm-mono" style={{ color: 'var(--xplore-text-primary, #F3F4F6)' }}>
                      https://xploreos.local:8443
                    </strong>
                  </span>
                  {lanIp ? <span className="pm-mono">LAN {lanIp}</span> : null}
                  {effectiveTelemetry?.batteryPercent != null ? (
                    <span className="pm-tabular" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <BatteryCharging size={14} />
                      {effectiveTelemetry.batteryPercent}%
                    </span>
                  ) : null}
                  {overview?.tailscale?.connected ? (
                    <span style={{ color: 'var(--xplore-semantic-ok, #10B981)', fontWeight: 600 }}>
                      Tailscale Connected
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="xploreos-pill-btn"
                  style={{ fontSize: 12.5, minHeight: 34, padding: '5px 11px' }}
                  onClick={() => void reload()}
                >
                  <RefreshCw size={13} />
                  Refresh
                </button>
              </div>
            </footer>
    </>
  );
};
