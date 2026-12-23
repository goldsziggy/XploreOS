import React from 'react';
import type { GatewayTileId } from '@xploreos/shared';
import { AlertCircle } from 'lucide-react';
import type { DashboardChild } from '../api';
import { GATEWAY_TILE_IDS } from '../utils/pinned-tiles';
import type { LiveTileSummary } from '../utils/gateway-tiles';
import { GatewayTile } from './GatewayTile';
import { LiveChildActivityCard } from './LiveChildActivityCard';
import type { ToastSender } from './PiggyBankCard';

interface GatewayHubProps {
  summaries: Record<GatewayTileId, LiveTileSummary>;
  pinnedTiles: readonly GatewayTileId[];
  loadError: string | null;
  adminPort: number;
  activeChild?: DashboardChild;
  selectedChildId: string;
  connected: boolean;
  activityRefreshNonce?: number;
  onOpenActivityLog: () => void;
  onOpenTile: (id: GatewayTileId, defaultTab?: string) => void;
  onTogglePin: (id: GatewayTileId) => void;
  onToast: ToastSender;
}

export const GatewayHub: React.FC<GatewayHubProps> = ({
  summaries,
  pinnedTiles,
  loadError,
  adminPort,
  activeChild,
  selectedChildId,
  connected,
  activityRefreshNonce = 0,
  onOpenActivityLog,
  onOpenTile,
  onTogglePin,
  onToast,
}) => {
  return (
    <section aria-label="Parent Gateway Launcher Hub" data-testid="gateway-hub">
      {loadError && (
        <div className="alert-banner alert-crimson" style={{ marginBottom: 12 }} role="alert">
          <AlertCircle size={16} />
          <span>
            Waiting for <code>xploreos-agent</code> on port :{adminPort} ({loadError})
          </span>
        </div>
      )}

      <div style={{ marginBottom: 14 }}>
        <LiveChildActivityCard
          childId={selectedChildId || activeChild?.id}
          child={activeChild}
          connected={connected}
          refreshNonce={activityRefreshNonce}
          onOpenActivityLog={onOpenActivityLog}
          onToast={onToast}
        />
      </div>

      <div className="gw-hub-caption">
        <span>Tap a tile to manage · Tap and hold to pin to the tab bar</span>
        <span className="gw-hub-kbd-hint">
          <span className="gw-kbd">1–8</span> open tile
          <span className="gw-kbd">⌘K</span> command
        </span>
      </div>

      <div className="gw-tile-grid">
        {GATEWAY_TILE_IDS.map((id) => (
          <GatewayTile
            key={id}
            id={id}
            summary={summaries[id]}
            pinned={pinnedTiles.includes(id)}
            onOpen={onOpenTile}
            onTogglePin={onTogglePin}
          />
        ))}
      </div>
    </section>
  );
};
