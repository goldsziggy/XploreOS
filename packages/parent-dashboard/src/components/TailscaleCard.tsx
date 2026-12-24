import React, { useCallback, useEffect, useState } from 'react';
import type { DeviceTlsInfo, TailscaleStatus } from '@xploreos/shared';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Link2,
  Lock,
  Network,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import {
  DEFAULT_TAILSCALE_STATUS,
  fetchTailscaleStatus,
  regenerateTlsCert,
  tailscaleDown,
  tailscaleUp,
} from '../api';
import { encodeQrMatrix } from '../utils/qr-svg';
import { useCapabilities } from '../context/TransportContext';
import type { ToastSender } from './PiggyBankCard';

interface TailscaleCardProps {
  tailscale?: TailscaleStatus;
  tls?: DeviceTlsInfo;
  lanIp?: string | null;
  adminPort?: number;
  connected: boolean;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const TailscaleCard: React.FC<TailscaleCardProps> = ({
  tailscale,
  tls,
  lanIp,
  adminPort = 8443,
  connected,
  onRefresh,
  onToast,
}) => {
  const capabilities = useCapabilities();
  const [status, setStatus] = useState<TailscaleStatus>(tailscale ?? DEFAULT_TAILSCALE_STATUS);
  const [loading, setLoading] = useState(false);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [authKey, setAuthKey] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [certBusy, setCertBusy] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<{ label: string; url: string } | null>(null);

  useEffect(() => {
    if (tailscale) {
      setStatus(tailscale);
    }
  }, [tailscale]);

  const syncStatus = useCallback(
    async (silent = false) => {
      setLoading(true);
      try {
        const fresh = await fetchTailscaleStatus();
        setStatus(fresh);
        if (!silent) {
          onToast('info', `Tailscale status synced: ${fresh.backendState}`);
        }
      } catch (err) {
        if (!silent) {
          onToast('error', err instanceof Error ? err.message : 'Unable to query Tailscale status');
        }
      } finally {
        setLoading(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (connected && !tailscale) {
      void syncStatus(true);
    }
  }, [connected, tailscale, syncStatus]);

  const copyValue = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(null), 1800);
      onToast('info', `Copied ${label}.`);
    } catch {
      onToast('error', 'Clipboard access unavailable.');
    }
  };

  const isRunning = status.connected || status.backendState.toLowerCase() === 'running';
  const needsLogin =
    !isRunning &&
    (status.backendState.toLowerCase().includes('needslogin') || Boolean(status.loginUrl));

  const stateTone = isRunning ? 'emerald' : needsLogin ? 'amber' : 'slate';
  const stateLabel = !status.installed
    ? 'Not Installed'
    : isRunning
      ? 'Running'
      : needsLogin
        ? 'NeedsLogin'
        : status.backendState || 'Stopped';

