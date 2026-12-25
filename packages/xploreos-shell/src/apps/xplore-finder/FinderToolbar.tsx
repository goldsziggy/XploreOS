import React from 'react';
import type { DeskFileEntry, DeskFolder } from '@xploreos/shared';
import { ChevronLeft, ChevronRight, FolderPlus, Grid, List, Search, Send } from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';

export interface FinderToolbarProps {
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  currentFolder: DeskFolder;
  breadcrumbs: string[];
  onNavigate: (folder: DeskFolder, subpath: string) => void;
  primarySelected: DeskFileEntry | null;
  onTurnIn: (entry: DeskFileEntry) => void;
  onCreateFolder: () => void;
  viewMode: 'icons' | 'list';
  onToggleViewMode: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
}

export const FinderToolbar: React.FC<FinderToolbarProps> = ({
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  currentFolder,
  breadcrumbs,
  onNavigate,
  primarySelected,
  onTurnIn,
  onCreateFolder,
  viewMode,
  onToggleViewMode,
  searchQuery,
  onSearchChange,
}) => {
  return (
    <div
      className="xploreos-finder-toolbar"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 12px',
        background: 'var(--xplore-surface-elevated)',
        borderBottom: '1px solid var(--xplore-border-hairline)',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', gap: 4 }}>
        <button
          type="button"
          className="xploreos-pill-btn"
          aria-label="Back"
          disabled={!canGoBack}
          style={{ padding: '4px 7px' }}
          onClick={() => {
            uiSfx.clickThunk();
            onBack();
          }}
        >
          <ChevronLeft size={14} />
        </button>
        <button
          type="button"
          className="xploreos-pill-btn"
          aria-label="Forward"
          disabled={!canGoForward}
          style={{ padding: '4px 7px' }}
          onClick={() => {
            uiSfx.clickThunk();
            onForward();
          }}
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Clickable Subfolder Breadcrumbs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 600 }}>
        <button
          type="button"
          className="xploreos-menu-item"
          style={{
            padding: '3px 7px',
            color: breadcrumbs.length === 0 ? 'var(--xplore-text-primary)' : 'var(--xplore-text-muted)',
          }}
          onClick={() => onNavigate(currentFolder, '')}
        >
          {currentFolder}
        </button>
        {breadcrumbs.map((seg, i) => {
          const pathUpTo = breadcrumbs.slice(0, i + 1).join('/');
          return (
            <React.Fragment key={pathUpTo}>
              <ChevronRight size={12} color="var(--xplore-text-muted)" />
              <button
                type="button"
                className="xploreos-menu-item"
                style={{
                  padding: '3px 7px',
                  color: i === breadcrumbs.length - 1 ? 'var(--xplore-text-primary)' : 'var(--xplore-text-muted)',
                }}
                onClick={() => onNavigate(currentFolder, pathUpTo)}
              >
                {seg}
              </button>
            </React.Fragment>
          );
        })}
      </div>

      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
        {primarySelected && !primarySelected.isDirectory && primarySelected.folder !== 'Trash' && (
          <button
            type="button"
            data-testid="finder-turn-in-btn"
            className="xploreos-pill-btn xploreos-pill-green"
            style={{ padding: '4px 9px', fontSize: 12 }}
            onClick={() => {
              uiSfx.clickThunk();
              onTurnIn(primarySelected);
            }}
          >
            <Send size={12} /> Turn In
          </button>
        )}

        {currentFolder !== 'Trash' && (
          <button
            type="button"
            data-testid="finder-new-folder-btn"
            className="xploreos-pill-btn"
            style={{ padding: '4px 8px', fontSize: 12 }}
            title="New Folder"
            onClick={onCreateFolder}
          >
            <FolderPlus size={14} />
          </button>
        )}

        <button
          type="button"
          className="xploreos-pill-btn"
          aria-label="Toggle View"
          style={{ padding: '4px 8px' }}
          onClick={() => {
            uiSfx.clickThunk();
            onToggleViewMode();
          }}
        >
          {viewMode === 'icons' ? <List size={14} /> : <Grid size={14} />}
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '4px 9px',
            borderRadius: 8,
            background: 'var(--xplore-surface-input)',
            border: '1px solid var(--xplore-border-hairline)',
          }}
        >
          <Search size={13} color="var(--xplore-text-muted)" />
          <input
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search"
            style={{
              width: 92,
              border: 'none',
              background: 'transparent',
              color: 'var(--xplore-text-primary)',
              fontSize: 12.5,
              outline: 'none',
            }}
          />
        </div>
      </div>
    </div>
  );
};
