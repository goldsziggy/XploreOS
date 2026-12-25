import React from 'react';
import type { DeskFolder } from '@xploreos/shared';
import { Folder, GraduationCap, Image as ImageIcon, Monitor, Trash2 } from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';

const FAVORITE_FOLDERS: Array<{ id: DeskFolder; label: string }> = [
  { id: 'My Art', label: 'My Art' },
  { id: 'My Stories', label: 'Stories' },
  { id: 'School', label: 'School' },
  { id: 'Desktop', label: 'Desktop' },
  { id: 'Trash', label: 'Trash' },
];

function FolderSidebarIcon({ id, active }: { id: DeskFolder; active: boolean }) {
  const color = active ? 'var(--xplore-text-primary)' : 'var(--xplore-text-muted)';
  switch (id) {
    case 'My Art':
      return <ImageIcon size={15} color={color} />;
    case 'My Stories':
      return <Folder size={15} color={color} />;
    case 'School':
      return <GraduationCap size={15} color={color} />;
    case 'Desktop':
      return <Monitor size={15} color={color} />;
    case 'Trash':
      return <Trash2 size={15} color={color} />;
  }
}

export interface FinderSidebarProps {
  currentFolder: DeskFolder;
  trashDropActive: boolean;
  onSelectFolder: (folder: DeskFolder) => void;
  onTrashDragOver: (e: React.DragEvent) => void;
  onTrashDragLeave: () => void;
  onTrashDrop: (e: React.DragEvent) => void;
}

export const FinderSidebar: React.FC<FinderSidebarProps> = ({
  currentFolder,
  trashDropActive,
  onSelectFolder,
  onTrashDragOver,
  onTrashDragLeave,
  onTrashDrop,
}) => {
  return (
    <aside
      className="xploreos-finder-sidebar"
      style={{
        width: 152,
        flexShrink: 0,
        background: 'var(--xplore-surface-elevated)',
        borderRight: '1px solid var(--xplore-border-hairline)',
        padding: '12px 8px',
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--xplore-text-muted)', padding: '0 8px 6px' }}>
        Favorites
      </div>
      {FAVORITE_FOLDERS.map((item) => {
        const active = currentFolder === item.id;
        const isTrash = item.id === 'Trash';
        return (
          <button
            key={item.id}
            type="button"
            data-testid={`finder-sidebar-${item.id.toLowerCase().replace(/\s+/g, '-')}`}
            onClick={() => {
              uiSfx.clickThunk();
              onSelectFolder(item.id);
            }}
            onDragOver={isTrash ? onTrashDragOver : undefined}
            onDragLeave={isTrash ? onTrashDragLeave : undefined}
            onDrop={isTrash ? onTrashDrop : undefined}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              padding: '8px 10px',
              borderRadius: 9,
              border:
                isTrash && trashDropActive
                  ? '1px dashed var(--xplore-semantic-stop)'
                  : active
                    ? '1px solid var(--xplore-border-hairline)'
                    : '1px solid transparent',
              background: isTrash && trashDropActive
                ? 'rgba(239, 68, 68, 0.16)'
                : active
                  ? 'var(--xplore-surface-tile-hover)'
                  : 'transparent',
              color: active ? 'var(--xplore-text-primary)' : 'var(--xplore-text-secondary)',
              fontSize: 13.5,
              fontWeight: active ? 600 : 500,
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <FolderSidebarIcon id={item.id} active={active} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </aside>
  );
};
