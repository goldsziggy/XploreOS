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
    return <AppWindow size={24} strokeWidth={1.75} color="var(--xplore-accent-cyan)" />;
  }
  switch (entry.slug) {
    case 'finder':
      return <Folder size={24} strokeWidth={1.75} color="var(--xplore-text-primary)" />;
    case 'apps':
      return <LayoutGrid size={24} strokeWidth={1.75} color="var(--xplore-text-primary)" />;
    case 'writer':
      return <PenLine size={24} strokeWidth={1.75} color="var(--xplore-semantic-warn)" />;
    case 'mail':
      return <Mail size={24} strokeWidth={1.75} color="var(--xplore-text-primary)" />;
    case 'grokbot':
      return <Sparkles size={24} strokeWidth={1.75} color="var(--xplore-accent-cyan)" />;
    case 'telemetry':
      return <Monitor size={24} strokeWidth={1.75} color="var(--xplore-semantic-ok)" />;
    case 'personalize':
      return <Palette size={24} strokeWidth={1.75} color="var(--xplore-accent)" />;
    case 'active-game':
      return <Gamepad2 size={24} strokeWidth={1.75} color="var(--xplore-semantic-ok)" />;
    default:
      return <SlidersHorizontal size={24} strokeWidth={1.75} color="var(--xplore-text-primary)" />;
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
              <div className="xploreos-cmdtab-icon-box">{renderEntryIcon(entry)}</div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  maxWidth: 88,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  color: isActive ? 'var(--xplore-text-primary)' : 'var(--xplore-text-secondary)',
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
                    background: 'var(--xplore-surface-tile)',
                    border: '1px solid var(--xplore-border-hairline)',
                    color: entry.frozen
                      ? 'var(--xplore-semantic-warn)'
                      : entry.source === 'wayland'
                        ? 'var(--xplore-semantic-ok)'
                        : 'var(--xplore-text-muted)',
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
