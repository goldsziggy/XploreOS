import React, { useEffect, useRef, useState } from 'react';
import type { GatewayTileId } from '@xploreos/shared';
import { Pin } from 'lucide-react';
import { GATEWAY_TILE_META, type LiveTileSummary } from '../utils/gateway-tiles';
import { TileIcon } from './TileIcon';

const LONG_PRESS_MS = 450;
const MOVE_CANCEL_PX = 10;

interface GatewayTileProps {
  id: GatewayTileId;
  summary: LiveTileSummary;
  pinned: boolean;
  onOpen: (id: GatewayTileId, defaultTab?: string) => void;
  onTogglePin: (id: GatewayTileId) => void;
}

export const GatewayTile: React.FC<GatewayTileProps> = ({
  id,
  summary,
  pinned,
  onOpen,
  onTogglePin,
}) => {
  const meta = GATEWAY_TILE_META[id];
  const [pressing, setPressing] = useState(false);

  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPressing(false);
    startPosRef.current = null;
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    if ((ev.target as HTMLElement).closest('button')) return;
    longPressFiredRef.current = false;
    startPosRef.current = { x: ev.clientX, y: ev.clientY };
    setPressing(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      longPressFiredRef.current = true;
      setPressing(false);
      onTogglePin(id);
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!startPosRef.current) return;
    const dx = Math.abs(ev.clientX - startPosRef.current.x);
    const dy = Math.abs(ev.clientY - startPosRef.current.y);
    if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
      clearTimer();
    }
  };

  const handleClick = (ev: React.MouseEvent<HTMLDivElement>) => {
    if ((ev.target as HTMLElement).closest('button')) return;
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      ev.preventDefault();
      return;
    }
    onOpen(id, summary.defaultTab);
  };

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      onOpen(id, summary.defaultTab);
    }
  };

  const handleContextMenu = (ev: React.MouseEvent<HTMLDivElement>) => {
    ev.preventDefault();
    clearTimer();
    onTogglePin(id);
  };

  const attentionClass =
    summary.attention === 'danger'
      ? 'attention-danger'
      : summary.attention === 'warn'
        ? 'attention-warn'
        : '';

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={`gateway-tile-${id}`}
      className={`gw-tile ${attentionClass} ${pressing ? 'pressing' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={clearTimer}
      onPointerCancel={clearTimer}
      onPointerLeave={clearTimer}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onContextMenu={handleContextMenu}
      aria-label={`${meta.title}: ${summary.statusText}`}
    >
      <div className="gw-tile-top">
        <h2 className="gw-tile-title">{meta.title}</h2>
        <div className="gw-tile-top-right">
          <span className="gw-tile-shortcut" aria-hidden="true">
            {meta.shortcut}
          </span>
          <button
            type="button"
            className={`gw-tile-pin-btn ${pinned ? 'pinned' : ''}`}
            data-testid={`pin-tile-${id}`}
            aria-label={pinned ? `Unpin ${meta.title}` : `Pin ${meta.title} to bottom bar`}
            aria-pressed={pinned}
            title={pinned ? 'Pinned to bottom bar (click to unpin)' : 'Pin to bottom bar'}
            onPointerDown={(ev) => ev.stopPropagation()}
            onClick={(ev) => {
              ev.stopPropagation();
              onTogglePin(id);
            }}
          >
            <Pin size={14} />
          </button>
        </div>
      </div>

      <div className="gw-tile-bottom">
        <span className={`gw-tile-icon accent-${meta.accent}`} aria-hidden="true">
          <TileIcon id={id} size={18} />
        </span>
        <span
          className={`gw-tile-status tone-${summary.pillTone}`}
          data-testid={`gateway-tile-status-${id}`}
        >
          {summary.statusText}
        </span>
      </div>
    </div>
  );
};
