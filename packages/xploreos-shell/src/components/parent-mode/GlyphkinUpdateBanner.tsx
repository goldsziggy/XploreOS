import React, { useCallback, useEffect, useState } from 'react';
import { getActiveTransport, type GlyphkinPullResult, type GlyphkinUpdateStatus } from '@xploreos/shared';
import { Download, RefreshCw } from 'lucide-react';
import { resolveLoopbackUrl } from '../../utils/api';

export interface GlyphkinUpdateBannerProps {
  token: string;
  onStatus: (msg: string) => void;
  onError: (msg: string) => void;
  onUpdated: () => Promise<void>;
}

export const GlyphkinUpdateBanner: React.FC<GlyphkinUpdateBannerProps> = ({
  token,
  onStatus,
  onError,
  onUpdated,
}) => {
  const [status, setStatus] = useState<GlyphkinUpdateStatus | null>(null);
  const [pulling, setPulling] = useState(false);

  const loadVersion = useCallback(async () => {
    try {
      const res = await getActiveTransport().request<GlyphkinUpdateStatus>(
        '/api/kid/parent/apps/glyphkin/update-status',
        { token }
      );
      setStatus(res);
    } catch {
      // Offline / not ready yet
    }
  }, [token]);

  useEffect(() => {
    void loadVersion();
  }, [loadVersion]);

  const handlePullLatest = async () => {
    if (pulling) return;
    setPulling(true);
    try {
      const res = await getActiveTransport().request<GlyphkinPullResult>(
        '/api/kid/parent/apps/glyphkin/pull-latest',
        {
          method: 'POST',
          token,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: 'auto' }),
        }
      );
      if (!res.ok) {
        onError(res.error || res.message || 'Could not pull latest Glyphkin.');
        return;
      }
      onStatus(res.message);
      await loadVersion();
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to pull latest Glyphkin.');
    } finally {
      setPulling(false);
    }
  };

  const versionTag = status?.installed?.tag || 'v3.0.0';
  const commitShort = status?.installed?.commit;

  return (
    <div
      className="pm-subcard"
      data-testid="pm-glyphkin-update-banner"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexWrap: 'wrap',
        borderColor: 'rgba(56, 189, 248, 0.35)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <img
          src={resolveLoopbackUrl('/assets/card-glyphkin.webp')}
          alt=""
          width={38}
          height={38}
          style={{ borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
        />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 750 }}>
            GLYPHKIN · {versionTag}
            {commitShort ? ` (${commitShort})` : ''}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
            Pull latest release bundle from goldsziggy/glyphkin into offline cache
          </div>
        </div>
      </div>

      <button
        type="button"
        data-testid="pm-pull-latest-glyphkin-btn"
        disabled={pulling}
        className="xploreos-pill-btn xploreos-pill-blue"
        style={{ minHeight: 36, padding: '6px 12px', fontSize: 12.5, fontWeight: 700 }}
        onClick={() => void handlePullLatest()}
      >
        {pulling ? <RefreshCw size={13} className="spin" /> : <Download size={13} />}
        <span>{pulling ? 'Pulling Latest…' : 'Get Latest Glyphkin'}</span>
      </button>
    </div>
  );
};