  const handleToggleTailscale = async () => {
    setToggleBusy(true);
    try {
      if (isRunning || status.serviceActive) {
        const next = await tailscaleDown();
        setStatus(next);
        await onRefresh();
        onToast('info', 'Tailscale tunnel disconnected.');
      } else {
        const next = await tailscaleUp();
        setStatus(next);
        await onRefresh();
        onToast(
          next.connected ? 'success' : 'info',
          next.loginUrl
            ? 'Tailscale login URL generated — open it to authorize this device.'
            : next.connected
              ? 'Tailscale connected to your Tailnet.'
              : `Tailscale state: ${next.backendState}`
        );
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Tailscale toggle failed');
    } finally {
      setToggleBusy(false);
    }
  };

  const handleAuthKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = authKey.trim();
    if (!key) {
      onToast('error', 'Paste a Tailscale auth key first.');
      return;
    }
    setAuthBusy(true);
    try {
      const next = await tailscaleUp(key);
      setStatus(next);
      setAuthKey('');
      await onRefresh();
      onToast(
        next.connected ? 'success' : 'info',
        next.connected
          ? `Connected to Tailnet (${next.tailnetIp ?? 'IP pending'}).`
          : `Auth key submitted — state: ${next.backendState}`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Tailscale auth key login failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleInteractiveLogin = async () => {
    setAuthBusy(true);
    try {
      const next = await tailscaleUp();
      setStatus(next);
      await onRefresh();
      if (next.loginUrl) {
        onToast('info', 'Interactive Tailscale login URL ready below.');
      } else if (next.connected) {
        onToast('success', 'Tailscale is already authenticated and running.');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not initiate Tailscale login');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegenerateCert = async () => {
    setCertBusy(true);
    try {
      const res = await regenerateTlsCert();
      await Promise.all([syncStatus(true), onRefresh()]);
      onToast(
        'success',
        res.message ||
          'TLS certificate regenerated with current LAN + Tailscale SANs. Download & trust the new .crt.'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Certificate regeneration failed');
    } finally {
      setCertBusy(false);
    }
  };

  const magicUrl =
    status.magicDnsUrl ||
    (status.magicDnsName ? `https://${status.magicDnsName}:${adminPort}` : null);
  const lanUrl = lanIp && lanIp !== '127.0.0.1' ? `https://${lanIp}:${adminPort}` : null;
  const mdnsUrl = `https://xploreos.local:${adminPort}`;
  const tailscaleIpUrl = status.tailnetIp ? `https://${status.tailnetIp}:${adminPort}` : null;

  const connectionLinks = [
    { id: 'lan', label: 'Home LAN IP', url: lanUrl, hint: 'Fastest on home Wi-Fi' },
    { id: 'mdns', label: 'mDNS Local', url: mdnsUrl, hint: 'Works via IPv4 & IPv6 mDNS' },
    { id: 'tailscale-ip', label: 'Tailscale IP', url: tailscaleIpUrl, hint: status.tailnetIpv6 ? `IPv6: ${status.tailnetIpv6}` : 'Direct Tailnet IPv4' },
    { id: 'magicdns', label: 'MagicDNS', url: magicUrl, hint: 'Works anywhere via Tailscale' },
  ];

  const mergedSans = Array.from(
    new Set([...(status.certSans ?? []), ...(tls?.sans ?? [])].filter(Boolean))
  );

  return (
    <section
      className="panel-card"
      aria-label="Tailscale Remote Access"
      data-testid="tailscale-card"
    >
      <div className="panel-head">
        <div className="panel-title-group">
          <Network size={17} className="panel-icon" />
          <div>
            <h2 className="panel-title">Tailscale Remote Access</h2>
            <p className="panel-subtitle">
              Optional private WireGuard access to <code>:8443</code> outside home Wi-Fi
            </p>
          </div>
        </div>

        <div className="panel-head-actions">
          <span
            className={`pill-badge pill-${stateTone}`}
            data-testid="tailscale-state-badge"
          >
            <span className={`status-dot dot-${stateTone}`} />
            {stateLabel}
          </span>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!connected || loading}
            onClick={() => void syncStatus(false)}
            title="Refresh Tailscale status"
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
          </button>

          {!capabilities.isWebDemo && (
          <button
            type="button"
            role="switch"
            aria-checked={isRunning}
            aria-label="Toggle Tailscale remote access"
            className={`toggle-pill ${isRunning ? 'on' : 'off'}`}
            disabled={!connected || toggleBusy || !status.installed}
            onClick={() => void handleToggleTailscale()}
            data-testid="tailscale-toggle"
          >
            <span>{isRunning ? 'ON' : 'OFF'}</span>
            <span className="toggle-pill-dot" />
          </button>
          )}
        </div>
      </div>

      {/* Air-Gap & Service Telemetry Strip */}
      <div className="telemetry-badges-row">
        <span
          className={`pill-badge ${status.kidAirgapVerified ? 'pill-emerald' : 'pill-amber'}`}
          data-testid="tailscale-airgap-badge"
        >
          {status.kidAirgapVerified ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
          {status.kidAirgapVerified
            ? 'nftables Kid Air-Gap Verified (tailscale0 blocked for kid)'
            : 'nftables Kid Air-Gap Unverified (tailscale0)'}
        </span>

        <span className={`pill-badge ${status.installed ? 'pill-slate' : 'pill-amber'}`}>
          Binary: {status.installed ? 'Installed' : 'Not Installed'}
        </span>

        <span className={`pill-badge ${status.serviceActive ? 'pill-emerald' : 'pill-slate'}`}>
          tailscaled: {status.serviceActive ? 'Active' : 'Stopped'}
        </span>
      </div>

      {status.lastError && (
        <div className="alert-banner alert-crimson" role="alert">
          <AlertTriangle size={15} />
          <span>{status.lastError}</span>
        </div>
      )}

      {/* Direct Parent Console Links (Home Wi-Fi + Tailscale Simultaneous Access) */}
      <div className="sub-panel" data-testid="parent-connection-helper">
        <div className="sub-panel-header">
          <h3 className="sub-panel-title">
            <Wifi size={14} /> Parent Console Reachability Links
          </h3>
          <span className="muted-text" style={{ fontSize: '0.73rem' }}>
            Dual-Stack IPv4 + IPv6 (<code>:{adminPort}</code>)
          </span>
        </div>

        <div className="tailscale-endpoints-grid">
          {connectionLinks.map((item) => (
            <div className="inset-metric-box" key={item.id} data-testid={`connect-link-${item.id}`}>
              <div className="inset-metric-label">{item.label.toUpperCase()}</div>
              <div className="inset-metric-row">
                {item.url ? (
                  <>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="telemetry-link mono-value"
                      style={{ fontSize: '0.76rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
                      {item.url}
                      <ExternalLink size={11} />
                    </a>
                    <button
                      type="button"
                      className="icon-action-btn"
                      onClick={() => void copyValue(item.label, item.url!)}
                      title={`Copy ${item.label}`}
                    >
                      {copiedField === item.label ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                    <button
                      type="button"
                      className="icon-action-btn"
                      onClick={() =>
                        setQrUrl((prev) =>
                          prev?.url === item.url ? null : { label: item.label, url: item.url! }
                        )
                      }
                      title={`Show QR code for ${item.label}`}
                    >
                      <QrCode size={13} />
                    </button>
                  </>
                ) : (
                  <span className="muted-text" style={{ fontSize: '0.76rem' }}>
                    {item.id.startsWith('tailscale') || item.id === 'magicdns'
                      ? 'Connect Tailscale to enable'
                      : 'Unavailable'}
                  </span>
                )}
              </div>
              <div className="muted-text" style={{ fontSize: '0.7rem', marginTop: 3 }}>
                {item.hint}
              </div>
            </div>
          ))}
        </div>

        {qrUrl && (() => {
          const matrix = encodeQrMatrix(qrUrl.url);
          const pad = 3;
          const total = matrix.length + pad * 2;
          return (
            <div
              data-testid="parent-connect-qr"
              style={{
                marginTop: 10,
                padding: 12,
                borderRadius: 10,
                background: 'var(--gw-surface-inset)',
                border: '1px solid var(--gw-border-strong)',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <svg
                width="104"
                height="104"
                viewBox={`0 0 ${total} ${total}`}
                role="img"
                aria-label={`QR code for ${qrUrl.label}`}
                style={{ background: '#ffffff', borderRadius: 6, flexShrink: 0 }}
              >
                <rect width={total} height={total} fill="#ffffff" />
                {matrix.map((row, r) =>
                  row.map((on, c) =>
                    on ? <rect key={`${r}-${c}`} x={c + pad} y={r + pad} width={1} height={1} fill="#0f172a" /> : null
                  )
                )}
              </svg>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '0.84rem', marginBottom: 4 }}>
                  Scan with Phone Camera — {qrUrl.label}
                </div>
                <code className="mono-value" style={{ fontSize: '0.74rem', wordBreak: 'break-all' }}>
                  {qrUrl.url}
                </code>
                <div style={{ marginTop: 8 }}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQrUrl(null)}>
                    Close QR
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        <div className="alert-banner alert-amber" style={{ marginTop: 10 }} data-testid="tailscale-exit-node-note">
          <AlertTriangle size={14} style={{ flexShrink: 0 }} />
          <span style={{ fontSize: '0.78rem' }}>
            <strong>On Home Wi-Fi + Tailscale Exit Node?</strong> Enable{' '}
            <em>&ldquo;Allow Local Network Access&rdquo;</em> in your phone or laptop&apos;s Tailscale app so{' '}
            <code>{lanUrl ?? 'https://192.168.1.156:8443'}</code> and <code>xploreos.local</code> stay reachable
            alongside Tailscale.
          </span>
        </div>
      </div>

      {/* Live Tailnet Endpoints */}
      <div className="tailscale-endpoints-grid">
        <div className="inset-metric-box">
          <div className="inset-metric-label">TAILNET IPv4</div>
          <div className="inset-metric-row">
            <code className="mono-value" data-testid="tailscale-ip">
              {status.tailnetIp ?? 'Not assigned'}
            </code>
            {status.tailnetIp && (
              <button
                type="button"
                className="icon-action-btn"
                onClick={() => void copyValue('Tailnet IP', status.tailnetIp!)}
                title="Copy Tailnet IPv4"
              >
                {copiedField === 'Tailnet IP' ? <Check size={13} /> : <Copy size={13} />}
              </button>
            )}
          </div>
        </div>

        <div className="inset-metric-box">
          <div className="inset-metric-label">MAGICDNS HTTPS CONSOLE</div>
          <div className="inset-metric-row">
            {magicUrl ? (
              <>
                <a
                  href={magicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="telemetry-link mono-value"
                  data-testid="tailscale-magicdns-url"
                >
                  {magicUrl}
                  <ExternalLink size={12} />
                </a>
                <button
                  type="button"
                  className="icon-action-btn"
                  onClick={() => void copyValue('MagicDNS URL', magicUrl)}
                  title="Copy MagicDNS URL"
                >
                  {copiedField === 'MagicDNS URL' ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </>
            ) : (
              <span className="muted-text">Connect to generate MagicDNS URL</span>
            )}
          </div>
        </div>
      </div>

      {/* Authentication: Auth Key OR Interactive Login URL */}
      {capabilities.isWebDemo ? (
        <div className="sub-panel" data-testid="tailscale-demo-redacted">
          <div className="sub-panel-header">
            <h3 className="sub-panel-title">
              <KeyRound size={14} /> Authentication
            </h3>
            <span className="pill-badge pill-slate">Web Demo · Read-Only</span>
          </div>
          <p className="muted-text" style={{ margin: 0, fontSize: '0.82rem' }}>
            Tailscale auth keys, SSH remote access, and TLS key mutations are hidden in the public web demo.
          </p>
        </div>
      ) : (
      <div className="sub-panel">
        <div className="sub-panel-header">
          <h3 className="sub-panel-title">
            <KeyRound size={14} /> Authentication
          </h3>
          <span className="muted-text" style={{ fontSize: '0.73rem' }}>
            Keys are write-only and never echoed back
          </span>
        </div>

        <form onSubmit={handleAuthKeySubmit} className="inline-form-row">
          <input
            type="password"
            className="field-input"
            autoComplete="off"
            value={authKey}
            onChange={(e) => setAuthKey(e.target.value)}
            placeholder="Paste reusable/one-off Tailscale auth key (tskey-auth-…)"
            disabled={!connected || authBusy || !status.installed}
            aria-label="Tailscale Auth Key"
            data-testid="tailscale-auth-key-input"
          />
          <button
            type="submit"
            className="btn btn-emerald btn-sm"
            disabled={!connected || authBusy || !status.installed || !authKey.trim()}
          >
            <KeyRound size={13} />
            {authBusy ? 'Connecting...' : 'Connect Key'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!connected || authBusy || !status.installed}
            onClick={() => void handleInteractiveLogin()}
            data-testid="tailscale-login-url-btn"
          >
            <Link2 size={13} />
            Sign in via Tailscale URL
          </button>
        </form>

        {status.loginUrl && (
          <div className="alert-banner alert-amber" style={{ marginTop: 10 }} data-testid="tailscale-login-url-box">
            <ExternalLink size={15} style={{ flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, marginBottom: 3 }}>
                Authorize this device in your Tailscale admin console:
              </div>
              <a
                href={status.loginUrl}
                target="_blank"
                rel="noreferrer"
                className="telemetry-link mono-value"
                style={{ wordBreak: 'break-all' }}
              >
                {status.loginUrl}
              </a>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void copyValue('Login URL', status.loginUrl!)}
            >
              {copiedField === 'Login URL' ? <Check size={13} /> : <Copy size={13} />}
              Copy
            </button>
          </div>
        )}
      </div>
      )}

      {/* TLS Certificate SANs & Provisioning */}
      <div className="sub-panel">
        <div className="sub-panel-header">
          <h3 className="sub-panel-title">
            <Lock size={14} /> TLS Certificate SANs
          </h3>
          <span
            className={`pill-badge ${
              status.certIncludesTailscale ? 'pill-emerald' : 'pill-amber'
            }`}
          >
            {status.certIncludesTailscale
              ? 'Tailscale Included in Cert'
              : 'Regenerate to Include Tailscale'}
          </span>
        </div>

        <div className="san-chip-list">
          {mergedSans.length > 0 ? (
            mergedSans.map((san) => (
              <code className="san-chip" key={san}>
                {san}
              </code>
            ))
          ) : (
            <span className="muted-text" style={{ fontSize: '0.76rem' }}>
              Default SANs: DNS:xploreos.local, DNS:localhost, IP:127.0.0.1
            </span>
          )}
        </div>

        {!capabilities.isWebDemo && (
        <div className="panel-actions-row" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="btn btn-amber btn-sm"
            disabled={!connected || certBusy}
            onClick={() => void handleRegenerateCert()}
            data-testid="tls-regenerate-btn"
          >
            <RefreshCw size={13} className={certBusy ? 'spin' : ''} />
            {certBusy ? 'Regenerating Certificate...' : 'Regenerate Cert (Include Tailscale)'}
          </button>

          <a
            href="/api/admin/tls/cert.pem"
            download="xploreos-admin.crt"
            className="btn btn-secondary btn-sm"
            data-testid="tls-download-crt-link"
          >
            <Download size={13} />
            Download .crt
          </a>
        </div>
        )}
      </div>
    </section>
  );
};
