import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { DeskFolder, VisualTheme } from '@xploreos/shared';
import { saveKidArtPng } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import {
  drawSketchStamp,
  floodFillCanvas,
  type SketchStampId,
  type SketchTool,
} from './xplore-sketch/sketch-utils';
import { SketchToolbar } from './xplore-sketch/SketchToolbar';

export interface XploreSketchProps {
  visualTheme: VisualTheme;
  focused: boolean;
  initialImageDataUrl?: string | null;
  onOpenFinder: (folder: DeskFolder) => void;
  onSaved: (filename: string) => void;
  onNotify: (msg: string) => void;
}

const CANVAS_W = 860;
const CANVAS_H = 520;
const MAX_HISTORY = 20;

export const XploreSketch: React.FC<XploreSketchProps> = React.memo(({
  focused,
  initialImageDataUrl,
  onOpenFinder,
  onSaved,
  onNotify,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const historyIdxRef = useRef<number>(-1);
  const drawingRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    snapshot: ImageData | null;
  }>({ active: false, startX: 0, startY: 0, lastX: 0, lastY: 0, snapshot: null });

  const [tool, setTool] = useState<SketchTool>('pen');
  const [color, setColor] = useState<string>('#38BDF8');
  const [brushSize, setBrushSize] = useState<number>(7);
  const [symmetry, setSymmetry] = useState<boolean>(false);
  const [stampId, setStampId] = useState<SketchStampId>('rocket');
  const [filename, setFilename] = useState<string>('MY_SKETCH');
  const [saving, setSaving] = useState<boolean>(false);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [canRedo, setCanRedo] = useState<boolean>(false);

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(historyIdxRef.current > 0);
    setCanRedo(historyIdxRef.current < historyRef.current.length - 1);
  }, []);

  const pushSnapshot = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const snap = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
    const next = historyRef.current.slice(0, historyIdxRef.current + 1);
    next.push(snap);
    if (next.length > MAX_HISTORY) next.shift();
    historyRef.current = next;
    historyIdxRef.current = next.length - 1;
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const fillWhiteCanvas = useCallback(() => {
    const ctx = canvasRef.current?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    pushSnapshot();
  }, [pushSnapshot]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    if (initialImageDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        const scale = Math.min(CANVAS_W / Math.max(1, img.width), CANVAS_H / Math.max(1, img.height));
        const dw = Math.round(img.width * scale);
        const dh = Math.round(img.height * scale);
        const dx = Math.round((CANVAS_W - dw) / 2);
        const dy = Math.round((CANVAS_H - dh) / 2);
        ctx.drawImage(img, dx, dy, dw, dh);
        setFilename((prev) => (prev === 'MY_SKETCH' ? 'SNAP_EDIT' : prev));
        pushSnapshot();
      };
      img.src = initialImageDataUrl;
    } else {
      pushSnapshot();
    }
  }, [initialImageDataUrl, pushSnapshot]);

  const undo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    const ctx = canvasRef.current?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    historyIdxRef.current -= 1;
    ctx.putImageData(historyRef.current[historyIdxRef.current], 0, 0);
    uiSfx.clickThunk();
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const redo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    const ctx = canvasRef.current?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    historyIdxRef.current += 1;
    ctx.putImageData(historyRef.current[historyIdxRef.current], 0, 0);
    uiSfx.clickThunk();
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleSave = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || saving) return;
    setSaving(true);
    uiSfx.clickThunk();
    const dataUrl = canvas.toDataURL('image/png');
    const clean = filename.trim().replace(/[^a-zA-Z0-9._ -]/g, '_') || 'MY_SKETCH';
    const res = await saveKidArtPng('My Art', `${clean.replace(/\.png$/i, '')}.PNG`, dataUrl);
    setSaving(false);
    if (res.ok) {
      uiSfx.coinMintFanfare();
      onSaved(res.savedName);
      onNotify(`Saved ${res.savedName} to My Art!`);
    } else {
      onNotify('Saved locally in preview — connect appliance to persist.');
    }
  }, [filename, onNotify, onSaved, saving]);

  useEffect(() => {
    if (!focused) return;
    const TOOL_HOTKEYS: Record<string, SketchTool> = {
      p: 'pen',
      m: 'marker',
      e: 'eraser',
      f: 'fill',
      l: 'line',
      b: 'rect',
      o: 'circle',
      s: 'stamp',
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const lower = e.key.toLowerCase();
      if (lower === 'x') {
        e.preventDefault();
        uiSfx.clickThunk();
        setSymmetry((v) => !v);
      } else if (TOOL_HOTKEYS[lower]) {
        e.preventDefault();
        uiSfx.clickThunk();
        setTool(TOOL_HOTKEYS[lower]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focused, handleSave, redo, undo]);

  const pointFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_W,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_H,
    };
  };

  const strokeSegment = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = tool === 'eraser' ? '#FFFFFF' : color;
    ctx.globalAlpha = tool === 'marker' ? 0.35 : 1;
    ctx.lineWidth = tool === 'marker' ? brushSize * 2 : tool === 'eraser' ? brushSize * 2.2 : brushSize;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    if (symmetry) {
      ctx.beginPath();
      ctx.moveTo(CANVAS_W - x0, y0);
      ctx.lineTo(CANVAS_W - x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  };

  const drawShape = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => {
    const drawOne = (ax: number, ay: number, bx: number, by: number) => {
      ctx.beginPath();
      if (tool === 'line') {
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      } else if (tool === 'rect') {
        ctx.rect(ax, ay, bx - ax, by - ay);
      } else if (tool === 'circle') {
        const rx = Math.abs(bx - ax) / 2;
        const ry = Math.abs(by - ay) / 2;
        ctx.ellipse((ax + bx) / 2, (ay + by) / 2, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
      }
      ctx.stroke();
    };
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawOne(x0, y0, x1, y1);
    if (symmetry) drawOne(CANVAS_W - x0, y0, CANVAS_W - x1, y1);
    ctx.restore();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const ctx = canvasRef.current?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = pointFromEvent(e);

    if (tool === 'fill') {
      if (floodFillCanvas(ctx, x, y, color)) {
        uiSfx.clickThunk();
        pushSnapshot();
      }
      return;
    }

    if (tool === 'stamp') {
      const r = Math.max(22, brushSize * 3.4);
      drawSketchStamp(ctx, stampId, x, y, r, color);
      if (symmetry) drawSketchStamp(ctx, stampId, CANVAS_W - x, y, r, color);
      uiSfx.clickThunk();
      pushSnapshot();
      return;
    }

    const isShape = tool === 'line' || tool === 'rect' || tool === 'circle';
    drawingRef.current = {
      active: true,
      startX: x,
      startY: y,
      lastX: x,
      lastY: y,
      snapshot: isShape ? ctx.getImageData(0, 0, CANVAS_W, CANVAS_H) : null,
    };
    if (!isShape) {
      strokeSegment(ctx, x, y, x + 0.1, y + 0.1);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drawingRef.current;
    if (!d.active) return;
    const ctx = canvasRef.current?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const { x, y } = pointFromEvent(e);
    if (d.snapshot) {
      ctx.putImageData(d.snapshot, 0, 0);
      drawShape(ctx, d.startX, d.startY, x, y);
    } else {
      strokeSegment(ctx, d.lastX, d.lastY, x, y);
      d.lastX = x;
      d.lastY = y;
    }
  };

  const handlePointerUp = () => {
    if (!drawingRef.current.active) return;
    drawingRef.current.active = false;
    drawingRef.current.snapshot = null;
    pushSnapshot();
  };

  return (
    <div
      data-testid="xplore-sketch"
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--xplore-surface-window)',
        color: 'var(--xplore-text-primary)',
      }}
    >
      <SketchToolbar
        tool={tool}
        color={color}
        brushSize={brushSize}
        symmetry={symmetry}
        stampId={stampId}
        filename={filename}
        saving={saving}
        canUndo={canUndo}
        canRedo={canRedo}
        onSelectTool={setTool}
        onSelectColor={setColor}
        onSelectBrushSize={setBrushSize}
        onToggleSymmetry={() => setSymmetry((s) => !s)}
        onSelectStamp={setStampId}
        onFilenameChange={setFilename}
        onUndo={undo}
        onRedo={redo}
        onClear={fillWhiteCanvas}
        onSave={() => void handleSave()}
        onOpenFinder={onOpenFinder}
      />

      {/* Interactive Canvas Workspace (container-query aspect fit prevents vertical/horizontal clipping) */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          containerType: 'size',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 12,
          background: 'rgba(8, 12, 18, 0.35)',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: `min(calc(100cqw - 24px), calc((100cqh - 24px) * ${CANVAS_W} / ${CANVAS_H}))`,
            height: `min(calc(100cqh - 24px), calc((100cqw - 24px) * ${CANVAS_H} / ${CANVAS_W}))`,
            flexShrink: 0,
          }}
        >
          <canvas
            ref={canvasRef}
            data-testid="xplore-sketch-canvas"
            width={CANVAS_W}
            height={CANVAS_H}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              width: '100%',
              height: '100%',
              display: 'block',
              borderRadius: 10,
              background: '#FFFFFF',
              boxShadow: '0 10px 26px rgba(0, 0, 0, 0.32)',
              cursor: tool === 'fill' ? 'cell' : 'crosshair',
              touchAction: 'none',
            }}
          />
          {symmetry && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: '50%',
                borderLeft: '1.5px dashed rgba(56, 189, 248, 0.65)',
                pointerEvents: 'none',
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
});

XploreSketch.displayName = 'XploreSketch';
