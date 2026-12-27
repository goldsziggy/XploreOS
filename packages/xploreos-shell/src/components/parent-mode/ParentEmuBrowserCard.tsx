import React, { useState } from 'react';
import type { EmuBrowserCatalogItem } from '@xploreos/shared';
import { Check, Disc3, Gamepad2, Plus, RefreshCw, Trash2 } from 'lucide-react';

function monogramForTitle(title: string): string {
  const words = title
    .replace(/[^a-zA-Z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'EB';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
}

export interface ParentEmuBrowserCardProps {
  item: EmuBrowserCatalogItem;
  slug: string;
  consoleLabel: string;
  coverSrc: string | null;
  isInstalling: boolean;
  isRemoving: boolean;
  isConfirming: boolean;
  onInstall: (item: EmuBrowserCatalogItem) => void;
  onRequestRemove: (slug: string) => void;
  onConfirmRemove: (item: EmuBrowserCatalogItem) => void;
  onCancelRemove: () => void;
}

export const ParentEmuBrowserCard: React.FC<ParentEmuBrowserCardProps> = React.memo(
  ({
    item,
    slug,
    consoleLabel,
    coverSrc,
    isInstalling,
    isRemoving,
    isConfirming,
    onInstall,
    onRequestRemove,
    onConfirmRemove,
    onCancelRemove,
  }) => {
    const [coverBroken, setCoverBroken] = useState(false);

    return (
      <article
        className={`pm-emub-card ${item.installed ? 'installed' : ''} ${isInstalling ? 'installing' : ''}`}
      >
        <div className="pm-emub-poster">
          {coverSrc && !coverBroken ? (
            <img
              src={coverSrc}
              alt={item.title}
              loading="lazy"
              decoding="async"
              onError={() => setCoverBroken(true)}
            />
          ) : (
            <div className="pm-emub-fallback" aria-hidden="true">
              {item.mediaType === 'cd-jewel' ? <Disc3 size={26} /> : <Gamepad2 size={26} />}
              <strong style={{ fontSize: 16, color: 'var(--xplore-text-primary, #F3F4F6)' }}>
                {monogramForTitle(item.title)}
              </strong>
              <span style={{ fontSize: 10.5, fontWeight: 700 }}>{consoleLabel}</span>
            </div>
          )}

          <span className="pm-emub-badge console">{consoleLabel}</span>

          {item.installed ? (
            <span className="pm-emub-badge installed">
              <Check size={10} strokeWidth={3} /> Installed
            </span>
          ) : null}

          {isInstalling ? (
            <div className="pm-emub-installing-overlay" role="status">
              <RefreshCw size={18} className="pm-emub-spin" />
              <span>Caching ROM &amp; Box Art…</span>
            </div>
          ) : null}
        </div>

        <div className="pm-emub-card-body">
          <h4 className="pm-emub-title" title={item.title}>
            {item.title}
          </h4>

          <div className="pm-emub-actions">
            {isInstalling ? (
              <span style={{ fontSize: 11.5, color: '#F59E0B', fontWeight: 700, width: '100%', textAlign: 'center' }}>
                Downloading…
              </span>
            ) : item.installed ? (
              isConfirming ? (
                <>
                  <button
                    type="button"
                    className="xploreos-pill-btn xploreos-pill-danger"
                    style={{ flex: 1, justifyContent: 'center', padding: '5px 8px', fontSize: 12 }}
                    disabled={isRemoving}
                    onClick={() => onConfirmRemove(item)}
                  >
                    {isRemoving ? 'Removing…' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    className="xploreos-pill-btn"
                    style={{ padding: '5px 8px', fontSize: 12 }}
                    disabled={isRemoving}
                    onClick={onCancelRemove}
                  >
                    Keep
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="xploreos-pill-btn xploreos-pill-danger"
                  style={{ flex: 1, justifyContent: 'center', padding: '5px 9px', fontSize: 12 }}
                  disabled={isRemoving}
                  onClick={() => onRequestRemove(slug)}
                >
                  <Trash2 size={12} /> Remove
                </button>
              )
            ) : (
              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-blue"
                style={{ flex: 1, justifyContent: 'center', padding: '5px 9px', fontSize: 12 }}
                onClick={() => onInstall(item)}
              >
                <Plus size={12} /> Add
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }
);

ParentEmuBrowserCard.displayName = 'ParentEmuBrowserCard';
