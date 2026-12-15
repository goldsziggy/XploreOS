import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { DeskFileEntry, DeskFolder } from '@xploreos/shared';
import {
  fetchDeskDocContent,
  fetchDeskFiles,
  postTts,
  resolveLoopbackUrl,
  restoreDeskFile,
  speakBrowserTts,
  stopBrowserTts,
  trashDeskFile,
  turnInWork,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

const FAVORITE_FOLDERS: { id: DeskFolder; label: string; icon: string }[] = [
  { id: 'Desktop', label: 'Desktop', icon: '🖥️' },
  { id: 'My Stories', label: 'My Stories', icon: '📖' },
  { id: 'My Art', label: 'My Art', icon: '🎨' },
  { id: 'School', label: 'School', icon: '🎒' },
  { id: 'Trash', label: 'Trash', icon: '🗑️' },
];

export interface XploreFinderProps {
  initialFolder?: DeskFolder;
  folderRequestNonce?: number;
  preselectFileName?: string | null;
  focused: boolean;
  refreshNonce: number;
  onFolderChange?: (folder: DeskFolder) => void;
  onOpenDocument: (entry: DeskFileEntry, fullContent: string) => void;
  onFilesMutated: () => void;
  onNotify: (msg: string) => void;
}

export const XploreFinder: React.FC<XploreFinderProps> = ({
  initialFolder = 'My Stories',
  folderRequestNonce = 0,
  preselectFileName = null,
  focused,
  refreshNonce,
  onFolderChange,
  onOpenDocument,
  onFilesMutated,
  onNotify,
}) => {
  const [history, setHistory] = useState<DeskFolder[]>([initialFolder]);
  const [historyIdx, setHistoryIdx] = useState<number>(0);
  const currentFolder = history[historyIdx] ?? 'My Stories';

  const [allFiles, setAllFiles] = useState<DeskFileEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'icons' | 'list'>('icons');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [trashDropActive, setTrashDropActive] = useState<boolean>(false);

  // Quick Look state
  const [quickLookEntry, setQuickLookEntry] = useState<DeskFileEntry | null>(null);
  const [quickLookText, setQuickLookText] = useState<string>('');
  const [quickLookLoading, setQuickLookLoading] = useState<boolean>(false);

  const navigateTo = useCallback(
    (folder: DeskFolder) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        if (sliced[sliced.length - 1] === folder) return sliced;
        return [...sliced, folder];
      });
      setHistoryIdx((idx) => (history[idx] === folder ? idx : idx + 1));
      setSelectedKey(null);
      setQuickLookEntry(null);
      onFolderChange?.(folder);
    },
    [history, historyIdx, onFolderChange]
  );

  // Respond to external folder navigation requests (e.g. Desktop icons or Dock Trash)
  useEffect(() => {
    if (folderRequestNonce > 0) {
      navigateTo(initialFolder);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderRequestNonce, initialFolder]);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    const { files, offline } = await fetchDeskFiles();
    setAllFiles(files);
    setIsOffline(offline);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadFiles();
  }, [loadFiles, refreshNonce]);

  useEffect(() => {
    onFolderChange?.(currentFolder);
  }, [currentFolder, onFolderChange]);

  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const byFolder =
      currentFolder === 'Desktop'
        ? allFiles.filter((f) => f.folder !== 'Trash')
        : allFiles.filter((f) => f.folder === currentFolder);
    if (!q) return byFolder;
    return byFolder.filter(
      (f) => f.name.toLowerCase().includes(q) || (f.previewText ?? '').toLowerCase().includes(q)
    );
  }, [allFiles, currentFolder, searchQuery]);

  // Preselect a file when jumped to from Spotlight
  useEffect(() => {
    if (!preselectFileName) return;
    const match = allFiles.find((f) => f.name.toLowerCase() === preselectFileName.toLowerCase());
    if (match) {
      setSelectedKey(`${match.folder}/${match.name}`);
    }
  }, [preselectFileName, allFiles]);

  const selectedEntry = useMemo(
    () => visibleFiles.find((f) => `${f.folder}/${f.name}` === selectedKey) ?? null,
    [visibleFiles, selectedKey]
  );

  const openQuickLook = useCallback(async (entry: DeskFileEntry) => {
    uiSfx.clickThunk();
    setQuickLookEntry(entry);
    if (entry.extension === '.DOC') {
      setQuickLookLoading(true);
      const text = await fetchDeskDocContent(entry.folder, entry.name, entry.previewText);
      setQuickLookText(text || entry.previewText || '(Empty story page)');
      setQuickLookLoading(false);
    } else {
      setQuickLookText('');
    }
  }, []);

  const closeQuickLook = useCallback(() => {
    stopBrowserTts();
    setQuickLookEntry(null);
  }, []);

  // Keyboard listener for macOS Quick Look (Spacebar & Escape)
  useEffect(() => {
    if (!focused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isTyping) return;

      if (e.code === 'Space') {
        if (quickLookEntry) {
          e.preventDefault();
          e.stopPropagation();
          closeQuickLook();
        } else if (selectedEntry) {
          e.preventDefault();
          e.stopPropagation();
          openQuickLook(selectedEntry);
        }
      } else if (e.key === 'Escape' && quickLookEntry) {
        e.preventDefault();
        e.stopPropagation();
        closeQuickLook();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [focused, quickLookEntry, selectedEntry, openQuickLook, closeQuickLook]);

  const handleOpenEntry = async (entry: DeskFileEntry) => {
    uiSfx.clickThunk();
    if (entry.extension === '.DOC') {
      const content = await fetchDeskDocContent(entry.folder, entry.name, entry.previewText);
      onOpenDocument(entry, content || entry.previewText || '');
    } else {
      openQuickLook(entry);
    }
  };

  const handleMoveToTrash = async (entry: DeskFileEntry) => {
    if (entry.folder === 'Trash') return;
    uiSfx.clickThunk();
    const res = await trashDeskFile(entry.folder, entry.name);
    if (res.ok) {
      await loadFiles();
      onFilesMutated();
    } else {
      // Graceful offline update
      setAllFiles((prev) =>
        prev.map((f) => (f.folder === entry.folder && f.name === entry.name ? { ...f, folder: 'Trash' } : f))
      );
    }
    setSelectedKey(null);
    setQuickLookEntry(null);
    onNotify(`🗑️ Moved ${entry.name} to Trash (30-day safe backup kept!)`);
  };

  const handleRestore = async (entry: DeskFileEntry) => {
    if (entry.folder !== 'Trash') return;
    uiSfx.clickThunk();
    const targetFolder: DeskFolder = entry.extension === '.PNG' ? 'My Art' : 'My Stories';
    const res = await restoreDeskFile(entry.name, targetFolder);
    if (res.ok) {
      await loadFiles();
      onFilesMutated();
    } else {
      setAllFiles((prev) =>
        prev.map((f) => (f.folder === 'Trash' && f.name === entry.name ? { ...f, folder: targetFolder } : f))
      );
    }
    setSelectedKey(null);
    setQuickLookEntry(null);
    onNotify(`♻️ Restored ${entry.name} back to ${targetFolder}!`);
  };

  const handleDragStart = (e: React.DragEvent, entry: DeskFileEntry) => {
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('application/x-xploreos-file', JSON.stringify({ folder: entry.folder, name: entry.name }));
    if (entry.extension === '.PNG') {
      const artUrl = resolveLoopbackUrl(entry.previewImageUrl ?? `/desk-media/${encodeURIComponent(entry.folder)}/${encodeURIComponent(entry.name)}`);
      e.dataTransfer.setData('text/xploreos-art-url', artUrl);
    }
  };

  const handleTrashSidebarDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setTrashDropActive(false);
    const raw = e.dataTransfer.getData('application/x-xploreos-file');
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { folder: DeskFolder; name: string };
      const match = allFiles.find((f) => f.folder === parsed.folder && f.name === parsed.name);
      if (match) await handleMoveToTrash(match);
    } catch {
      // ignore invalid drag payload
    }
  };

  const triggerQuickLookReadAloud = () => {
    if (!quickLookEntry) return;
    uiSfx.clickThunk();
    const speech =
      quickLookEntry.extension === '.DOC'
        ? quickLookText || quickLookEntry.previewText || quickLookEntry.name
        : `Artwork ${quickLookEntry.name.replace(/\.png$/i, '')} in ${quickLookEntry.folder}`;
    speakBrowserTts(speech);
    postTts(speech);
  };

  const goBack = () => {
    if (historyIdx <= 0) return;
    uiSfx.clickThunk();
    setHistoryIdx((i) => i - 1);
    setSelectedKey(null);
    setQuickLookEntry(null);
  };

  const goForward = () => {
    if (historyIdx >= history.length - 1) return;
    uiSfx.clickThunk();
    setHistoryIdx((i) => i + 1);
    setSelectedKey(null);
    setQuickLookEntry(null);
  };

  return (
    <div
      data-testid="xplore-finder"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: '#FDF6E2',
        color: '#4A2B0B',
        position: 'relative',
      }}
    >
      {/* Top Finder Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 12px',
          background: 'linear-gradient(180deg, #FAE9BF 0%, #F2D799 100%)',
          borderBottom: '2px solid #D1A451',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', gap: 5 }}>
          <button
            className="xploreos-pill-btn"
            aria-label="Back"
            disabled={historyIdx <= 0}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={goBack}
            style={{ padding: '4px 10px', fontSize: 14 }}
          >
            ◀
          </button>
          <button
            className="xploreos-pill-btn"
            aria-label="Forward"
            disabled={historyIdx >= history.length - 1}
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={goForward}
            style={{ padding: '4px 10px', fontSize: 14 }}
          >
            ▶
          </button>
        </div>

        <span
          style={{
            fontWeight: 900,
            fontSize: 15,
            padding: '4px 12px',
            borderRadius: 10,
            background: '#FFFDF6',
            border: '2px solid #C8963E',
          }}
        >
          {currentFolder.toUpperCase()}
        </span>

        {/* Icon / List View Toggle */}
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            className="xploreos-pill-btn"
            aria-label="Icon View"
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              setViewMode('icons');
            }}
            style={{
              padding: '4px 10px',
              fontSize: 13,
              background: viewMode === 'icons' ? 'linear-gradient(180deg, #FFE082, #E8B243)' : undefined,
            }}
          >
            ⊞ Icons
          </button>
          <button
            className="xploreos-pill-btn"
            aria-label="List View"
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              setViewMode('list');
            }}
            style={{
              padding: '4px 10px',
              fontSize: 13,
              background: viewMode === 'list' ? 'linear-gradient(180deg, #FFE082, #E8B243)' : undefined,
            }}
          >
            ☰ List
          </button>
        </div>

        {/* Contextual Actions */}
        {selectedEntry && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button
              className="xploreos-pill-btn xploreos-pill-blue"
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => openQuickLook(selectedEntry)}
              title="Quick Look (Spacebar)"
              style={{ padding: '4px 10px', fontSize: 13 }}
            >
              👁️ Quick Look
            </button>
            {selectedEntry.folder !== 'Trash' ? (
              <button
                type="button"
                data-testid="finder-turn-in-btn"
                className="xploreos-pill-btn xploreos-pill-green"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  const tool = selectedEntry.extension === '.PNG' ? 'paint' : 'story-writer';
                  void turnInWork({
                    tool,
                    title: selectedEntry.name.replace(/\.(DOC|PNG)$/i, ''),
                    subject: tool === 'paint' ? 'science' : 'writing',
                    folder: selectedEntry.folder,
                    filename: selectedEntry.name,
                  }).then((result) => onNotify(result.ok ? `📬 Turned in ${selectedEntry.name}` : result.error ?? 'Could not turn that in'));
                }}
                style={{ padding: '4px 10px', fontSize: 13 }}
              >
                📬 Turn in
              </button>
            ) : null}
            {selectedEntry.extension === '.DOC' && (
              <button
                className="xploreos-pill-btn xploreos-pill-green"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => handleOpenEntry(selectedEntry)}
                style={{ padding: '4px 10px', fontSize: 13 }}
              >
                ✏️ Open
              </button>
            )}
            {currentFolder === 'Trash' ? (
              <button
                className="xploreos-pill-btn xploreos-pill-green"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => handleRestore(selectedEntry)}
                style={{ padding: '4px 10px', fontSize: 13 }}
              >
                ♻️ Restore
              </button>
            ) : (
              <button
                className="xploreos-pill-btn xploreos-pill-danger"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => handleMoveToTrash(selectedEntry)}
                style={{ padding: '4px 10px', fontSize: 13 }}
              >
                🗑️ Move to Trash
              </button>
            )}
          </div>
        )}

        {/* Inline Finder Search */}
        <div
          style={{
            marginLeft: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            background: '#FFFDF7',
            border: '2px solid #C8963E',
            borderRadius: 10,
            padding: '3px 9px',
          }}
        >
          <span style={{ fontSize: 13 }}>🔍</span>
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            style={{
              width: 110,
              border: 'none',
              background: 'transparent',
              outline: 'none',
              fontWeight: 700,
              fontSize: 13,
              color: '#4A2B0B',
            }}
          />
        </div>
      </div>

      {/* Main Split: Sidebar + Content */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        {/* Left Favorites Sidebar */}
        <aside
          style={{
            width: 162,
            flexShrink: 0,
            background: 'linear-gradient(180deg, #F8EAC3 0%, #F1DCAA 100%)',
            borderRight: '2px solid #D1A451',
            padding: '10px 8px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 900, color: '#8A5D20', padding: '2px 8px 6px', letterSpacing: 0.6 }}>
            FAVORITES
          </div>
          {FAVORITE_FOLDERS.map((item) => {
            const isActive = currentFolder === item.id;
            const isTrash = item.id === 'Trash';
            const folderCount =
              item.id === 'Desktop'
                ? allFiles.filter((f) => f.folder !== 'Trash').length
                : allFiles.filter((f) => f.folder === item.id).length;

            return (
              <button
                key={item.id}
                className="xploreos-menu-item"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  navigateTo(item.id);
                }}
                onDragOver={
                  isTrash
                    ? (e) => {
                        e.preventDefault();
                        setTrashDropActive(true);
                      }
                    : undefined
                }
                onDragLeave={isTrash ? () => setTrashDropActive(false) : undefined}
                onDrop={isTrash ? handleTrashSidebarDrop : undefined}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: 11,
                  border:
                    isTrash && trashDropActive
                      ? '2px dashed #EF4444'
                      : isActive
                        ? '2px solid #C8963E'
                        : '2px solid transparent',
                  background:
                    isTrash && trashDropActive
                      ? '#FEE2E2'
                      : isActive
                        ? 'linear-gradient(180deg, #FFF5CC, #EFC86E)'
                        : 'transparent',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}>
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 900,
                    padding: '1px 6px',
                    borderRadius: 999,
                    background: isActive ? '#FFFDF7' : 'rgba(138,93,32,0.14)',
                    color: '#6C4211',
                  }}
                >
                  {folderCount}
                </span>
              </button>
            );
          })}

          {isOffline && (
            <div
              style={{
                marginTop: 'auto',
                fontSize: 11,
                fontWeight: 800,
                color: '#8C5918',
                background: '#FFF8E3',
                border: '1px solid #D5A243',
                borderRadius: 10,
                padding: '6px 8px',
              }}
            >
              Offline preview mode
            </div>
          )}
        </aside>

        {/* File Canvas */}
        <div
          onClick={() => setSelectedKey(null)}
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'auto',
            padding: 14,
            background: '#FFFBF0',
          }}
        >
          {/* Desktop Folder Shortcuts Row */}
          {currentFolder === 'Desktop' && !searchQuery && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 900, color: '#8A5D20', marginBottom: 8 }}>MY DESK FOLDERS</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {(['My Stories', 'My Art', 'School'] as DeskFolder[]).map((folderName) => (
                  <button
                    key={folderName}
                    className="xploreos-finder-card"
                    onClick={(e) => {
                      e.stopPropagation();
                      uiSfx.clickThunk();
                      navigateTo(folderName);
                    }}
                    onMouseEnter={() => uiSfx.hoverPop()}
                    style={{ width: 120, padding: '10px 8px', borderColor: '#DFC285' }}
                  >
                    <span style={{ fontSize: 34 }}>
                      {folderName === 'My Stories' ? '📖' : folderName === 'My Art' ? '🎨' : '🎒'}
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 900, color: '#4A2B0B' }}>{folderName}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <div style={{ padding: 28, textAlign: 'center', fontWeight: 800, color: '#8A5D20' }}>
              Opening My Desk...
            </div>
          ) : visibleFiles.length === 0 ? (
            <div
              style={{
                padding: 32,
                textAlign: 'center',
                border: '2px dashed #D7B46E',
                borderRadius: 16,
                background: '#FFFDF7',
                color: '#7A501C',
              }}
            >
              <div style={{ fontSize: 38, marginBottom: 8 }}>{currentFolder === 'Trash' ? '✨' : '📂'}</div>
              <div style={{ fontWeight: 900, fontSize: 16 }}>
                {currentFolder === 'Trash' ? 'Trash is squeaky clean!' : `Nothing in ${currentFolder} yet!`}
              </div>
              <div style={{ fontSize: 13, marginTop: 4 }}>
                {currentFolder === 'Trash'
                  ? 'Items moved to Trash stay safe for 30 days so you can always restore them.'
                  : 'Save a story in Story Writer or draw art to see it right here!'}
              </div>
            </div>
          ) : viewMode === 'icons' ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(136px, 1fr))',
                gap: 12,
              }}
            >
              {visibleFiles.map((entry) => {
                const key = `${entry.folder}/${entry.name}`;
                const isSelected = selectedKey === key;
                const imgSrc = entry.previewImageUrl ? resolveLoopbackUrl(entry.previewImageUrl) : '';
                return (
                  <button
                    key={key}
                    data-testid={`finder-item-${entry.name}`}
                    className={`xploreos-finder-card ${isSelected ? 'selected' : ''}`}
                    draggable
                    onDragStart={(e) => handleDragStart(e, entry)}
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={(e) => {
                      e.stopPropagation();
                      uiSfx.clickThunk();
                      setSelectedKey(key);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleOpenEntry(entry);
                    }}
                    title={
                      entry.extension === '.PNG'
                        ? 'Drag onto Story Writer or press Space for Quick Look'
                        : 'Double-click to open in Story Writer or press Space for Quick Look'
                    }
                  >
                    {entry.extension === '.PNG' ? (
                      <div
                        style={{
                          width: 104,
                          height: 86,
                          borderRadius: 10,
                          overflow: 'hidden',
                          border: '3px solid #FFFDF7',
                          boxShadow: '0 3px 10px rgba(74, 43, 11, 0.22)',
                          background: '#E8F3FF',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={entry.name}
                            draggable={false}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <span style={{ fontSize: 38 }}>🎨</span>
                        )}
                      </div>
                    ) : (
                      <div
                        style={{
                          width: 96,
                          height: 86,
                          borderRadius: '8px 18px 8px 8px',
                          border: '2px solid #A8C4E0',
                          background: 'repeating-linear-gradient(#FFFFFF, #FFFFFF 14px, #D7E7F8 15px)',
                          boxShadow: '0 3px 8px rgba(74, 43, 11, 0.16)',
                          padding: '8px 8px 6px',
                          textAlign: 'left',
                          overflow: 'hidden',
                          position: 'relative',
                        }}
                      >
                        <div style={{ fontSize: 10, fontWeight: 900, color: '#2B4C7E', marginBottom: 3 }}>
                          📝 STORY
                        </div>
                        <div
                          style={{
                            fontSize: 10,
                            lineHeight: '13px',
                            color: '#4A3820',
                            display: '-webkit-box',
                            WebkitLineClamp: 4,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {entry.previewText ?? 'Double-click to read your story!'}
                        </div>
                      </div>
                    )}
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 900,
                        color: '#3F2309',
                        wordBreak: 'break-word',
                        textAlign: 'center',
                      }}
                    >
                      {entry.name}
                    </div>
                    {currentFolder === 'Desktop' && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          color: '#875A1D',
                          background: '#F6E4B7',
                          padding: '1px 6px',
                          borderRadius: 6,
                        }}
                      >
                        {entry.folder}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {visibleFiles.map((entry) => {
                const key = `${entry.folder}/${entry.name}`;
                const isSelected = selectedKey === key;
                const imgSrc = entry.previewImageUrl ? resolveLoopbackUrl(entry.previewImageUrl) : '';
                return (
                  <div
                    key={key}
                    data-testid={`finder-item-${entry.name}`}
                    draggable
                    onDragStart={(e) => handleDragStart(e, entry)}
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={(e) => {
                      e.stopPropagation();
                      uiSfx.clickThunk();
                      setSelectedKey(key);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleOpenEntry(entry);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 12px',
                      borderRadius: 12,
                      cursor: 'pointer',
                      border: isSelected ? '2px solid #C88A1E' : '2px solid #EAD29A',
                      background: isSelected ? '#FFF1B8' : '#FFFDF7',
                    }}
                  >
                    {entry.extension === '.PNG' && imgSrc ? (
                      <img
                        src={imgSrc}
                        alt={entry.name}
                        draggable={false}
                        style={{ width: 34, height: 34, borderRadius: 8, objectFit: 'cover', border: '1px solid #C8963E' }}
                      />
                    ) : (
                      <span style={{ fontSize: 24 }}>{entry.extension === '.DOC' ? '📄' : '🎨'}</span>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 900, fontSize: 14 }}>{entry.name}</div>
                      <div
                        style={{
                          fontSize: 12,
                          color: '#7B5422',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {entry.extension === '.DOC' ? (entry.previewText ?? 'Story Document') : `Drawing in ${entry.folder}`}
                      </div>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 800, color: '#8A5D20' }}>
                      {Math.max(1, Math.round(entry.sizeBytes / 1024))} KB
                    </span>
                    <button
                      className="xploreos-pill-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        openQuickLook(entry);
                      }}
                      style={{ padding: '3px 8px', fontSize: 12 }}
                    >
                      👁️
                    </button>
                    {currentFolder === 'Trash' ? (
                      <button
                        className="xploreos-pill-btn xploreos-pill-green"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRestore(entry);
                        }}
                        style={{ padding: '3px 9px', fontSize: 12 }}
                      >
                        ♻️ Restore
                      </button>
                    ) : (
                      <button
                        className="xploreos-pill-btn xploreos-pill-danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveToTrash(entry);
                        }}
                        style={{ padding: '3px 9px', fontSize: 12 }}
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Breadcrumb Bar */}
      <div
        style={{
          height: 34,
          flexShrink: 0,
          background: 'linear-gradient(180deg, #F6E2B3 0%, #EBD094 100%)',
          borderTop: '2px solid #D1A451',
          padding: '0 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 12,
          fontWeight: 800,
          color: '#5C3811',
        }}
      >
        <span>📁 My Desk - {currentFolder}</span>
        <span style={{ color: '#7D511B' }}>
          {selectedEntry
            ? 'Press Space for Quick Look • Drag art to Story Writer or Trash'
            : `${visibleFiles.length} item${visibleFiles.length === 1 ? '' : 's'}`}
        </span>
      </div>

      {/* macOS Quick Look Overlay (Spacebar) */}
      {quickLookEntry && (
        <div
          data-testid="quick-look-modal"
          onClick={closeQuickLook}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(42, 24, 6, 0.56)',
            backdropFilter: 'blur(4px)',
            display: 'grid',
            placeItems: 'center',
            padding: 18,
            zIndex: 40,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="xploreos-save-sheet"
            style={{
              width: '100%',
              maxWidth: 520,
              maxHeight: '92%',
              background: '#FFFDF6',
              border: '4px solid #C8963E',
              borderRadius: 20,
              boxShadow: '0 22px 48px rgba(36, 18, 4, 0.45)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                background: 'linear-gradient(180deg, #F8DF9D, #E6BA60)',
                borderBottom: '2px solid #C8963E',
              }}
            >
              <div style={{ fontWeight: 900, fontSize: 15 }}>
                👁️ Quick Look — {quickLookEntry.name}
              </div>
              <button
                className="xploreos-pill-btn"
                onClick={() => {
                  uiSfx.clickThunk();
                  closeQuickLook();
                }}
                style={{ padding: '2px 10px', fontSize: 13 }}
              >
                ✕ Space / Esc
              </button>
            </div>

            <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
              {quickLookEntry.extension === '.PNG' ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                  <img
                    src={resolveLoopbackUrl(quickLookEntry.previewImageUrl)}
                    alt={quickLookEntry.name}
                    style={{
                      maxWidth: '100%',
                      maxHeight: 270,
                      borderRadius: 14,
                      border: '4px solid #DFB154',
                      boxShadow: '0 8px 20px rgba(60,34,8,0.2)',
                    }}
                  />
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#7D511B' }}>
                    Saved in My Desk - {quickLookEntry.folder}
                  </div>
                </div>
              ) : quickLookLoading ? (
                <div style={{ padding: 24, textAlign: 'center', fontWeight: 800 }}>Loading story...</div>
              ) : (
                <div
                  style={{
                    background: 'repeating-linear-gradient(#FFFDF8, #FFFDF8 30px, #CFE2F5 31px, #CFE2F5 32px)',
                    border: '2px solid #D5B87A',
                    borderRadius: 12,
                    padding: '14px 18px 14px 36px',
                    position: 'relative',
                    whiteSpace: 'pre-wrap',
                    fontSize: 16,
                    lineHeight: '32px',
                    fontWeight: 700,
                    color: '#2B1B0E',
                    minHeight: 160,
                  }}
                >
                  <div style={{ position: 'absolute', left: 24, top: 0, bottom: 0, width: 2, background: '#F29B9B' }} />
                  {quickLookText}
                </div>
              )}
            </div>

            <div
              style={{
                display: 'flex',
                gap: 8,
                justifyContent: 'space-between',
                padding: '10px 14px',
                background: '#FAF0D4',
                borderTop: '2px solid #D8B46A',
              }}
            >
              <button
                className="xploreos-pill-btn xploreos-pill-blue"
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={triggerQuickLookReadAloud}
              >
                🔊 Read Aloud
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                {quickLookEntry.extension === '.DOC' && (
                  <button
                    className="xploreos-pill-btn xploreos-pill-green"
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => {
                      const target = quickLookEntry;
                      const txt = quickLookText;
                      closeQuickLook();
                      onOpenDocument(target, txt);
                    }}
                  >
                    ✏️ Open in Story Writer
                  </button>
                )}
                {quickLookEntry.folder === 'Trash' ? (
                  <button
                    className="xploreos-pill-btn xploreos-pill-green"
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => handleRestore(quickLookEntry)}
                  >
                    ♻️ Restore
                  </button>
                ) : (
                  <button
                    className="xploreos-pill-btn xploreos-pill-danger"
                    onMouseEnter={() => uiSfx.hoverPop()}
                    onClick={() => handleMoveToTrash(quickLookEntry)}
                  >
                    🗑️ Trash
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
