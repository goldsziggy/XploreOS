import React, { useEffect, useState } from 'react';
import {
  getActiveTransport,
  type GlyphkinPullResult,
  type GlyphkinUpdateStatus,
} from '@xploreos/shared';
import { Download, RefreshCw } from 'lucide-react';
import { uiSfx } from '../utils/sound-fx';

/**
 * Compact version chip + 1-click "Get Latest" trigger mounted inside Glyphkin's
 * 3D Open Box header. Pulls directly when running in Web Demo or parent-unlocked
 * sessions; on PIN-locked live hardware, safely guides the user to Parent Mode.
 */
export const GlyphkinOpenBoxUpdater: React.FC = () => {
  const [status, setStatus] = useState<GlyphkinUpdateStatus | null>(null);
  const [pulling, setPulling] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getActiveTransport()
      .request<GlyphkinUpdateStatus>('/api/kid/apps/glyphkin/version')
      .then((res) => {
        if (!cancelled) setStatus(res);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const handleGetLatest = async () => {
    if (pulling) return;
    uiSfx.clickThunk();
    setPulling(true);
    setNote(null);
    const transport = getActiveTransport();
    try {
      const endpoint = transport.capabilities.isWebDemo
        ? '/api/admin/apps/glyphkin/pull-latest'
        : '/api/kid/parent/apps/glyphkin/pull-latest';
      const res = await transport.request<GlyphkinPullResult>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'auto' }),
      });
      if (res.ok) {
        uiSfx.coinMintFanfare();
        setNote(res.installed?.commit ? `Synced ${res.installed.tag} (${res.installed.commit})` : 'Latest synced!');
        const refreshed = await transport
          .request<GlyphkinUpdateStatus>('/api/kid/apps/glyphkin/version')
          .catch(() => null);
        if (refreshed) setStatus(refreshed);
      } else {
        setNote(res.error || 'Open Parent Mode → Games to update');
      }
    } catch {
      setNote('Unlock Parent Mode → Games to update');
    } finally {
      setPulling(false);
    }
  };

  const versionLabel = status?.installed?.commit
    ? `${status.installed.tag} · ${status.installed.commit}`
    : status?.installed?.tag || 'v3.0.0';

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <button
        type="button"
        data-testid="openbox-get-latest-glyphkin-btn"
        className="xgl-btn-secondary"
        disabled={pulling}
        title={`Installed: ${versionLabel} — click to get latest Glyphkin`}
        onMouseEnter={() => uiSfx.hoverPop()}
        onClick={() => void handleGetLatest()}
      >
        {pulling ? <RefreshCw size={13} /> : <Download size={13} />}
        <span>{pulling ? 'Updating…' : note ?? `Get Latest (${versionLabel})`}</span>
      </button>
    </div>
  );
};
