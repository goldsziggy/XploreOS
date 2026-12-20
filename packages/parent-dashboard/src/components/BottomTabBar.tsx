import React from 'react';
import type { GatewayTileId } from '@xploreos/shared';
import { Home, LayoutGrid, Zap } from 'lucide-react';
import { GATEWAY_TILE_META } from '../utils/gateway-tiles';
import { TileIcon } from './TileIcon';

interface BottomTabBarProps {
  activeTileId: GatewayTileId | null;
  pinnedTiles: readonly GatewayTileId[];
  overridesAlert: boolean;
  onGoHome: () => void;
  onOpenTile: (id: GatewayTileId) => void;
  onOpenQuickOverrides: () => void;
}

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  activeTileId,
  pinnedTiles,
  overridesAlert,
  onGoHome,
  onOpenTile,
  onOpenQuickOverrides,
}) => {
  return (
    <nav className="gw-bottom-nav" aria-label="Gateway Navigation" data-testid="bottom-tab-bar">
      <div className="gw-bottom-nav-inner">
        <button
          type="button"
          className={`gw-tab-btn ${activeTileId === null ? 'active' : ''}`}
          data-testid="bottom-tab-home"
          onClick={onGoHome}
          aria-current={activeTileId === null ? 'page' : undefined}
        >
          <Home size={18} />
          <span className="gw-tab-label">Home</span>
        </button>

        {pinnedTiles.slice(0, 3).map((tileId) => {
          const meta = GATEWAY_TILE_META[tileId];
          const isActive = activeTileId === tileId;
          return (
            <button
              key={tileId}
              type="button"
              className={`gw-tab-btn ${isActive ? 'active' : ''}`}
              data-testid={`bottom-pin-${tileId}`}
              onClick={() => onOpenTile(tileId)}
              aria-current={isActive ? 'page' : undefined}
              title={meta.title}
            >
              <TileIcon id={tileId} size={18} />
              <span className="gw-tab-label">{meta.shortTitle}</span>
            </button>
          );
        })}

        <button
          type="button"
          className={`gw-tab-btn override-trigger ${overridesAlert ? 'active-alert' : ''}`}
          data-testid="quick-overrides-btn"
          onClick={onOpenQuickOverrides}
          aria-label="Open Quick Overrides"
        >
          <Zap size={18} />
          <span className="gw-tab-label">Overrides</span>
        </button>

        <button
          type="button"
          className="gw-tab-btn"
          data-testid="bottom-tab-grid"
          onClick={onGoHome}
          aria-label="Hub Grid"
        >
          <LayoutGrid size={18} />
          <span className="gw-tab-label">Hub</span>
        </button>
      </div>
    </nav>
  );
};
