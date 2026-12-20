import React, { useEffect, useState } from 'react';
import type { SystemTelemetry } from '@xploreos/shared';
import { BatteryCharging, Cpu, Fan, HardDrive, Laptop, MemoryStick, Monitor, ShieldCheck, Wifi } from 'lucide-react';
import { fetchSystemTelemetry } from '../utils/api';

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function thresholdColor(pct: number, invert = false): string {
  if (invert) {
    if (pct <= 15) return '#EF4444';
    if (pct <= 30) return '#F59E0B';
    return '#10B981';
  }
  if (pct >= 88) return '#EF4444';
  if (pct >= 70) return '#F59E0B';
  return '#10B981';
}

const MetricBar: React.FC<{ percent: number; color: string }> = ({ percent, color }) => (
  <div
    style={{
      width: '100%',
      height: 6,
      borderRadius: 999,
      background: 'rgba(255, 255, 255, 0.1)',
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

export const SystemTelemetryPanel: React.FC<{ initialTelemetry?: SystemTelemetry | null }> = ({ initialTelemetry }) => {
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(initialTelemetry ?? null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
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
  }, []);

  if (!telemetry) {
    return (
      <div
        data-testid="system-telemetry-window"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 240,
          color: '#9CA3AF',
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

  return (
    <div
      data-testid="system-telemetry-window"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        color: '#F3F4F6',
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
              background: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Laptop size={24} color="#38BDF8" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#F3F4F6' }}>{telemetry.hardwareModel}</div>
            <div style={{ fontSize: 12.5, color: '#9CA3AF', marginTop: 2 }}>
              {telemetry.osVersion} · Up {formatUptime(telemetry.uptimeSeconds)}
            </div>
            {telemetry.bootcImage && (
              <div
                style={{
                  fontSize: 11,
                  color: '#6B7280',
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
              ? 'rgba(16, 185, 129, 0.16)'
              : 'rgba(245, 158, 11, 0.16)',
            border: `1px solid ${telemetry.nftablesActive && telemetry.kidAirgapVerified ? 'rgba(16, 185, 129, 0.45)' : 'rgba(245, 158, 11, 0.45)'}`,
            color: telemetry.nftablesActive && telemetry.kidAirgapVerified ? '#34D399' : '#FBBF24',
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
              <Cpu size={15} color="#38BDF8" /> CPU Load
            </span>
            <span style={{ fontFamily: 'var(--xplore-font-mono)', fontSize: 13, fontWeight: 700 }}>
              {Math.round(telemetry.cpuLoadPercent)}%
            </span>
          </div>
          <MetricBar percent={telemetry.cpuLoadPercent} color={thresholdColor(telemetry.cpuLoadPercent)} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 11.5, color: '#9CA3AF' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }}>
              {telemetry.cpuModel}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'var(--xplore-font-mono)', whiteSpace: 'nowrap', flexShrink: 0 }}>
              <Fan size={11} />
              {telemetry.fanRpm !== null ? `${telemetry.fanRpm} RPM` : 'Auto'}
              {telemetry.cpuTempC !== null ? ` · ${Math.round(telemetry.cpuTempC)}°C` : ''}
            </span>
          </div>
        </div>

        {/* Memory */}
        <div className="xploreos-cc-tile">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
              <MemoryStick size={15} color="#10B981" /> Memory
            </span>
            <span style={{ fontFamily: 'var(--xplore-font-mono)', fontSize: 13, fontWeight: 700 }}>{ramPct}%</span>
          </div>
          <MetricBar percent={ramPct} color={thresholdColor(ramPct)} />
          <div style={{ fontSize: 11.5, color: '#9CA3AF', fontFamily: 'var(--xplore-font-mono)' }}>
            {(telemetry.memoryUsedMb / 1024).toFixed(1)} GB / {(telemetry.memoryTotalMb / 1024).toFixed(1)} GB RAM
          </div>
        </div>

        {/* SSD Storage */}
        <div className="xploreos-cc-tile">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
              <HardDrive size={15} color="#F59E0B" /> SSD Storage
            </span>
            <span style={{ fontFamily: 'var(--xplore-font-mono)', fontSize: 13, fontWeight: 700 }}>{storagePct}%</span>
          </div>
          <MetricBar percent={storagePct} color={thresholdColor(storagePct)} />
          <div style={{ fontSize: 11.5, color: '#9CA3AF', fontFamily: 'var(--xplore-font-mono)' }}>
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
          <div style={{ fontSize: 11.5, color: '#9CA3AF' }}>
            {telemetry.acConnected ? 'MagSafe Connected' : 'On Battery'}
            {telemetry.batteryHealthPercent !== null ? ` · Health ${telemetry.batteryHealthPercent}%` : ''}
            {telemetry.batteryCycleCount !== null ? ` · ${telemetry.batteryCycleCount} cycles` : ''}
          </div>
        </div>
      </div>

      {/* Display & Network Telemetry Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <div className="xploreos-cc-tile">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
            <Monitor size={15} color="#9CA3AF" /> Retina Display
          </div>
          <div style={{ fontSize: 12.5, color: '#D1D5DB', fontFamily: 'var(--xplore-font-mono)' }}>
            {telemetry.displayWidth} × {telemetry.displayHeight} @ {telemetry.displayScale}x HiDPI
          </div>
          <div style={{ fontSize: 11.5, color: '#9CA3AF' }}>
            Wayland Compositor · Workspace {telemetry.activeWorkspace}
          </div>
        </div>

        <div className="xploreos-cc-tile">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
            <Wifi size={15} color="#9CA3AF" /> Network &amp; Remote
          </div>
          <div style={{ fontSize: 12.5, color: '#D1D5DB' }}>
            {telemetry.wifiSsid || 'Disconnected'} {telemetry.lanIp ? `· ${telemetry.lanIp}` : ''}
          </div>
          <div style={{ fontSize: 11.5, color: telemetry.tailscaleIp ? '#34D399' : '#9CA3AF' }}>
            {telemetry.tailscaleIp
              ? `Tailscale: ${telemetry.tailscaleHostname ?? telemetry.tailscaleIp}`
              : `Host: ${telemetry.hostname}`}
          </div>
        </div>
      </div>
    </div>
  );
};
