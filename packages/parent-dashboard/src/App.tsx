import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DeviceControlsState, DeviceTlsInfo } from '@xploreos/shared';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Info,
  RefreshCw,
  Sun,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  AdminAuthError,
  DEFAULT_DEVICE_CONTROLS,
  DEFAULT_GROKBOT_CONFIG,
  DEFAULT_POLICIES,
  fetchAdminOverview,
  fetchAuthStatus,
  loginDashboard,
  saveFirstParentPin,
  setAdminBrightness,
  setAdminVolume,
  type AdminOverview,
  type DashboardChild,
} from './api';
import { CertTrustHelp } from './components/CertTrustHelp';
import { ChildThemeCard } from './components/ChildThemeCard';
import { DeviceControlsStrip } from './components/DeviceControlsStrip';
import { GrokbotCard } from './components/GrokbotCard';
import { HomeschoolPanels } from './components/HomeschoolPanels';
import { MailQuarantineCard } from './components/MailQuarantineCard';
import { MasterOverrideBar } from './components/MasterOverrideBar';
import { PiggyBankCard, QuestSenderCard } from './components/PiggyBankCard';
import { SideloadAppsCard } from './components/SideloadAppsCard';
import { SystemAccessPanel } from './components/SystemAccessPanel';
import { TailscaleCard } from './components/TailscaleCard';
import { TypingSkillsCard } from './components/TypingSkillsCard';

type NavTab = 'dashboard' | 'sparky' | 'catalog' | 'mail' | 'system';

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

