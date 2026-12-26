import React, { useEffect, useState } from 'react';
import type { SystemTelemetry, ThermalProfile } from '@xploreos/shared';
import { BatteryCharging, Cpu, Fan, HardDrive, Laptop, MemoryStick, Monitor, ShieldCheck, Thermometer, Wifi } from 'lucide-react';
import { fetchSystemTelemetry } from '../utils/api';

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function thresholdColor(pct: number, invert = false): string {
  if (invert) {
    if (pct <= 15) return 'var(--xplore-semantic-stop)';
    if (pct <= 30) return 'var(--xplore-semantic-warn)';
    return 'var(--xplore-semantic-ok)';
  }
  if (pct >= 88) return 'var(--xplore-semantic-stop)';
  if (pct >= 70) return 'var(--xplore-semantic-warn)';
  return 'var(--xplore-semantic-ok)';
}

function thermalTempColor(tempC: number | null): string {
  if (tempC === null) return 'var(--xplore-text-muted)';
  if (tempC >= 85) return 'var(--xplore-semantic-stop)';
  if (tempC >= 72) return 'var(--xplore-semantic-warn)';
  return 'var(--xplore-semantic-ok)';
}

function formatThermalProfile(profile: ThermalProfile): string {
  if (profile === 'quiet') return 'Quiet';
  if (profile === 'cool') return 'Max Cool';
  return 'Balanced';
}

const MetricBar: React.FC<{ percent: number; color: string }> = ({ percent, color }) => (
  <div
    style={{
      width: '100%',
      height: 6,
      borderRadius: 999,
      background: 'rgba(148, 163, 184, 0.28)',
      overflow: 'hidden',
    }}
  >
    <div
      style={{
        height: '100%',
        width: `${Math.max(3, Math.min(100, percent))}%`,
        borderRadius: 999,
        background: color,
        transition: 'width 240ms ease',
      }}
    />
  </div>
);

