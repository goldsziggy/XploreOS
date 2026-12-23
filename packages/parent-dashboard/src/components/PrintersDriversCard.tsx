import React, { useCallback, useEffect, useState } from 'react';
import type { DiscoveredPrinter, PrintersStatus } from '@xploreos/shared';
import {
  Check,
  CheckCircle2,
  Plus,
  Printer,
  RefreshCw,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  autoSetupPrinters,
  fetchPrintersStatus,
  printTestPage,
  setDefaultPrinter,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface PrintersDriversCardProps {
  connected: boolean;
  onToast: ToastSender;
}

const DEFAULT_DRIVER_CHIPS = [
  'IPP Everywhere',
  'Gutenprint',
  'HPLIP',
  'Brother brlaser',
  'IPP-USB',
];

function formatProtocolBadge(protocol: DiscoveredPrinter['protocol']): string {
  if (protocol === 'ipps') return 'IPPS';
  if (protocol === 'ipp') return 'IPP';
  if (protocol === 'dnssd') return 'AirPrint / mDNS';
  if (protocol === 'usb') return 'USB';
  return 'LAN';
}

function formatPrinterStateLabel(state: string): string {
  if (state === 'idle') return 'Ready';
  if (state === 'printing') return 'Printing';
  if (state === 'stopped') return 'Paused';
  return 'Online';
}

export const PrintersDriversCard: React.FC<PrintersDriversCardProps> = ({
  connected,
  onToast,
}) => {
  const [status, setStatus] = useState<PrintersStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const loadPrinters = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const next = await fetchPrintersStatus();
      setStatus(next);
    } catch {
      // Keep last known printer status when offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPrinters(true);
  }, [loadPrinters]);

  const handleAutoSetup = async (payload?: { uri?: string; name?: string }, label?: string) => {
    const key = payload?.uri ? `add:${payload.uri}` : 'auto-setup';
    setBusyAction(key);
    try {
      const res = await autoSetupPrinters(payload);
      setStatus(res.status);
      if (res.configured.length > 0) {
        onToast('success', `Configured ${res.configured.join(', ')}.`);
      } else if (label) {
        onToast('success', `Added ${label}.`);
      } else {
        onToast('info', 'CUPS scan complete — printers are up to date.');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Printer auto-setup failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSetDefault = async (name: string) => {
    setBusyAction(`default:${name}`);
    try {
      const res = await setDefaultPrinter(name);
      setStatus(res.status);
      onToast('success', `${name} is now the default printer.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update default printer');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestPage = async () => {
    setBusyAction('test-page');
    try {
      const res = await printTestPage(status?.defaultPrinter ?? undefined);
      onToast(
        'success',
        `Test page queued on ${res.printer}${res.jobId ? ` (Job ${res.jobId})` : ''}.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not print test page');
    } finally {
      setBusyAction(null);
    }
  };

  const cupsActive = status?.cupsActive ?? false;
  const drivers =
    status && status.driversReady.length > 0 ? status.driversReady : DEFAULT_DRIVER_CHIPS;
  const configuredPrinters = status?.printers ?? [];
  const discoveredPrinters = status?.discovered ?? [];

  return (
    <section
      className="gw-v09-card gw-printers-card"
      data-testid="printers-drivers-card"
      aria-label="Printers and Drivers"
    >
      <div className="gw-printers-head">
        <div className="gw-printers-title-wrap">
          <span className="gw-tile-icon accent-sky" style={{ width: 32, height: 32 }}>
            <Printer size={16} />
          </span>
          <div style={{ minWidth: 0 }}>
            <h3 className="gw-printers-title">Printers &amp; Drivers</h3>
            <div className="gw-printers-sub">
              CUPS spooler for Canon, HP, Brother, Epson &amp; AirPrint LAN/USB
            </div>
          </div>
        </div>

        <div className="gw-printers-head-right">
          <span
            className={`pill-badge ${cupsActive ? 'pill-emerald' : 'pill-amber'}`}
            data-testid="printers-cups-status"
          >
            <span className={`status-dot ${cupsActive ? 'dot-emerald' : 'dot-amber'}`} />
            {cupsActive ? 'CUPS Active' : 'Stopped'}
          </span>
          <button
            type="button"
            className="gw-icon-btn gw-touch-44"
            aria-label="Refresh printers"
            title="Refresh printers"
            disabled={!connected || loading || busyAction !== null}
            onClick={() => void loadPrinters(true)}
            data-testid="printers-refresh-btn"
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {/* Installed Driver Chips */}
      <div className="gw-printers-section">
        <div className="gw-v09-section-label">INSTALLED DRIVERS</div>
        <div className="gw-driver-chips" data-testid="printers-driver-chips">
          {drivers.map((driver) => (
            <span key={driver} className="gw-driver-chip">
              <CheckCircle2 size={12} className="icon-emerald" />
              <span>{driver}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Configured Printers */}
      <div className="gw-printers-section">
        <div className="gw-v09-section-label">
          CONFIGURED PRINTERS ({configuredPrinters.length})
        </div>
        {configuredPrinters.length === 0 ? (
          <div className="gw-printers-empty">
            No printers configured yet. Tap <strong>Auto-Setup Printer</strong> below to connect a
            network or USB printer.
          </div>
        ) : (
          <div className="gw-printer-list" data-testid="printers-configured-list">
            {configuredPrinters.map((printer) => {
              const isDef = printer.isDefault || status?.defaultPrinter === printer.name;
              const isBusy = busyAction === `default:${printer.name}`;
              return (
                <div
                  key={printer.name}
                  className={`gw-printer-row ${isDef ? 'is-default' : ''}`}
                >
                  <div className="gw-printer-row-meta">
                    <div className="gw-printer-row-name-line">
                      <strong className="gw-printer-name">{printer.name}</strong>
                      {isDef && (
                        <span className="pill-badge pill-emerald">
                          <Check size={11} /> Default
                        </span>
                      )}
                      <span className="pill-badge pill-slate">
                        {formatPrinterStateLabel(printer.state)}
                      </span>
                    </div>
                    {(printer.description || printer.uri) && (
                      <div className="gw-printer-uri">
                        {printer.description || printer.uri}
                      </div>
                    )}
                  </div>

                  {!isDef && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm gw-touch-44"
                      disabled={!connected || busyAction !== null}
                      onClick={() => void handleSetDefault(printer.name)}
                      data-testid={`printer-set-default-${printer.name}`}
                    >
                      {isBusy ? 'Setting…' : 'Set Default'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Discovered LAN / USB Printers */}
      {discoveredPrinters.length > 0 && (
        <div className="gw-printers-section">
          <div className="gw-v09-section-label">
            DISCOVERED LAN / USB PRINTERS ({discoveredPrinters.length})
          </div>
          <div className="gw-printer-list" data-testid="printers-discovered-list">
            {discoveredPrinters.map((item) => {
              const isBusy = busyAction === `add:${item.uri}`;
              return (
                <div key={item.uri} className="gw-printer-row">
                  <div className="gw-printer-row-meta">
                    <div className="gw-printer-row-name-line">
                      <strong className="gw-printer-name">{item.label}</strong>
                      <span className="pill-badge pill-blue">
                        {formatProtocolBadge(item.protocol)}
                      </span>
                    </div>
                    <div className="gw-printer-uri">{item.uri}</div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-emerald-solid btn-sm gw-touch-44"
                    disabled={!connected || busyAction !== null}
                    onClick={() =>
                      void handleAutoSetup(
                        { uri: item.uri, name: item.suggestedName },
                        item.label
                      )
                    }
                    data-testid={`printer-add-${item.suggestedName}`}
                  >
                    <Plus size={14} />
                    <span>{isBusy ? 'Adding…' : 'Add Printer'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary Action Buttons (>= 44px touch targets) */}
      <div className="gw-printers-actions">
        <button
          type="button"
          className="btn btn-emerald-solid gw-touch-44"
          data-testid="printers-autosetup-btn"
          disabled={!connected || busyAction !== null}
          onClick={() => void handleAutoSetup()}
        >
          <Sparkles size={16} />
          <span>{busyAction === 'auto-setup' ? 'Scanning & Configuring…' : 'Auto-Setup Printer'}</span>
        </button>

        <button
          type="button"
          className="btn btn-secondary gw-touch-44"
          data-testid="printers-testpage-btn"
          disabled={!connected || busyAction !== null || configuredPrinters.length === 0}
          onClick={() => void handleTestPage()}
        >
          <Wrench size={15} />
          <span>{busyAction === 'test-page' ? 'Sending Test Page…' : 'Print Test Page'}</span>
        </button>
      </div>
    </section>
  );
};
