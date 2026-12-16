import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DeviceTlsInfo } from '@xploreos/shared';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Info,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  AdminAuthError,
  DEFAULT_GROKBOT_CONFIG,
  DEFAULT_POLICIES,
  fetchAdminOverview,
  fetchAuthStatus,
  loginDashboard,
  saveFirstParentPin,
  type AdminOverview,
} from './api';
import { CertTrustHelp } from './components/CertTrustHelp';
import { ChildThemeCard } from './components/ChildThemeCard';
import { DeviceControlsStrip } from './components/DeviceControlsStrip';
import { GrokbotCard } from './components/GrokbotCard';
import { PiggyBankCard } from './components/PiggyBankCard';
import { SideloadAppsCard } from './components/SideloadAppsCard';
import { MailQuarantineCard } from './components/MailQuarantineCard';
import { TypingSkillsCard } from './components/TypingSkillsCard';
import { HomeschoolPanels } from './components/HomeschoolPanels';

interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
}

const EMPTY_OVERVIEW: AdminOverview = {
  balance: 0,
  piggyBank: {
    balance: 0,
    dailyEarned: 0,
    level: 1,
    xpProgress: 0,
    frozenSession: null,
    unlockedSlugs: [],
  },
  ledger: [],
  frozenSession: null,
  apps: [],
  contacts: [],
  quarantine: [],
  policies: DEFAULT_POLICIES,
  deviceStatus: {
    online: false,
    hostname: 'xploreos.local',
    adminPort: 8443,
  },
  telemetry: {},
  grokbot: {
    config: DEFAULT_GROKBOT_CONFIG,
    messageCount: 0,
    recentMessages: [],
  },
};

function formatUptime(seconds?: number): string {
  if (!seconds || seconds < 60) return 'just booted';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return hrs > 0 ? `${hrs}h ${mins}m up` : `${mins}m up`;
}

