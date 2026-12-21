import React, { useCallback, useEffect, useState } from 'react';
import type {
  DictationHotkey,
  DictationMode,
  DictationState,
  SystemPolicies,
  SystemTelemetry,
  UnifiedWindowEntry,
} from '@xploreos/shared';
import {
  Activity,
  AppWindow,
  Clock,
  Command,
  Cpu,
  HardDrive,
  Mic,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Sliders,
  Thermometer,
  X,
} from 'lucide-react';
import {
  closeAppOverride,
  DEFAULT_DICTATION_STATE,
  fetchSystemLogs,
  fetchSystemTelemetry,
  updateDictationConfig,
  updatePolicies,
  type SystemLogEntry,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface SystemAccessPanelProps {
  dictation?: DictationState;
  systemTelemetry?: SystemTelemetry;
  windows?: UnifiedWindowEntry[];
  policies: SystemPolicies;
  initialLogs?: SystemLogEntry[];
  connected: boolean;
  section?: 'all' | 'input' | 'schedule' | 'telemetry' | 'logs';
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

const HOTKEY_OPTIONS: Array<{ value: DictationHotkey; label: string; hint: string }> = [
  { value: 'right_cmd', label: 'Right Command', hint: 'Default (KEY_RIGHTMETA)' },
  { value: 'right_alt', label: 'Right Option / Alt', hint: 'KEY_RIGHTALT' },
  { value: 'f13', label: 'F13', hint: 'Dedicated mic key' },
  { value: 'disabled', label: 'Disabled', hint: 'Off system-wide' },
];

const MODE_OPTIONS: Array<{ value: DictationMode; label: string; hint: string }> = [
  { value: 'both', label: 'Hold + Double-Tap Latch', hint: 'Hold to talk or double-tap hands-free' },
  { value: 'hold', label: 'Hold Only', hint: 'Push-to-talk while key is held' },
  { value: 'toggle', label: 'Toggle', hint: 'Tap once to start, tap again to stop' },
];

function formatUptimeLong(seconds?: number): string {
  if (!seconds || seconds < 60) return '< 1m';
  const days = Math.floor(seconds / 86400);
  const hrs = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h ${mins}m`;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

function formatLogTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const SystemAccessPanel: React.FC<SystemAccessPanelProps> = ({
  dictation,
  systemTelemetry,
  windows = [],
  policies,
  initialLogs,
  connected,
  section = 'all',
  onRefresh,
  onToast,
}) => {
  // Dictation state
  const currentDictation: DictationState = dictation ?? {
    ...DEFAULT_DICTATION_STATE,
    hotkey: policies.dictationHotkey ?? 'right_cmd',
    mode: policies.dictationMode ?? 'both',
  };
  const [dictationBusy, setDictationBusy] = useState(false);
  const [macKeysBusy, setMacKeysBusy] = useState(false);

  // Telemetry state
  const [telemetry, setTelemetry] = useState<SystemTelemetry | undefined>(systemTelemetry);
  const [telemetryBusy, setTelemetryBusy] = useState(false);
  const [closingWindowId, setClosingWindowId] = useState<string | null>(null);

  // Policies form state (bedtime & volume ceiling)
  const [policyForm, setPolicyForm] = useState<SystemPolicies>(policies);
  const [policyDirty, setPolicyDirty] = useState(false);
  const [policyBusy, setPolicyBusy] = useState(false);

  // System logs state
  const [logs, setLogs] = useState<SystemLogEntry[]>(initialLogs ?? []);
  const [logsBusy, setLogsBusy] = useState(false);
  const [logFilter, setLogFilter] = useState<'all' | 'audit' | 'warn' | 'info'>('all');
  const [logSearch, setLogSearch] = useState('');

  useEffect(() => {
    if (systemTelemetry) setTelemetry(systemTelemetry);
  }, [systemTelemetry]);

  useEffect(() => {
    if (!policyDirty) setPolicyForm(policies);
  }, [policies, policyDirty]);

  useEffect(() => {
    if (initialLogs && initialLogs.length > 0) {
      setLogs(initialLogs);
    }
  }, [initialLogs]);

  const loadTelemetry = useCallback(
    async (silent = false) => {
      setTelemetryBusy(true);
      try {
        const fresh = await fetchSystemTelemetry();
        if (fresh) setTelemetry(fresh);
        if (!silent) onToast('info', 'Hardware telemetry refreshed.');
      } catch (err) {
        if (!silent) {
          onToast('error', err instanceof Error ? err.message : 'Failed to load telemetry');
        }
      } finally {
        setTelemetryBusy(false);
      }
    },
    [onToast]
  );

  const loadLogs = useCallback(
    async (silent = false) => {
      setLogsBusy(true);
      try {
        const fresh = await fetchSystemLogs();
        setLogs(fresh);
        if (!silent) onToast('info', `Loaded ${fresh.length} system log entries.`);
      } catch (err) {
        if (!silent) {
          onToast('error', err instanceof Error ? err.message : 'Failed to fetch system logs');
        }
      } finally {
        setLogsBusy(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    if (!connected) return;
    if (!systemTelemetry) void loadTelemetry(true);
    if (!initialLogs || initialLogs.length === 0) void loadLogs(true);
  }, [connected, systemTelemetry, initialLogs, loadTelemetry, loadLogs]);

  const handleDictationUpdate = async (patch: { hotkey?: DictationHotkey; mode?: DictationMode }) => {
    setDictationBusy(true);
    try {
      await updateDictationConfig(patch);
      await onRefresh();
      onToast('success', 'Dictation hotkey configuration updated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update dictation config');
    } finally {
      setDictationBusy(false);
    }
  };

  const handleToggleMacKeyboardMode = async () => {
    const next = !(policies.macKeyboardMode ?? true);
    setMacKeysBusy(true);
    try {
      await updatePolicies({ macKeyboardMode: next });
      await onRefresh();
      onToast(
        'success',
        next ? 'Command Keyboard Mode enabled (⌘ + Arrows).' : 'Standard Keyboard Mode enabled.'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update keyboard mode');
    } finally {
      setMacKeysBusy(false);
    }
  };

  const handleCloseWindow = async (win: UnifiedWindowEntry) => {
    setClosingWindowId(win.id);
    try {
      await closeAppOverride({
        slug: win.slug,
        pid: win.pid > 0 ? win.pid : undefined,
      });
      await onRefresh();
      onToast('info', `Closed "${win.title}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to close window');
    } finally {
      setClosingWindowId(null);
    }
  };

  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    setPolicyBusy(true);
    try {
      await updatePolicies(policyForm);
      setPolicyDirty(false);
      await onRefresh();
      onToast('success', 'System bedtime & volume ceiling saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save policies');
    } finally {
      setPolicyBusy(false);
    }
  };

  const filteredLogs = logs.filter((entry) => {
    if (logFilter === 'audit' && entry.level !== 'audit') return false;
    if (logFilter === 'warn' && entry.level !== 'warn' && entry.level !== 'error') return false;
    if (logFilter === 'info' && entry.level !== 'info') return false;
    if (logSearch.trim()) {
      const q = logSearch.trim().toLowerCase();
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        (entry.details?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  const memPct =
    telemetry && telemetry.memoryTotalMb > 0
      ? Math.round((telemetry.memoryUsedMb / telemetry.memoryTotalMb) * 100)
      : 0;
  const diskPct =
    telemetry && telemetry.storageTotalGb > 0
      ? Math.round((telemetry.storageUsedGb / telemetry.storageTotalGb) * 100)
      : 0;

  const showInput = section === 'all' || section === 'input';
  const showSchedule = section === 'all' || section === 'schedule';
  const showTelemetry = section === 'all' || section === 'telemetry';
  const showLogs = section === 'all' || section === 'logs';

  return (
    <div className="system-access-stack">
      {/* Row: Dictation Hotkey ("Handy" STT) + Bedtime/Volume Policies */}
      {(showInput || showSchedule) && (
      <div className={showInput && showSchedule ? 'bento-two-col' : 'stack-col'}>
        {/* Dictation Hotkey ("Handy" STT) Control */}
        {showInput && (
        <section
          className="panel-card"
          aria-label="Dictation Hotkey Control"
          data-testid="dictation-control-card"
        >
          <div className="panel-head">
            <div className="panel-title-group">
              <Mic size={17} className="panel-icon" />
              <div>
                <h2 className="panel-title">System-Wide Dictation · Handy STT</h2>
                <p className="panel-subtitle">
                  Global speech-to-text across Story Writer, Ask Compass &amp; Wayland apps
                </p>
              </div>
            </div>
            <span
              className={`pill-badge ${
                currentDictation.status === 'listening' || currentDictation.status === 'transcribing'
                  ? 'pill-emerald'
                  : currentDictation.status === 'error'
                    ? 'pill-crimson'
                    : currentDictation.engineReady
                      ? 'pill-emerald'
                      : 'pill-amber'
              }`}
              data-testid="dictation-engine-badge"
            >
              <span
                className={`status-dot ${
                  currentDictation.status === 'error'
                    ? 'dot-crimson'
                    : currentDictation.engineReady
                      ? 'dot-emerald'
                      : 'dot-amber'
                }`}
              />
              {currentDictation.engine} · {currentDictation.engineReady ? 'Ready' : currentDictation.status}
            </span>
          </div>

          <div className="sub-panel">
            <div className="field-label" style={{ marginBottom: 8 }}>
              Trigger Hotkey
              <div className="segmented-grid" style={{ marginTop: 6 }}>
                {HOTKEY_OPTIONS.map((opt) => {
                  const active = currentDictation.hotkey === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className={`segment-choice ${active ? 'active' : ''}`}
                      disabled={!connected || dictationBusy}
                      onClick={() => void handleDictationUpdate({ hotkey: opt.value })}
                      data-testid={`dictation-hotkey-${opt.value}`}
                    >
                      <span className="segment-choice-title">{opt.label}</span>
                      <span className="segment-choice-sub">{opt.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="field-label" style={{ marginTop: 12 }}>
              Activation Mode
              <div className="segmented-grid segmented-3" style={{ marginTop: 6 }}>
                {MODE_OPTIONS.map((opt) => {
                  const active = currentDictation.mode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className={`segment-choice ${active ? 'active' : ''}`}
                      disabled={!connected || dictationBusy}
                      onClick={() => void handleDictationUpdate({ mode: opt.value })}
                      data-testid={`dictation-mode-${opt.value}`}
                    >
                      <span className="segment-choice-title">{opt.label}</span>
                      <span className="segment-choice-sub">{opt.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="telemetry-badges-row" style={{ marginTop: 4 }}>
            <span className="pill-badge pill-slate">State: {currentDictation.status}</span>
            <span className="pill-badge pill-slate">Target: {currentDictation.targetSurface}</span>
            {currentDictation.latched && (
              <span className="pill-badge pill-amber">Hands-Free Latched</span>
            )}
          </div>

          <div
            className="sub-panel"
            style={{
              marginTop: 10,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <Command size={16} className="panel-icon" />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                  Command Keyboard Mode (⌘ + Arrows &amp; ⌥ + Arrows)
                </div>
                <div className="muted-text" style={{ fontSize: '0.75rem' }}>
                  {(policies.macKeyboardMode ?? true)
                    ? 'Active across keyd, shell & games · Right ⌘ stays Talk'
                    : 'Disabled · Using standard Linux/PC Ctrl shortcuts'}
                </div>
              </div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${(policies.macKeyboardMode ?? true) ? 'btn-emerald' : 'btn-ghost'}`}
              data-testid="parent-mac-keys-toggle"
              aria-pressed={Boolean(policies.macKeyboardMode ?? true)}
              disabled={!connected || macKeysBusy}
              onClick={() => void handleToggleMacKeyboardMode()}
            >
              {macKeysBusy
                ? 'Saving...'
                : (policies.macKeyboardMode ?? true)
                  ? '⌘ Keys On'
                  : 'Ctrl Mode'}
            </button>
          </div>

          {currentDictation.lastTranscript && (
            <div className="inset-metric-box" style={{ marginTop: 8 }}>
              <div className="inset-metric-label">LAST TRANSCRIPT</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                &ldquo;{currentDictation.lastTranscript}&rdquo;
              </div>
            </div>
          )}

          {currentDictation.error && (
            <div className="alert-banner alert-crimson" style={{ marginTop: 8 }}>
              <span>{currentDictation.error}</span>
            </div>
          )}
        </section>
        )}

        {/* System Bedtime & Max Volume Ceiling Policies */}
        {showSchedule && (
        <form
          className="panel-card"
          onSubmit={handleSavePolicies}
          aria-label="System Policies"
          data-testid="system-policies-card"
        >
          <div className="panel-head">
            <div className="panel-title-group">
              <Sliders size={17} className="panel-icon" />
              <div>
                <h2 className="panel-title">Device Bedtime &amp; Audio Ceiling</h2>
                <p className="panel-subtitle">
                  Device-wide quiet hours and hardware maximum volume cap
                </p>
              </div>
            </div>
            {policyDirty && <span className="pill-badge pill-amber">Unsaved</span>}
          </div>

          <div className="sub-panel">
            <div className="field-grid">
              <label className="field-label">
                Bedtime Start
                <input
                  type="time"
                  className="field-input"
                  value={policyForm.bedtimeStart}
                  onChange={(e) => {
                    setPolicyDirty(true);
                    setPolicyForm((p) => ({ ...p, bedtimeStart: e.target.value }));
                  }}
                />
              </label>
              <label className="field-label">
                Bedtime End
                <input
                  type="time"
                  className="field-input"
                  value={policyForm.bedtimeEnd}
                  onChange={(e) => {
                    setPolicyDirty(true);
                    setPolicyForm((p) => ({ ...p, bedtimeEnd: e.target.value }));
                  }}
                />
              </label>
            </div>

            <label className="field-label" style={{ marginTop: 12 }}>
              <span className="field-label-spread">
                <span>Max Volume Ceiling</span>
                <strong className="mono-value">{policyForm.maxVolumePercent}%</strong>
              </span>
              <input
                type="range"
                className="pill-slider"
                min={0}
                max={100}
                step={5}
                value={policyForm.maxVolumePercent}
                onChange={(e) => {
                  setPolicyDirty(true);
                  setPolicyForm((p) => ({ ...p, maxVolumePercent: Number(e.target.value) }));
                }}
              />
            </label>

            <p className="muted-text" style={{ fontSize: '0.78rem', margin: '10px 0 12px' }}>
              Daily screen budgets are configured individually per child in the App Catalog tab.
              Bedtime applies across the entire device unless temporarily overridden from the Master Override strip.
            </p>

            <button type="submit" className="btn btn-emerald btn-block" disabled={policyBusy}>
              <ShieldCheck size={14} />
              {policyBusy ? 'Saving Policies...' : 'Save Device Policies'}
            </button>
          </div>
        </form>
        )}
      </div>
      )}

      {/* Live Device Hardware Telemetry & Running Windows */}
      {showTelemetry && (
      <section
        className="panel-card"
        aria-label="Live Device Hardware Telemetry"
        data-testid="system-telemetry-card"
      >
        <div className="panel-head">
          <div className="panel-title-group">
            <Activity size={17} className="panel-icon" />
            <div>
              <h2 className="panel-title">Live Device Telemetry &amp; Active Surfaces</h2>
              <p className="panel-subtitle">
                {telemetry
                  ? `${telemetry.hardwareModel} · ${telemetry.osVersion} · ${telemetry.displayWidth}×${telemetry.displayHeight} @${telemetry.displayScale}x`
                  : 'Real-time CPU, thermal, memory, storage & Wayland window registry'}
              </p>
            </div>
          </div>

          <div className="panel-head-actions">
            {telemetry && (
              <span
                className={`pill-badge ${
                  telemetry.nftablesActive && telemetry.kidAirgapVerified
                    ? 'pill-emerald'
                    : 'pill-amber'
                }`}
              >
                <ShieldCheck size={12} />
                {telemetry.nftablesActive ? 'nftables Active' : 'nftables Dev'}
              </span>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={!connected || telemetryBusy}
              onClick={() => void loadTelemetry(false)}
            >
              <RefreshCw size={13} className={telemetryBusy ? 'spin' : ''} />
              Sync
            </button>
          </div>
        </div>

        {telemetry ? (
          <div className="telemetry-metrics-grid">
            <div className="inset-metric-box">
              <div className="inset-metric-label">
                <Cpu size={12} /> CPU LOAD
              </div>
              <div className="metric-hero-val">{Math.round(telemetry.cpuLoadPercent)}%</div>
              <div className="metric-bar-track">
                <div
                  className={`metric-bar-fill ${
                    telemetry.cpuLoadPercent >= 85
                      ? 'fill-crimson'
                      : telemetry.cpuLoadPercent >= 65
                        ? 'fill-amber'
                        : 'fill-emerald'
                  }`}
                  style={{ width: `${Math.min(100, Math.round(telemetry.cpuLoadPercent))}%` }}
                />
              </div>
              <div className="metric-sub-text">{telemetry.cpuModel}</div>
            </div>

            <div className="inset-metric-box">
              <div className="inset-metric-label">
                <Activity size={12} /> MEMORY
              </div>
              <div className="metric-hero-val">{memPct}%</div>
              <div className="metric-bar-track">
                <div
                  className={`metric-bar-fill ${
                    memPct >= 88 ? 'fill-crimson' : memPct >= 72 ? 'fill-amber' : 'fill-emerald'
                  }`}
                  style={{ width: `${Math.min(100, memPct)}%` }}
                />
              </div>
              <div className="metric-sub-text">
                {(telemetry.memoryUsedMb / 1024).toFixed(1)} / {(telemetry.memoryTotalMb / 1024).toFixed(1)} GB
              </div>
            </div>

            <div className="inset-metric-box">
              <div className="inset-metric-label">
                <HardDrive size={12} /> STORAGE
              </div>
              <div className="metric-hero-val">{diskPct}%</div>
              <div className="metric-bar-track">
                <div
                  className={`metric-bar-fill ${
                    diskPct >= 90 ? 'fill-crimson' : diskPct >= 75 ? 'fill-amber' : 'fill-emerald'
                  }`}
                  style={{ width: `${Math.min(100, diskPct)}%` }}
                />
              </div>
              <div className="metric-sub-text">
                {telemetry.storageUsedGb.toFixed(1)} / {telemetry.storageTotalGb.toFixed(1)} GB
              </div>
            </div>

            <div className="inset-metric-box">
              <div className="inset-metric-label">
                <Thermometer size={12} /> THERMALS &amp; FAN
              </div>
              <div className="metric-hero-val">
                {telemetry.cpuTempC !== null ? `${Math.round(telemetry.cpuTempC)}°C` : '—'}
              </div>
              <div className="metric-sub-text">
                Fan: {telemetry.fanRpm !== null ? `${telemetry.fanRpm} RPM` : 'Auto'}
              </div>
              <div className="metric-sub-text">
                Uptime: {formatUptimeLong(telemetry.uptimeSeconds)}
              </div>
            </div>

            <div className="inset-metric-box">
              <div className="inset-metric-label">
                <Clock size={12} /> BATTERY &amp; OS
              </div>
              <div className="metric-hero-val">
                {telemetry.batteryPercent !== null ? `${telemetry.batteryPercent}%` : 'AC'}
              </div>
              <div className="metric-sub-text">
                Health: {telemetry.batteryHealthPercent !== null ? `${telemetry.batteryHealthPercent}%` : '—'}
                {telemetry.batteryCycleCount !== null ? ` · ${telemetry.batteryCycleCount} cycles` : ''}
              </div>
              {telemetry.bootcImage && (
                <div className="metric-sub-text mono-value" title={telemetry.bootcImage}>
                  {telemetry.bootcImage}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="empty-state">
            Waiting for hardware telemetry from <code>GET /api/admin/telemetry</code>…
          </div>
        )}

        {/* Unified Active Windows Registry */}
        {windows.length > 0 && (
          <div className="sub-panel" style={{ marginTop: 12 }}>
            <div className="sub-panel-header">
              <h3 className="sub-panel-title">
                <AppWindow size={14} /> Active Desktop &amp; Wayland Windows ({windows.length})
              </h3>
            </div>
            <div className="compact-list">
              {windows.map((win) => (
                <div key={win.id} className="compact-list-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row-primary-text">
                      {win.title}
                      {win.focused && (
                        <span className="pill-badge pill-emerald" style={{ marginLeft: 8 }}>
                          Focused
                        </span>
                      )}
                      {win.frozen && (
                        <span className="pill-badge pill-amber" style={{ marginLeft: 6 }}>
                          SIGSTOP Frozen
                        </span>
                      )}
                    </div>
                    <div className="row-secondary-text mono-value">
                      {win.source} · {win.slug}
                      {win.pid > 0 ? ` · PID ${win.pid}` : ''} · WS {win.workspace}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-crimson-ghost btn-xs"
                    disabled={closingWindowId === win.id}
                    onClick={() => void handleCloseWindow(win)}
                  >
                    <X size={12} />
                    Close
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      )}

      {/* System Audit Logs Viewer */}
      {showLogs && (
      <section
        className="panel-card"
        aria-label="System Audit Logs"
        data-testid="system-logs-card"
      >
        <div className="panel-head">
          <div className="panel-title-group">
            <ScrollText size={17} className="panel-icon" />
            <div>
              <h2 className="panel-title">System Audit Logs</h2>
              <p className="panel-subtitle">
                Override events, CDR sanitization, Tailscale changes &amp; agent telemetry
              </p>
            </div>
          </div>

          <div className="panel-head-actions">
            <div className="filter-pill-group">
              {(['all', 'audit', 'warn', 'info'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`filter-pill ${logFilter === lvl ? 'active' : ''}`}
                  onClick={() => setLogFilter(lvl)}
                >
                  {lvl === 'warn' ? 'Warn/Err' : lvl.charAt(0).toUpperCase() + lvl.slice(1)}
                </button>
              ))}
            </div>
            <input
              type="search"
              className="field-input field-input-sm"
              style={{ width: 170 }}
              placeholder="Filter logs…"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              aria-label="Filter system logs"
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={!connected || logsBusy}
              onClick={() => void loadLogs(false)}
            >
              <RefreshCw size={13} className={logsBusy ? 'spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        <div className="log-terminal" role="log">
          {filteredLogs.length === 0 ? (
            <div className="empty-state" style={{ border: 'none', background: 'transparent' }}>
              No log entries match the current filter.
            </div>
          ) : (
            filteredLogs.slice(0, 120).map((entry) => {
              const lvlClass =
                entry.level === 'error'
                  ? 'log-level-error'
                  : entry.level === 'warn'
                    ? 'log-level-warn'
                    : entry.level === 'audit'
                      ? 'log-level-audit'
                      : 'log-level-info';
              return (
                <div key={entry.id} className="log-line">
                  <span className="log-time">{formatLogTime(entry.timestamp)}</span>
                  <span className={`log-level ${lvlClass}`}>{entry.level.toUpperCase()}</span>
                  <span className="log-source">{entry.source}</span>
                  <span className="log-msg">
                    {entry.message}
                    {entry.details ? <span className="log-details"> · {entry.details}</span> : null}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>
      )}
    </div>
  );
};
