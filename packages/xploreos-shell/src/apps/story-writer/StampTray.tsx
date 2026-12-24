import React from 'react';
import type { DeskFileEntry } from '@xploreos/shared';
import { resolveLoopbackUrl } from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';

export interface StampTrayProps {
  artGallery: DeskFileEntry[];
  onAttachArt: (src: string, name: string) => void;
}

export const StampTray: React.FC<StampTrayProps> = ({ artGallery, onAttachArt }) => {
  return (
    <aside
      style={{
        width: 158,
        flexShrink: 0,
        background: 'var(--xplore-surface-elevated)',
        borderLeft: '1px solid var(--xplore-border-hairline)',
        color: 'var(--xplore-text-primary)',
        padding: 10,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--xplore-text-muted)', textTransform: 'uppercase' }}>
        My Art
      </div>
      {artGallery.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--xplore-text-muted)' }}>Drag .png files from Finder onto your story!</div>
      ) : (
        artGallery.map((art) => {
          const src = resolveLoopbackUrl(art.previewImageUrl);
          return (
            <button
              key={art.name}
              type="button"
              className="xploreos-finder-card"
              style={{ padding: 6, gap: 5 }}
              onClick={() => {
                uiSfx.clickThunk();
                if (src) onAttachArt(src, art.name);
              }}
            >
              <img
                src={src}
                alt={art.name}
                width={124}
                height={64}
                decoding="async"
                style={{ width: '100%', height: 64, objectFit: 'cover', borderRadius: 7 }}
              />
              <span style={{ fontSize: 11.5, wordBreak: 'break-all' }}>{art.name}</span>
            </button>
          );
        })
      )}
    </aside>
  );
};
