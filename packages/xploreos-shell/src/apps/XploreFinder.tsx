import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { DeskFileEntry, DeskFolder } from '@xploreos/shared';
import type { ContextMenuState } from '../components/ContextMenu';
import {
  createDeskFolder,
  duplicateDeskEntry,
  fetchDeskDocContent,
  fetchDeskFileInfo,
  fetchDeskFiles,
  renameDeskEntry,
  resolveLoopbackUrl,
  restoreDeskFile,
  stopAllSpeech,
  trashDeskFile,
  turnInWork,
  type DeskFileInfo,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import { FinderToolbar } from './xplore-finder/FinderToolbar';
import { FinderSidebar } from './xplore-finder/FinderSidebar';
import { FinderFileGrid, finderEntryKey } from './xplore-finder/FinderFileGrid';
import {
  FinderInspector,
  buildCanvasContextMenu,
  buildEntryContextMenu,
} from './xplore-finder/FinderInspector';

interface LocationNode {
  folder: DeskFolder;
  subpath: string;
}

export interface XploreFinderProps {
  initialFolder?: DeskFolder;
  folderRequestNonce?: number;
  preselectFileName?: string | null;
  focused: boolean;
  refreshNonce: number;
  onFolderChange?: (folder: DeskFolder) => void;
  onOpenDocument: (entry: DeskFileEntry, fullContent: string) => void;
  onOpenPdf?: (entry: DeskFileEntry) => void;
  onFilesMutated: () => void;
  onNotify: (msg: string) => void;
}

export const XploreFinder: React.FC<XploreFinderProps> = React.memo(({
  initialFolder = 'My Art',
  folderRequestNonce = 0,
  preselectFileName = null,
  focused,
  refreshNonce,
  onFolderChange,
  onOpenDocument,
  onOpenPdf,
  onFilesMutated,
  onNotify,
}) => {
  const [history, setHistory] = useState<LocationNode[]>([{ folder: initialFolder, subpath: '' }]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const currentLoc = history[historyIdx] ?? { folder: 'My Art', subpath: '' };
  const currentFolder = currentLoc.folder;
  const currentSubpath = currentLoc.subpath;

  const [entries, setEntries] = useState<DeskFileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'icons' | 'list'>('icons');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [trashDropActive, setTrashDropActive] = useState(false);

  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [infoEntry, setInfoEntry] = useState<DeskFileInfo | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const [quickLookEntry, setQuickLookEntry] = useState<DeskFileEntry | null>(null);
  const [quickLookText, setQuickLookText] = useState('');
  const [quickLookLoading, setQuickLookLoading] = useState(false);

  const navigateTo = useCallback(
    (folder: DeskFolder, subpath = '') => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        const top = sliced[sliced.length - 1];
        if (top && top.folder === folder && top.subpath === subpath) return sliced;
        return [...sliced, { folder, subpath }];
      });
      setHistoryIdx((idx) => {
        const top = history[idx];
        return top && top.folder === folder && top.subpath === subpath ? idx : idx + 1;
      });
      setSelectedKeys([]);
      setRenamingKey(null);
      setQuickLookEntry(null);
      setInfoEntry(null);
      onFolderChange?.(folder);
    },
    [history, historyIdx, onFolderChange]
  );

  useEffect(() => {
    if (folderRequestNonce > 0) navigateTo(initialFolder, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderRequestNonce, initialFolder]);

  const loadFiles = useCallback(async () => {
    setLoading(true);
    const { files } = await fetchDeskFiles(currentFolder === 'Desktop' ? undefined : currentFolder, currentSubpath);
    setEntries(files);
    setLoading(false);
  }, [currentFolder, currentSubpath]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles, refreshNonce]);

  useEffect(() => {
    onFolderChange?.(currentFolder);
  }, [currentFolder, onFolderChange]);

  const visibleFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list =
      currentFolder === 'Desktop'
        ? entries.filter((f) => f.folder !== 'Trash')
        : entries.filter((f) => f.folder === currentFolder && (f.subpath ?? '') === currentSubpath);
    const sorted = [...list].sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    if (!q) return sorted;
    return sorted.filter(
      (f) => f.name.toLowerCase().includes(q) || (f.previewText ?? '').toLowerCase().includes(q)
    );
  }, [currentFolder, currentSubpath, entries, searchQuery]);

  useEffect(() => {
    if (!preselectFileName) return;
    const match = visibleFiles.find((f) => f.name.toLowerCase() === preselectFileName.toLowerCase());
    if (match) setSelectedKeys([finderEntryKey(match)]);
  }, [preselectFileName, visibleFiles]);

  const primarySelected = useMemo(
    () => visibleFiles.find((f) => selectedKeys.includes(finderEntryKey(f))) ?? null,
    [selectedKeys, visibleFiles]
  );

  const openQuickLook = useCallback(async (entry: DeskFileEntry) => {
    if (entry.isDirectory || entry.extension === 'DIR') return;
    uiSfx.clickThunk();
    setQuickLookEntry(entry);
    if (entry.extension === '.DOC') {
      setQuickLookLoading(true);
      const text = await fetchDeskDocContent(entry.folder, entry.name, entry.previewText, entry.subpath);
      setQuickLookText(text || entry.previewText || '(Empty story)');
      setQuickLookLoading(false);
    } else {
      setQuickLookText('');
    }
  }, []);

  const closeQuickLook = useCallback(() => {
    stopAllSpeech();
    setQuickLookEntry(null);
  }, []);

  const handleOpenEntry = useCallback(
    async (entry: DeskFileEntry) => {
      uiSfx.clickThunk();
      if (entry.isDirectory || entry.extension === 'DIR') {
        const nextSub = entry.subpath ? `${entry.subpath}/${entry.name}` : entry.name;
        navigateTo(entry.folder, nextSub);
        return;
      }
      if (entry.extension === '.PDF' || /\.pdf$/i.test(entry.name)) {
        if (onOpenPdf) onOpenPdf(entry);
        else void openQuickLook(entry);
        return;
      }
      if (entry.extension === '.DOC' || entry.extension === '.DECK') {
        const content = await fetchDeskDocContent(entry.folder, entry.name, entry.previewText, entry.subpath);
        onOpenDocument(entry, content || entry.previewText || '');
      } else {
        void openQuickLook(entry);
      }
    },
    [navigateTo, onOpenDocument, onOpenPdf, openQuickLook]
  );

  const handleCreateFolder = useCallback(async () => {
    const targetFolder: DeskFolder = currentFolder === 'Desktop' || currentFolder === 'Trash' ? 'My Stories' : currentFolder;
    const baseName = 'New Folder';
    let candidate = baseName;
    let suffix = 2;
    while (visibleFiles.some((f) => f.name.toLowerCase() === candidate.toLowerCase())) {
      candidate = `${baseName} ${suffix++}`;
    }
    const res = await createDeskFolder(targetFolder, candidate, currentSubpath);
    if (res.ok) {
      await loadFiles();
      onFilesMutated();
    } else if (res.offline) {
      const localDir: DeskFileEntry = {
        name: candidate,
        folder: targetFolder,
        subpath: currentSubpath,
        isDirectory: true,
        extension: 'DIR',
        sizeBytes: 0,
        updatedAt: new Date().toISOString(),
      };
      setEntries((prev) => [localDir, ...prev]);
    }
    const newKey = `${targetFolder}/${currentSubpath}/${candidate}`;
    setSelectedKeys([newKey]);
    setRenamingKey(newKey);
    setRenameDraft(candidate);
    onNotify(`Created folder "${candidate}"`);
  }, [currentFolder, currentSubpath, loadFiles, onFilesMutated, onNotify, visibleFiles]);

  const startInlineRename = useCallback((entry: DeskFileEntry) => {
    const key = finderEntryKey(entry);
    setSelectedKeys([key]);
    setRenamingKey(key);
    setRenameDraft(entry.name);
  }, []);

  const commitInlineRename = useCallback(
    async (entry: DeskFileEntry) => {
      const nextName = renameDraft.trim();
      setRenamingKey(null);
      if (!nextName || nextName === entry.name) return;
      const res = await renameDeskEntry(entry.folder, entry.name, nextName, entry.subpath);
      if (res.ok) {
        await loadFiles();
        onFilesMutated();
        onNotify(`Renamed to ${res.name ?? nextName}`);
      } else if (res.offline) {
        setEntries((prev) =>
          prev.map((f) => (finderEntryKey(f) === finderEntryKey(entry) ? { ...f, name: nextName } : f))
        );
        onNotify(`Renamed to ${nextName}`);
      } else {
        uiSfx.lockedRattle();
        onNotify(res.error ?? 'Could not rename item.');
      }
    },
    [loadFiles, onFilesMutated, onNotify, renameDraft]
  );

  const handleDuplicate = useCallback(
    async (entry: DeskFileEntry) => {
      const res = await duplicateDeskEntry(entry.folder, entry.name, entry.subpath);
      if (res.ok) {
        await loadFiles();
        onFilesMutated();
        onNotify(`Duplicated ${entry.name}`);
      } else if (res.offline) {
        const copyName = entry.name.replace(/(\.[^.]+)?$/, ' copy$1');
        setEntries((prev) => [...prev, { ...entry, name: copyName }]);
        onNotify(`Duplicated ${entry.name}`);
      }
    },
    [loadFiles, onFilesMutated, onNotify]
  );

  const handleGetInfo = useCallback(async (entry: DeskFileEntry) => {
    const remote = await fetchDeskFileInfo(entry.folder, entry.name, entry.subpath);
    setInfoEntry(
      remote ?? {
        name: entry.name,
        folder: entry.folder,
        subpath: entry.subpath,
        isDirectory: entry.isDirectory,
        extension: entry.extension,
        sizeBytes: entry.sizeBytes,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        childCount: entry.childCount,
      }
    );
  }, []);

  const handleMoveToTrash = useCallback(
    async (entry: DeskFileEntry) => {
      if (entry.folder === 'Trash') return;
      uiSfx.clickThunk();
      const res = await trashDeskFile(entry.folder, entry.name, entry.subpath);
      if (res.ok) {
        await loadFiles();
        onFilesMutated();
      } else {
        setEntries((prev) => prev.filter((f) => finderEntryKey(f) !== finderEntryKey(entry)));
      }
      setSelectedKeys([]);
      setQuickLookEntry(null);
      onNotify(`Moved ${entry.name} to Trash`);
    },
    [loadFiles, onFilesMutated, onNotify]
  );

  const handleRestore = useCallback(
    async (entry: DeskFileEntry) => {
      if (entry.folder !== 'Trash') return;
      uiSfx.clickThunk();
      const targetFolder: DeskFolder =
        entry.extension === '.PNG' ? 'My Art' : entry.extension === '.PDF' ? 'School' : 'My Stories';
      const res = await restoreDeskFile(entry.name, targetFolder);
      if (res.ok) {
        await loadFiles();
        onFilesMutated();
      } else {
        setEntries((prev) => prev.filter((f) => finderEntryKey(f) !== finderEntryKey(entry)));
      }
      setSelectedKeys([]);
      setQuickLookEntry(null);
      onNotify(`Put ${entry.name} back in ${targetFolder}`);
    },
    [loadFiles, onFilesMutated, onNotify]
  );

  const handleTurnIn = useCallback(
    (entry: DeskFileEntry) => {
      const tool =
        entry.extension === '.PNG'
          ? 'paint'
          : entry.extension === '.PDF'
            ? 'xplore-preview'
            : 'story-writer';
      void turnInWork({
        tool,
        title: entry.name.replace(/\.(DOC|PNG|PDF)$/i, ''),
        subject: tool === 'paint' ? 'science' : tool === 'xplore-preview' ? 'math' : 'writing',
        folder: entry.folder,
        filename: entry.name,
      }).then((res) => onNotify(res.ok ? `Turned in ${entry.name}` : res.error ?? 'Could not turn in'));
    },
    [onNotify]
  );

  useEffect(() => {
    if (!focused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;

      if (e.key === 'Escape') {
        if (quickLookEntry) { e.preventDefault(); closeQuickLook(); }
        else if (infoEntry) { e.preventDefault(); setInfoEntry(null); }
        else if (contextMenu) setContextMenu(null);
        return;
      }
      if (e.code === 'Space') {
        if (quickLookEntry) { e.preventDefault(); closeQuickLook(); }
        else if (primarySelected && !primarySelected.isDirectory) { e.preventDefault(); void openQuickLook(primarySelected); }
        return;
      }
      if (visibleFiles.length === 0) return;

      if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        const curIdx = primarySelected
          ? visibleFiles.findIndex((f) => finderEntryKey(f) === finderEntryKey(primarySelected))
          : -1;
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = curIdx < 0 ? 0 : (curIdx + step + visibleFiles.length) % visibleFiles.length;
        setSelectedKeys([finderEntryKey(visibleFiles[nextIdx])]);
        return;
      }
      if (e.key === 'Enter' && primarySelected) {
        e.preventDefault();
        void handleOpenEntry(primarySelected);
      } else if ((e.key === 'Backspace' || e.key === 'Delete') && primarySelected && currentFolder !== 'Trash') {
        e.preventDefault();
        void handleMoveToTrash(primarySelected);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeQuickLook, contextMenu, currentFolder, focused, handleMoveToTrash, handleOpenEntry, infoEntry, openQuickLook, primarySelected, quickLookEntry, visibleFiles]);

  const handleDragStart = (e: React.DragEvent, entry: DeskFileEntry) => {
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData(
      'application/x-xploreos-file',
      JSON.stringify({ folder: entry.folder, subpath: entry.subpath ?? '', name: entry.name })
    );
    if (entry.extension === '.PNG') {
      const artUrl = resolveLoopbackUrl(
        entry.previewImageUrl ??
          `/desk-media/${encodeURIComponent(entry.folder)}/${entry.subpath ? `${entry.subpath}/` : ''}${encodeURIComponent(entry.name)}`
      );
      e.dataTransfer.setData('text/xploreos-art-url', artUrl);
      e.dataTransfer.setData('text/xploreos-art-name', entry.name);
    }
  };

  const handleTrashDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setTrashDropActive(false);
    const raw = e.dataTransfer.getData('application/x-xploreos-file');
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as { folder: DeskFolder; subpath?: string; name: string };
      const match = entries.find((f) => f.folder === parsed.folder && f.name === parsed.name);
      if (match) await handleMoveToTrash(match);
    } catch {
      // ignore
    }
  };

  const openEntryContextMenu = (e: React.MouseEvent, entry: DeskFileEntry) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedKeys([finderEntryKey(entry)]);
    setContextMenu(
      buildEntryContextMenu(e.clientX, e.clientY, entry, {
        onOpen: (item) => void handleOpenEntry(item),
        onQuickLook: (item) => void openQuickLook(item),
        onRename: startInlineRename,
        onDuplicate: (item) => void handleDuplicate(item),
        onGetInfo: (item) => void handleGetInfo(item),
        onCreateFolder: () => void handleCreateFolder(),
        onRestore: (item) => void handleRestore(item),
        onTrash: (item) => void handleMoveToTrash(item),
      })
    );
  };

  const openCanvasContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu(
      buildCanvasContextMenu(e.clientX, e.clientY, viewMode, {
        onCreateFolder: () => void handleCreateFolder(),
        onToggleViewMode: () => setViewMode((v) => (v === 'icons' ? 'list' : 'icons')),
      })
    );
  };

  const breadcrumbs = currentSubpath ? currentSubpath.split('/').filter(Boolean) : [];

  return (
    <div
      data-testid="xplore-finder"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--xplore-surface-window)',
        color: 'var(--xplore-text-primary)',
        position: 'relative',
      }}
    >
      <FinderToolbar
        canGoBack={historyIdx > 0}
        canGoForward={historyIdx < history.length - 1}
        onBack={() => setHistoryIdx((i) => Math.max(0, i - 1))}
        onForward={() => setHistoryIdx((i) => Math.min(history.length - 1, i + 1))}
        currentFolder={currentFolder}
        breadcrumbs={breadcrumbs}
        onNavigate={navigateTo}
        primarySelected={primarySelected}
        onTurnIn={handleTurnIn}
        onCreateFolder={() => void handleCreateFolder()}
        viewMode={viewMode}
        onToggleViewMode={() => setViewMode((m) => (m === 'icons' ? 'list' : 'icons'))}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />

      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <FinderSidebar
          currentFolder={currentFolder}
          trashDropActive={trashDropActive}
          onSelectFolder={(folder) => navigateTo(folder, '')}
          onTrashDragOver={(e) => {
            e.preventDefault();
            setTrashDropActive(true);
          }}
          onTrashDragLeave={() => setTrashDropActive(false)}
          onTrashDrop={(e) => void handleTrashDrop(e)}
        />

        <FinderFileGrid
          loading={loading}
          currentFolder={currentFolder}
          viewMode={viewMode}
          visibleFiles={visibleFiles}
          selectedKeys={selectedKeys}
          renamingKey={renamingKey}
          renameDraft={renameDraft}
          onCanvasContextMenu={openCanvasContextMenu}
          onSelectKeys={setSelectedKeys}
          onClearContextMenu={() => setContextMenu(null)}
          onDragStart={handleDragStart}
          onOpenEntry={(entry) => void handleOpenEntry(entry)}
          onEntryContextMenu={openEntryContextMenu}
          onRenameDraftChange={setRenameDraft}
          onCommitRename={(entry) => void commitInlineRename(entry)}
          onCancelRename={() => setRenamingKey(null)}
        />
      </div>

      <FinderInspector
        contextMenu={contextMenu}
        onCloseContextMenu={() => setContextMenu(null)}
        infoEntry={infoEntry}
        onCloseInfo={() => setInfoEntry(null)}
        quickLookEntry={quickLookEntry}
        quickLookText={quickLookText}
        quickLookLoading={quickLookLoading}
        onCloseQuickLook={closeQuickLook}
        onOpenDocument={onOpenDocument}
        onOpenPdf={onOpenPdf}
      />
    </div>
  );
});

XploreFinder.displayName = 'XploreFinder';
