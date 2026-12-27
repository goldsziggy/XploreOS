import React from 'react';
import type { VisualTheme } from '@xploreos/shared';
import { uiSfx } from '../utils/sound-fx';
import { XploreLogo } from './XploreLogo';

/** Official Compass AI ring emblem (Zero spinning animation — 60fps i915 Retina native!) */
export const CompassEmblemSvg: React.FC<{ size?: number; visualTheme?: VisualTheme }> = ({
  size = 30,
  visualTheme,
}) => <XploreLogo variant="compass" visualTheme={visualTheme} size={size} alt="" />;

/** @deprecated Use CompassEmblemSvg or <XploreLogo variant="compass" />. */
export const SparkyEmblemSvg = CompassEmblemSvg;

export type DesktopIconKind = 'hd' | 'stories' | 'art' | 'games';

const DesktopVectorArt: React.FC<{ kind: DesktopIconKind }> = ({ kind }) => {
  const strokeStyle = {
    stroke: 'var(--desk-stroke)',
    strokeWidth: 'var(--desk-stroke-w)',
  } as React.CSSProperties;

  if (kind === 'hd') {
    return (
      <svg width="52" height="52" viewBox="0 0 56 56" fill="none" aria-hidden="true">
        <path
          d="M12 31L18 11H38L44 31H12Z"
          style={{ fill: 'var(--desk-hd-top)', ...strokeStyle }}
          strokeLinejoin="round"
        />
        <circle cx="28" cy="21" r="7.5" style={{ fill: 'var(--desk-hd-body)', ...strokeStyle }} />
        <image href="/assets/branding/xploreos-mark.svg" x="21.5" y="14.5" width="13" height="13" />
        <rect
          x="10"
          y="30"
          width="36"
          height="15"
          rx="4"
          style={{ fill: 'var(--desk-hd-body)', ...strokeStyle }}
        />
        <rect x="14" y="36" width="16" height="3" rx="1.5" style={{ fill: 'var(--desk-hd-slot)' }} />
        <circle cx="39" cy="37.5" r="2.3" style={{ fill: 'var(--desk-hd-led)' }} />
      </svg>
    );
  }
  if (kind === 'stories') {
    return (
      <svg width="52" height="52" viewBox="0 0 56 56" fill="none" aria-hidden="true">
        <path
          d="M8 15C8 12.8 9.8 11 12 11H22L26 16H44C46.2 16 48 17.8 48 20V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V15Z"
          style={{ fill: 'var(--desk-stories-back)', ...strokeStyle }}
          strokeLinejoin="round"
        />
        <rect x="13" y="18" width="30" height="7" rx="2" style={{ fill: 'var(--desk-stories-accent)' }} />
        <path
          d="M8 22H48V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V22Z"
          style={{ fill: 'var(--desk-stories-front)', ...strokeStyle }}
          strokeLinejoin="round"
        />
        <path
          d="M19 30H37M19 35H32"
          style={{ stroke: 'var(--desk-stories-line)' }}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (kind === 'art') {
    return (
      <svg width="52" height="52" viewBox="0 0 56 56" fill="none" aria-hidden="true">
        <path
          d="M8 15C8 12.8 9.8 11 12 11H22L26 16H44C46.2 16 48 17.8 48 20V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V15Z"
          style={{ fill: 'var(--desk-art-back)', ...strokeStyle }}
          strokeLinejoin="round"
        />
        <path
          d="M8 21H48V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V21Z"
          style={{ fill: 'var(--desk-art-front)', ...strokeStyle }}
          strokeLinejoin="round"
        />
        <path
          d="M34 26L23 37C21.5 38.5 19.5 39 18.5 38C17.5 37 18 35 19.5 33.5L30.5 22.5L34 26Z"
          style={{ fill: 'var(--desk-art-accent)', stroke: 'var(--desk-stroke)', strokeWidth: '1.2px' }}
          strokeLinejoin="round"
        />
        <circle cx="35.5" cy="24.5" r="2.4" style={{ fill: 'var(--desk-art-dot)' }} />
      </svg>
    );
  }
  return (
    <svg width="52" height="52" viewBox="0 0 56 56" fill="none" aria-hidden="true">
      <path
        d="M8 15C8 12.8 9.8 11 12 11H22L26 16H44C46.2 16 48 17.8 48 20V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V15Z"
        style={{ fill: 'var(--desk-games-back)', ...strokeStyle }}
        strokeLinejoin="round"
      />
      <path
        d="M8 21H48V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V21Z"
        style={{ fill: 'var(--desk-games-front)', ...strokeStyle }}
        strokeLinejoin="round"
      />
      <rect
        x="17"
        y="27"
        width="22"
        height="12"
        rx="6"
        style={{ fill: 'var(--desk-games-pad)', stroke: 'var(--desk-stroke)', strokeWidth: '1.2px' }}
      />
      <path
        d="M23 31V35M21 33H25"
        style={{ stroke: 'var(--desk-games-detail)' }}
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <circle cx="32" cy="32" r="1.4" style={{ fill: 'var(--desk-games-detail)' }} />
      <circle cx="35" cy="34" r="1.4" style={{ fill: 'var(--desk-games-detail)' }} />
    </svg>
  );
};

export const TactileDockIcon: React.FC<{
  label: string;
  testId?: string;
  icon: React.ReactNode;
  running: boolean;
  minimized?: boolean;
  frozen?: boolean;
  isNeighbor: boolean;
  badgeCount?: number;
  isDropTarget?: boolean;
  extraClassName?: string;
  onHoverChange: (hovering: boolean) => void;
  onClick: () => void;
  onDragOver?: (e: React.DragEvent<HTMLButtonElement>) => void;
  onDragLeave?: (e: React.DragEvent<HTMLButtonElement>) => void;
  onDrop?: (e: React.DragEvent<HTMLButtonElement>) => void;
}> = ({
  label,
  testId,
  icon,
  running,
  minimized = false,
  frozen = false,
  isNeighbor,
  badgeCount,
  isDropTarget = false,
  extraClassName,
  onHoverChange,
  onClick,
  onDragOver,
  onDragLeave,
  onDrop,
}) => (
  <button
    type="button"
    data-testid={testId ?? `dock-icon-${label.toLowerCase().replace(/\s+/g, '-')}`}
    className={`xploreos-dock-btn ${isNeighbor ? 'dock-neighbor' : ''} ${isDropTarget ? 'drop-target-active' : ''} ${extraClassName ?? ''}`}
    aria-label={label}
    title={label}
    onMouseEnter={() => {
      uiSfx.hoverPop();
      onHoverChange(true);
    }}
    onMouseLeave={() => onHoverChange(false)}
    onClick={() => {
      uiSfx.clickThunk();
      onClick();
    }}
    onDragOver={onDragOver}
    onDragLeave={onDragLeave}
    onDrop={onDrop}
  >
    <span className="dock-tooltip">{isDropTarget ? `Drop to ${label}` : label}</span>
    <span className="dock-tile">{icon}</span>
    {badgeCount && badgeCount > 0 ? (
      <span data-testid={`dock-badge-${label.toLowerCase()}`} className="xploreos-dock-badge">
        {badgeCount}
      </span>
    ) : null}
    <span
      className={`xploreos-dock-dot ${frozen ? 'frozen' : running ? (minimized ? 'minimized' : 'running') : ''}`}
    />
  </button>
);

export const TactileDesktopIcon: React.FC<{
  label: string;
  kind: DesktopIconKind;
  selected: boolean;
  iconRef?: (el: HTMLButtonElement | null) => void;
  onSelect: (e: React.MouseEvent) => void;
  onOpen: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}> = ({ label, kind, selected, iconRef, onSelect, onOpen, onContextMenu }) => (
  <button
    ref={iconRef}
    type="button"
    data-desktop-icon={label}
    data-testid={`desktop-icon-${label.toLowerCase().replace(/\s+/g, '-')}`}
    className={`xploreos-desktop-icon ${selected ? 'selected' : ''}`}
    onMouseEnter={() => uiSfx.hoverPop()}
    onClick={(e) => {
      e.stopPropagation();
      uiSfx.clickThunk();
      onSelect(e);
    }}
    onDoubleClick={(e) => {
      e.stopPropagation();
      uiSfx.clickThunk();
      onOpen();
    }}
    onContextMenu={onContextMenu}
  >
    <DesktopVectorArt kind={kind} />
    <span>{label}</span>
  </button>
);
