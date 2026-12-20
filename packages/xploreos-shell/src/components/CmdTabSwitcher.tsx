import React from 'react';
import { AppWindow, Folder, Gamepad2, LayoutGrid, Mail, Monitor, Palette, PenLine, SlidersHorizontal, Sparkles } from 'lucide-react';
import { uiSfx } from '../utils/sound-fx';

export interface SwitcherEntry {
  id: string;
  source: 'builtin' | 'wayland';
  title: string;
  slug: string;
  minimized?: boolean;
  frozen?: boolean;
  workspace?: number;
}

function renderEntryIcon(entry: SwitcherEntry): React.ReactNode {
  if (entry.source === 'wayland') {
    return <AppWindow size={24} strokeWidth={1.75} color="#38BDF8" />;
  }
  switch (entry.slug) {
    case 'finder':
      return <Folder size={24} strokeWidth={1.75} color="#E5E7EB" />;
    case 'apps':
      return <LayoutGrid size={24} strokeWidth={1.75} color="#E5E7EB" />;
    case 'writer':
      return <PenLine size={24} strokeWidth={1.75} color="#F59E0B" />;
    case 'mail':
      return <Mail size={24} strokeWidth={1.75} color="#E5E7EB" />;
    case 'grokbot':
      return <Sparkles size={24} strokeWidth={1.75} color="#38BDF8" />;
    case 'telemetry':
      return <Monitor size={24} strokeWidth={1.75} color="#10B981" />;
    case 'personalize':
      return <Palette size={24} strokeWidth={1.75} color="#F59E0B" />;
    case 'active-game':
      return <Gamepad2 size={24} strokeWidth={1.75} color="#10B981" />;
    default:
      return <SlidersHorizontal size={24} strokeWidth={1.75} color="#E5E7EB" />;
  }
}

export const CmdTabSwitcher: React.FC<{
  open: boolean;
  entries: SwitcherEntry[];
  activeIndex: number;
  onSelect: (entry: SwitcherEntry) => void;
  onClose: () => void;
}> = ({ open, entries, activeIndex, onSelect, onClose }) => {
  if (!open || entries.length === 0) return null;

  return (
    <div
      data-testid="cmd-tab-switcher"
      className="xploreos-cmdtab-overlay"
      onClick={onClose}
      role="dialog"
      aria-label="App Switcher"
    >
      <div className="xploreos-cmdtab-bar" onClick={(e) => e.stopPropagation()}>
        {entries.map((entry, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={`${entry.source}:${entry.id}`}
              type="button"
              className={`xploreos-cmdtab-tile ${isActive ? 'active' : ''}`}
              onClick={() => {
                uiSfx.clickThunk();
                onSelect(entry);
              }}
            >
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 14,
                  background: isActive ? 'rgba(56, 189, 248, 0.16)' : 'rgba(34, 42, 56, 0.85)',
                  border: `1px solid ${isActive ? 'rgba(56, 189, 248, 0.55)' : 'rgba(255,255,255,0.12)'}`,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {renderEntryIcon(entry)}
              </div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  maxWidth: 88,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  color: isActive ? '#F3F4F6' : '#D1D5DB',
                }}
              >
                {entry.title}
              </div>
              {(entry.source === 'wayland' || entry.minimized || entry.frozen) && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    padding: '1px 6px',
                    borderRadius: 999,
                    background: entry.frozen
                      ? 'rgba(245, 158, 11, 0.2)'
                      : entry.source === 'wayland'
                        ? 'rgba(16, 185, 129, 0.18)'
                        : 'rgba(156, 163, 175, 0.18)',
                    color: entry.frozen ? '#FDE68A' : entry.source === 'wayland' ? '#6EE7B7' : '#D1D5DB',
                  }}
                >
                  {entry.frozen ? 'Paused' : entry.source === 'wayland' ? 'App' : 'Minimized'}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