export const SystemTelemetryPanel: React.FC<{
  initialTelemetry?: SystemTelemetry | null;
  minimized?: boolean;
}> = ({ initialTelemetry, minimized = false }) => {
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(initialTelemetry ?? null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (minimized) return;
    let active = true;
    const load = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const res = await fetchSystemTelemetry();
      if (!active) return;
      setTelemetry(res.telemetry);
      setOffline(res.offline);
    };
    void load();
    const id = window.setInterval(() => void load(), 4000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [minimized]);

  if (!telemetry) {
    return (
      <div
        data-testid="system-telemetry-window"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 240,
          color: 'var(--xplore-text-muted)',
          fontSize: 13.5,
        }}
      >
        Reading live hardware sensors...
      </div>
    );
  }

  const ramPct = Math.round((telemetry.memoryUsedMb / Math.max(1, telemetry.memoryTotalMb)) * 100);
  const storagePct = Math.round((telemetry.storageUsedGb / Math.max(1, telemetry.storageTotalGb)) * 100);
  const battPct = telemetry.batteryPercent ?? 100;
  const thermal = telemetry.thermal;
  const liveCpuTempC = thermal?.cpuTempC ?? telemetry.cpuTempC;
  const fanRpms =
    thermal && thermal.fanRpms.length > 0
      ? thermal.fanRpms
      : telemetry.fanRpm !== null
        ? [telemetry.fanRpm]
        : [];
  const fanRpmLabel =
    fanRpms.length > 1
      ? `${fanRpms.map((rpm, idx) => `F${idx + 1} ${rpm}`).join(' / ')} RPM`
      : fanRpms.length === 1
        ? `${fanRpms[0]} RPM`
        : 'Auto';
  const thermalProfileLabel = formatThermalProfile(thermal?.thermalProfile ?? 'balanced');
  const fanControlActive = thermal?.fanControlActive ?? false;

  return (
    <div
      data-testid="system-telemetry-window"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        color: 'var(--xplore-text-primary)',
        padding: 4,
      }}
    >
      {/* Hardware Hero Card */}
      <div
        className="xploreos-cc-tile"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          padding: '14px 16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: 'var(--xplore-surface-tile-hover)',
              border: '1px solid var(--xplore-accent-cyan)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Laptop size={24} color="var(--xplore-accent-cyan)" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--xplore-text-primary)' }}>{telemetry.hardwareModel}</div>
            <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted)', marginTop: 2 }}>
              {telemetry.osVersion} · Up {formatUptime(telemetry.uptimeSeconds)}
            </div>
            {telemetry.bootcImage && (
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--xplore-text-muted)',
                  fontFamily: 'var(--xplore-font-mono)',
                  marginTop: 2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {telemetry.bootcImage}
              </div>
            )}
          </div>
        </div>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 11px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            flexShrink: 0,
            background: telemetry.nftablesActive && telemetry.kidAirgapVerified
              ? 'rgba(16, 185, 129, 0.14)'
              : 'rgba(245, 158, 11, 0.14)',
            border: `1px solid ${telemetry.nftablesActive && telemetry.kidAirgapVerified ? 'var(--xplore-semantic-ok)' : 'var(--xplore-semantic-warn)'}`,
            color: telemetry.nftablesActive && telemetry.kidAirgapVerified ? 'var(--xplore-semantic-ok)' : 'var(--xplore-semantic-warn)',
          }}
        >
          <ShieldCheck size={14} />
          {telemetry.nftablesActive && telemetry.kidAirgapVerified ? 'nftables Air-Gap' : offline ? 'Preview Mode' : 'Firewall Check'}
        </span>
      </div>

      {/* 2x2 Avionics Gauge Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {/* CPU & Thermals */}
        <div className="xploreos-cc-tile">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
              <Cpu size={15} color="var(--xplore-accent-cyan)" /> CPU &amp; Thermals
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontFamily: 'var(--xplore-font-mono)', fontSize: 12.5, fontWeight: 700 }}>
              <span>{Math.round(telemetry.cpuLoadPercent)}%</span>
              {liveCpuTempC !== null && (
                <span
                  data-testid="telemetry-cpu-temp"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: thermalTempColor(liveCpuTempC) }}
                >
                  <Thermometer size={12} />
                  {Math.round(liveCpuTempC)}°C
                </span>
              )}
            </span>
          </div>
          <MetricBar percent={telemetry.cpuLoadPercent} color={thresholdColor(telemetry.cpuLoadPercent)} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }}>
              {telemetry.cpuModel}
            </span>
            <span
              data-testid="telemetry-fan-rpms"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'var(--xplore-font-mono)', whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              <Fan size={11} />
              {fanRpmLabel}
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <span
              data-testid="telemetry-thermal-profile"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 10.5,
                fontWeight: 600,
                background: 'var(--xplore-surface-tile-hover)',
                border: '1px solid var(--xplore-border-hairline)',
                color: 'var(--xplore-text-secondary)',
              }}
            >
              {thermalProfileLabel}
            </span>
            <span
              data-testid="telemetry-fan-control-status"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 10.5,
                fontWeight: 600,
                background: 'var(--xplore-surface-elevated)',
                border: `1px solid ${fanControlActive ? 'var(--xplore-semantic-ok)' : 'var(--xplore-semantic-warn)'}`,
                color: fanControlActive ? 'var(--xplore-semantic-ok)' : 'var(--xplore-semantic-warn)',
              }}
            >
              {fanControlActive ? 'Fan Control Active' : 'SMC Auto'}
            </span>
          </div>
        </div>

        {/* Memory */}
        <div className="xploreos-cc-tile">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
              <MemoryStick size={15} color="var(--xplore-semantic-ok)" /> Memory
            </span>
            <span style={{ fontFamily: 'var(--xplore-font-mono)', fontSize: 13, fontWeight: 700 }}>{ramPct}%</span>
          </div>
          <MetricBar percent={ramPct} color={thresholdColor(ramPct)} />
          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)', fontFamily: 'var(--xplore-font-mono)' }}>
            {(telemetry.memoryUsedMb / 1024).toFixed(1)} GB / {(telemetry.memoryTotalMb / 1024).toFixed(1)} GB RAM
          </div>
        </div>

        {/* SSD Storage */}
        <div className="xploreos-cc-tile">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
              <HardDrive size={15} color="var(--xplore-semantic-warn)" /> SSD Storage
            </span>
            <span style={{ fontFamily: 'var(--xplore-font-mono)', fontSize: 13, fontWeight: 700 }}>{storagePct}%</span>
          </div>
          <MetricBar percent={storagePct} color={thresholdColor(storagePct)} />
          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)', fontFamily: 'var(--xplore-font-mono)' }}>
            {telemetry.storageUsedGb.toFixed(1)} GB / {telemetry.storageTotalGb.toFixed(0)} GB used
          </div>
        </div>

        {/* Battery Health */}
        <div className="xploreos-cc-tile">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
              <BatteryCharging size={15} color={thresholdColor(battPct, true)} /> Battery
            </span>
            <span style={{ fontFamily: 'var(--xplore-font-mono)', fontSize: 13, fontWeight: 700 }}>
              {telemetry.batteryPercent !== null ? `${battPct}%` : 'AC Power'}
            </span>
          </div>
          <MetricBar percent={battPct} color={thresholdColor(battPct, true)} />
          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>
            {telemetry.acConnected ? 'Charger Connected' : 'On Battery'}
            {telemetry.batteryHealthPercent !== null ? ` · Health ${telemetry.batteryHealthPercent}%` : ''}
            {telemetry.batteryCycleCount !== null ? ` · ${telemetry.batteryCycleCount} cycles` : ''}
          </div>
        </div>
      </div>

      {/* Display & Network Telemetry Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <div className="xploreos-cc-tile">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
            <Monitor size={15} color="var(--xplore-text-muted)" /> Retina Display
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-secondary)', fontFamily: 'var(--xplore-font-mono)' }}>
            {telemetry.displayWidth} × {telemetry.displayHeight} @ {telemetry.displayScale}x HiDPI
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>
            Wayland Compositor · Workspace {telemetry.activeWorkspace}
          </div>
        </div>

        <div className="xploreos-cc-tile">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
            <Wifi size={15} color="var(--xplore-text-muted)" /> Network &amp; Remote
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-secondary)' }}>
            {telemetry.wifiSsid || 'Disconnected'} {telemetry.lanIp ? `· ${telemetry.lanIp}` : ''}
          </div>
          <div style={{ fontSize: 11.5, color: telemetry.tailscaleIp ? 'var(--xplore-semantic-ok)' : 'var(--xplore-text-muted)' }}>
            {telemetry.tailscaleIp
              ? `Tailscale: ${telemetry.tailscaleHostname ?? telemetry.tailscaleIp}`
              : `Host: ${telemetry.hostname}`}
          </div>
        </div>
      </div>
    </div>
  );
};
