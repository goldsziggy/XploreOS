import React from 'react';
import {
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCapabilities } from '../../context/TransportContext';
import { useParentMode } from './ParentModeContext';

export const HardwareWifiPanel: React.FC = () => {
  const {
    wifiNetworks,
    wifiScanning,
    wifiToggling,
    selectedSsid,
    setSelectedSsid,
    wifiPassword,
    setWifiPassword,
    manualSsid,
    setManualSsid,
    showManualWifi,
    setShowManualWifi,
    wifiConnectingSsid,
    wifiPin,
    setWifiPin,
    wifiNeedsPin,
    effectiveTelemetry,
    effectiveControls,
    runWifiScan,
    runWifiConnect,
    runWifiToggle,
    handleConfirmWifiPin,
  } = useParentMode();

  const capabilities = useCapabilities();

  return (
    <>
                    {capabilities.isWebDemo ? (
                      <div className="pm-subcard" data-testid="pm-wifi-demo-disabled" style={{ gap: 6 }}>
                        <div className="pm-section-kicker">Wi-Fi Network</div>
                        <span style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          Hardware Appliance Only — Wi-Fi SSID mutations are disabled in the public web demo.
                        </span>
                      </div>
                    ) : (
                    <div className="pm-subcard" style={{ gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {effectiveControls?.wifiEnabled === false ? (
                            <WifiOff size={17} color="#F59E0B" />
                          ) : (
                            <Wifi size={17} color="#10B981" />
                          )}
                          <strong style={{ fontSize: 14.5 }}>Wi-Fi Manager</strong>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            disabled={wifiToggling}
                            aria-pressed={effectiveControls?.wifiEnabled !== false}
                            className={`xploreos-pill-btn ${effectiveControls?.wifiEnabled === false ? 'xploreos-pill-amber' : 'xploreos-pill-green'}`}
                            style={{ fontSize: 12, padding: '5px 10px' }}
                            onClick={() => void runWifiToggle(!(effectiveControls?.wifiEnabled ?? true))}
                          >
                            {effectiveControls?.wifiEnabled === false ? 'Wi-Fi: OFF' : 'Wi-Fi: ON'}
                          </button>
                          <button
                            type="button"
                            data-testid="parent-wifi-scan-btn"
                            disabled={wifiScanning}
                            className="xploreos-pill-btn xploreos-pill-blue"
                            style={{ fontSize: 12, padding: '5px 10px' }}
                            onClick={() => void runWifiScan()}
                          >
                            <RefreshCw size={12} />
                            {wifiScanning ? 'Scanning…' : 'Scan Wi-Fi'}
                          </button>
                        </div>
                      </div>

                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Current:{' '}
                        <strong style={{ color: 'var(--xplore-text-primary, #F3F4F6)' }}>
                          {effectiveControls?.wifiConnected && effectiveControls?.wifiSsid
                            ? `${effectiveControls.wifiSsid} (${effectiveControls.wifiSignal}%)`
                            : effectiveTelemetry?.wifiSsid ?? 'Not connected'}
                        </strong>
                      </div>

                      {wifiNeedsPin ? (
                        <form
                          onSubmit={(event) => void handleConfirmWifiPin(event)}
                          style={{
                            display: 'flex',
                            gap: 6,
                            alignItems: 'center',
                            padding: 10,
                            borderRadius: 10,
                            background: 'rgba(245, 158, 11, 0.12)',
                            border: '1px solid rgba(245, 158, 11, 0.36)',
                          }}
                        >
                          <input
                            type="password"
                            inputMode="numeric"
                            value={wifiPin}
                            onChange={(event) => setWifiPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
                            placeholder="Confirm Parent PIN"
                            aria-label="Confirm Parent PIN for Wi-Fi"
                            className="pm-input"
                            style={{ flex: 1, minWidth: 120 }}
                          />
                          <button type="submit" className="xploreos-pill-btn xploreos-pill-green">
                            Continue
                          </button>
                        </form>
                      ) : null}

                      {wifiNetworks.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                          {wifiNetworks.map((net) => {
                            const isConnected = net.active || net.ssid === effectiveControls?.wifiSsid;
                            const isSelected = selectedSsid === net.ssid;
                            return (
                              <div
                                key={net.ssid}
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 6,
                                  padding: '7px 10px',
                                  borderRadius: 10,
                                  background: 'var(--xplore-surface-input, #171E2B)',
                                  border: isConnected
                                    ? '1px solid rgba(16, 185, 129, 0.45)'
                                    : isSelected
                                      ? '1px solid var(--xplore-accent-cyan, #38BDF8)'
                                      : '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                }}
                              >
                                <button
                                  type="button"
                                  className="pm-wifi-row-btn"
                                  onClick={() => {
                                    if (isConnected) return;
                                    setSelectedSsid((prev) => (prev === net.ssid ? null : net.ssid));
                                    setWifiPassword('');
                                  }}
                                >
                                  <span style={{ fontSize: 13, fontWeight: 650 }}>{net.ssid}</span>
                                  <span className="pm-tabular" style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                    {isConnected ? 'Connected · ' : ''}
                                    {net.signal}% · {net.security}
                                  </span>
                                </button>

                                {isSelected && !isConnected ? (
                                  <div style={{ display: 'flex', gap: 6 }}>
                                    <input
                                      type="password"
                                      value={wifiPassword}
                                      onChange={(event) => setWifiPassword(event.target.value)}
                                      placeholder="Wi-Fi password"
                                      className="pm-input"
                                      style={{ flex: 1 }}
                                    />
                                    <button
                                      type="button"
                                      disabled={wifiConnectingSsid === net.ssid}
                                      className="xploreos-pill-btn xploreos-pill-green"
                                      onClick={() => void runWifiConnect(net.ssid, wifiPassword)}
                                    >
                                      {wifiConnectingSsid === net.ssid ? 'Joining…' : 'Connect'}
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      <div>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ fontSize: 12, padding: '5px 10px' }}
                          onClick={() => setShowManualWifi((prev) => !prev)}
                        >
                          {showManualWifi ? 'Hide Manual SSID' : 'Join Hidden Network'}
                        </button>
                      </div>

                      {showManualWifi ? (
                        <form
                          onSubmit={(event) => {
                            event.preventDefault();
                            void runWifiConnect(manualSsid, wifiPassword);
                          }}
                          style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}
                        >
                          <input
                            className="pm-input"
                            placeholder="Network SSID"
                            value={manualSsid}
                            onChange={(event) => setManualSsid(event.target.value)}
                            style={{ flex: 1, minWidth: 150 }}
                          />
                          <input
                            type="password"
                            className="pm-input"
                            placeholder="Password (optional)"
                            value={wifiPassword}
                            onChange={(event) => setWifiPassword(event.target.value)}
                            style={{ flex: 1, minWidth: 150 }}
                          />
                          <button
                            type="submit"
                            disabled={!manualSsid.trim() || wifiConnectingSsid !== null}
                            className="xploreos-pill-btn xploreos-pill-green"
                          >
                            Connect
                          </button>
                        </form>
                      ) : null}
                    </div>
                    )}
    </>
  );
};
