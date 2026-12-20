import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { uiSfx } from '../utils/sound-fx';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

export interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuItem[];
}

export const ContextMenu: React.FC<{
  menu: ContextMenuState | null;
  onClose: () => void;
}> = ({ menu, onClose }) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!menu) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const el = menuRef.current;
    const w = el?.offsetWidth ?? 210;
    const h = el?.offsetHeight ?? menu.items.length * 36 + 14;
    const left = Math.max(8, Math.min(menu.x, vw - w - 8));
    const top = Math.max(42, Math.min(menu.y, vh - h - 8));
    setPos({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [menu, onClose]);

  if (!menu || menu.items.length === 0) return null;

  const content = (
    <div
      ref={menuRef}
      role="menu"
      data-testid="xploreos-context-menu"
      className="xploreos-context-menu xploreos-save-sheet"
      style={{ left: pos.left, top: pos.top }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.items.map((item) => (
        <React.Fragment key={item.id}>
          {item.dividerBefore && <div className="xploreos-context-divider" />}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            className={`xploreos-context-item ${item.danger ? 'danger' : ''}`}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              onClose();
              item.onSelect();
            }}
            style={{ opacity: item.disabled ? 0.4 : 1 }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              {item.icon && <span style={{ display: 'inline-flex', opacity: 0.85 }}>{item.icon}</span>}
              <span>{item.label}</span>
            </span>
            {item.shortcut && (
              <span style={{ fontSize: 11, color: 'var(--xplore-text-muted)', fontFamily: 'var(--xplore-font-mono)' }}>
                {item.shortcut}
              </span>
            )}
          </button>
        </React.Fragment>
      ))}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
