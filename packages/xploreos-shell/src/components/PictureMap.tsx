import React from 'react';

export interface MapPlace {
  id: string;
  label: string;
  emoji: string;
  x: string;
  y: string;
  onOpen: () => void;
}

export const PictureMap: React.FC<{ places: MapPlace[]; title?: string }> = ({ places, title = 'Your map' }) => (
  <div
    className="picture-map"
    data-testid="picture-map"
    style={{
      position: 'absolute',
      inset: '64px 16px 108px',
      borderRadius: 'var(--xplore-radius-card, 32px)',
      overflow: 'hidden',
      background:
        'linear-gradient(180deg, #8FD3F5 0%, #C5ECF8 42%, #B6E37A 42%, #7CB342 100%)',
      boxShadow: 'inset 0 0 0 6px rgba(255,248,230,0.7)',
    }}
  >
    <div style={{ position: 'absolute', top: 16, left: 20, fontSize: 32, fontWeight: 900, color: '#3B2412' }}>{title}</div>
    <div style={{ position: 'absolute', left: '8%', top: '28%', width: '30%', height: 70, background: '#3FA7D6', borderRadius: 40, opacity: 0.85 }} />
    <div style={{ position: 'absolute', right: '10%', bottom: '18%', width: 120, height: 70, background: '#F6E7C1', borderRadius: 16 }} />
    {places.map((place) => (
      <button
        key={place.id}
        type="button"
        data-testid={`map-place-${place.id}`}
        onClick={place.onOpen}
        style={{
          position: 'absolute',
          left: place.x,
          top: place.y,
          transform: 'translate(-50%, -50%)',
          minWidth: 148,
          minHeight: 112,
          borderRadius: 28,
          border: '4px solid #C4842A',
          background: '#FFF8E8',
          color: '#3B2412',
          fontSize: 20,
          fontWeight: 900,
          cursor: 'pointer',
          boxShadow: '0 8px 0 #C4842A',
        }}
      >
        <div style={{ fontSize: 36, lineHeight: 1 }}>{place.emoji}</div>
        {place.label}
      </button>
    ))}
  </div>
);
