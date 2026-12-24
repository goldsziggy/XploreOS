import React from 'react';
import {
  CheckCircle2,
  Plus,
  Printer,
  RefreshCw,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  parentJson,
} from '../../utils/api';
import {
  tonePillStyle,
} from './helpers';
import { useParentMode } from './ParentModeContext';

export const HardwarePrintersPanel: React.FC = () => {
  const {
    token,
    error,
    setError,
    setStatusNote,
    printersStatus,
    printersBusy,
    setPrintersBusy,
    loadPrinters,
  } = useParentMode();

  return (
                    <div
                      className="pm-subcard"
                      data-testid="parentmode-printers-card"
                      style={{ gap: 10 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Printer size={17} color="var(--xplore-accent-cyan, #38BDF8)" />
                          <strong style={{ fontSize: 14.5 }}>Printers &amp; Drivers</strong>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              ...tonePillStyle(printersStatus?.cupsActive ? 'ok' : 'warn'),
                              fontSize: 11.5,
                              fontWeight: 700,
                              padding: '2px 9px',
                              borderRadius: 999,
                            }}
                          >
                            {printersStatus?.cupsActive ? 'CUPS Active' : 'Stopped'}
                          </span>
                          <button
                            type="button"
                            className="pm-icon-btn"
                            aria-label="Refresh printers"
                            onClick={() => void loadPrinters()}
                          >
                            <RefreshCw size={13} />
                          </button>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {(printersStatus?.driversReady && printersStatus.driversReady.length > 0
                          ? printersStatus.driversReady
                          : ['IPP Everywhere', 'Gutenprint', 'HPLIP', 'Brother brlaser', 'IPP-USB']
                        ).map((drv) => (
                          <span
                            key={drv}
                            style={{
                              ...tonePillStyle('neutral'),
                              fontSize: 11,
                              padding: '2px 8px',
                              borderRadius: 999,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <CheckCircle2 size={11} color="#10B981" />
                            {drv}
                          </span>
                        ))}
                      </div>

                      {printersStatus && printersStatus.printers.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {printersStatus.printers.map((p) => {
                            const isDef = p.isDefault || printersStatus.defaultPrinter === p.name;
                            return (
                              <div
                                key={p.name}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  padding: '8px 10px',
                                  borderRadius: 10,
                                  background: 'var(--xplore-surface-input, #171E2B)',
                                  border: isDef
                                    ? '1px solid rgba(16, 185, 129, 0.45)'
                                    : '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                }}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <strong style={{ fontSize: 13 }}>{p.name}</strong>
                                    {isDef ? (
                                      <span style={{ ...tonePillStyle('ok'), fontSize: 10.5, fontWeight: 700, padding: '1px 7px', borderRadius: 999 }}>
                                        Default
                                      </span>
                                    ) : null}
                                  </div>
                                  {p.description || p.uri ? (
                                    <div className="pm-mono" style={{ fontSize: 11, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                      {p.description || p.uri}
                                    </div>
                                  ) : null}
                                </div>
                                {!isDef ? (
                                  <button
                                    type="button"
                                    disabled={printersBusy !== null}
                                    className="xploreos-pill-btn"
                                    style={{ fontSize: 11.5, padding: '5px 10px' }}
                                    onClick={() => {
                                      setPrintersBusy(`def:${p.name}`);
                                      void parentJson(token, '/api/kid/parent/printers/default', 'POST', {
                                        name: p.name,
                                      })
                                        .then((res) => {
                                          if (res.ok) {
                                            setStatusNote(`${p.name} set as default printer.`);
                                            void loadPrinters();
                                          } else {
                                            setError(res.error ?? 'Failed to set default printer');
                                          }
                                        })
                                        .finally(() => setPrintersBusy(null));
                                    }}
                                  >
                                    Set Default
                                  </button>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          No CUPS printers configured yet. Click Auto-Setup Printer to add LAN/USB printers.
                        </div>
                      )}

                      {printersStatus && printersStatus.discovered.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div className="pm-section-kicker">Discovered Printers</div>
                          {printersStatus.discovered.map((d) => (
                            <div
                              key={d.uri}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                padding: '8px 10px',
                                borderRadius: 10,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <strong style={{ fontSize: 12.5 }}>{d.label}</strong>
                                <div className="pm-mono" style={{ fontSize: 10.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  {d.uri}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={printersBusy !== null}
                                className="xploreos-pill-btn xploreos-pill-green"
                                style={{ fontSize: 11.5, padding: '5px 10px' }}
                                onClick={() => {
                                  setPrintersBusy(`add:${d.uri}`);
                                  void parentJson(token, '/api/kid/parent/printers/setup', 'POST', {
                                    uri: d.uri,
                                    name: d.suggestedName,
                                  })
                                    .then((res) => {
                                      if (res.ok) {
                                        setStatusNote(`Configured printer ${d.label}.`);
                                        void loadPrinters();
                                      } else {
                                        setError(res.error ?? 'Failed to add printer');
                                      }
                                    })
                                    .finally(() => setPrintersBusy(null));
                                }}
                              >
                                <Plus size={12} /> Add Printer
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      <div className="pm-box-grid-2">
                        <button
                          type="button"
                          data-testid="parentmode-printers-autosetup-btn"
                          disabled={printersBusy !== null}
                          className="xploreos-pill-btn xploreos-pill-green"
                          style={{ minHeight: 44, justifyContent: 'center' }}
                          onClick={() => {
                            setPrintersBusy('auto');
                            void parentJson(token, '/api/kid/parent/printers/setup', 'POST', {})
                              .then((res) => {
                                if (res.ok) {
                                  const configured = Array.isArray(res.json.configured)
                                    ? (res.json.configured as string[])
                                    : [];
                                  setStatusNote(
                                    configured.length > 0
                                      ? `Configured ${configured.join(', ')}.`
                                      : 'Printer auto-setup complete.'
                                  );
                                  void loadPrinters();
                                } else {
                                  setError(res.error ?? 'Printer auto-setup failed');
                                }
                              })
                              .finally(() => setPrintersBusy(null));
                          }}
                        >
                          <Sparkles size={14} />
                          {printersBusy === 'auto' ? 'Scanning…' : 'Auto-Setup Printer'}
                        </button>

                        <button
                          type="button"
                          data-testid="parentmode-printers-testpage-btn"
                          disabled={printersBusy !== null || !printersStatus?.printers.length}
                          className="xploreos-pill-btn"
                          style={{ minHeight: 44, justifyContent: 'center' }}
                          onClick={() => {
                            setPrintersBusy('test');
                            void parentJson(token, '/api/kid/parent/printers/test-page', 'POST', {
                              ...(printersStatus?.defaultPrinter
                                ? { printer: printersStatus.defaultPrinter }
                                : {}),
                            })
                              .then((res) => {
                                if (res.ok) {
                                  setStatusNote(
                                    `Test page queued on ${String(res.json.printer ?? 'default printer')}.`
                                  );
                                } else {
                                  setError(res.error ?? 'Could not print test page');
                                }
                              })
                              .finally(() => setPrintersBusy(null));
                          }}
                        >
                          <Wrench size={14} />
                          {printersBusy === 'test' ? 'Sending…' : 'Print Test Page'}
                        </button>
                      </div>
                    </div>
  );
};
