import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist';
import type { DeskFileEntry, DeskFolder } from '@xploreos/shared';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  GraduationCap,
  Grid,
  Image as ImageIcon,
  Info,
  List,
  Monitor,
  Pencil,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { ContextMenu, type ContextMenuState } from '../components/ContextMenu';
import {
  AGENT_HTTP,
  agentFetch,
  createDeskFolder,
  duplicateDeskEntry,
  fetchDeskDocContent,
  fetchDeskFileInfo,
  fetchDeskFiles,
  renameDeskEntry,
  resolveLoopbackUrl,
  restoreDeskFile,
  speakText,
  stopAllSpeech,
  trashDeskFile,
  turnInWork,
  type DeskFileInfo,
} from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';

const QuickLookPdfPreview: React.FC<{ entry: DeskFileEntry }> = ({ entry }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [totalPages, setTotalPages] = useState<number>(1);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;
    let renderTask: RenderTask | null = null;

    setStatus('loading');
    void (async () => {
      try {
        const params = new URLSearchParams({
          folder: entry.folder,
          name: entry.name,
          subpath: entry.subpath ?? '',
        });
        const res = await agentFetch(`${AGENT_HTTP}/api/kid/files/binary?${params.toString()}`);
        if (!res.ok) throw new Error('Could not fetch PDF');
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (cancelled) return;

        loadingTask = pdfjsLib.getDocument({ data: bytes });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;
        setTotalPages(pdfDoc.numPages);

        const page = await pdfDoc.getPage(1);
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;

        const baseVp = page.getViewport({ scale: 1 });
        const scale = Math.min(1.4, 420 / Math.max(1, baseVp.width));
        const vp = page.getViewport({ scale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(vp.width * dpr);
        canvas.height = Math.floor(vp.height * dpr);
        canvas.style.width = `${Math.round(vp.width)}px`;
        canvas.style.height = `${Math.round(vp.height)}px`;

        renderTask = page.render({
          canvas,
          viewport: vp,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          background: '#FAF7F0',
        });
        await renderTask.promise;
        if (!cancelled) setStatus('ready');
      } catch {
        if (!cancelled) setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore
      }
      if (loadingTask) void loadingTask.destroy();
    };
  }, [entry.folder, entry.name, entry.subpath]);

  return (
    <div className="xpv-quicklook-pdf-wrap" data-testid="quicklook-pdf-preview">
      {status === 'loading' && (
        <div style={{ textAlign: 'center', color: 'var(--xplore-text-muted)', padding: 24 }}>
          Rendering page 1…
        </div>
      )}
      {status === 'error' && (
        <div style={{ textAlign: 'center', color: 'var(--xplore-text-muted)', padding: 24 }}>
          Could not render PDF preview. Open in XplorePreview to view.
        </div>
      )}
      <canvas
        ref={canvasRef}
        className="xpv-quicklook-pdf-canvas"
        style={{ display: status === 'error' ? 'none' : 'block' }}
      />
      {status === 'ready' && (
        <div style={{ fontSize: 12, color: 'var(--xplore-text-muted)', fontWeight: 600 }}>
          Page 1 of {totalPages}
        </div>
      )}
    </div>
  );
};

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

  // Inline rename, Get Info, New Folder & Context Menu state
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [infoEntry, setInfoEntry] = useState<DeskFileInfo | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  // Quick Look state
  const [quickLookEntry, setQuickLookEntry] = useState<DeskFileEntry | null>(null);
  const [quickLookText, setQuickLookText] = useState('');
  const [quickLookLoading, setQuickLookLoading] = useState(false);

  // Rubber-band marquee selection
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const marqueeOriginRef = useRef<{ x: number; y: number } | null>(null);
  const marqueeRafRef = useRef<number | null>(null);
  const marqueePointRef = useRef<{ clientX: number; clientY: number } | null>(null);

  useEffect(() => {
    return () => {
      if (marqueeRafRef.current !== null) window.cancelAnimationFrame(marqueeRafRef.current);
    };
  }, []);

  const entryKey = (e: DeskFileEntry) => `${e.folder}/${e.subpath ?? ''}/${e.name}`;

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
    if (folderRequestNonce > 0) {
      navigateTo(initialFolder, '');
    }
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
    if (match) setSelectedKeys([entryKey(match)]);
  }, [preselectFileName, visibleFiles]);

  const primarySelected = useMemo(
    () => visibleFiles.find((f) => selectedKeys.includes(entryKey(f))) ?? null,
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
        if (onOpenPdf) {
          onOpenPdf(entry);
        } else {
          void openQuickLook(entry);
        }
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
    const key = entryKey(entry);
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
          prev.map((f) => (entryKey(f) === entryKey(entry) ? { ...f, name: nextName } : f))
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
        setEntries((prev) => prev.filter((f) => entryKey(f) !== entryKey(entry)));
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
        setEntries((prev) => prev.filter((f) => entryKey(f) !== entryKey(entry)));
      }
      setSelectedKeys([]);
      setQuickLookEntry(null);
      onNotify(`Put ${entry.name} back in ${targetFolder}`);
    },
    [loadFiles, onFilesMutated, onNotify]
  );

  // Keyboard navigation: Arrows, Enter, Space (Quick Look), Backspace/Delete, Escape
  useEffect(() => {
    if (!focused) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (e.key === 'Escape') {
        if (quickLookEntry) {
          e.preventDefault();
          closeQuickLook();
        } else if (infoEntry) {
          e.preventDefault();
          setInfoEntry(null);
        } else if (contextMenu) {
          setContextMenu(null);
        }
        return;
      }

      if (e.code === 'Space') {
        if (quickLookEntry) {
          e.preventDefault();
          closeQuickLook();
        } else if (primarySelected && !primarySelected.isDirectory) {
          e.preventDefault();
          void openQuickLook(primarySelected);
        }
        return;
      }

      if (visibleFiles.length === 0) return;

      if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        const curIdx = primarySelected ? visibleFiles.findIndex((f) => entryKey(f) === entryKey(primarySelected)) : -1;
        const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          curIdx < 0
            ? 0
            : (curIdx + step + visibleFiles.length) % visibleFiles.length;
        setSelectedKeys([entryKey(visibleFiles[nextIdx])]);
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
  }, [
    closeQuickLook,
    contextMenu,
    currentFolder,
    focused,
    handleMoveToTrash,
    handleOpenEntry,
    infoEntry,
    openQuickLook,
    primarySelected,
    quickLookEntry,
    visibleFiles,
  ]);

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
    setSelectedKeys([entryKey(entry)]);
    const isTrash = entry.folder === 'Trash';
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          id: 'open',
          label: entry.isDirectory
            ? 'Open Folder'
            : entry.extension === '.PDF'
              ? 'Open in XplorePreview'
              : 'Open',
          icon: <FileText size={14} />,
          shortcut: '↵',
          onSelect: () => void handleOpenEntry(entry),
        },
        ...(!entry.isDirectory
          ? [
              {
                id: 'quick-look',
                label: 'Quick Look',
                icon: <Eye size={14} />,
                shortcut: 'Space',
                onSelect: () => void openQuickLook(entry),
              },
            ]
          : []),
        ...(!isTrash
          ? [
              {
                id: 'rename',
                label: 'Rename',
                icon: <Pencil size={14} />,
                dividerBefore: true,
                onSelect: () => startInlineRename(entry),
              },
              {
                id: 'duplicate',
                label: 'Duplicate',
                icon: <Copy size={14} />,
                onSelect: () => void handleDuplicate(entry),
              },
            ]
          : []),
        {
          id: 'info',
          label: 'Get Info',
          icon: <Info size={14} />,
          onSelect: () => void handleGetInfo(entry),
        },
        {
          id: 'new-folder',
          label: 'New Folder',
          icon: <FolderPlus size={14} />,
          dividerBefore: true,
          onSelect: () => void handleCreateFolder(),
        },
        isTrash
          ? {
              id: 'restore',
              label: 'Put Back',
              icon: <RotateCcw size={14} />,
              dividerBefore: true,
              onSelect: () => void handleRestore(entry),
            }
          : {
              id: 'trash',
              label: 'Move to Trash',
              icon: <Trash2 size={14} />,
              danger: true,
              dividerBefore: true,
              onSelect: () => void handleMoveToTrash(entry),
            },
      ],
    });
  };

  const openCanvasContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          id: 'new-folder',
          label: 'New Folder',
          icon: <FolderPlus size={14} />,
          onSelect: () => void handleCreateFolder(),
        },
        {
          id: 'view-toggle',
          label: viewMode === 'icons' ? 'Switch to List View' : 'Switch to Icon View',
          icon: viewMode === 'icons' ? <List size={14} /> : <Grid size={14} />,
          onSelect: () => setViewMode((v) => (v === 'icons' ? 'list' : 'icons')),
        },
      ],
    });
  };

  // Rubber-band marquee drag on empty canvas
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-finder-item]')) return;
    setContextMenu(null);
    setSelectedKeys([]);
    const container = canvasRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const ox = e.clientX - rect.left + container.scrollLeft;
    const oy = e.clientY - rect.top + container.scrollTop;
    marqueeOriginRef.current = { x: ox, y: oy };
    setMarquee({ x: ox, y: oy, w: 0, h: 0 });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!marqueeOriginRef.current) return;
    marqueePointRef.current = { clientX: e.clientX, clientY: e.clientY };
    if (marqueeRafRef.current !== null) return;
    marqueeRafRef.current = window.requestAnimationFrame(() => {
      marqueeRafRef.current = null;
      const origin = marqueeOriginRef.current;
      const container = canvasRef.current;
      const pt = marqueePointRef.current;
      if (!origin || !container || !pt) return;
      const rect = container.getBoundingClientRect();
      const cx = pt.clientX - rect.left + container.scrollLeft;
      const cy = pt.clientY - rect.top + container.scrollTop;
      const box = {
        x: Math.min(origin.x, cx),
        y: Math.min(origin.y, cy),
        w: Math.abs(cx - origin.x),
        h: Math.abs(cy - origin.y),
      };
      setMarquee(box);

      if (box.w > 6 || box.h > 6) {
        const hits: string[] = [];
        itemRefs.current.forEach((el, key) => {
          const er = el.getBoundingClientRect();
          const ex = er.left - rect.left + container.scrollLeft;
          const ey = er.top - rect.top + container.scrollTop;
          const intersects = !(
            ex + er.width < box.x ||
            ex > box.x + box.w ||
            ey + er.height < box.y ||
            ey > box.y + box.h
          );
          if (intersects) hits.push(key);
        });
        setSelectedKeys(hits);
      }
    });
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (marqueeRafRef.current !== null) {
      window.cancelAnimationFrame(marqueeRafRef.current);
      marqueeRafRef.current = null;
    }
    marqueePointRef.current = null;
    if (!marqueeOriginRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    marqueeOriginRef.current = null;
    setMarquee(null);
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
      {/* Top Toolbar */}
      <div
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
            disabled={historyIdx <= 0}
            style={{ padding: '4px 7px' }}
            onClick={() => {
              uiSfx.clickThunk();
              setHistoryIdx((i) => Math.max(0, i - 1));
            }}
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            className="xploreos-pill-btn"
            aria-label="Forward"
            disabled={historyIdx >= history.length - 1}
            style={{ padding: '4px 7px' }}
            onClick={() => {
              uiSfx.clickThunk();
              setHistoryIdx((i) => Math.min(history.length - 1, i + 1));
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
            onClick={() => navigateTo(currentFolder, '')}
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
                  onClick={() => navigateTo(currentFolder, pathUpTo)}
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
                const tool =
                  primarySelected.extension === '.PNG'
                    ? 'paint'
                    : primarySelected.extension === '.PDF'
                      ? 'xplore-preview'
                      : 'story-writer';
                void turnInWork({
                  tool,
                  title: primarySelected.name.replace(/\.(DOC|PNG|PDF)$/i, ''),
                  subject: tool === 'paint' ? 'science' : tool === 'xplore-preview' ? 'math' : 'writing',
                  folder: primarySelected.folder,
                  filename: primarySelected.name,
                }).then((res) => onNotify(res.ok ? `Turned in ${primarySelected.name}` : res.error ?? 'Could not turn in'));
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
              onClick={() => void handleCreateFolder()}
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
              setViewMode((m) => (m === 'icons' ? 'list' : 'icons'));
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
              onChange={(e) => setSearchQuery(e.target.value)}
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

      {/* Main Split: Favorites Sidebar + File Canvas */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <aside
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
                  navigateTo(item.id, '');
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
                onDrop={isTrash ? handleTrashDrop : undefined}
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

        {/* File Canvas with Rubber-Band Marquee & Right-Click Menu */}
        <div
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onContextMenu={openCanvasContextMenu}
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'auto',
            padding: 14,
            position: 'relative',
            userSelect: 'none',
          }}
        >
          {marquee && (marquee.w > 4 || marquee.h > 4) && (
            <div
              className="xploreos-marquee"
              style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
            />
          )}

          {loading ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--xplore-text-muted)', fontSize: 13.5 }}>Loading...</div>
          ) : visibleFiles.length === 0 ? (
            <div
              style={{
                padding: 36,
                textAlign: 'center',
                border: '1px dashed var(--xplore-border-strong)',
                borderRadius: 14,
                color: 'var(--xplore-text-muted)',
              }}
            >
              <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--xplore-text-primary)' }}>
                {currentFolder === 'Trash' ? 'Trash is empty' : `Nothing in ${currentFolder} yet`}
              </div>
              <div style={{ fontSize: 12.5, marginTop: 4 }}>
                Right-click to create a folder, or save work from Story Writer &amp; Paint.
              </div>
            </div>
          ) : viewMode === 'icons' ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(122px, 1fr))',
                gap: 12,
              }}
            >
              {visibleFiles.map((entry) => {
                const key = entryKey(entry);
                const isSelected = selectedKeys.includes(key);
                const isRenaming = renamingKey === key;
                const imgSrc = entry.previewImageUrl ? resolveLoopbackUrl(entry.previewImageUrl) : '';
                return (
                  <div
                    key={key}
                    ref={(el) => {
                      if (el) itemRefs.current.set(key, el);
                      else itemRefs.current.delete(key);
                    }}
                    data-finder-item={key}
                    data-testid={`finder-item-${entry.name}`}
                    className={`xploreos-finder-card ${isSelected ? 'selected' : ''}`}
                    draggable={!isRenaming}
                    onDragStart={(e) => handleDragStart(e, entry)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setContextMenu(null);
                      uiSfx.clickThunk();
                      if (e.metaKey || e.ctrlKey) {
                        setSelectedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
                      } else {
                        setSelectedKeys([key]);
                      }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (!isRenaming) void handleOpenEntry(entry);
                    }}
                    onContextMenu={(e) => openEntryContextMenu(e, entry)}
                  >
                    {entry.isDirectory || entry.extension === 'DIR' ? (
                      <div
                        style={{
                          width: 96,
                          height: 82,
                          borderRadius: 10,
                          background: 'var(--xplore-surface-tile)',
                          border: '1px solid var(--xplore-border-hairline)',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        <Folder size={38} color="var(--xplore-semantic-warn)" />
                      </div>
                    ) : entry.extension === '.PNG' ? (
                      <div
                        style={{
                          width: 98,
                          height: 84,
                          borderRadius: 10,
                          overflow: 'hidden',
                          background: 'var(--xplore-paper-ivory)',
                          border: '1px solid var(--xplore-border-hairline)',
                        }}
                      >
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={entry.name}
                            width={98}
                            height={84}
                            decoding="async"
                            draggable={false}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          />
                        ) : (
                          <div style={{ height: '100%', display: 'grid', placeItems: 'center' }}>
                            <ImageIcon size={30} color="#52525B" />
                          </div>
                        )}
                      </div>
                    ) : entry.extension === '.PDF' ? (
                      <div className="xpv-finder-pdf-card" data-testid={`finder-pdf-badge-${entry.name}`}>
                        <span className="xpv-finder-pdf-badge">PDF</span>
                        <div className="xpv-finder-pdf-lines" aria-hidden="true">
                          <span className="xpv-finder-pdf-line" style={{ width: '92%' }} />
                          <span className="xpv-finder-pdf-line" style={{ width: '76%' }} />
                          <span className="xpv-finder-pdf-line" style={{ width: '84%' }} />
                        </div>
                        <div
                          style={{
                            fontSize: 9,
                            fontWeight: 600,
                            color: '#475569',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          Worksheet
                        </div>
                      </div>
                    ) : entry.extension === '.DECK' ? (
                      <div
                        style={{
                          width: 96,
                          height: 84,
                          borderRadius: 9,
                          background: 'linear-gradient(135deg, #7C2D12 0%, #EA580C 100%)',
                          color: '#FFF7ED',
                          padding: 8,
                          textAlign: 'left',
                          overflow: 'hidden',
                          border: '1px solid rgba(249, 115, 22, 0.5)',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div style={{ fontSize: 9.5, fontWeight: 800, color: '#FDBA74', letterSpacing: '0.06em' }}>SLIDES</div>
                        <div
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            lineHeight: 1.3,
                            display: '-webkit-box',
                            WebkitLineClamp: 3,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {entry.name.replace(/\.deck$/i, '')}
                        </div>
                      </div>
                    ) : (
                      <div
                        style={{
                          width: 88,
                          height: 84,
                          borderRadius: 9,
                          background: 'var(--xplore-paper-ivory)',
                          color: 'var(--xplore-paper-ink)',
                          padding: 8,
                          textAlign: 'left',
                          overflow: 'hidden',
                          border: '1px solid var(--xplore-border-hairline)',
                        }}
                      >
                        <div style={{ fontSize: 9.5, fontWeight: 700, color: '#0284C7', marginBottom: 3 }}>DOCS</div>
                        <div
                          style={{
                            fontSize: 9.5,
                            lineHeight: 1.35,
                            display: '-webkit-box',
                            WebkitLineClamp: 4,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {entry.previewText ?? 'Document'}
                        </div>
                      </div>
                    )}

                    {isRenaming ? (
                      <input
                        autoFocus
                        data-testid="finder-rename-input"
                        value={renameDraft}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => void commitInlineRename(entry)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void commitInlineRename(entry);
                          } else if (e.key === 'Escape') {
                            setRenamingKey(null);
                          }
                        }}
                        style={{
                          width: '100%',
                          padding: '2px 5px',
                          borderRadius: 6,
                          border: '1px solid var(--xplore-accent-cyan)',
                          background: 'var(--xplore-surface-input)',
                          color: 'var(--xplore-text-primary)',
                          fontSize: 12,
                          textAlign: 'center',
                          outline: 'none',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 500,
                          color: 'var(--xplore-text-primary)',
                          wordBreak: 'break-word',
                          textAlign: 'center',
                        }}
                      >
                        {entry.name}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {visibleFiles.map((entry) => {
                const key = entryKey(entry);
                const isSelected = selectedKeys.includes(key);
                const isRenaming = renamingKey === key;
                return (
                  <div
                    key={key}
                    ref={(el) => {
                      if (el) itemRefs.current.set(key, el);
                      else itemRefs.current.delete(key);
                    }}
                    data-finder-item={key}
                    data-testid={`finder-item-${entry.name}`}
                    draggable={!isRenaming}
                    onDragStart={(e) => handleDragStart(e, entry)}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedKeys([key]);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (!isRenaming) void handleOpenEntry(entry);
                    }}
                    onContextMenu={(e) => openEntryContextMenu(e, entry)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 9,
                      cursor: 'pointer',
                      border: `1px solid ${isSelected ? 'var(--xplore-accent-cyan)' : 'var(--xplore-border-hairline)'}`,
                      background: isSelected ? 'var(--xplore-surface-tile-hover)' : 'var(--xplore-surface-tile)',
                      color: 'var(--xplore-text-primary)',
                    }}
                  >
                    {entry.isDirectory ? (
                      <Folder size={17} color="var(--xplore-semantic-warn)" />
                    ) : entry.extension === '.PNG' ? (
                      <ImageIcon size={17} color="var(--xplore-accent-cyan)" />
                    ) : entry.extension === '.PDF' ? (
                      <span className="xpv-finder-pdf-badge" style={{ fontSize: 9, padding: '2px 5px' }}>
                        PDF
                      </span>
                    ) : (
                      <FileText size={17} color="var(--xplore-text-muted)" />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {isRenaming ? (
                        <input
                          autoFocus
                          data-testid="finder-rename-input"
                          value={renameDraft}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => void commitInlineRename(entry)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void commitInlineRename(entry);
                            else if (e.key === 'Escape') setRenamingKey(null);
                          }}
                          style={{
                            padding: '2px 6px',
                            borderRadius: 5,
                            border: '1px solid var(--xplore-accent-cyan)',
                            background: 'var(--xplore-surface-input)',
                            color: 'var(--xplore-text-primary)',
                            fontSize: 13,
                            outline: 'none',
                          }}
                        />
                      ) : (
                        <span style={{ fontSize: 13.5, fontWeight: 500 }}>{entry.name}</span>
                      )}
                    </div>
                    <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)', fontFamily: 'var(--xplore-font-mono)' }}>
                      {entry.isDirectory ? 'Folder' : `${Math.max(1, Math.round(entry.sizeBytes / 1024))} KB`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Context Menu */}
      <ContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} />

      {/* Get Info Popover */}
      {infoEntry && (
        <div
          data-testid="finder-get-info"
          onClick={() => setInfoEntry(null)}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.42)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 45,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="xploreos-cc-tile xploreos-save-sheet"
            style={{
              width: 320,
              background: 'var(--xplore-surface-elevated)',
              color: 'var(--xplore-text-primary)',
              padding: 16,
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 600, fontSize: 14.5 }}>Info · {infoEntry.name}</span>
              <button type="button" className="xploreos-menu-item" onClick={() => setInfoEntry(null)}>
                <X size={14} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 6, fontSize: 12.5 }}>
              <span style={{ color: 'var(--xplore-text-muted)' }}>Kind</span>
              <span>
                {infoEntry.isDirectory
                  ? 'Folder'
                  : infoEntry.extension === '.PNG'
                    ? 'PNG Image'
                    : infoEntry.extension === '.PDF'
                      ? 'PDF Worksheet'
                      : infoEntry.extension === '.DECK'
                        ? 'Slide Deck'
                        : 'Story Document'}
              </span>
              <span style={{ color: 'var(--xplore-text-muted)' }}>Location</span>
              <span>{infoEntry.folder}{infoEntry.subpath ? `/${infoEntry.subpath}` : ''}</span>
              <span style={{ color: 'var(--xplore-text-muted)' }}>Size</span>
              <span style={{ fontFamily: 'var(--xplore-font-mono)' }}>
                {infoEntry.isDirectory
                  ? `${infoEntry.childCount ?? 0} items`
                  : `${Math.max(1, Math.round(infoEntry.sizeBytes / 1024))} KB`}
              </span>
              {infoEntry.updatedAt && (
                <>
                  <span style={{ color: 'var(--xplore-text-muted)' }}>Modified</span>
                  <span>{new Date(infoEntry.updatedAt).toLocaleString()}</span>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Look Modal (Spacebar) */}
      {quickLookEntry && (
        <div
          data-testid="quick-look-modal"
          onClick={closeQuickLook}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(6px)',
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
              maxWidth: 480,
              maxHeight: '90%',
              background: 'var(--xplore-surface-elevated)',
              color: 'var(--xplore-text-primary)',
              border: '1px solid var(--xplore-border-strong)',
              borderRadius: 16,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 24px 60px rgba(0,0,0,0.38)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderBottom: '1px solid var(--xplore-border-hairline)',
              }}
            >
              <span style={{ fontWeight: 600, fontSize: 13.5 }}>{quickLookEntry.name}</span>
              <button type="button" className="xploreos-menu-item" onClick={closeQuickLook}>
                <X size={14} />
              </button>
            </div>
            <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
              {quickLookEntry.extension === '.PNG' ? (
                <img
                  src={resolveLoopbackUrl(quickLookEntry.previewImageUrl)}
                  alt={quickLookEntry.name}
                  decoding="async"
                  style={{ width: '100%', maxHeight: 280, objectFit: 'contain', borderRadius: 10, background: 'var(--xplore-paper-ivory)' }}
                />
              ) : quickLookEntry.extension === '.PDF' ? (
                <QuickLookPdfPreview entry={quickLookEntry} />
              ) : quickLookLoading ? (
                <div style={{ textAlign: 'center', color: 'var(--xplore-text-muted)', padding: 24 }}>Loading...</div>
              ) : (
                <div
                  className="xploreos-ivory-paper"
                  style={{
                    background: 'var(--xplore-paper-ivory)',
                    color: 'var(--xplore-paper-ink)',
                    borderRadius: 10,
                    padding: 16,
                    whiteSpace: 'pre-wrap',
                    fontSize: 15,
                    lineHeight: 1.6,
                  }}
                >
                  {quickLookText}
                </div>
              )}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '10px 14px',
                borderTop: '1px solid var(--xplore-border-hairline)',
              }}
            >
              <button
                type="button"
                className="xploreos-pill-btn"
                onClick={() => {
                  const speech =
                    quickLookEntry.extension === '.DOC'
                      ? quickLookText || quickLookEntry.previewText || quickLookEntry.name
                      : quickLookEntry.extension === '.PDF'
                        ? `PDF Worksheet ${quickLookEntry.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ')}`
                        : `Drawing ${quickLookEntry.name.replace(/\.png$/i, '')}`;
                  void speakText(speech);
                }}
              >
                <Volume2 size={14} /> Read Aloud
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                {quickLookEntry.extension === '.PDF' && onOpenPdf && (
                  <button
                    type="button"
                    data-testid="quicklook-open-preview-btn"
                    className="xploreos-pill-btn xploreos-pill-green"
                    onClick={() => {
                      const target = quickLookEntry;
                      closeQuickLook();
                      onOpenPdf(target);
                    }}
                  >
                    Open in XplorePreview
                  </button>
                )}
                {quickLookEntry.extension === '.DOC' && (
                  <button
                    type="button"
                    className="xploreos-pill-btn xploreos-pill-green"
                    onClick={() => {
                      const target = quickLookEntry;
                      const txt = quickLookText;
                      closeQuickLook();
                      onOpenDocument(target, txt);
                    }}
                  >
                    Open in Writer
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

XploreFinder.displayName = 'XploreFinder';
