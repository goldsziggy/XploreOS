import React, { useEffect, useRef, useState } from 'react';
import type { DeskFileEntry, DeskFolder } from '@xploreos/shared';
import { FileText, Folder, Image as ImageIcon } from 'lucide-react';
import { resolveLoopbackUrl } from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';

export function finderEntryKey(e: DeskFileEntry): string {
  return `${e.folder}/${e.subpath ?? ''}/${e.name}`;
}

export interface FinderFileGridProps {
  loading: boolean;
  currentFolder: DeskFolder;
  viewMode: 'icons' | 'list';
  visibleFiles: DeskFileEntry[];
  selectedKeys: string[];
  renamingKey: string | null;
  renameDraft: string;
  onCanvasContextMenu: (e: React.MouseEvent) => void;
  onSelectKeys: React.Dispatch<React.SetStateAction<string[]>>;
  onClearContextMenu: () => void;
  onDragStart: (e: React.DragEvent, entry: DeskFileEntry) => void;
  onOpenEntry: (entry: DeskFileEntry) => void;
  onEntryContextMenu: (e: React.MouseEvent, entry: DeskFileEntry) => void;
  onRenameDraftChange: (val: string) => void;
  onCommitRename: (entry: DeskFileEntry) => void;
  onCancelRename: () => void;
}

export const FinderFileGrid: React.FC<FinderFileGridProps> = ({
  loading,
  currentFolder,
  viewMode,
  visibleFiles,
  selectedKeys,
  renamingKey,
  renameDraft,
  onCanvasContextMenu,
  onSelectKeys,
  onClearContextMenu,
  onDragStart,
  onOpenEntry,
  onEntryContextMenu,
  onRenameDraftChange,
  onCommitRename,
  onCancelRename,
}) => {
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

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-finder-item]')) return;
    onClearContextMenu();
    onSelectKeys([]);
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
        onSelectKeys(hits);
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

  return (
    <div
      ref={canvasRef}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onContextMenu={onCanvasContextMenu}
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
            const key = finderEntryKey(entry);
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
                onDragStart={(e) => onDragStart(e, entry)}
                onClick={(e) => {
                  e.stopPropagation();
                  onClearContextMenu();
                  uiSfx.clickThunk();
                  if (e.metaKey || e.ctrlKey) {
                    onSelectKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
                  } else {
                    onSelectKeys([key]);
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!isRenaming) onOpenEntry(entry);
                }}
                onContextMenu={(e) => onEntryContextMenu(e, entry)}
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
                    onChange={(e) => onRenameDraftChange(e.target.value)}
                    onBlur={() => onCommitRename(entry)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onCommitRename(entry);
                      } else if (e.key === 'Escape') {
                        onCancelRename();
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
            const key = finderEntryKey(entry);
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
                onDragStart={(e) => onDragStart(e, entry)}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectKeys([key]);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!isRenaming) onOpenEntry(entry);
                }}
                onContextMenu={(e) => onEntryContextMenu(e, entry)}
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
                      onChange={(e) => onRenameDraftChange(e.target.value)}
                      onBlur={() => onCommitRename(entry)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onCommitRename(entry);
                        else if (e.key === 'Escape') onCancelRename();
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
  );
};
