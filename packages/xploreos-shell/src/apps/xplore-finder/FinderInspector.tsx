import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { DeskFileEntry } from '@xploreos/shared';
import { Copy, Eye, FileText, FolderPlus, Grid, Info, List, Pencil, RotateCcw, Trash2, Volume2, X } from 'lucide-react';
import { ContextMenu, type ContextMenuState } from '../../components/ContextMenu';
import { AGENT_HTTP, agentFetch, resolveLoopbackUrl, speakText, type DeskFileInfo } from '../../utils/api';

export function buildEntryContextMenu(
  x: number,
  y: number,
  entry: DeskFileEntry,
  actions: {
    onOpen: (entry: DeskFileEntry) => void;
    onQuickLook: (entry: DeskFileEntry) => void;
    onRename: (entry: DeskFileEntry) => void;
    onDuplicate: (entry: DeskFileEntry) => void;
    onGetInfo: (entry: DeskFileEntry) => void;
    onCreateFolder: () => void;
    onRestore: (entry: DeskFileEntry) => void;
    onTrash: (entry: DeskFileEntry) => void;
  }
): ContextMenuState {
  const isTrash = entry.folder === 'Trash';
  return {
    x,
    y,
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
        onSelect: () => actions.onOpen(entry),
      },
      ...(!entry.isDirectory
        ? [
            {
              id: 'quick-look',
              label: 'Quick Look',
              icon: <Eye size={14} />,
              shortcut: 'Space',
              onSelect: () => actions.onQuickLook(entry),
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
              onSelect: () => actions.onRename(entry),
            },
            {
              id: 'duplicate',
              label: 'Duplicate',
              icon: <Copy size={14} />,
              onSelect: () => actions.onDuplicate(entry),
            },
          ]
        : []),
      {
        id: 'info',
        label: 'Get Info',
        icon: <Info size={14} />,
        onSelect: () => actions.onGetInfo(entry),
      },
      {
        id: 'new-folder',
        label: 'New Folder',
        icon: <FolderPlus size={14} />,
        dividerBefore: true,
        onSelect: actions.onCreateFolder,
      },
      isTrash
        ? {
            id: 'restore',
            label: 'Put Back',
            icon: <RotateCcw size={14} />,
            dividerBefore: true,
            onSelect: () => actions.onRestore(entry),
          }
        : {
            id: 'trash',
            label: 'Move to Trash',
            icon: <Trash2 size={14} />,
            danger: true,
            dividerBefore: true,
            onSelect: () => actions.onTrash(entry),
          },
    ],
  };
}

export function buildCanvasContextMenu(
  x: number,
  y: number,
  viewMode: 'icons' | 'list',
  actions: {
    onCreateFolder: () => void;
    onToggleViewMode: () => void;
  }
): ContextMenuState {
  return {
    x,
    y,
    items: [
      {
        id: 'new-folder',
        label: 'New Folder',
        icon: <FolderPlus size={14} />,
        onSelect: actions.onCreateFolder,
      },
      {
        id: 'view-toggle',
        label: viewMode === 'icons' ? 'Switch to List View' : 'Switch to Icon View',
        icon: viewMode === 'icons' ? <List size={14} /> : <Grid size={14} />,
        onSelect: actions.onToggleViewMode,
      },
    ],
  };
}

const QuickLookPdfPreview: React.FC<{ entry: DeskFileEntry }> = ({ entry }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [totalPages, setTotalPages] = useState<number>(1);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | null = null;
    let pdfDoc: PDFDocumentProxy | null = null;
    let renderTask: RenderTask | null = null;

    const destroyPdfResources = async () => {
      try {
        renderTask?.cancel();
      } catch {
        // ignore
      }
      renderTask = null;
      const doc = pdfDoc as (PDFDocumentProxy & { destroy?: () => Promise<void> }) | null;
      pdfDoc = null;
      const task = loadingTask;
      loadingTask = null;
      if (doc) {
        try {
          await doc.cleanup();
        } catch {
          // ignore
        }
        if (typeof doc.destroy === 'function') {
          try {
            await doc.destroy();
          } catch {
            // ignore
          }
        }
      }
      if (task) {
        try {
          await task.destroy();
        } catch {
          // ignore
        }
      }
    };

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

        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';
        if (cancelled) return;

        loadingTask = pdfjsLib.getDocument({ data: bytes });
        pdfDoc = await loadingTask.promise;
        if (cancelled) return;
        setTotalPages(pdfDoc.numPages);

        const page = await pdfDoc.getPage(1);
        try {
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
          renderTask = null;
        } finally {
          try {
            page.cleanup();
          } catch {}
        }
        await destroyPdfResources();
        if (!cancelled) setStatus('ready');
      } catch {
        await destroyPdfResources();
        if (!cancelled) setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      void destroyPdfResources();
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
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

export interface FinderInspectorProps {
  contextMenu: ContextMenuState | null;
  onCloseContextMenu: () => void;
  infoEntry: DeskFileInfo | null;
  onCloseInfo: () => void;
  quickLookEntry: DeskFileEntry | null;
  quickLookText: string;
  quickLookLoading: boolean;
  onCloseQuickLook: () => void;
  onOpenDocument: (entry: DeskFileEntry, fullContent: string) => void;
  onOpenPdf?: (entry: DeskFileEntry) => void;
}

export const FinderInspector: React.FC<FinderInspectorProps> = ({
  contextMenu,
  onCloseContextMenu,
  infoEntry,
  onCloseInfo,
  quickLookEntry,
  quickLookText,
  quickLookLoading,
  onCloseQuickLook,
  onOpenDocument,
  onOpenPdf,
}) => {
  return (
    <>
      {/* Context Menu */}
      <ContextMenu menu={contextMenu} onClose={onCloseContextMenu} />

      {/* Get Info Popover */}
      {infoEntry && (
        <div
          data-testid="finder-get-info"
          onClick={onCloseInfo}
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
              <button type="button" className="xploreos-menu-item" onClick={onCloseInfo}>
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
          onClick={onCloseQuickLook}
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.58)',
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
              <button type="button" className="xploreos-menu-item" onClick={onCloseQuickLook}>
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
                      onCloseQuickLook();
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
                      onCloseQuickLook();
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
    </>
  );
};
