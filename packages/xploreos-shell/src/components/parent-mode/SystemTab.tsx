import React from 'react';
import {
  Cpu,
  KeyRound,
  QrCode,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import {
  parentJson,
} from '../../utils/api';
import { tonePillStyle } from './helpers';
import { ParentTerminalGate } from '../ParentTerminalGate';
import { useCapabilities } from '../../context/TransportContext';
import { useParentMode } from './ParentModeContext';

export const SystemTab: React.FC = () => {
  const {
    token,
    overview,
    setStatusNote,
    setShowPinChange,
    systemLogs,
    setSystemLogs,
    currentSegment,
    lanIp,
    lanConsoleUrl,
  } = useParentMode();
  const capabilities = useCapabilities(); void capabilities;
  return (
    <>{currentSegment === 'remote_access' ? (
                  /* Segment 2: Remote Access (Tailscale + Phone Pairing QR/TLS + PIN) */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div data-testid="parent-cert" className="pm-subcard" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <QrCode size={18} color="#10B981" />
                          <strong style={{ fontSize: 15 }}>Guided Phone Pairing · QR &amp; TLS Cert Healthy</strong>
                        </div>
                        <span style={{ ...tonePillStyle(overview?.tailscale?.connected ? 'ok' : 'neutral'), fontSize: 11.5, fontWeight: 700, padding: '3px 10px', borderRadius: 999 }}>
                          {overview?.tailscale?.connected ? 'Tailscale Connected' : 'LAN Active'}
                        </span>
                      </div>

                      <div className="pm-bento-2">
                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Local Parent Gateway URL</div>
                          <strong className="pm-mono" style={{ fontSize: 14 }}>https://xploreos.local:8443</strong>
                          {lanIp ? (
                            <div className="pm-mono" style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              LAN: {lanConsoleUrl}
                            </div>
                          ) : null}
                        </div>

                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Tailscale Tailnet</div>
                          <strong className="pm-mono" style={{ fontSize: 13.5, color: 'var(--xplore-accent-cyan, #38BDF8)' }}>
                            {overview?.tailscale?.magicDnsUrl ||
                              overview?.tailscale?.tailnetIp ||
                              (overview?.tailscale?.installed ? overview.tailscale.backendState || 'Not Connected' : 'Local LAN Only')}
                          </strong>
                        </div>
                      </div>

                      <div>
                        <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          Device TLS Certificate SHA-256 Fingerprint
                        </div>
                        <code
                          data-testid="parent-cert-fingerprint"
                          className="pm-mono"
                          style={{
                            display: 'block',
                            marginTop: 4,
                            padding: '8px 10px',
                            borderRadius: 9,
                            background: 'var(--xplore-surface-input, #171E2B)',
                            border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                            fontSize: 11.5,
                            wordBreak: 'break-all',
                          }}
                        >
                          {overview?.tls?.fingerprintSha256 || 'Waiting for device TLS certificate…'}
                        </code>
                      </div>
                    </div>

                    <div className="pm-subcard" style={{ gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Cpu size={16} color="var(--xplore-accent-cyan, #38BDF8)" />
                          <strong style={{ fontSize: 14 }}>Local Parent PIN Security</strong>
                        </div>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          onClick={() => setShowPinChange(true)}
                        >
                          <KeyRound size={14} />
                          Change Parent PIN
                        </button>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        This PIN unlocks Parent Mode on this computer and authenticates your phone over HTTPS (:8443).
                      </div>
                    </div>
                  </div>
    ) : (
                  /* Segment 3: Logs & CLI (Relocated ParentTerminalWindow + System Logs — Mock 34 right) */
                  <div data-testid="pm-logs-cli-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="pm-subcard" style={{ gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Terminal size={16} color="#10B981" />
                        <strong style={{ fontSize: 14.5 }}>Parent gbot CLI Terminal</strong>
                      </div>
                      <ParentTerminalGate
                        parentToken={token}
                        initialMode="gbot"
                        onStatusNote={(msg) => setStatusNote(msg)}
                      />
                    </div>

                    <div className="pm-subcard" style={{ gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div className="pm-section-kicker">System &amp; Safety Logs</div>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                          onClick={() => {
                            void parentJson(token, '/api/kid/parent/logs', 'GET').then((res) => {
                              if (res.ok && Array.isArray(res.json.logs)) {
                                setSystemLogs(res.json.logs as typeof systemLogs);
                              }
                            });
                          }}
                        >
                          <RefreshCw size={12} /> Refresh
                        </button>
                      </div>
                      {systemLogs.length === 0 ? (
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          All local services healthy. Use the terminal quick-run chips above for live systemd &amp; gbot diagnostics.
                        </div>
                      ) : (
                        <div style={{ display: 'grid', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                          {systemLogs.slice(0, 20).map((log) => (
                            <div
                              key={log.id}
                              className="pm-mono"
                              style={{
                                fontSize: 11.5,
                                padding: '6px 9px',
                                borderRadius: 8,
                                background: 'var(--xplore-surface-input, #171E2B)',
                              }}
                            >
                              [{log.source}] {log.message}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
    )}</>
  );
};
