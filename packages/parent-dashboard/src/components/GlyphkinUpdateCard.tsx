import React, { useCallback, useEffect, useState } from 'react';
import type { GlyphkinUpdateStatus } from '@xploreos/shared';
import { CheckCircle2, Download, RefreshCw } from 'lucide-react';
import { fetchGlyphkinUpdateStatus, pullLatestGlyphkin } from '../api';
import type { ToastSender } from './PiggyBankCard';

export interface GlyphkinUpdateCardProps {
  connected: boolean;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const GlyphkinUpdateCard: React.FC<GlyphkinUpdateCardProps> = ({
  connected,
  onRefresh,
  onToast,
}) => {
  const [status, setStatus] = useState<GlyphkinUpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [lastNote, setLastNote] = useState<string | null>(null);

  const loadStatus = useCallback(
    async (checkRemote = false) => {
      if (!connected) return;
      setChecking(true);
      try {
        const res = await fetchGlyphkinUpdateStatus(checkRemote);
        setStatus(res);
      } catch {
        // Keep current status when offline
      } finally {
        setChecking(false);
      }
    },
    [connected]
  );

  useEffect(() => {
    void loadStatus(false);
  }, [loadStatus]);

  const handlePullLatest = async () => {
    if (pulling || !connected) return;
    setPulling(true);
    setLastNote(null);
    try {
      const res = await pullLatestGlyphkin('auto');
      if (!res.ok) {
        const errMsg = res.error || res.message || 'Could not pull latest Glyphkin.';
        setLastNote(errMsg);
        onToast('error', errMsg);
        return;
      }
      setLastNote(res.message);
      await onRefresh();
      await loadStatus(false);
      onToast('success', res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to pull latest Glyphkin';
      setLastNote(msg);
      onToast('error', msg);
    } finally {
      setPulling(false);
    }
  };

  const versionTag = status?.installed?.tag || 'v3.0.0';
  const commitShort = status?.installed?.commit;
  const versionLabel = commitShort ? `${versionTag} · ${commitShort}` : versionTag;

  return (
    <section
      className="gw-v09-card"
      data-testid="glyphkin-update-card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '12px 14px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <img
          src="/assets/card-glyphkin.webp"
          alt="Glyphkin cover"
          width={44}
          height={44}
          style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
        />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '0.92rem' }}>GLYPHKIN · Official Module</strong>
            <span
              className={`pill-badge ${status?.updateAvailable ? 'pill-amber' : 'pill-emerald'}`}
              data-testid="glyphkin-version-badge"
            >
              {status?.updateAvailable ? `Update: ${status.latest?.tag ?? 'New'}` : versionLabel}
            </span>
          </div>
          <div className="mono-muted" style={{ fontSize: '0.74rem', marginTop: 2 }}>
            {lastNote
              ? lastNote
              : status?.installed?.fileCount
                ? `${status.installed.fileCount.toLocaleString()} files cached offline · goldsziggy/glyphkin`
                : '560-Monster Typing RPG · Sync latest release offline'}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          className="btn btn-emerald btn-sm"
          data-testid="pull-latest-glyphkin-btn"
          style={{ flex: 1, minHeight: 40 }}
          disabled={!connected || pulling}
          onClick={() => void handlePullLatest()}
        >
          {pulling ? <RefreshCw size={14} className="spin" /> : <Download size={14} />}
          <span>{pulling ? 'Pulling Latest Glyphkin…' : 'Get Latest Glyphkin'}</span>
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          data-testid="check-glyphkin-update-btn"
          style={{ minHeight: 40 }}
          disabled={!connected || checking || pulling}
          onClick={() => void loadStatus(true)}
          title="Check GitHub releases for newer Glyphkin builds"
        >
          {checking ? <RefreshCw size={14} className="spin" /> : <CheckCircle2 size={14} />}
          <span>{checking ? 'Checking…' : 'Check'}</span>
        </button>
      </div>
    </section>
  );
};
