import React, { useEffect, useRef } from 'react';
import { Eraser, Pencil, Trash2, Undo2 } from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';
import type { InteractionMode } from './types';

export interface ScratchToolStripProps {
  scratchTool: 'pencil' | 'eraser';
  onSelectTool: (tool: 'pencil' | 'eraser') => void;
  canUndo: boolean;
  onUndo: () => void;
  onClearPage: () => void;
}

export const ScratchToolStrip: React.FC<ScratchToolStripProps> = ({
  scratchTool,
  onSelectTool,
  canUndo,
  onUndo,
  onClearPage,
}) => {
  return (
    <div className="xpv-scratch-strip" data-testid="preview-scratch-strip">
      <span style={{ fontWeight: 700, opacity: 0.85 }}>Margin Scratchwork:</span>
      <button
        type="button"
        data-testid="preview-tool-graphite"
        className={`xpv-btn ${scratchTool === 'pencil' ? 'is-active' : ''}`}
        style={{ minHeight: 26, padding: '2px 9px', fontSize: 12 }}
        onClick={() => {
          uiSfx.clickThunk();
          onSelectTool('pencil');
        }}
      >
        <Pencil size={12} /> Graphite
      </button>
      <button
        type="button"
        data-testid="preview-tool-eraser"
        className={`xpv-btn ${scratchTool === 'eraser' ? 'is-active' : ''}`}
        style={{ minHeight: 26, padding: '2px 9px', fontSize: 12 }}
        onClick={() => {
          uiSfx.clickThunk();
          onSelectTool('eraser');
        }}
      >
        <Eraser size={12} /> Eraser
      </button>
      <button
        type="button"
        data-testid="preview-tool-undo"
        className="xpv-btn"
        disabled={!canUndo}
        style={{ minHeight: 26, padding: '2px 9px', fontSize: 12 }}
        onClick={onUndo}
      >
        <Undo2 size={12} /> Undo
      </button>
      <button
        type="button"
        data-testid="preview-tool-clear"
        className="xpv-btn"
        style={{ minHeight: 26, padding: '2px 9px', fontSize: 12 }}
        onClick={onClearPage}
      >
        <Trash2 size={12} /> Clear Page
      </button>
      <span style={{ marginLeft: 'auto', opacity: 0.72 }}>
        Sketch ten-frame dots or regrouping marks right on the paper!
      </span>
    </div>
  );
};

export interface ScratchInkLayerProps {
  canvasRef: React.RefObject<HTMLCanvasElement>;
  mode: InteractionMode;
  scratchTool: 'pencil' | 'eraser';
  currentPage: number;
  basePageSize: { width: number; height: number };
  worksheetId?: string;
  scratchRef: React.MutableRefObject<Record<string, string>>;
  onCommitStroke: (page: number, prevSnapshot: string | null, nextDataUrl: string) => void;
}

export const ScratchInkLayer: React.FC<ScratchInkLayerProps> = ({
  canvasRef,
  mode,
  scratchTool,
  currentPage,
  basePageSize,
  worksheetId,
  scratchRef,
  onCommitStroke,
}) => {
  const drawStateRef = useRef<{
    active: boolean;
    pointerId: number;
    prevSnapshot: string | null;
    lastX: number;
    lastY: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, [canvasRef]);

  // Restore scratchwork canvas when page or document dimensions change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const targetW = Math.max(800, Math.round(basePageSize.width * 2));
    const targetH = Math.max(800, Math.round(basePageSize.height * 2));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const savedUrl = scratchRef.current[String(currentPage)];
    if (!savedUrl) return;
    const img = new Image();
    img.onload = () => {
      if (cancelled || !canvas.width || !canvas.height) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = savedUrl;
    return () => {
      cancelled = true;
    };
  }, [basePageSize.height, basePageSize.width, canvasRef, currentPage, scratchRef, worksheetId]);

  const getScratchPoint = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  };

  const handleScratchDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'pencil' || e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const pt = getScratchPoint(e);
    const prevSnapshot = scratchRef.current[String(currentPage)] ?? null;
    drawStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      prevSnapshot,
      lastX: pt.x,
      lastY: pt.y,
    };
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (scratchTool === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.lineWidth = 28;
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = '#4B5563';
        ctx.lineWidth = 3.4;
      }
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
      ctx.stroke();
      ctx.restore();
    }
  };

  const handleScratchMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = drawStateRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pt = getScratchPoint(e);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (scratchTool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 28;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#4B5563';
      ctx.lineWidth = 3.4;
    }
    ctx.beginPath();
    ctx.moveTo(st.lastX, st.lastY);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();
    st.lastX = pt.x;
    st.lastY = pt.y;
  };

  const finishScratchStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = drawStateRef.current;
    if (!st || !st.active || st.pointerId !== e.pointerId) return;
    drawStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const nextUrl = canvas.toDataURL('image/png');
    onCommitStroke(currentPage, st.prevSnapshot, nextUrl);
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="preview-scratch-canvas"
      className={`xpv-scratch-canvas ${
        mode === 'pencil' ? (scratchTool === 'eraser' ? 'is-erasing' : 'is-drawing') : ''
      }`}
      onPointerDown={handleScratchDown}
      onPointerMove={handleScratchMove}
      onPointerUp={finishScratchStroke}
      onPointerCancel={finishScratchStroke}
    />
  );
};
