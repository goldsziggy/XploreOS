import React from 'react';
import { uiSfx } from '../utils/sound-fx';

/** Calm luminous dual-ring geometric star emblem for Ask Sparky (Zero spinning animation!) */
export const SparkyEmblemSvg: React.FC<{ size?: number }> = ({ size = 30 }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="sparkyRingCyanAmber" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38BDF8" />
        <stop offset="52%" stopColor="#94A3B8" />
        <stop offset="100%" stopColor="#F59E0B" />
      </linearGradient>
      <linearGradient id="sparkyRingAmberCyan" x1="56" y1="10" x2="10" y2="54" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F59E0B" />
        <stop offset="100%" stopColor="#38BDF8" />
      </linearGradient>
    </defs>
    <ellipse cx="32" cy="32" rx="22" ry="18" transform="rotate(-18 32 32)" stroke="url(#sparkyRingCyanAmber)" strokeWidth="2.2" opacity="0.88" />
    <ellipse cx="32" cy="32" rx="22" ry="18" transform="rotate(24 32 32)" stroke="url(#sparkyRingAmberCyan)" strokeWidth="1.8" opacity="0.72" />
    <circle cx="32" cy="32" r="14" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
    <path
      d="M32 21.5L34.3 29.7L42.5 32L34.3 34.3L32 42.5L29.7 34.3L21.5 32L29.7 29.7L32 21.5Z"
      fill="#F3F4F6"
    />
  </svg>
);

export type DesktopIconKind = 'hd' | 'stories' | 'art' | 'games';

const DesktopVectorArt: React.FC<{ kind: DesktopIconKind }> = ({ kind }) => {
  if (kind === 'hd') {
    return (
      <svg width="52" height="52" viewBox="0 0 56 56" fill="none" aria-hidden="true">
        <path d="M12 31L18 11H38L44 31H12Z" fill="url(#hdTop)" stroke="rgba(255,255,255,0.2)" strokeWidth="1.2" />
        <rect x="10" y="30" width="36" height="15" rx="4" fill="#1E2533" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
        <rect x="14" y="36" width="16" height="3" rx="1.5" fill="rgba(255,255,255,0.22)" />
        <circle cx="39" cy="37.5" r="2.2" fill="#10B981" />
        <defs>
          <linearGradient id="hdTop" x1="28" y1="11" x2="28" y2="31" gradientUnits="userSpaceOnUse">
            <stop stopColor="#4B5563" />
            <stop offset="1" stopColor="#263042" />
          </linearGradient>
        </defs>
      </svg>
    );
  }
  if (kind === 'stories') {
    return (
      <svg width="52" height="52" viewBox="0 0 56 56" fill="none" aria-hidden="true">
        <path d="M8 15C8 12.8 9.8 11 12 11H22L26 16H44C46.2 16 48 17.8 48 20V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V15Z" fill="#232C3C" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" />
        <rect x="13" y="18" width="30" height="7" rx="2" fill="#E5C07B" opacity="0.9" />
        <path d="M8 22H48V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V22Z" fill="url(#folderGrad)" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" />
        <path d="M19 30H37M19 35H32" stroke="rgba(245, 198, 110, 0.72)" strokeWidth="2" strokeLinecap="round" />
        <defs>
          <linearGradient id="folderGrad" x1="28" y1="22" x2="28" y2="45" gradientUnits="userSpaceOnUse">
            <stop stopColor="#323E54" />
            <stop offset="1" stopColor="#1B2230" />
          </linearGradient>
        </defs>
      </svg>
    );
  }
  if (kind === 'art') {
    return (
      <svg width="52" height="52" viewBox="0 0 56 56" fill="none" aria-hidden="true">
        <path d="M8 15C8 12.8 9.8 11 12 11H22L26 16H44C46.2 16 48 17.8 48 20V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V15Z" fill="#232C3C" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" />
        <path d="M8 21H48V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V21Z" fill="url(#artFolderGrad)" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" />
        <path d="M34 26L23 37C21.5 38.5 19.5 39 18.5 38C17.5 37 18 35 19.5 33.5L30.5 22.5L34 26Z" fill="#F3C677" />
        <circle cx="35.5" cy="24.5" r="2.2" fill="#38BDF8" />
        <defs>
          <linearGradient id="artFolderGrad" x1="28" y1="21" x2="28" y2="45" gradientUnits="userSpaceOnUse">
            <stop stopColor="#323E54" />
            <stop offset="1" stopColor="#1B2230" />
          </linearGradient>
        </defs>
      </svg>
    );
  }
  return (
    <svg width="52" height="52" viewBox="0 0 56 56" fill="none" aria-hidden="true">
      <path d="M8 15C8 12.8 9.8 11 12 11H22L26 16H44C46.2 16 48 17.8 48 20V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V15Z" fill="#232C3C" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" />
      <path d="M8 21H48V41C48 43.2 46.2 45 44 45H12C9.8 45 8 43.2 8 41V21Z" fill="url(#gamesFolderGrad)" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" />
      <rect x="17" y="27" width="22" height="12" rx="6" fill="#E5C07B" opacity="0.92" />
      <path d="M23 31V35M21 33H25" stroke="#18202C" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="32" cy="32" r="1.3" fill="#18202C" />
      <circle cx="35" cy="34" r="1.3" fill="#18202C" />
      <defs>
        <linearGradient id="gamesFolderGrad" x1="28" y1="21" x2="28" y2="45" gradientUnits="userSpaceOnUse">
          <stop stopColor="#323E54" />
          <stop offset="1" stopColor="#1B2230" />
        </linearGradient>
      </defs>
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
      <span
        data-testid={`dock-badge-${label.toLowerCase()}`}
        style={{
          position: 'absolute',
          top: -4,
          right: -4,
          background: '#EF4444',
          color: '#fff',
          border: '1.5px solid #0E1117',
          borderRadius: 999,
          minWidth: 19,
          height: 19,
          padding: '0 5px',
          fontSize: 11,
          fontWeight: 700,
          display: 'grid',
          placeItems: 'center',
        }}
      >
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