function childAgeTag(child?: DashboardChild): string {
  if (!child) return 'Explorer';
  if (child.theme === 'little') return 'Age 4–6';
  if (child.theme === 'adventurers') return 'Age 9–12';
  return 'Age 6–8';
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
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
  const [signInTls, setSignInTls] = useState<DeviceTlsInfo | undefined>();

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedChildId, setSelectedChildId] = useState('');
  const selectedChildIdRef = useRef('');
  const [nowClock, setNowClock] = useState<Date>(() => new Date());

  // Header quick slider draft states (prevent background refresh snapping mid-drag)
  const [headerVolDraft, setHeaderVolDraft] = useState<number | null>(null);
  const [headerBrightDraft, setHeaderBrightDraft] = useState<number | null>(null);
  const volTimerRef = useRef<number | null>(null);
  const brightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    selectedChildIdRef.current = selectedChildId;
  }, [selectedChildId]);

  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 15000);
    return () => {
      window.clearInterval(id);
      if (volTimerRef.current !== null) window.clearTimeout(volTimerRef.current);
      if (brightTimerRef.current !== null) window.clearTimeout(brightTimerRef.current);
    };
  }, []);

  const pushToast = useCallback((kind: 'success' | 'error' | 'info', message: string) => {
    const id = toastSeqRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  // ALWAYS preserves selectedChildId across all manual, automatic, and component-triggered refreshes
  const refreshOverview = useCallback(async (manual = false, profileIdOverride?: string) => {
    if (manual) setRefreshing(true);
    const targetProfileId = profileIdOverride ?? (selectedChildIdRef.current || undefined);
    try {
      const data = await fetchAdminOverview(targetProfileId);
      setOverview(data);
      setConnected(true);
      setLoadError(null);
      setLastUpdated(new Date());
      setAuthMode('ready');
      setSelectedChildId((current) => {
        const resolved = current || data.activeProfileId || data.children?.[0]?.id || '';
        selectedChildIdRef.current = resolved;
        return resolved;
      });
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

  const refreshCurrent = useCallback(() => refreshOverview(false), [refreshOverview]);

  const handleSelectChild = useCallback(
    (id: string) => {
      selectedChildIdRef.current = id;
      setSelectedChildId(id);
      void refreshOverview(false, id);
    },
    [refreshOverview]
  );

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

  // Calm 45s heartbeat fallback while primary real-time sync arrives over /ws/admin
  useEffect(() => {
    if (authMode !== 'ready') return;
    const timer = window.setInterval(() => {
      void refreshOverview(false);
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [authMode, refreshOverview]);

  const updateControlsState = useCallback((nextControls: DeviceControlsState) => {
    setOverview((prev) => ({ ...prev, deviceControls: nextControls }));
  }, []);

  // Event-driven WebSocket push (/ws/admin) for <200ms live updates without polling storms
  useEffect(() => {
    if (authMode !== 'ready' || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      return;
    }

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let refreshDebounceTimer: number | null = null;
    let backoffMs = 3_000;

    const scheduleOverviewRefresh = () => {
      if (disposed) return;
      if (refreshDebounceTimer !== null) {
        window.clearTimeout(refreshDebounceTimer);
      }
      refreshDebounceTimer = window.setTimeout(() => {
        refreshDebounceTimer = null;
        if (!disposed) void refreshOverview(false);
      }, 100);
    };

    const buildWsUrl = (): string => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      let url = `${proto}//${window.location.host}/ws/admin`;
      try {
        const token = sessionStorage.getItem('xploreos.dashboardToken');
        if (token) url += `?token=${encodeURIComponent(token)}`;
      } catch {
        // Same-origin HttpOnly cookie authenticates HTTPS sessions
      }
      return url;
    };

    const connect = () => {
      if (disposed) return;
      try {
        socket = new WebSocket(buildWsUrl());
      } catch {
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        backoffMs = 3_000;
      };

      socket.onmessage = (event) => {
        if (disposed || typeof event.data !== 'string') return;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = typeof parsed.type === 'string' ? parsed.type : '';
        if (type === 'DEVICE_CONTROLS_UPDATED' && parsed.controls && typeof parsed.controls === 'object') {
          updateControlsState(parsed.controls as DeviceControlsState);
          setLastUpdated(new Date());
          return;
        }
        if (type) {
          scheduleOverviewRefresh();
        }
      };

      socket.onerror = () => {
        try {
          socket?.close();
        } catch {
          // Ignore close errors
        }
      };

      socket.onclose = (ev) => {
        socket = null;
        if (disposed) return;
        if (ev.code === 4401) {
          void refreshOverview(false);
          return;
        }
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return;
      const delay = backoffMs;
      backoffMs = Math.min(15_000, backoffMs * 2);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (refreshDebounceTimer !== null) window.clearTimeout(refreshDebounceTimer);
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        try {
          socket.close();
        } catch {
          // Ignore
        }
      }
    };
  }, [authMode, refreshOverview, updateControlsState]);

  // Header Sound & Display quick handlers
  const controls = overview.deviceControls ?? {
    ...DEFAULT_DEVICE_CONTROLS,
    maxVolumePercent: overview.policies.maxVolumePercent,
  };
  const maxVolume = Math.max(0, Math.min(100, controls.maxVolumePercent ?? overview.policies.maxVolumePercent));
  const headerVolume = Math.min(maxVolume, headerVolDraft ?? controls.volumePercent);
  const headerBrightness = headerBrightDraft ?? controls.brightnessPercent;

  const commitHeaderVolume = async (nextVol: number) => {
    const clamped = Math.max(0, Math.min(maxVolume, Math.round(nextVol)));
    try {
      const res = await setAdminVolume({ volumePercent: clamped });
      if (res.controls) updateControlsState(res.controls);
      else await refreshCurrent();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Volume update failed');
    } finally {
      setHeaderVolDraft(null);
    }
  };

  const handleHeaderVolumeSlide = (val: number) => {
    const clamped = Math.max(0, Math.min(maxVolume, val));
    setHeaderVolDraft(clamped);
    if (volTimerRef.current !== null) window.clearTimeout(volTimerRef.current);
    volTimerRef.current = window.setTimeout(() => {
      volTimerRef.current = null;
      void commitHeaderVolume(clamped);
    }, 160);
  };

  const handleHeaderMuteToggle = async () => {
    try {
      const res = await setAdminVolume({ muted: !controls.muted });
      if (res.controls) updateControlsState(res.controls);
      else await refreshCurrent();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Mute toggle failed');
    }
  };

  const commitHeaderBrightness = async (nextVal: number) => {
    const clamped = Math.max(15, Math.min(100, Math.round(nextVal)));
    try {
      const res = await setAdminBrightness({ brightnessPercent: clamped });
      if (res.controls) updateControlsState(res.controls);
      else await refreshCurrent();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Brightness update failed');
    } finally {
      setHeaderBrightDraft(null);
    }
  };

  const handleHeaderBrightnessSlide = (val: number) => {
    const clamped = Math.max(15, Math.min(100, val));
    setHeaderBrightDraft(clamped);
    if (brightTimerRef.current !== null) window.clearTimeout(brightTimerRef.current);
    brightTimerRef.current = window.setTimeout(() => {
      brightTimerRef.current = null;
      void commitHeaderBrightness(clamped);
    }, 160);
  };

  // Auth Gate (Obsidian-Glass)
  if (authMode === 'loading' || authMode === 'pin' || authMode === 'first-run') {
    return (
      <div className="auth-gate">
        <form
          className="auth-card panel-card"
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
                .catch((err: unknown) =>
                  setAuthError(err instanceof Error ? err.message : 'Could not save the PIN')
                );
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
          <div className="auth-badge-row">
            <span className="pill-badge pill-emerald">
              <span className="status-dot dot-emerald" />
              XploreOS · :8443
            </span>
          </div>
          <h1 className="auth-title">XploreOS Parent Console</h1>
          <p className="panel-subtitle" style={{ marginBottom: 16 }}>
            {authMode === 'first-run'
              ? 'Choose a new 4–8 digit Parent PIN. 1234 is not allowed.'
              : authMode === 'loading'
                ? 'Connecting to XploreOS control plane…'
                : 'Enter the Parent PIN to open the telemetry console.'}
          </p>
          {authMode !== 'loading' ? (
            <div className="stack-col">
              <input
                type="password"
                className="field-input auth-pin-input"
                value={pin}
                inputMode="numeric"
                autoComplete="new-password"
                aria-label="Parent PIN"
                placeholder="Enter Parent PIN"
                onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
                autoFocus
              />
              {authMode === 'first-run' ? (
                <input
                  type="password"
                  className="field-input auth-pin-input"
                  value={pinAgain}
                  inputMode="numeric"
                  aria-label="Parent PIN again"
                  placeholder="Confirm Parent PIN"
                  onChange={(event) => setPinAgain(event.target.value.replace(/\D/g, '').slice(0, 8))}
                />
              ) : null}
              {authError ? (
                <div className="alert-banner alert-crimson" role="alert">
                  <AlertCircle size={14} />
                  <span>{authError}</span>
                </div>
              ) : null}
              <button type="submit" className="btn btn-emerald btn-block">
                {authMode === 'first-run' ? 'Save PIN' : 'Sign in'}
              </button>
            </div>
          ) : null}
        </form>
        <div className="auth-cert-wrap">
          <CertTrustHelp tls={signInTls} />
        </div>
      </div>
    );
  }

  const adminPort = overview.deviceStatus.adminPort ?? 8443;
  const childrenList = overview.children ?? [];
  const activeChild =
    childrenList.find((child) => child.id === selectedChildId) ?? childrenList[0];

  const freeExploreMode = Boolean(
    overview.overrides?.freeExploreMode ?? overview.policies.freeExploreMode
  );
  const bedtimeOverrideUntilMs =
    overview.overrides?.bedtimeOverrideUntilMs ?? overview.policies.bedtimeOverrideUntilMs ?? 0;
  const bedtimeOverrideActive = bedtimeOverrideUntilMs > Date.now();

  const batteryPct = overview.systemTelemetry?.batteryPercent ?? controls.batteryPercent ?? 100;
  const batteryCharging =
    overview.systemTelemetry?.acConnected ??
    (controls.acConnected || controls.batteryStatus === 'charging');
  const batteryTone =
    batteryPct <= 14 && !batteryCharging
      ? 'crimson'
      : batteryPct <= 35 && !batteryCharging
        ? 'amber'
        : 'emerald';
  const filledSegments = Math.max(0, Math.min(6, Math.round((batteryPct / 100) * 6)));

  const screenTime = activeChild?.screenTime;
  const screenTimeDisplay = freeExploreMode
    ? { label: 'Free Explore', tone: 'emerald' as const }
    : bedtimeOverrideActive
      ? { label: 'Bedtime Override', tone: 'emerald' as const }
      : screenTime?.bedtimeActive
        ? { label: 'Bedtime Lock', tone: 'crimson' as const }
        : screenTime?.timeUp
          ? { label: 'Time Up', tone: 'crimson' as const }
          : {
              label:
                screenTime !== undefined
                  ? `${screenTime.remainingMinutes}m left`
                  : `${overview.policies.dailyScreenLimitMinutes}m cap`,
              tone: 'amber' as const,
            };

  const navTabs: Array<{ id: NavTab; label: string; badge?: number; dot?: 'emerald' | 'amber' }> = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'sparky', label: 'Sparky AI', dot: overview.grokbot.config.enabled ? undefined : 'amber' },
    { id: 'catalog', label: 'App Catalog' },
    {
      id: 'mail',
      label: 'Mail Quarantine',
      badge: overview.quarantine.length > 0 ? overview.quarantine.length : undefined,
    },
    {
      id: 'system',
      label: 'System & Access',
      dot: overview.tailscale?.connected ? 'emerald' : undefined,
    },
  ];

  return (
    <div className="console-app">
      {/* Compact Telemetry Top Header Bar (Matching Mock 17) */}
      <header className="telemetry-topbar">
        <div className="topbar-left">
          <div className="topbar-brand-block">
            <div className="topbar-title-line">
              <h1 className="console-title">XploreOS Parent Console · :{adminPort}</h1>
            </div>
            <div className="topbar-mcp-line">
              <span
                className={`mcp-status-pill ${connected ? 'online' : 'offline'}`}
                role="status"
                data-testid="mcp-status-pill"
              >
                <span className={`status-dot ${connected ? 'dot-emerald' : 'dot-crimson'}`} />
                {connected ? 'MCP Connected' : `Offline :${adminPort}`}
              </span>
            </div>
          </div>

          {/* Active Child Selector Pill */}
          {activeChild && (
            <div className="child-selector-pill" data-testid="header-child-selector">
              {activeChild.avatarUrl ? (
                <img
                  src={activeChild.avatarUrl}
                  alt={activeChild.displayName}
                  className="child-pill-avatar"
                />
              ) : (
                <span className="child-pill-avatar-fallback">
                  {activeChild.displayName.slice(0, 1).toUpperCase()}
                </span>
              )}
              {childrenList.length > 1 ? (
                <label className="child-select-wrap">
                  <select
                    className="child-select-native"
                    value={activeChild.id}
                    aria-label="Switch active child"
                    onChange={(e) => handleSelectChild(e.target.value)}
                  >
                    {childrenList.map((child) => (
                      <option key={child.id} value={child.id}>
                        {child.displayName} · {childAgeTag(child)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={13} className="child-select-chevron" />
                </label>
              ) : (
                <span className="child-pill-label">
                  {activeChild.displayName} · {childAgeTag(activeChild)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right Telemetry Capsules */}
        <div className="topbar-right">
          {/* BATTERY */}
          <div className="telemetry-capsule" title="Device Battery Status">
            <span className="capsule-label">BATTERY</span>
            <div className="capsule-battery-row">
              <span className={`capsule-value tone-${batteryTone} mono-value`}>
                {batteryCharging && <Zap size={11} style={{ marginRight: 2 }} />}
                {controls.batteryPresent ? `${batteryPct}%` : 'AC'}
              </span>
              <div className="battery-segments" aria-hidden="true">
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <span
                    key={idx}
                    className={`battery-seg ${idx < filledSegments ? `filled-${batteryTone}` : ''}`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* SCREEN TIME */}
          <div className="telemetry-capsule" title="Active Child Screen Time">
            <span className="capsule-label">SCREEN TIME</span>
            <span className={`capsule-value tone-${screenTimeDisplay.tone} mono-value`}>
              {screenTimeDisplay.label}
            </span>
          </div>

          {/* SOUND */}
          <div className="telemetry-capsule capsule-slider" title={`Volume (${controls.muted ? 'Muted' : `${headerVolume}%`})`}>
            <span className="capsule-label">SOUND</span>
            <div className="capsule-slider-row">
              <button
                type="button"
                className="capsule-icon-btn"
                disabled={!connected}
                onClick={() => void handleHeaderMuteToggle()}
                aria-label={controls.muted ? 'Unmute sound' : 'Mute sound'}
              >
                {controls.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
              </button>
              <input
                type="range"
                className="pill-slider header-slider"
                min={0}
                max={Math.max(0, maxVolume)}
                step={1}
                value={controls.muted ? 0 : headerVolume}
                disabled={!connected || maxVolume === 0}
                aria-label="Quick volume slider"
                onChange={(e) => handleHeaderVolumeSlide(Number(e.target.value))}
                onPointerUp={() => {
                  if (volTimerRef.current !== null && headerVolDraft !== null) {
                    window.clearTimeout(volTimerRef.current);
                    volTimerRef.current = null;
                    void commitHeaderVolume(headerVolDraft);
                  }
                }}
              />
            </div>
          </div>

          {/* DISPLAY */}
          <div className="telemetry-capsule capsule-slider" title={`Display Brightness (${headerBrightness}%)`}>
            <span className="capsule-label">DISPLAY</span>
            <div className="capsule-slider-row">
              <Sun size={13} className="muted-icon" />
              <input
                type="range"
                className="pill-slider header-slider"
                min={15}
                max={100}
                step={1}
                value={headerBrightness}
                disabled={!connected}
                aria-label="Quick display brightness slider"
                onChange={(e) => handleHeaderBrightnessSlide(Number(e.target.value))}
                onPointerUp={() => {
                  if (brightTimerRef.current !== null && headerBrightDraft !== null) {
                    window.clearTimeout(brightTimerRef.current);
                    brightTimerRef.current = null;
                    void commitHeaderBrightness(headerBrightDraft);
                  }
                }}
              />
            </div>
          </div>

          {/* Live Clock + Refresh */}
          <div className="topbar-clock-group">
            <time className="topbar-clock mono-value">{formatClock(nowClock)}</time>
            <button
              type="button"
              className="icon-action-btn"
              onClick={() => void refreshOverview(true)}
              disabled={refreshing}
              title="Refresh telemetry now"
              aria-label="Refresh telemetry"
            >
              <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
            </button>
          </div>
        </div>
      </header>

      {/* Clean 5-Tab Navigation Bar (Matching Mock 17) */}
      <nav className="console-nav-bar" aria-label="Console Sections" role="tablist">
        {navTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`console-nav-tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
            data-testid={`nav-tab-${tab.id}`}
          >
            <span>{tab.label}</span>
            {tab.badge !== undefined && <span className="nav-tab-badge">{tab.badge}</span>}
            {tab.dot && <span className={`status-dot dot-${tab.dot}`} />}
          </button>
        ))}
      </nav>

      {/* Main Workspace */}
      <main className="console-workspace">
        {loadError && (
          <div className="alert-banner alert-crimson" style={{ marginBottom: 14 }} role="alert">
            <AlertCircle size={16} />
            <span>
              Waiting for <code>xploreos-agent</code> on port :{adminPort} ({loadError})
            </span>
          </div>
        )}

        {/* TAB 1: DASHBOARD (Mock 17 Bento Overview) */}
        {activeTab === 'dashboard' && (
          <div className="workspace-stack">
            <MasterOverrideBar
              profileId={selectedChildId}
              childName={activeChild?.displayName}
              apps={overview.apps}
              overrides={overview.overrides}
              freeExploreMode={freeExploreMode}
              bedtimeOverrideUntilMs={bedtimeOverrideUntilMs}
              bedtimeActive={screenTime?.bedtimeActive}
              timeUp={screenTime?.timeUp}
              frozenAppTitle={overview.frozenSession?.frozen ? overview.frozenSession.appTitle : null}
              connected={connected}
              onRefresh={refreshCurrent}
              onToast={pushToast}
            />

            <GrokbotCard
              grokbot={overview.grokbot}
              connected={connected}
              mode="compact"
              activeChild={activeChild}
              lastUpdated={lastUpdated}
              onOpenFullConfig={() => setActiveTab('sparky')}
              onRefresh={refreshCurrent}
              onToast={pushToast}
            />

            <div className="bento-three-col">
              <PiggyBankCard
                profileId={selectedChildId}
                childName={activeChild?.displayName}
                balance={overview.balance}
                piggyBank={overview.piggyBank}
                ledger={overview.ledger}
                frozenSession={overview.frozenSession}
                onRefresh={refreshCurrent}
                onToast={pushToast}
              />

              <SideloadAppsCard
                apps={overview.apps}
                compact
                unlockedSlugs={overview.overrides?.unlockedSlugs ?? overview.piggyBank.unlockedSlugs}
                freeExploreMode={freeExploreMode}
                windows={overview.windows}
                onOpenFullCatalog={() => setActiveTab('catalog')}
                onRefresh={refreshCurrent}
                onToast={pushToast}
              />

              <MailQuarantineCard
                quarantine={overview.quarantine}
                contacts={overview.contacts}
                recentDeliveredMail={overview.recentDeliveredMail}
                childrenProfiles={childrenList}
                compact
                onOpenFullMail={() => setActiveTab('mail')}
                onRefresh={refreshCurrent}
                onToast={pushToast}
              />
            </div>
          </div>
        )}

        {/* TAB 2: SPARKY AI */}
        {activeTab === 'sparky' && (
          <div className="workspace-stack">
            <GrokbotCard
              grokbot={overview.grokbot}
              connected={connected}
              mode="full"
              activeChild={activeChild}
              lastUpdated={lastUpdated}
              onRefresh={refreshCurrent}
              onToast={pushToast}
            />
          </div>
        )}

        {/* TAB 3: APP CATALOG + PROFILES + HOMESCHOOL + SKILLS */}
        {activeTab === 'catalog' && (
          <div className="workspace-stack">
            <SideloadAppsCard
              apps={overview.apps}
              compact={false}
              unlockedSlugs={overview.overrides?.unlockedSlugs ?? overview.piggyBank.unlockedSlugs}
              freeExploreMode={freeExploreMode}
              windows={overview.windows}
              onRefresh={refreshCurrent}
              onToast={pushToast}
            />

            <ChildThemeCard
              apps={overview.apps}
              childrenProfiles={childrenList}
              selectedId={selectedChildId}
              onSelect={handleSelectChild}
              onChanged={() => void refreshCurrent()}
              onToast={pushToast}
            />

            <HomeschoolPanels
              profileId={selectedChildId}
              apps={overview.apps}
              onToast={pushToast}
            />

            <TypingSkillsCard profileId={selectedChildId} onToast={pushToast} />
          </div>
        )}

        {/* TAB 4: MAIL QUARANTINE + CONTACTS + QUEST POSTCARD / WRITING PROMPT */}
        {activeTab === 'mail' && (
          <div className="workspace-stack">
            <MailQuarantineCard
              quarantine={overview.quarantine}
              contacts={overview.contacts}
              recentDeliveredMail={overview.recentDeliveredMail}
              childrenProfiles={childrenList}
              compact={false}
              onRefresh={refreshCurrent}
              onToast={pushToast}
            />

            <QuestSenderCard
              profileId={selectedChildId}
              childName={activeChild?.displayName}
              onRefresh={refreshCurrent}
              onToast={pushToast}
            />
          </div>
        )}

        {/* TAB 5: SYSTEM & ACCESS */}
        {activeTab === 'system' && (
          <div className="workspace-stack">
            <TailscaleCard
              tailscale={overview.tailscale}
              tls={overview.tls ?? signInTls}
              lanIp={overview.deviceControls?.lanIp ?? overview.systemTelemetry?.lanIp ?? null}
              adminPort={adminPort}
              connected={connected}
              onRefresh={refreshCurrent}
              onToast={pushToast}
            />

            <SystemAccessPanel
              dictation={overview.dictation}
              systemTelemetry={overview.systemTelemetry}
              windows={overview.windows}
              policies={overview.policies}
              initialLogs={overview.systemLogs}
              connected={connected}
              onRefresh={refreshCurrent}
              onToast={pushToast}
            />

            <DeviceControlsStrip
              deviceControls={overview.deviceControls}
              policyMaxVolumePercent={overview.policies.maxVolumePercent}
              connected={connected}
              onControlsUpdated={updateControlsState}
              onRefresh={refreshCurrent}
              onToast={pushToast}
            />

            <CertTrustHelp tls={overview.tls ?? signInTls} compact />
          </div>
        )}
      </main>

      {/* Live Toast Notifications */}
      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item ${t.kind}`}>
              {t.kind === 'success' && <CheckCircle2 size={16} />}
              {t.kind === 'error' && <AlertCircle size={16} />}
              {t.kind === 'info' && <Info size={16} />}
              <span>{t.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
