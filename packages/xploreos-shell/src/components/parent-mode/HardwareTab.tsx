import React from 'react';
import {
  Fan,
  Sun,
  Thermometer,
  Volume2,
} from 'lucide-react';
import {
  updateBrightnessControl,
  updateVolumeControl,
} from '../../utils/api';
import {
  THERMAL_PROFILES,
  tempColor,
  tonePillStyle,
} from './helpers';
import {
  useCapabilities,
} from '../../context/TransportContext';
import { useParentMode } from './ParentModeContext';
import { HardwarePrintersPanel } from './HardwarePrintersPanel';
import { HardwareWifiPanel } from './HardwareWifiPanel';

export const HardwareTab: React.FC = () => {
  const {
    setControlsFallback,
    thermalBusy,
    effectiveTelemetry,
    effectiveControls,
    effectiveThermal,
    primaryFanRpm,
    liveCpuTempC,
    handleSelectThermalProfile,
  } = useParentMode();

  return (
    <>
                    {/* Hardware Sliders: Sound + Display (Mock 34 right) */}
                    <div className="pm-subcard" style={{ gap: 12 }}>
                      <div className="pm-section-kicker">Hardware Controls</div>
                      <div className="pm-bento-2">
                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <Volume2 size={14} /> Sound
                            </span>
                            <span className="pm-tabular">{effectiveControls?.volumePercent ?? 60}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={effectiveControls?.volumePercent ?? 60}
                            onChange={(ev) => {
                              const next = Number(ev.target.value);
                              setControlsFallback((prev) => (prev ? { ...prev, volumePercent: next } : prev));
                              void updateVolumeControl({ volumePercent: next }).then((r) => {
                                if (r.controls) setControlsFallback(r.controls);
                              });
                            }}
                            style={{ width: '100%', accentColor: '#10B981' }}
                          />
                        </div>

                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 700 }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <Sun size={14} /> Display
                            </span>
                            <span className="pm-tabular">{effectiveControls?.brightnessPercent ?? 75}%</span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            value={effectiveControls?.brightnessPercent ?? 75}
                            onChange={(ev) => {
                              const next = Number(ev.target.value);
                              setControlsFallback((prev) => (prev ? { ...prev, brightnessPercent: next } : prev));
                              void updateBrightnessControl({ brightnessPercent: next }).then((r) => {
                                if (r.controls) setControlsFallback(r.controls);
                              });
                            }}
                            style={{ width: '100%', accentColor: '#F59E0B' }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Thermal & Fan Control */}
                    <div className="pm-subcard" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Thermometer size={17} color="var(--xplore-accent-cyan, #38BDF8)" />
                          <strong style={{ fontSize: 14.5 }}>Thermal &amp; Fan Control</strong>
                        </div>
                        <span style={{ ...tonePillStyle(effectiveThermal.fanControlActive ? 'ok' : 'neutral'), fontSize: 11.5, fontWeight: 700, padding: '2px 9px', borderRadius: 999 }}>
                          {effectiveThermal.fanControlActive ? 'Fan Control Active' : 'System Auto Fan'}
                        </span>
                      </div>

                      <div className="pm-bento-3">
                        <div style={{ padding: 11, borderRadius: 11, background: 'var(--xplore-surface-input, #171E2B)' }}>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>CPU Temp</div>
                          <div data-testid="parent-thermal-cpu-temp" className="pm-mono" style={{ fontSize: 24, fontWeight: 750, color: tempColor(liveCpuTempC) }}>
                            {liveCpuTempC !== null ? `${Math.round(liveCpuTempC)}°C` : '—'}
                          </div>
                        </div>
                        <div style={{ padding: 11, borderRadius: 11, background: 'var(--xplore-surface-input, #171E2B)' }}>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Fan Speed</div>
                          <div data-testid="parent-thermal-fan-rpm" className="pm-mono" style={{ fontSize: 24, fontWeight: 750 }}>
                            {primaryFanRpm !== null ? `${primaryFanRpm} RPM` : 'Auto'}
                          </div>
                        </div>
                        <div style={{ padding: 11, borderRadius: 11, background: 'var(--xplore-surface-input, #171E2B)' }}>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Load &amp; RAM</div>
                          <div className="pm-tabular" style={{ fontSize: 14, fontWeight: 750, marginTop: 4 }}>
                            {effectiveTelemetry
                              ? `CPU ${Math.round(effectiveTelemetry.cpuLoadPercent)}% · RAM ${Math.round(
                                  (effectiveTelemetry.memoryUsedMb / Math.max(1, effectiveTelemetry.memoryTotalMb)) * 100
                                )}%`
                              : 'XploreOS Mac'}
                          </div>
                        </div>
                      </div>

                      <div className="pm-bento-3">
                        {THERMAL_PROFILES.map((item) => {
                          const active = effectiveThermal.thermalProfile === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              data-testid={`parent-thermal-${item.id}`}
                              aria-pressed={active}
                              disabled={thermalBusy !== null}
                              className={`pm-box-btn ${active ? 'active-ok' : ''}`}
                              onClick={() => void handleSelectThermalProfile(item.id)}
                            >
                              <strong style={{ fontSize: 14 }}>{thermalBusy === item.id ? `${item.label}…` : item.label}</strong>
                              <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>{item.floor}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
      <HardwarePrintersPanel />
      <HardwareWifiPanel />
    </>
  );
};
