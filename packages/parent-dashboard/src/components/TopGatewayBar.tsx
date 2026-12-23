import React, { useEffect, useState } from 'react';
import type { DeviceTlsInfo } from '@xploreos/shared';
import {
  Check,
  ChevronDown,
  KeyRound,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Printer,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { updateParentPin, type AdminOverview, type DashboardChild } from '../api';
import type { AppearancePreference, ResolvedTheme } from '../hooks/useColorScheme';
import { CertTrustHelp } from './CertTrustHelp';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';
import type { ToastSender } from './PiggyBankCard';

interface TopGatewayBarProps {
  overview: AdminOverview;
  connected: boolean;
  refreshing: boolean;
  activeChild?: DashboardChild;
  childrenList: DashboardChild[];
  tls?: DeviceTlsInfo;
  appearance: AppearancePreference;
  resolvedTheme: ResolvedTheme;
  onSelectAppearance: (next: AppearancePreference) => void;
  onSelectChild: (id: string) => void;
  onGoHome?: () => void;
  onRefresh: () => Promise<void>;
  onPrintRecords: () => void;
  onSignOut: () => void;
  onToast: ToastSender;
}

export function formatChildAgeTier(child?: DashboardChild): string {
  if (!child) return 'Explorer';
  if (child.theme === 'little') return 'Ages 4–6';
  if (child.theme === 'adventurers') return 'Ages 9–12';
  return 'Ages 6–8';
}

export const TopGatewayBar: React.FC<TopGatewayBarProps> = ({
  overview,
  connected,
  refreshing,
  activeChild,
  childrenList,
  tls,
  appearance,
  resolvedTheme,
  onSelectAppearance,
  onSelectChild,
  onGoHome,
  onRefresh,
  onPrintRecords,
  onSignOut,
  onToast,
}) => {
  const [childMenuOpen, setChildMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setChildMenuOpen(false);
        setDrawerOpen(false);
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const adminPort = overview.deviceStatus.adminPort ?? 8443;
  const hostname = overview.deviceStatus.hostname ?? 'xploreos.local';
  const pinValid = /^\d{4,8}$/.test(pinInput);

  const handlePinRotate = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!pinValid) {
      onToast('error', 'Parent PIN must be 4 to 8 digits.');
      return;
    }
    setPinBusy(true);
    try {
      await updateParentPin(pinInput);
      setPinInput('');
      await onRefresh();
      onToast('success', 'Parent PIN updated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update Parent PIN');
    } finally {
      setPinBusy(false);
    }
  };

  return (
    <>
      <header className="gw-topbar">
        <div className="gw-topbar-left">
          <button
            type="button"
            className="gw-icon-btn"
            aria-label="Open Quick Drawer"
            data-testid="gateway-drawer-btn"
            onClick={() => {
              setChildMenuOpen(false);
              setDrawerOpen(true);
            }}
          >
            <Menu size={19} />
          </button>

          <button
            type="button"
            className="gw-brand-mark-btn"
            aria-label="XploreOS Parent Gateway Home"
            title="XploreOS Parent Gateway"
            data-testid="gateway-brand-mark"
            onClick={() => {
              setChildMenuOpen(false);
              onGoHome?.();
            }}
          >
            <img
              src="/assets/branding/xploreos-mark.svg"
              alt="XploreOS"
              width={26}
              height={26}
              className="gw-brand-mark-img"
            />
          </button>
        </div>

        <div className="gw-child-pill-wrap">
          <button
            type="button"
            className="gw-child-pill"
            data-testid="header-child-selector"
            aria-expanded={childMenuOpen}
            aria-haspopup="listbox"
            onClick={() => setChildMenuOpen((v) => !v)}
          >
            <span
              className={`status-dot ${connected ? 'dot-emerald' : 'dot-amber'}`}
              title={connected ? `Connected :${adminPort}` : 'Reconnecting'}
            />
            <span>{activeChild?.displayName ?? 'Explorer'}</span>
            <span className="gw-child-pill-tier">· {formatChildAgeTier(activeChild)}</span>
            <ChevronDown size={14} className="muted-icon" />
          </button>

          {childMenuOpen && (
            <>
              <div
                className="gw-popover-backdrop"
                onClick={() => setChildMenuOpen(false)}
                aria-hidden="true"
              />
              <div className="gw-child-popover" role="listbox" aria-label="Switch active child">
                {childrenList.length === 0 ? (
                  <div className="muted-text" style={{ padding: '8px 10px', fontSize: '0.8rem' }}>
                    No child profiles loaded yet.
                  </div>
                ) : (
                  childrenList.map((child) => {
                    const isActive = child.id === activeChild?.id;
                    return (
                      <button
                        key={child.id}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        className={`gw-child-option ${isActive ? 'active' : ''}`}
                        onClick={() => {
                          onSelectChild(child.id);
                          setChildMenuOpen(false);
                        }}
                      >
                        <GuideSpriteAvatar
                          avatarUrl={child.avatarUrl}
                          size={30}
                          radius="50%"
                          animation={isActive ? 'wave' : 'idle'}
                          waveOnHover
                          className="gw-child-option-avatar"
                          alt={child.displayName}
                        />
                        <div className="gw-child-option-meta">
                          <div className="gw-child-option-name">{child.displayName}</div>
                          <div className="gw-child-option-sub">
                            {formatChildAgeTier(child)}
                            {child.balance !== undefined ? ` · ${child.balance} coins` : ''}
                            {child.screenTime ? ` · ${child.screenTime.remainingMinutes}m left` : ''}
                          </div>
                        </div>
                        {isActive && <Check size={15} className="icon-emerald" />}
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>

        <div className="gw-topbar-right">
          <button
            type="button"
            className="gw-icon-btn gw-topbar-print-btn"
            aria-label="Print this page"
            title="Print this page"
            data-testid="topbar-print-btn"
            onClick={() => window.print()}
          >
            <Printer size={18} />
          </button>

          <button
            type="button"
            className="gw-icon-btn"
            aria-label="Open Gateway Settings"
            data-testid="gateway-settings-btn"
            onClick={() => {
              setChildMenuOpen(false);
              setSettingsOpen(true);
            }}
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      {/* Left Quick Drawer */}
      {drawerOpen && (
        <div
          className="gw-modal-backdrop align-left"
          role="dialog"
          aria-modal="true"
          aria-label="Quick Gateway Drawer"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside className="gw-drawer">
            <div className="gw-dialog-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <img
                  src="/assets/branding/xploreos-mark.svg"
                  alt=""
                  width={30}
                  height={30}
                  aria-hidden="true"
                  className="gw-brand-mark-img"
                />
                <div>
                  <h2 className="gw-dialog-title">XploreOS Gateway</h2>
                  <div className="mono-muted">
                    {hostname}:{adminPort}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="gw-icon-btn"
                aria-label="Close drawer"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="sub-panel">
              <div className="sub-panel-header">
                <span className="inset-metric-label">CONTROL PLANE</span>
                <span
                  className={`mcp-status-pill ${connected ? 'online' : 'offline'}`}
                  role="status"
                  data-testid="mcp-status-pill"
                >
                  <span className={`status-dot ${connected ? 'dot-emerald' : 'dot-crimson'}`} />
                  {connected ? 'MCP Connected' : `Offline :${adminPort}`}
                </span>
              </div>
              <div className="mono-muted">
                Endpoint: {overview.deviceStatus.mcpEndpoint ?? '/mcp'} ·{' '}
                {overview.tailscale?.connected ? 'Tailscale Active' : 'Local LAN'}
              </div>
            </div>

            {tls?.fingerprintSha256 && (
              <div className="sub-panel">
                <div className="inset-metric-label">
                  <ShieldCheck size={12} /> TLS SHA-256
                </div>
                <code className="mono-muted" style={{ wordBreak: 'break-all' }}>
                  {tls.fingerprintSha256.slice(0, 35)}…
                </code>
              </div>
            )}

            <div className="stack-col">
              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={refreshing}
                onClick={() => {
                  void onRefresh();
                  setDrawerOpen(false);
                }}
              >
                <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
                {refreshing ? 'Syncing Telemetry…' : 'Sync Telemetry Now'}
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => {
                  setDrawerOpen(false);
                  onPrintRecords();
                }}
              >
                <Printer size={14} />
                Print Homeschool Records
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => {
                  setDrawerOpen(false);
                  setSettingsOpen(true);
                }}
              >
                <Settings size={14} />
                Appearance, PIN &amp; TLS Cert
              </button>
            </div>

            <div style={{ marginTop: 'auto', paddingTop: 12 }}>
              <button
                type="button"
                className="btn btn-crimson-ghost btn-block"
                data-testid="gateway-sign-out-btn"
                onClick={() => {
                  setDrawerOpen(false);
                  onSignOut();
                }}
              >
                <LogOut size={14} />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Right / Center Settings Modal */}
      {settingsOpen && (
        <div
          className="gw-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Gateway Settings"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSettingsOpen(false);
          }}
        >
          <div className="gw-dialog">
            <div className="gw-dialog-head">
              <h2 className="gw-dialog-title">Gateway Settings</h2>
              <button
                type="button"
                className="gw-icon-btn"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            {/* Automatic Device Light / Dark Appearance */}
            <div className="sub-panel">
              <div className="sub-panel-header">
                <span className="sub-panel-title">Appearance</span>
                <span className="pill-badge pill-slate">
                  Active: {resolvedTheme === 'dark' ? 'Dark' : 'Light'}
                </span>
              </div>
              <div className="segmented-tabs" role="radiogroup" aria-label="Gateway Appearance">
                {(
                  [
                    { id: 'system', label: 'System', icon: <Monitor size={13} /> },
                    { id: 'light', label: 'Light', icon: <Sun size={13} /> },
                    { id: 'dark', label: 'Dark', icon: <Moon size={13} /> },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={appearance === opt.id}
                    data-testid={`appearance-option-${opt.id}`}
                    className={`seg-tab-btn ${appearance === opt.id ? 'active' : ''}`}
                    onClick={() => onSelectAppearance(opt.id)}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="muted-text" style={{ fontSize: '0.74rem' }}>
                System follows your phone or computer Light / Dark schedule automatically.
              </div>
            </div>

            {/* Parent PIN Rotation */}
            <form className="sub-panel" onSubmit={handlePinRotate}>
              <div className="sub-panel-header">
                <span className="sub-panel-title">
                  <KeyRound size={14} /> Change Parent PIN
                </span>
                <span className="pill-badge pill-emerald">Write-Only</span>
              </div>
              <div className="inline-form-row">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  autoComplete="new-password"
                  className="field-input"
                  placeholder="New 4–8 digit PIN"
                  aria-label="New Parent PIN"
                  value={pinInput}
                  disabled={!connected || pinBusy}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 8))}
                />
                <button
                  type="submit"
                  className="btn btn-amber-solid btn-sm"
                  disabled={!connected || pinBusy || !pinValid}
                >
                  {pinBusy ? 'Saving…' : 'Update PIN'}
                </button>
              </div>
            </form>

            {/* TLS SHA-256 Fingerprint & Cert Trust Help */}
            <CertTrustHelp tls={tls} compact />
          </div>
        </div>
      )}
    </>
  );
};
