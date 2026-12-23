import React, { useState } from 'react';
import type {
  DeviceControlsState,
  DeviceTlsInfo,
  MacTailscaleSegment,
  ThermalTelemetry,
} from '@xploreos/shared';
import {
  CheckCircle2,
  QrCode,
  ShieldAlert,
} from 'lucide-react';
import type { AdminOverview } from '../api';
import { encodeQrMatrix } from '../utils/qr-svg';
import { CertTrustHelp } from './CertTrustHelp';
import { DeviceControlsStrip } from './DeviceControlsStrip';
import { ParentTerminalWindow } from './ParentTerminalWindow';
import type { ToastSender } from './PiggyBankCard';
import { PrintersDriversCard } from './PrintersDriversCard';
import { SystemAccessPanel } from './SystemAccessPanel';
import { TailscaleCard } from './TailscaleCard';
import { ThermalControlPanel } from './ThermalControlPanel';

export interface MacTailscaleWorkspaceProps {
  activeSegment: MacTailscaleSegment;
  overview: AdminOverview;
  tls?: DeviceTlsInfo;
  connected: boolean;
  onControlsUpdated: (next: DeviceControlsState) => void;
  onThermalUpdated: (next: ThermalTelemetry) => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const MacTailscaleWorkspace: React.FC<MacTailscaleWorkspaceProps> = ({
  activeSegment,
  overview,
  tls,
  connected,
  onControlsUpdated,
  onThermalUpdated,
  onRefresh,
  onToast,
}) => {
  const [showPairingQr, setShowPairingQr] = useState(false);

  const adminPort = overview.deviceStatus.adminPort ?? 8443;
  const lanIp = overview.deviceControls?.lanIp ?? overview.systemTelemetry?.lanIp ?? null;
  const tailscale = overview.tailscale;
  const hostname =
    tailscale?.magicDnsName ||
    overview.deviceStatus.hostname ||
    'xploreos.local';
  const primaryIp = tailscale?.tailnetIp || lanIp || '127.0.0.1';
  const primaryUrl =
    tailscale?.magicDnsUrl ||
    (tailscale?.tailnetIp ? `https://${tailscale.tailnetIp}:${adminPort}` : null) ||
    (lanIp ? `https://${lanIp}:${adminPort}` : `https://xploreos.local:${adminPort}`);
  const certHealthy = Boolean(tls?.fingerprintSha256 || tailscale?.certIncludesTailscale);

  if (activeSegment === 'hardware_fans') {
    return (
      <div className="gw-v09-stack" data-testid="mac-hardware-fans-segment">
        <DeviceControlsStrip
          deviceControls={overview.deviceControls}
          policyMaxVolumePercent={overview.policies.maxVolumePercent}
          connected={connected}
          onControlsUpdated={onControlsUpdated}
          onRefresh={onRefresh}
          onToast={onToast}
        />
        <ThermalControlPanel
          thermal={overview.thermal ?? overview.systemTelemetry?.thermal}
          systemTelemetry={overview.systemTelemetry}
          connected={connected}
          onThermalUpdated={onThermalUpdated}
          onRefresh={onRefresh}
          onToast={onToast}
        />
        <PrintersDriversCard connected={connected} onToast={onToast} />
        <SystemAccessPanel
          dictation={overview.dictation}
          systemTelemetry={overview.systemTelemetry}
          windows={overview.windows}
          policies={overview.policies}
          initialLogs={overview.systemLogs}
          connected={connected}
          section="telemetry"
          onRefresh={onRefresh}
          onToast={onToast}
        />
      </div>
    );
  }

  if (activeSegment === 'remote_access') {
    return (
      <div className="gw-v09-stack" data-testid="mac-remote-access-segment">
        {/* Guided Phone Pairing Hero Card (Mock 34 Right) */}
        <section
          className="gw-v09-card gw-v09-pairing-hero"
          data-testid="guided-phone-pairing-card"
        >
          <div className="gw-v09-pairing-top">
            <div className="gw-v09-list-copy">
              <strong className="gw-v09-list-title">
                Guided Phone Pairing · QR &amp; TLS Cert {certHealthy ? 'Healthy' : 'Check'}
              </strong>
              <div className="gw-v09-pairing-status">
                {certHealthy ? (
                  <CheckCircle2 size={14} className="text-emerald" />
                ) : (
                  <ShieldAlert size={14} className="text-amber" />
                )}
                <span>
                  Pairing Status: {connected ? 'Healthy' : 'Offline'} ·{' '}
                  {certHealthy ? 'TLS Certified' : 'Self-Signed Ready'}
                </span>
              </div>
              <div className="mono-muted" style={{ fontSize: '0.74rem' }}>
                {hostname} · {primaryIp}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ minHeight: 42 }}
              onClick={() => setShowPairingQr((v) => !v)}
              data-testid="guided-pairing-qr-btn"
            >
              <QrCode size={15} />
              {showPairingQr ? 'Hide QR' : 'QR Code'}
            </button>
          </div>

          {showPairingQr &&
            (() => {
              const matrix = encodeQrMatrix(primaryUrl);
              const pad = 3;
              const total = matrix.length + pad * 2;
              return (
                <div className="gw-v09-qr-box" data-testid="guided-pairing-qr-box">
                  <svg
                    width="110"
                    height="110"
                    viewBox={`0 0 ${total} ${total}`}
                    role="img"
                    aria-label="Phone Pairing QR Code"
                    style={{ background: '#ffffff', borderRadius: 8, flexShrink: 0 }}
                  >
                    <rect width={total} height={total} fill="#ffffff" />
                    {matrix.map((row, r) =>
                      row.map((on, c) =>
                        on ? (
                          <rect
                            key={`${r}-${c}`}
                            x={c + pad}
                            y={r + pad}
                            width={1}
                            height={1}
                            fill="#0f172a"
                          />
                        ) : null
                      )
                    )}
                  </svg>
                  <div style={{ minWidth: 0 }}>
                    <div className="gw-v09-list-title" style={{ marginBottom: 4 }}>
                      Scan on Phone Camera
                    </div>
                    <code className="mono-value" style={{ fontSize: '0.74rem', wordBreak: 'break-all' }}>
                      {primaryUrl}
                    </code>
                  </div>
                </div>
              );
            })()}
        </section>

        <TailscaleCard
          tailscale={overview.tailscale}
          tls={tls}
          lanIp={lanIp}
          adminPort={adminPort}
          connected={connected}
          onRefresh={onRefresh}
          onToast={onToast}
        />
        <CertTrustHelp tls={tls} compact />
      </div>
    );
  }

  // Segment 3: Logs & CLI (Relocated Parent gbot CLI Terminal — Mock 34 Right)
  return (
    <div className="gw-v09-stack" data-testid="mac-logs-cli-segment">
      <div className="gw-v09-section">
        <h2 className="gw-v09-section-label">PARENT GBOT CLI TERMINAL</h2>
        <ParentTerminalWindow initialMode="gbot" onToast={onToast} />
      </div>

      <SystemAccessPanel
        dictation={overview.dictation}
        systemTelemetry={overview.systemTelemetry}
        windows={overview.windows}
        policies={overview.policies}
        initialLogs={overview.systemLogs}
        connected={connected}
        section="logs"
        onRefresh={onRefresh}
        onToast={onToast}
      />
    </div>
  );
};
