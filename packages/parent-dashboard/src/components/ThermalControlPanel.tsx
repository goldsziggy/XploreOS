import React, { useState } from 'react';
import type { SystemTelemetry, ThermalProfile, ThermalTelemetry } from '@xploreos/shared';
import { Cpu, Fan, Flame, Snowflake, Thermometer, Wind } from 'lucide-react';
import { setThermalProfile } from '../api';
import type { ToastSender } from './PiggyBankCard';

interface ThermalControlPanelProps {
  thermal?: ThermalTelemetry;
  systemTelemetry?: SystemTelemetry;
  connected: boolean;
  onThermalUpdated: (next: ThermalTelemetry) => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

const PROFILES: ReadonlyArray<{
  id: ThermalProfile;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'quiet',
    label: 'Quiet',
    desc: 'Low RPM acoustic priority',
    icon: <Wind size={14} />,
  },
  {
    id: 'balanced',
    label: 'Balanced',
    desc: 'Default quiet-cool curve',
    icon: <Fan size={14} />,
  },
  {
    id: 'cool',
    label: 'Max Cool',
    desc: 'Aggressive cooling & high RPM',
    icon: <Snowflake size={14} />,
  },
];

export const ThermalControlPanel: React.FC<ThermalControlPanelProps> = ({
  thermal,
  systemTelemetry,
  connected,
  onThermalUpdated,
  onRefresh,
  onToast,
}) => {
  const [busyProfile, setBusyProfile] = useState<ThermalProfile | null>(null);

  const cpuTemp = thermal?.cpuTempC ?? systemTelemetry?.cpuTempC ?? null;
  const fanRpms =
    thermal?.fanRpms && thermal.fanRpms.length > 0
      ? thermal.fanRpms
      : systemTelemetry?.fanRpm !== null && systemTelemetry?.fanRpm !== undefined
        ? [systemTelemetry.fanRpm]
        : [];
  const activeProfile: ThermalProfile = thermal?.thermalProfile ?? 'balanced';
  const maxFanRpm = fanRpms.length > 0 ? Math.max(...fanRpms) : null;
  const fanCeiling = thermal?.fanMaxRpm ?? 6200;
  const fanPct =
    maxFanRpm !== null && fanCeiling > 0
      ? Math.min(100, Math.round((maxFanRpm / fanCeiling) * 100))
      : 0;

  const tempTone =
    cpuTemp === null
      ? 'pill-slate'
      : cpuTemp >= 85
        ? 'pill-crimson'
        : cpuTemp >= 72
          ? 'pill-amber'
          : 'pill-emerald';

  const handleSelectProfile = async (profile: ThermalProfile) => {
    if (busyProfile !== null) return;
    setBusyProfile(profile);
    try {
      const res = await setThermalProfile(profile);
      onThermalUpdated(res.thermal);
      await onRefresh();
      const label = PROFILES.find((p) => p.id === profile)?.label ?? profile;
      onToast('success', `Thermal profile set to ${label}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update thermal profile');
    } finally {
      setBusyProfile(null);
    }
  };

  return (
    <section
      className="panel-card"
      aria-label="Device Thermal and Fan Controls"
      data-testid="thermal-control-panel"
    >
      <div className="panel-head">
        <div className="panel-title-group">
          <Thermometer size={17} className="panel-icon" />
          <div>
            <h2 className="panel-title">CPU Thermals &amp; Fan Profile</h2>
            <p className="panel-subtitle">
              Live hardware thermal sensors and 1-tap acoustic cooling profile
            </p>
          </div>
        </div>
        <div className="panel-head-actions">
          <span className={`pill-badge ${tempTone}`}>
            <Flame size={12} />
            {cpuTemp !== null ? `${Math.round(cpuTemp)}°C` : 'Temp —'}
          </span>
          {thermal?.fanControlActive && (
            <span className="pill-badge pill-emerald">mbpfan Active</span>
          )}
          {thermal?.dgpuPoweredOff && (
            <span className="pill-badge pill-slate">dGPU Off</span>
          )}
        </div>
      </div>

      <div className="gw-thermal-metrics">
        <div className="inset-metric-box">
          <div className="inset-metric-label">
            <Thermometer size={12} /> CPU PACKAGE
          </div>
          <div className="metric-hero-val" data-testid="thermal-cpu-temp">
            {cpuTemp !== null ? `${Math.round(cpuTemp)}°C` : '—'}
          </div>
          <div className="metric-sub-text">
            {cpuTemp === null
              ? 'Waiting for SMC sensor'
              : cpuTemp >= 85
                ? 'Warm under load'
                : cpuTemp >= 70
                  ? 'Active workload'
                  : 'Cool & steady'}
          </div>
        </div>

        <div className="inset-metric-box">
          <div className="inset-metric-label">
            <Fan size={12} /> FAN SPEED
          </div>
          <div className="metric-hero-val" data-testid="thermal-fan-rpm">
            {maxFanRpm !== null ? `${maxFanRpm} RPM` : 'Auto'}
          </div>
          <div className="metric-bar-track">
            <div
              className={`metric-bar-fill ${
                fanPct >= 80 ? 'fill-amber' : 'fill-emerald'
              }`}
              style={{ width: `${fanPct}%` }}
            />
          </div>
          <div className="metric-sub-text">
            {fanRpms.length > 1
              ? fanRpms.map((rpm, i) => `F${i + 1}: ${rpm}`).join(' · ')
              : thermal?.fanMinRpm && thermal?.fanMaxRpm
                ? `Range ${thermal.fanMinRpm}–${thermal.fanMaxRpm} RPM`
                : 'Hardware managed'}
          </div>
        </div>

        <div className="inset-metric-box">
          <div className="inset-metric-label">
            <Cpu size={12} /> ACTIVE PROFILE
          </div>
          <div className="metric-hero-val" data-testid="thermal-active-profile">
            {PROFILES.find((p) => p.id === activeProfile)?.label ?? 'Balanced'}
          </div>
          <div className="metric-sub-text">
            {systemTelemetry ? `${Math.round(systemTelemetry.cpuLoadPercent)}% CPU load` : 'Live SMC'}
          </div>
        </div>
      </div>

      <div className="gw-thermal-profiles" role="radiogroup" aria-label="Thermal Fan Profile">
        {PROFILES.map((item) => {
          const isActive = activeProfile === item.id;
          const isBusy = busyProfile === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={isActive}
              data-testid={`thermal-profile-${item.id}`}
              className={`gw-profile-btn ${isActive ? 'active' : ''} ${
                item.id === 'cool' ? 'tone-cool' : ''
              }`}
              disabled={!connected || busyProfile !== null}
              onClick={() => void handleSelectProfile(item.id)}
            >
              <span className="gw-profile-name">
                {item.icon}
                {isBusy ? 'Applying…' : item.label}
              </span>
              <span className="gw-profile-desc">{item.desc}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
