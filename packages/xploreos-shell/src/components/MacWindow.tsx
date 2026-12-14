import React, { useEffect, useState } from 'react';
import { uiSfx } from '../utils/sound-fx';

export const MacWindow: React.FC<{
  title: string;
  focused: boolean;
  width?: number | string;
  height?: number | string;
  left?: number;
  top?: number;
  noPadding?: boolean;
  windowId?: string;
  onFocus: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onZoom?: () => void;
  children: React.ReactNode;
}> = ({
  title,
  focused,
  width = 760,
  height = 500,
  left = 120,
  top = 74,
  noPadding = false,
  windowId,
  onFocus,
  onClose,
  onMinimize,
  onZoom,
  children,
}) => {
  const [zoomed, setZoomed] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleZoom = () => {
    setZoomed((z) => !z);
    onZoom?.();
  };

  const clampedLeft =
    typeof width === 'number' ? Math.max(12, Math.min(left, Math.max(12, viewport.w - width - 12))) : left;
  const clampedTop =
    typeof height === 'number' ? Math.max(50, Math.min(top, Math.max(50, viewport.h - height - 104))) : top;

  return (
    <div
      data-window-id={windowId}
      onMouseDown={onFocus}
      style={{
        position: 'absolute',
        left: zoomed ? 12 : clampedLeft,
        top: zoomed ? 50 : clampedTop,
        width: zoomed ? 'calc(100vw - 24px)' : width,
        height: zoomed ? 'calc(100vh - 154px)' : height,
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: 'calc(100vh - 154px)',
        background: 'linear-gradient(180deg, #FDF6E2 0%, #F7E8C3 100%)',
        border: '4px solid #C8963E',
        borderRadius: 20,
        boxShadow: focused
          ? '0 22px 48px rgba(59, 36, 12, 0.38), inset 0 2px 0 #FFFDF7'
          : '0 10px 24px rgba(59, 36, 12, 0.2)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        zIndex: focused ? 35 : 15,
        transition: 'left 180ms ease, top 180ms ease, width 180ms ease, height 180ms ease',
      }}
    >
      <div
        onDoubleClick={handleZoom}
        style={{
          height: 46,
          flexShrink: 0,
          background: 'linear-gradient(180deg, #F6D88B 0%, #E2B354 100%)',
          borderBottom: '3px solid #C8963E',
          display: 'flex',
          alignItems: 'center',
          padding: '0 16px',
          position: 'relative',
        }}
      >
        <div className="xploreos-traffic-cluster" onMouseEnter={() => uiSfx.hoverPop()}>
          <button
            className="xploreos-traffic-gem"
            aria-label="Close"
            onClick={(e) => {
              e.stopPropagation();
              uiSfx.clickThunk();
              onClose();
            }}
            style={{ background: '#FF5F57', border: '2px solid #C93B32' }}
          >
            ×
          </button>
          <button
            className="xploreos-traffic-gem"
            aria-label="Minimize"
            onClick={(e) => {
              e.stopPropagation();
              uiSfx.clickThunk();
              onMinimize();
            }}
            style={{ background: '#FEBC2E', border: '2px solid #C68D12' }}
          >
            −
          </button>
          <button
            className="xploreos-traffic-gem"
            aria-label="Zoom"
            onClick={(e) => {
              e.stopPropagation();
              uiSfx.clickThunk();
              handleZoom();
            }}
            style={{ background: '#28C840', border: '2px solid #18922A' }}
          >
            +
          </button>
        </div>
        <div
          style={{
            position: 'absolute',
            left: '50%',
            transform: 'translateX(-50%)',
            fontWeight: 900,
            fontSize: 17,
            letterSpacing: 0.6,
            color: '#5A3410',
            textShadow: '0 1px 0 rgba(255,255,255,0.7)',
            whiteSpace: 'nowrap',
            maxWidth: '68%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {title}
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: noPadding ? 0 : 16, position: 'relative' }}>
        {children}
      </div>
    </div>
  );
};
