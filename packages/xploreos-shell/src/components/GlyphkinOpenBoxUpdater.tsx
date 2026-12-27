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
 * 3D Open Box header. Uses the dedicated first-party kid-safe endpoint
 * (`POST /api/kid/apps/glyphkin/pull-latest`, strictly pinned to goldsziggy/glyphkin)
 * so kids and parents can update Glyphkin cleanly without hitting a Parent PIN 401.
 */
function parseUpdaterError(err: unknown): string {
  const raw = err instanceof Error ? err.message : '';
  const match = raw.match(/\{[\s\S]*\}$/);
  if (match) {
    try {
      const parsed = JSON.parse(match[0]) as { error?: string; message?: string };
      if (parsed.error || parsed.message) return parsed.error || parsed.message || 'Update failed';
    } catch {
      // fall through
    }
  }
  return raw || 'Could not pull latest Glyphkin';
}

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
      const res = await transport.request<GlyphkinPullResult>('/api/kid/apps/glyphkin/pull-latest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'auto' }),
      });
      if (res.ok) {
        uiSfx.coinMintFanfare();
        const tag = res.installed?.tag || 'latest';
        setNote(res.installed?.commit ? `Synced ${tag} (${res.installed.commit})` : `Synced ${tag}!`);
        const refreshed = await transport
          .request<GlyphkinUpdateStatus>('/api/kid/apps/glyphkin/version')
          .catch(() => null);
        if (refreshed) setStatus(refreshed);
      } else {
        setNote(res.error || res.message || 'Update unavailable right now');
      }
    } catch (err) {
      setNote(parseUpdaterError(err));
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
        {pulling ? <RefreshCw size={13} className="spin" /> : <Download size={13} />}
        <span>{pulling ? 'Updating…' : note ?? `Get Latest (${versionLabel})`}</span>
      </button>
    </div>
  );
};
