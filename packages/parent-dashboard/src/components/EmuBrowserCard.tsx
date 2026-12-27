import React, { useState } from 'react';
import type { EmuBrowserCatalogItem } from '@xploreos/shared';
import { Check, Disc3, Gamepad2, Play, Plus, RefreshCw, SlidersHorizontal, Trash2 } from 'lucide-react';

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

export interface EmuBrowserCardProps {
  item: EmuBrowserCatalogItem;
  installedSlug: string;
  shortConsole: string;
  coverSrc: string | null;
  connected: boolean;
  isInstalling: boolean;
  isBusy: boolean;
  isConfirmingRemove: boolean;
  onInstall: (item: EmuBrowserCatalogItem) => void;
  onOpenOptions: (item: EmuBrowserCatalogItem) => void;
  onLaunch: (item: EmuBrowserCatalogItem) => void;
  onRequestRemove: (slug: string) => void;
  onConfirmRemove: (item: EmuBrowserCatalogItem) => void;
  onCancelRemove: () => void;
}

export const EmuBrowserCard: React.FC<EmuBrowserCardProps> = React.memo(
  ({
    item,
    installedSlug,
    shortConsole,
    coverSrc,
    connected,
    isInstalling,
    isBusy,
    isConfirmingRemove,
    onInstall,
    onOpenOptions,
    onLaunch,
    onRequestRemove,
    onConfirmRemove,
    onCancelRemove,
  }) => {
    const [coverFailed, setCoverFailed] = useState(false);

    return (
      <article
        className={`emub-card ${item.installed ? 'is-installed' : ''} ${isInstalling ? 'is-installing' : ''}`}
        data-testid={`emub-card-${item.slug}`}
      >
        <div className="emub-poster">
          {coverSrc && !coverFailed ? (
            <img
              src={coverSrc}
              alt={item.title}
              loading="lazy"
              decoding="async"
              onError={() => setCoverFailed(true)}
            />
          ) : (
            <div className="emub-poster-fallback" aria-hidden="true">
              {item.mediaType === 'cd-jewel' ? <Disc3 size={28} /> : <Gamepad2 size={28} />}
              <span className="emub-poster-monogram">{monogramForTitle(item.title)}</span>
              <span className="emub-poster-fallback-sub">{shortConsole}</span>
            </div>
          )}

          <span className="emub-badge emub-badge-console">{shortConsole}</span>

          {item.installed && (
            <span className="emub-badge emub-badge-installed">
              <Check size={10} strokeWidth={3} /> Installed
            </span>
          )}

          {isInstalling && (
            <div className="emub-installing-overlay" role="status" aria-live="polite">
              <RefreshCw size={18} className="spin" />
              <span>Caching ROM &amp; Box Art…</span>
            </div>
          )}
        </div>

        <div className="emub-card-body">
          <h3 className="emub-card-title" title={item.title}>
            {item.title}
          </h3>

          {isInstalling ? (
            <div className="emub-installing-bar" aria-label="Installing offline">
              <span className="emub-installing-text">Downloading ROM…</span>
            </div>
          ) : item.installed ? (
            <div className="emub-card-actions">
              {isConfirmingRemove ? (
                <>
                  <button
                    type="button"
                    className="btn btn-crimson btn-xs emub-btn-grow"
                    disabled={isBusy}
                    onClick={() => onConfirmRemove(item)}
                  >
                    {isBusy ? 'Removing…' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    disabled={isBusy}
                    onClick={onCancelRemove}
                  >
                    Keep
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-emerald btn-xs emub-btn-grow"
                    data-testid={`emub-launch-${item.slug}`}
                    disabled={!connected || isBusy}
                    onClick={() => onLaunch(item)}
                  >
                    <Play size={11} fill="currentColor" /> Launch
                  </button>
                  <button
                    type="button"
                    className="btn btn-crimson-ghost btn-xs emub-icon-only"
                    data-testid={`emub-remove-${item.slug}`}
                    disabled={!connected || isBusy}
                    aria-label={`Remove ${item.title}`}
                    title={`Remove ${item.title}`}
                    onClick={() => onRequestRemove(installedSlug)}
                  >
                    <Trash2 size={12} />
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="emub-card-actions">
              <button
                type="button"
                className="btn btn-blue btn-xs emub-btn-grow"
                data-testid={`emub-add-${item.slug}`}
                disabled={!connected || isInstalling}
                onClick={() => onInstall(item)}
              >
                <Plus size={12} strokeWidth={2.5} /> Add
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-xs emub-icon-only"
                data-testid={`emub-options-${item.slug}`}
                disabled={!connected || isInstalling}
                aria-label={`Customize rule for ${item.title}`}
                title="Customize Play / Learn / Create rule & coins"
                onClick={() => onOpenOptions(item)}
              >
                <SlidersHorizontal size={12} />
              </button>
            </div>
          )}
        </div>
      </article>
    );
  }
);

EmuBrowserCard.displayName = 'EmuBrowserCard';
