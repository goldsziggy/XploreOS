import React from 'react';
import { uiSfx } from '../utils/sound-fx';

export const MacWindow: React.FC<{
  title: string; focused: boolean; width?: number | string; height?: number | string;
  left?: number; top?: number; noPadding?: boolean;
  onFocus: () => void; onClose: () => void; onMinimize: () => void; onZoom?: () => void;
  children: React.ReactNode;
}> = ({ title, focused, width = 760, height = 500, left = 120, top = 74, noPadding = false, onFocus, onClose, onMinimize, onZoom, children }) => (
  <div
    onMouseDown={onFocus}
    style={{
      position: 'absolute', left, top, width, height,
      background: 'linear-gradient(180deg, #FDF6E2 0%, #F7E8C3 100%)',
      border: '4px solid #C8963E', borderRadius: 20,
      boxShadow: focused ? '0 22px 48px rgba(59, 36, 12, 0.38), inset 0 2px 0 #FFFDF7' : '0 10px 24px rgba(59, 36, 12, 0.2)',
      display: 'flex', flexDirection: 'column', overflow: 'hidden', zIndex: focused ? 35 : 15,
    }}
  >
    <div style={{
      height: 46, background: 'linear-gradient(180deg, #F6D88B 0%, #E2B354 100%)',
      borderBottom: '3px solid #C8963E', display: 'flex', alignItems: 'center', padding: '0 16px', position: 'relative'
    }}>
      <div className="xploreos-traffic-cluster" onMouseEnter={() => uiSfx.hoverPop()}>
        <button className="xploreos-traffic-gem" aria-label="Close" onClick={(e) => { e.stopPropagation(); uiSfx.clickThunk(); onClose(); }} style={{ background: '#FF5F57', border: '2px solid #C93B32' }}>×</button>
        <button className="xploreos-traffic-gem" aria-label="Minimize" onClick={(e) => { e.stopPropagation(); uiSfx.clickThunk(); onMinimize(); }} style={{ background: '#FEBC2E', border: '2px solid #C68D12' }}>−</button>
        <button className="xploreos-traffic-gem" aria-label="Zoom" onClick={(e) => { e.stopPropagation(); uiSfx.clickThunk(); onZoom?.(); }} style={{ background: '#28C840', border: '2px solid #18922A' }}>+</button>
      </div>
      <div style={{
        position: 'absolute', left: '50%', transform: 'translateX(-50%)',
        fontWeight: 900, fontSize: 18, letterSpacing: 0.6, color: '#5A3410', textShadow: '0 1px 0 rgba(255,255,255,0.7)'
      }}>{title}</div>
    </div>
    <div style={{ flex: 1, overflow: 'auto', padding: noPadding ? 0 : 16 }}>{children}</div>
  </div>
);
