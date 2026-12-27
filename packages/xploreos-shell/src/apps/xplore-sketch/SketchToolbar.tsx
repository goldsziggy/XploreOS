import React from 'react';
import type { DeskFolder } from '@xploreos/shared';
import {
  Circle,
  Eraser,
  FlipHorizontal2,
  FolderOpen,
  Highlighter,
  Minus,
  PaintBucket,
  PenTool,
  Redo2,
  Save,
  Sparkles,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';
import {
  SKETCH_STAMPS,
  SKETCH_SWATCHES,
  type SketchStampId,
  type SketchTool,
} from './sketch-utils';

const BRUSH_SIZES = [3, 7, 14, 24] as const;

const TOOLS: Array<{ id: SketchTool; label: string; icon: React.ReactNode }> = [
  { id: 'pen', label: 'Pen', icon: <PenTool size={14} /> },
  { id: 'marker', label: 'Marker', icon: <Highlighter size={14} /> },
  { id: 'eraser', label: 'Eraser', icon: <Eraser size={14} /> },
  { id: 'fill', label: 'Fill', icon: <PaintBucket size={14} /> },
  { id: 'line', label: 'Line', icon: <Minus size={14} /> },
  { id: 'rect', label: 'Box', icon: <Square size={14} /> },
  { id: 'circle', label: 'Oval', icon: <Circle size={14} /> },
  { id: 'stamp', label: 'Stamp', icon: <Sparkles size={14} /> },
];

export interface SketchToolbarProps {
  tool: SketchTool;
  color: string;
  brushSize: number;
  symmetry: boolean;
  stampId: SketchStampId;
  filename: string;
  saving: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onSelectTool: (t: SketchTool) => void;
  onSelectColor: (hex: string) => void;
  onSelectBrushSize: (sz: number) => void;
  onToggleSymmetry: () => void;
  onSelectStamp: (id: SketchStampId) => void;
  onFilenameChange: (name: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onSave: () => void;
  onOpenFinder: (folder: DeskFolder) => void;
}

export const SketchToolbar: React.FC<SketchToolbarProps> = ({
  tool,
  color,
  brushSize,
  symmetry,
  stampId,
  filename,
  saving,
  canUndo,
  canRedo,
  onSelectTool,
  onSelectColor,
  onSelectBrushSize,
  onToggleSymmetry,
  onSelectStamp,
  onFilenameChange,
  onUndo,
  onRedo,
  onClear,
  onSave,
  onOpenFinder,
}) => (
  <>
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 12px',
        borderBottom: '1px solid var(--xplore-border-hairline)',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            data-testid={`sketch-tool-${t.id}`}
            aria-pressed={tool === t.id}
            className={`xploreos-pill-btn ${tool === t.id ? 'xploreos-pill-blue' : ''}`}
            style={{ padding: '4px 8px', fontSize: 12 }}
            onClick={() => {
              uiSfx.clickThunk();
              onSelectTool(t.id);
            }}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <button
        type="button"
        data-testid="sketch-symmetry-btn"
        aria-pressed={symmetry}
        className={`xploreos-pill-btn ${symmetry ? 'xploreos-pill-green' : ''}`}
        style={{ padding: '4px 9px', fontSize: 12 }}
        onClick={() => {
          uiSfx.clickThunk();
          onToggleSymmetry();
        }}
        title="Mirror everything you draw across the center line!"
      >
        <FlipHorizontal2 size={14} /> Mirror
      </button>

      <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <button type="button" className="xploreos-pill-btn" style={{ padding: '4px 8px' }} disabled={!canUndo} onClick={onUndo} title="Undo (⌘Z)">
          <Undo2 size={14} />
        </button>
        <button type="button" className="xploreos-pill-btn" style={{ padding: '4px 8px' }} disabled={!canRedo} onClick={onRedo} title="Redo (⌘⇧Z)">
          <Redo2 size={14} />
        </button>
        <button
          type="button"
          className="xploreos-pill-btn"
          style={{ padding: '4px 8px' }}
          onClick={() => {
            uiSfx.clickThunk();
            onClear();
          }}
          title="Clear canvas"
        >
          <Trash2 size={14} />
        </button>
        <input
          type="text"
          aria-label="Drawing name"
          value={filename}
          onChange={(e) => onFilenameChange(e.target.value)}
          style={{
            width: 118,
            padding: '4px 8px',
            borderRadius: 8,
            border: '1px solid var(--xplore-border-hairline)',
            background: 'var(--xplore-surface-tile)',
            color: 'var(--xplore-text-primary)',
            fontSize: 12,
            fontWeight: 600,
          }}
        />
        <button
          type="button"
          data-testid="sketch-save-btn"
          disabled={saving}
          className="xploreos-pill-btn xploreos-pill-green"
          style={{ padding: '4px 10px', fontSize: 12 }}
          onClick={onSave}
        >
          <Save size={13} /> {saving ? 'Saving…' : 'Save Art'}
        </button>
        <button
          type="button"
          className="xploreos-pill-btn"
          style={{ padding: '4px 8px', fontSize: 12 }}
          onClick={() => onOpenFinder('My Art')}
          title="Open My Art folder"
        >
          <FolderOpen size={13} />
        </button>
      </div>
    </div>

    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '7px 12px',
        borderBottom: '1px solid var(--xplore-border-hairline)',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
        {SKETCH_SWATCHES.map((sw) => (
          <button
            key={sw.hex}
            type="button"
            aria-label={sw.name}
            title={sw.name}
            onClick={() => onSelectColor(sw.hex)}
            style={{
              width: 22,
              height: 22,
              borderRadius: '50%',
              background: sw.hex,
              border: color === sw.hex ? '2.5px solid var(--xplore-accent-cyan)' : '1.5px solid rgba(148,163,184,0.5)',
              cursor: 'pointer',
              padding: 0,
            }}
          />
        ))}
      </div>

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
        {BRUSH_SIZES.map((sz) => (
          <button
            key={sz}
            type="button"
            aria-label={`Brush size ${sz}`}
            className={`xploreos-pill-btn ${brushSize === sz ? 'xploreos-pill-blue' : ''}`}
            style={{ width: 28, height: 26, padding: 0 }}
            onClick={() => onSelectBrushSize(sz)}
          >
            <span
              style={{
                width: Math.min(16, Math.max(4, sz * 0.7)),
                height: Math.min(16, Math.max(4, sz * 0.7)),
                borderRadius: '50%',
                background: 'currentColor',
              }}
            />
          </button>
        ))}
      </div>

      {tool === 'stamp' && (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          {SKETCH_STAMPS.map((st) => (
            <button
              key={st.id}
              type="button"
              className={`xploreos-pill-btn ${stampId === st.id ? 'xploreos-pill-amber' : ''}`}
              style={{ padding: '3px 8px', fontSize: 11.5 }}
              onClick={() => onSelectStamp(st.id)}
            >
              {st.label}
            </button>
          ))}
        </div>
      )}
    </div>
  </>
);