export default function App() {
  const [overview, setOverview] = useState<AdminOverview>(EMPTY_OVERVIEW);
  const [connected, setConnected] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastSeqRef = useRef(1);
  const [authMode, setAuthMode] = useState<'loading' | 'pin' | 'first-run' | 'ready'>('loading');
  const [pin, setPin] = useState('');
  const [pinAgain, setPinAgain] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [selectedChildId, setSelectedChildId] = useState('');
  const [signInTls, setSignInTls] = useState<DeviceTlsInfo | undefined>();

  const pushToast = useCallback((kind: 'success' | 'error' | 'info', message: string) => {
    const id = toastSeqRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const refreshOverview = useCallback(async (manual = false, profileId?: string) => {
    if (manual) setRefreshing(true);
    try {
      const data = await fetchAdminOverview(profileId);
      setOverview(data);
      setConnected(true);
      setLoadError(null);
      setLastUpdated(new Date());
      setAuthMode('ready');
      setSelectedChildId((current) => current || data.activeProfileId || data.children?.[0]?.id || '');
    } catch (err) {
      if (err instanceof AdminAuthError) {
        setAuthMode(err.code === 'PIN_CHANGE_REQUIRED' ? 'first-run' : 'pin');
        setConnected(false);
        return;
      }
      setConnected(false);
      setLoadError(err instanceof Error ? err.message : 'Unable to reach xploreos-agent on :8443');
    } finally {
      if (manual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchAuthStatus()
      .then((status) => {
        setSignInTls(status.tls);
        if (status.mustChangePin) {
          setAuthMode('first-run');
          return;
        }
        void refreshOverview(true);
      })
      .catch(() => setAuthMode('pin'));
  }, [refreshOverview]);

  useEffect(() => {
    if (authMode !== 'ready') return;
    const timer = window.setInterval(() => {
      void refreshOverview(false, selectedChildId || undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [authMode, refreshOverview, selectedChildId]);

  if (authMode === 'loading' || authMode === 'pin' || authMode === 'first-run') {
    return (
      <div className="auth-gate">
        <form
          className="auth-card"
          onSubmit={(event) => {
            event.preventDefault();
            setAuthError(null);
            if (authMode === 'first-run') {
              if (pin !== pinAgain) {
                setAuthError('Those PINs do not match.');
                return;
              }
              void saveFirstParentPin(pin)
                .then(() => refreshOverview(true))
                .catch((err: unknown) => setAuthError(err instanceof Error ? err.message : 'Could not save the PIN'));
              return;
            }
            void loginDashboard(pin)
              .then(() => refreshOverview(true))
              .catch((err: unknown) => {
                if (err instanceof AdminAuthError && err.code === 'PIN_CHANGE_REQUIRED') {
                  setAuthMode('first-run');
                  return;
                }
                setAuthError(err instanceof Error ? err.message : 'Incorrect Parent PIN');
              });
          }}
        >
          <h1>XploreOS Parent</h1>
          <p>
            {authMode === 'first-run'
              ? 'Choose a new Parent PIN. 1234 is not allowed.'
              : authMode === 'loading'
                ? 'Checking the Mac…'
                : 'Enter the Parent PIN to open the dashboard.'}
          </p>
          {authMode !== 'loading' ? (
            <>
              <input
                value={pin}
                inputMode="numeric"
                autoComplete="new-password"
                aria-label="Parent PIN"
                onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
              />
              {authMode === 'first-run' ? (
                <input
                  value={pinAgain}
                  inputMode="numeric"
                  aria-label="Parent PIN again"
                  onChange={(event) => setPinAgain(event.target.value.replace(/\D/g, '').slice(0, 8))}
                />
              ) : null}
              {authError ? <p role="alert">{authError}</p> : null}
              <button type="submit" className="btn btn-gold">
                {authMode === 'first-run' ? 'Save PIN' : 'Sign in'}
              </button>
            </>
          ) : null}
        </form>
        <CertTrustHelp tls={signInTls} />
      </div>
    );
  }

  const adminPort = overview.deviceStatus.adminPort ?? 8443;
  const deviceLabel = overview.frozenSession?.frozen
    ? `PAUSED: ${overview.frozenSession.appTitle}`
    : `${overview.deviceStatus.hostname ?? 'xploreos.local'} · ${formatUptime(overview.deviceStatus.uptimeSeconds)}`;

  return (
    <div className="dashboard-shell">
      {/* Top Header Banner */}
      <header className="topbar-frame">
        <div className="topbar-brand">
          <Sparkles size={28} className="topbar-sparkle" />
          <div>
            <h1 className="topbar-title">XPLOREOS PARENT CONTROL</h1>
            <p className="topbar-subtitle">
              LAN / Tailscale Control Plane · Auto-syncing every 4s
              {lastUpdated ? ` · Synced ${lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}
            </p>
          </div>
          <Sparkles size={22} className="topbar-sparkle" />
        </div>

        <div className="topbar-status-group">
          <div className={`mcp-pill ${connected ? 'online' : 'offline'}`} role="status">
            <span className="pulse-dot" />
            {connected ? `MCP ONLINE :${adminPort}` : `OFFLINE :${adminPort}`}
          </div>

          <div
            className={`device-pill ${overview.frozenSession?.frozen ? 'frozen' : ''}`}
            title="Live device & session telemetry"
          >
            <Cpu size={14} />
            <span>{deviceLabel}</span>
            {overview.deviceStatus.connectedShellClients !== undefined && (
              <span style={{ opacity: 0.72 }}>
                · {overview.deviceStatus.connectedShellClients} shell
              </span>
            )}
          </div>

          <button
            type="button"
            className="btn btn-gold btn-sm"
            onClick={() => void refreshOverview(true, selectedChildId || undefined)}
            disabled={refreshing}
          >
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
            Refresh
          </button>
        </div>
      </header>

      {loadError && (
        <div
          className="toast-item error"
          style={{ marginBottom: 14, maxWidth: 'none' }}
          role="alert"
        >
          <AlertCircle size={18} />
          <span>
            Waiting for <code>xploreos-agent</code> on port :8443 ({loadError})
          </span>
        </div>
      )}

      {/* Remote Device Hardware & Quick Controls Strip */}
      <DeviceControlsStrip
        deviceControls={overview.deviceControls}
        policyMaxVolumePercent={overview.policies.maxVolumePercent}
        connected={connected}
        onControlsUpdated={(nextControls) =>
          setOverview((prev) => ({ ...prev, deviceControls: nextControls }))
        }
        onRefresh={() => refreshOverview(false)}
        onToast={pushToast}
      />

      {/* Stitched Parchment Workspace: Featured Grok Bot Buddy + 3-Card Core Grid */}
      <CertTrustHelp tls={overview.tls ?? signInTls} compact />

      <ChildThemeCard
        apps={overview.apps}
        childrenProfiles={overview.children ?? []}
        selectedId={selectedChildId}
        onSelect={(id) => {
          setSelectedChildId(id);
          void refreshOverview(false, id);
        }}
        onChanged={() => void refreshOverview(false, selectedChildId || undefined)}
        onToast={pushToast}
      />

      <main className="parchment-mat">
        <div className="grokbot-featured-wrap">
          <GrokbotCard
            grokbot={overview.grokbot}
            connected={connected}
            onRefresh={() => refreshOverview(false)}
            onToast={pushToast}
          />
        </div>

        <TypingSkillsCard profileId={selectedChildId} onToast={pushToast} />
        <HomeschoolPanels profileId={selectedChildId} apps={overview.apps} onToast={pushToast} />

        <div className="cards-grid">
          <PiggyBankCard
            profileId={selectedChildId}
            childName={overview.children?.find((child) => child.id === selectedChildId)?.displayName}
            balance={overview.balance}
            piggyBank={overview.piggyBank}
            ledger={overview.ledger}
            frozenSession={overview.frozenSession}
            policies={overview.policies}
            onRefresh={() => refreshOverview(false)}
            onToast={pushToast}
          />

          <SideloadAppsCard
            apps={overview.apps}
            onRefresh={() => refreshOverview(false)}
            onToast={pushToast}
          />

          <MailQuarantineCard
            quarantine={overview.quarantine}
            contacts={overview.contacts}
            childrenProfiles={overview.children ?? []}
            onRefresh={() => refreshOverview(false)}
            onToast={pushToast}
          />
        </div>
      </main>

      {/* Live Toast Notifications */}
      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item ${t.kind}`}>
              {t.kind === 'success' && <CheckCircle2 size={17} />}
              {t.kind === 'error' && <AlertCircle size={17} />}
              {t.kind === 'info' && <Info size={17} />}
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
