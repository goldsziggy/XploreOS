import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_VISUAL_THEME,
  type DeskFileEntry,
  type VisualTheme,
} from '@xploreos/shared';
import {
  AlertCircle,
  BookOpen,
  FileText,
  Folder,
  FolderOpen,
  GraduationCap,
  HardDrive,
  Image as ImageIcon,
  Presentation,
  Save,
  X,
} from 'lucide-react';
import { fetchDeskFiles } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

export type SaveableDeskFolder = 'My Stories' | 'School';

export interface SaveFileDialogProps {
  open: boolean;
  mode: 'save' | 'save-as';
  kind: 'doc' | 'deck';
  visualTheme?: VisualTheme;
  initialFilename: string;
  initialFolder: SaveableDeskFolder;
  /** Optional preloaded file list (used in SSR tests or offline previews) */
  initialFiles?: DeskFileEntry[];
  onCancel: () => void;
  onConfirm: (folder: SaveableDeskFolder, filenameStem: string) => Promise<void> | void;
}

export function normalizeSaveFilename(
  raw: string,
  extension: '.DOC' | '.DECK',
  fallback: string
): { stem: string; fullName: string } {
  const extRegex = extension === '.DOC' ? /\.doc$/i : /\.(deck|json)$/i;
  const cleaned = raw
    .trim()
    .replace(extRegex, '')
    .replace(/[/\\:*?"<>|\0]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const stem = cleaned || fallback;
  return {
    stem,
    fullName: `${stem}${extension}`,
  };
}

const SAVE_LOCATIONS: Array<{
  folder: SaveableDeskFolder;
  label: string;
  hint: string;
}> = [
  { folder: 'My Stories', label: 'My Stories', hint: 'Personal writing & creative decks' },
  { folder: 'School', label: 'School', hint: 'Assignments & projects for Mom/Dad' },
];

export const SaveFileDialog: React.FC<SaveFileDialogProps> = ({
  open,
  mode,
  kind,
  visualTheme = DEFAULT_VISUAL_THEME,
  initialFilename,
  initialFolder,
  initialFiles,
  onCancel,
  onConfirm,
}) => {
  const extension: '.DOC' | '.DECK' = kind === 'doc' ? '.DOC' : '.DECK';
  const fallbackStem = kind === 'doc' ? 'MY_STORY' : 'MY_SLIDES';
  const formatLabel = kind === 'doc' ? 'Xplore Document (.DOC)' : 'Slide Studio Deck (.DECK)';
  const windowTitle =
    kind === 'doc'
      ? mode === 'save-as'
        ? 'Save Document As'
        : 'Save Document'
      : mode === 'save-as'
        ? 'Save Presentation As'
        : 'Save Presentation';

  const [folder, setFolder] = useState<SaveableDeskFolder>(initialFolder);
  const [filename, setFilename] = useState<string>(() =>
    normalizeSaveFilename(initialFilename, extension, fallbackStem).stem
  );
  const [entries, setEntries] = useState<DeskFileEntry[]>(initialFiles ?? []);
  const [loadingFiles, setLoadingFiles] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setFolder(initialFolder);
    const cleaned = initialFilename
      .trim()
      .replace(extension === '.DOC' ? /\.doc$/i : /\.(deck|json)$/i, '');
    setFilename(
      cleaned && !/^UNTITLED (STORY|DOCUMENT|PRESENTATION)$/i.test(cleaned)
        ? cleaned
        : ''
    );
    setSubmitting(false);
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, initialFilename, initialFolder, extension]);

  useEffect(() => {
    if (!open || initialFiles) return;
    let cancelled = false;
    setLoadingFiles(true);
    void fetchDeskFiles(folder)
      .then(({ files }) => {
        if (!cancelled) setEntries(files);
      })
      .finally(() => {
        if (!cancelled) setLoadingFiles(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, folder, initialFiles]);

  const normalized = useMemo(
    () => normalizeSaveFilename(filename, extension, fallbackStem),
    [filename, extension, fallbackStem]
  );

  const existingMatch = useMemo(() => {
    const targetLower = normalized.fullName.toLowerCase();
    return entries.find((e) => !e.isDirectory && e.name.toLowerCase() === targetLower) ?? null;
  }, [entries, normalized.fullName]);

  if (!open) return null;

  const isToybox = visualTheme === 'toybox';
  const isDarkTheme = visualTheme === 'obsidian' || visualTheme === 'xplore';

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitting) return;
    uiSfx.clickThunk();
    setSubmitting(true);
    try {
      await onConfirm(folder, normalized.stem);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={windowTitle}
      data-testid={kind === 'doc' ? 'writer-save-sheet' : 'slides-save-sheet'}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          uiSfx.clickThunk();
          onCancel();
        }
      }}
      style={{
        position: 'absolute',
        inset: 0,
        background: isDarkTheme ? 'rgba(6, 9, 14, 0.72)' : 'rgba(15, 23, 42, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
        zIndex: 45,
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        data-testid="save-file-dialog-window"
        className="xploreos-save-sheet"
        style={{
          width: 'min(560px, 100%)',
          maxHeight: 'min(440px, 100%)',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: isToybox ? 16 : 13,
          overflow: 'hidden',
          background: 'var(--xplore-surface-window)',
          color: 'var(--xplore-text-primary)',
          border: isToybox ? '2.5px solid #1E293B' : '1px solid var(--xplore-border-strong)',
          boxShadow: isToybox ? '6px 6px 0 #1E293B' : '0 24px 60px rgba(0, 0, 0, 0.48)',
        }}
      >
        {/* Classic OS Dialog Title Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '9px 12px',
            background: 'var(--xplore-surface-titlebar)',
            borderBottom: '1px solid var(--xplore-border-hairline)',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 56 }}>
            <button
              type="button"
              aria-label="Close Save Dialog"
              onClick={() => {
                uiSfx.clickThunk();
                onCancel();
              }}
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                border: '1px solid rgba(0,0,0,0.22)',
                background: '#FF5F57',
                padding: 0,
                cursor: 'pointer',
              }}
            />
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: 'rgba(148, 163, 184, 0.35)',
                display: 'inline-block',
              }}
            />
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: 'rgba(148, 163, 184, 0.35)',
                display: 'inline-block',
              }}
            />
          </div>

          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: '0.01em',
              color: 'var(--xplore-titlebar-text, var(--xplore-text-primary))',
            }}
          >
            {windowTitle}
          </div>

          <div style={{ minWidth: 56, display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              aria-label="Cancel"
              onClick={() => {
                uiSfx.clickThunk();
                onCancel();
              }}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--xplore-text-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
                padding: 2,
              }}
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Save As + Where Form Header */}
        <div
          style={{
            padding: '12px 16px',
            background: 'var(--xplore-surface-elevated)',
            borderBottom: '1px solid var(--xplore-border-hairline)',
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label
              htmlFor="xplore-save-as-input"
              style={{
                width: 68,
                textAlign: 'right',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--xplore-text-secondary)',
                flexShrink: 0,
              }}
            >
              Save As:
            </label>
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                borderRadius: 8,
                border: '1.5px solid var(--xplore-accent, #38BDF8)',
                background: 'var(--xplore-surface-input)',
                overflow: 'hidden',
              }}
            >
              <input
                id="xplore-save-as-input"
                ref={inputRef}
                data-testid="save-dialog-filename-input"
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    onCancel();
                  }
                }}
                placeholder={kind === 'doc' ? 'e.g. MY_ADVENTURE_STORY' : 'e.g. PLANET_REPORT'}
                style={{
                  flex: 1,
                  minWidth: 0,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: 'var(--xplore-text-primary)',
                  padding: '7px 10px',
                  fontSize: 13.5,
                  fontWeight: 600,
                }}
              />
              <span
                data-testid="save-dialog-ext-badge"
                style={{
                  padding: '4px 9px',
                  marginRight: 4,
                  borderRadius: 6,
                  fontSize: 11,
                  fontWeight: 700,
                  fontFamily: 'var(--xplore-font-mono)',
                  background: kind === 'doc' ? 'rgba(56, 189, 248, 0.16)' : 'rgba(249, 115, 22, 0.18)',
                  color: kind === 'doc' ? '#38BDF8' : '#FB923C',
                  userSelect: 'none',
                }}
              >
                {extension}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 68,
                textAlign: 'right',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--xplore-text-secondary)',
                flexShrink: 0,
              }}
            >
              Where:
            </span>
            <div
              data-testid="save-dialog-location-bar"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 10px',
                borderRadius: 8,
                background: 'var(--xplore-surface-tile)',
                border: '1px solid var(--xplore-border-hairline)',
                fontSize: 12.5,
                color: 'var(--xplore-text-primary)',
              }}
            >
              <HardDrive size={13} style={{ color: 'var(--xplore-text-muted)', flexShrink: 0 }} />
              <span style={{ color: 'var(--xplore-text-muted)' }}>Xplore HD</span>
              <span style={{ color: 'var(--xplore-text-muted)' }}>›</span>
              <FolderOpen size={13} style={{ color: 'var(--xplore-accent, #38BDF8)', flexShrink: 0 }} />
              <strong>{folder}</strong>
            </div>
          </div>
        </div>

        {/* Classic Two-Pane File Browser (Locations Sidebar + Folder File Listing) */}
        <div
          style={{
            flex: 1,
            minHeight: 168,
            maxHeight: 224,
            display: 'flex',
            overflow: 'hidden',
            background: 'var(--xplore-surface-window)',
          }}
        >
          {/* Left Sidebar: Locations */}
          <aside
            aria-label="Save locations"
            style={{
              width: 152,
              flexShrink: 0,
              padding: '10px 8px',
              background: 'var(--xplore-surface-elevated)',
              borderRight: '1px solid var(--xplore-border-hairline)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'var(--xplore-text-muted)',
                padding: '2px 8px 4px',
              }}
            >
              Locations
            </div>
            {SAVE_LOCATIONS.map((loc) => {
              const selected = folder === loc.folder;
              return (
                <button
                  key={loc.folder}
                  type="button"
                  data-testid={`save-dialog-folder-${loc.folder.toLowerCase().replace(/\s+/g, '-')}`}
                  aria-pressed={selected}
                  onClick={() => {
                    uiSfx.clickThunk();
                    setFolder(loc.folder);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '7px 9px',
                    borderRadius: 8,
                    border: selected
                      ? '1px solid rgba(56, 189, 248, 0.55)'
                      : '1px solid transparent',
                    background: selected ? 'rgba(56, 189, 248, 0.16)' : 'transparent',
                    color: selected ? 'var(--xplore-text-primary)' : 'var(--xplore-text-secondary)',
                    fontSize: 12.5,
                    fontWeight: selected ? 700 : 500,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  {loc.folder === 'School' ? (
                    <GraduationCap size={15} color={selected ? '#38BDF8' : undefined} />
                  ) : (
                    <BookOpen size={15} color={selected ? '#38BDF8' : undefined} />
                  )}
                  <span>{loc.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Right Pane: Existing Files in Folder */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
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
                padding: '6px 12px',
                borderBottom: '1px solid var(--xplore-border-hairline)',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: 'var(--xplore-text-muted)',
                background: 'var(--xplore-surface-tile)',
              }}
            >
              <span>Name</span>
              <span>Kind</span>
            </div>

            <div
              data-testid="save-dialog-file-list"
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '4px 6px',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              {loadingFiles ? (
                <div style={{ padding: '18px 10px', fontSize: 12.5, color: 'var(--xplore-text-muted)' }}>
                  Loading files in {folder}…
                </div>
              ) : entries.length === 0 ? (
                <div style={{ padding: '18px 10px', fontSize: 12.5, color: 'var(--xplore-text-muted)' }}>
                  {folder} is empty. Your file will be saved here.
                </div>
              ) : (
                entries.map((entry) => {
                  const isMatchingKind = !entry.isDirectory && entry.extension === extension;
                  const isSelectedMatch =
                    isMatchingKind && entry.name.toLowerCase() === normalized.fullName.toLowerCase();
                  const kindTag = entry.isDirectory
                    ? 'Folder'
                    : entry.extension === '.DOC'
                      ? 'Xplore Doc'
                      : entry.extension === '.DECK'
                        ? 'Slide Deck'
                        : 'Picture';
                  return (
                    <button
                      key={`${entry.folder}-${entry.subpath ?? ''}-${entry.name}`}
                      type="button"
                      disabled={!isMatchingKind}
                      onClick={() => {
                        if (!isMatchingKind) return;
                        uiSfx.clickThunk();
                        setFilename(entry.name.replace(/\.(doc|deck)$/i, ''));
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        width: '100%',
                        padding: '6px 8px',
                        borderRadius: 7,
                        border: 'none',
                        background: isSelectedMatch ? 'rgba(56, 189, 248, 0.16)' : 'transparent',
                        color: isMatchingKind ? 'var(--xplore-text-primary)' : 'var(--xplore-text-muted)',
                        opacity: isMatchingKind ? 1 : 0.65,
                        cursor: isMatchingKind ? 'pointer' : 'default',
                        fontSize: 12.5,
                        textAlign: 'left',
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 7,
                          minWidth: 0,
                          overflow: 'hidden',
                        }}
                      >
                        {entry.isDirectory ? (
                          <Folder size={14} color="#F59E0B" style={{ flexShrink: 0 }} />
                        ) : entry.extension === '.DOC' ? (
                          <FileText size={14} color="#38BDF8" style={{ flexShrink: 0 }} />
                        ) : entry.extension === '.DECK' ? (
                          <Presentation size={14} color="#FB923C" style={{ flexShrink: 0 }} />
                        ) : (
                          <ImageIcon size={14} color="#10B981" style={{ flexShrink: 0 }} />
                        )}
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            fontWeight: isSelectedMatch ? 700 : 500,
                          }}
                        >
                          {entry.name}
                        </span>
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--xplore-text-muted)', flexShrink: 0 }}>
                        {kindTag}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Classic Dialog Footer: File Format / Overwrite Hint + Cancel / Save */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 14px',
            background: 'var(--xplore-surface-titlebar)',
            borderTop: '1px solid var(--xplore-border-hairline)',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, minWidth: 0 }}>
            {existingMatch ? (
              <span
                data-testid="save-dialog-overwrite-notice"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  color: '#F59E0B',
                  fontWeight: 600,
                }}
              >
                <AlertCircle size={13} style={{ flexShrink: 0 }} />
                <span>Will update existing {existingMatch.name}</span>
              </span>
            ) : (
              <span style={{ color: 'var(--xplore-text-muted)' }}>Format: {formatLabel}</span>
            )}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              data-testid="save-dialog-cancel-btn"
              className="xploreos-pill-btn"
              style={{ padding: '6px 14px', fontSize: 12.5 }}
              onClick={() => {
                uiSfx.clickThunk();
                onCancel();
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="save-dialog-confirm-btn"
              disabled={submitting}
              className="xploreos-pill-btn xploreos-pill-green"
              style={{ padding: '6px 16px', fontSize: 12.5, fontWeight: 700 }}
            >
              <Save size={13} />
              <span>{submitting ? 'Saving…' : 'Save'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
