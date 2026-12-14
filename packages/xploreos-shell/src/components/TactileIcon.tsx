import React, { useState } from 'react';
import { uiSfx } from '../utils/sound-fx';

export const TactileDockIcon: React.FC<{
  label: string; img: string; active: boolean; isNeighbor: boolean;
  badgeCount?: number; onHoverChange: (hovering: boolean) => void; onClick: () => void;
}> = ({ label, img, active, isNeighbor, badgeCount, onHoverChange, onClick }) => {
  const [bouncing, setBouncing] = useState(false);
  return (
    <button
      className={`xploreos-dock-btn ${isNeighbor ? 'dock-neighbor' : ''} ${bouncing ? 'xploreos-dock-bouncing' : ''}`}
      onMouseEnter={() => { uiSfx.hoverPop(); onHoverChange(true); }}
      onMouseLeave={() => onHoverChange(false)}
      onClick={() => {
        uiSfx.clickThunk();
        setBouncing(true);
        setTimeout(() => setBouncing(false), 500);
        onClick();
      }}
    >
      <span className="dock-tooltip">{label}</span>
      <img className="dock-tile" src={img} alt={label} draggable={false} />
      {badgeCount && badgeCount > 0 ? (
        <span style={{
          position: 'absolute', top: -5, right: -5, background: '#EF4444', color: '#fff',
          border: '2px solid #FFFDF6', borderRadius: 999, minWidth: 22, height: 22,
          fontSize: 12, fontWeight: 900, display: 'grid', placeItems: 'center'
        }}>{badgeCount}</span>
      ) : null}
      <span style={{ fontSize: 11, fontWeight: 900, color: '#4E2D0C', marginTop: 4 }}>{label}</span>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: active ? '#D97706' : 'transparent', marginTop: 2 }} />
    </button>
  );
};

export const TactileDesktopIcon: React.FC<{
  label: string; img: string; selected: boolean; onSelect: () => void; onOpen: () => void;
}> = ({ label, img, selected, onSelect, onOpen }) => (
  <button
    className={`xploreos-desktop-icon ${selected ? 'selected' : ''}`}
    onMouseEnter={() => uiSfx.hoverPop()}
    onClick={() => { uiSfx.clickThunk(); onSelect(); }}
    onDoubleClick={() => { uiSfx.clickThunk(); onOpen(); }}
  >
    <img src={img} alt={label} draggable={false} style={{ width: 58, height: 58, borderRadius: 14, pointerEvents: 'none' }} />
    <span style={{
      marginTop: 5, fontSize: 12, fontWeight: 900, color: '#47280B',
      background: 'rgba(253,245,221,0.9)', padding: '2px 8px', borderRadius: 8,
      border: '1px solid rgba(200,150,62,0.5)'
    }}>{label}</span>
  </button>
);
