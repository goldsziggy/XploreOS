import React, { useId } from 'react';
import type { VisualTheme } from '@xploreos/shared';
import { uiSfx } from '../utils/sound-fx';

/** Theme-adaptive geometric Ask Sparky emblem (Zero spinning animation — 60fps i915 Retina native!) */
export const SparkyEmblemSvg: React.FC<{ size?: number; visualTheme?: VisualTheme }> = ({
  size = 30,
  visualTheme = 'obsidian',
}) => {
  const uid = useId().replace(/:/g, '');

  if (visualTheme === 'toybox') {
    // Mock 18: Cheerful smiling geometric sun-star emblem with cyan/butter rings & bold navy ink outline
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <circle cx="32" cy="32" r="29" stroke="#FEF08A" strokeWidth="3.2" />
        <circle cx="32" cy="32" r="24.5" stroke="#38BDF8" strokeWidth="3.2" fill="#E0F7FF" />
        <path
          d="M32 10.5L36.2 17.5L44.2 15.8L43.5 23.8L51 27.6L46.4 34.4L49.5 42L41.6 43.2L39.6 51L32 47.4L24.4 51L22.4 43.2L14.5 42L17.6 34.4L13 27.6L20.5 23.8L19.8 15.8L27.8 17.5L32 10.5Z"
          fill="#FDE047"
          stroke="#1E293B"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="32" r="12.5" fill="#FDE047" stroke="#1E293B" strokeWidth="1.9" />
        <circle cx="27.5" cy="30.2" r="1.8" fill="#1E293B" />
        <circle cx="36.5" cy="30.2" r="1.8" fill="#1E293B" />
        <circle cx="24.5" cy="33.5" r="1.6" fill="#FB923C" opacity="0.65" />
        <circle cx="39.5" cy="33.5" r="1.6" fill="#FB923C" opacity="0.65" />
        <path
          d="M27.8 34.5C29 36.8 35 36.8 36.2 34.5"
          stroke="#1E293B"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (visualTheme === 'fieldcraft') {
    // Mock 19: Crisp botanical brass-and-sage compass-rose emblem
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <circle cx="32" cy="32" r="26.5" fill="#8B9D82" stroke="#1C2A24" strokeWidth="1.8" />
        <circle cx="32" cy="32" r="22" fill="#F7F4EC" stroke="#1C2A24" strokeWidth="1.4" />
        <path
          d="M32 11.5V15M32 49V52.5M11.5 32H15M49 32H52.5"
          stroke="#1C2A24"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d="M19.5 19.5L32 27.5L44.5 19.5L36.5 32L44.5 44.5L32 36.5L19.5 44.5L27.5 32L19.5 19.5Z"
          fill="#7D9478"
          stroke="#1C2A24"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M32 8L36.2 27.8L56 32L36.2 36.2L32 56L27.8 36.2L8 32L27.8 27.8L32 8Z"
          fill="#DFB668"
          stroke="#1C2A24"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M32 8L36.2 27.8L32 32V8Z" fill="#B67B28" />
        <path d="M56 32L36.2 36.2L32 32H56Z" fill="#B67B28" />
        <path d="M32 56L27.8 36.2L32 32V56Z" fill="#B67B28" />
        <path d="M8 32L27.8 27.8L32 32H8Z" fill="#B67B28" />
        <circle cx="32" cy="32" r="3.2" fill="#F7F4EC" stroke="#1C2A24" strokeWidth="1.4" />
      </svg>
    );
  }

  if (visualTheme === 'maker') {
    // Mock 20: Cobalt-blue orbital rings + Signal Orange central four-point spark emblem
    return (
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path
          d="M12.5 23.5A21.5 21.5 0 0 1 46 15.2"
          stroke="#2563EB"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <path
          d="M51.5 40.5A21.5 21.5 0 0 1 18 48.8"
          stroke="#2563EB"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <circle cx="51.2" cy="24.5" r="3.4" fill="#2563EB" />
        <circle cx="12.8" cy="39.5" r="3.4" fill="#2563EB" />
        <circle cx="32" cy="32" r="14.5" stroke="#FF5A1F" strokeWidth="3.2" />
        <path
          d="M32 22.5L34.7 29.3L41.5 32L34.7 34.7L32 41.5L29.3 34.7L22.5 32L29.3 29.3L32 22.5Z"
          fill="#FF5A1F"
        />
      </svg>
    );
  }

  // Obsidian default (Mock 14): Calm luminous dual-ring cyan-amber geometric star mark
  const gradA = `sparkyCyanAmber-${uid}`;
  const gradB = `sparkyAmberCyan-${uid}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradA} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="52%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id={gradB} x1="56" y1="10" x2="10" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>
      <ellipse cx="32" cy="32" rx="22" ry="18" transform="rotate(-18 32 32)" stroke={`url(#${gradA})`} strokeWidth="2.2" opacity="0.88" />
      <ellipse cx="32" cy="32" rx="22" ry="18" transform="rotate(24 32 32)" stroke={`url(#${gradB})`} strokeWidth="1.8" opacity="0.72" />
      <circle cx="32" cy="32" r="14" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
      <path
        d="M32 21.5L34.3 29.7L42.5 32L34.3 34.3L32 42.5L29.7 34.3L21.5 32L29.7 29.7L32 21.5Z"
        fill="#F3F4F6"
      />
    </svg>
  );
};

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
        <circle cx="28" cy="21" r="6" style={{ fill: 'var(--desk-hd-body)', ...strokeStyle }} />
        <circle cx="28" cy="21" r="2" style={{ fill: 'var(--desk-hd-slot)' }} />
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
