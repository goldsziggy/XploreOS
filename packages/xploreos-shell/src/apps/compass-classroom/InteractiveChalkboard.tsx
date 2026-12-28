import React, { useEffect, useRef, useState } from 'react';
import type { InteractiveBoardSpec } from '@xploreos/shared';
import { Eraser, PenTool } from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';
import {
  BalanceScaleBoard,
  ElkoninSoundBoard,
  NumberLineHopBoard,
  TenFrameBridgeBoard,
  type BoardActionPatch,
} from './ChalkboardManipulatives';
import { CompassRoseLabBoard, LightBeamLabBoard } from './ChalkboardStemLabs';

export interface InteractiveChalkboardProps {
  stepKey: string;
  board: InteractiveBoardSpec;
  busy: boolean;
  onMovedDotsChange?: (movedDots: number) => void;
  onSubmitBoardAction: (patch: BoardActionPatch) => void;
}

export const InteractiveChalkboard: React.FC<InteractiveChalkboardProps> = ({
  stepKey,
  board,
  busy,
  onMovedDotsChange,
  onSubmitBoardAction,
}) => {
  const [movedDots, setMovedDots] = useState(board.movedDots ?? 0);
  const [currentAt, setCurrentAt] = useState(board.currentAt ?? board.startAt ?? 0);
  const [hops, setHops] = useState<Array<{ from: number; to: number; delta: number }>>([]);
  const [placedTiles, setPlacedTiles] = useState<string[]>(board.placedTiles ?? []);
  const [inkMode, setInkMode] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  useEffect(() => {
    const initialDots = board.movedDots ?? 0;
    setMovedDots(initialDots);
    onMovedDotsChange?.(initialDots);
    setCurrentAt(board.currentAt ?? board.startAt ?? 0);
    setHops([]);
    setPlacedTiles(board.placedTiles ?? []);
    setInkMode(false);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && canvasRef.current) {
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    // Reset local board manipulation and drawing mode only when advancing to a different lesson step
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  const clearInk = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && canvasRef.current) {
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  };

  const pt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * e.currentTarget.height,
    };
  };

  const nlMin = board.min ?? 20;
  const nlMax = board.max ?? 60;

  return (
    <div className="cls-chalkboard" data-testid="classroom-chalkboard" data-board-kind={board.kind}>
      <div
        className="cls-board-interactive"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}
      >
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#0369a1' }}>
            Interactive Chalkboard
          </div>
          <h3 style={{ margin: '2px 0 0', fontSize: 17, color: '#0f172a' }}>{board.title}</h3>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="cls-btn"
            style={{
              background: inkMode ? '#0f172a' : '#ffffff',
              color: inkMode ? '#ffffff' : '#0f172a',
              borderColor: '#94a3b8',
            }}
            data-testid="chalkboard-ink-toggle"
            onClick={() => {
              uiSfx.clickThunk();
              setInkMode((v) => !v);
            }}
          >
            <PenTool size={13} />
            <span>{inkMode ? 'Drawing ON' : 'Draw on Board'}</span>
          </button>
          {inkMode && (
            <button
              type="button"
              className="cls-btn"
              data-testid="chalkboard-clear-ink"
              style={{ background: '#ffffff', color: '#0f172a', borderColor: '#94a3b8' }}
              onClick={clearInk}
            >
              <Eraser size={13} />
              <span>Clear Ink</span>
            </button>
          )}
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: '#1e293b' }}>{board.prompt}</p>

      {board.kind === 'ten_frame_bridge' && (
        <TenFrameBridgeBoard
          board={board}
          movedDots={movedDots}
          busy={busy}
          onChangeMovedDots={(next) => {
            setMovedDots(next);
            onMovedDotsChange?.(next);
          }}
        />
      )}

      {board.kind === 'number_line_jump' && (
        <NumberLineHopBoard
          board={board}
          currentAt={currentAt}
          hops={hops}
          busy={busy}
          onHop={(delta) => {
            uiSfx.clickThunk();
            setCurrentAt((prev) => {
              const next = Math.max(nlMin, Math.min(nlMax, prev + delta));
              if (next !== prev) {
                setHops((list) => [...list.slice(-7), { from: prev, to: next, delta: next - prev }]);
              }
              return next;
            });
          }}
          onReset={() => {
            uiSfx.clickThunk();
            setCurrentAt(board.startAt ?? nlMin);
            setHops([]);
          }}
          onSubmitBoardAction={onSubmitBoardAction}
        />
      )}

      {board.kind === 'elkonin_boxes' && (
        <ElkoninSoundBoard
          key={stepKey}
          board={board}
          placedTiles={placedTiles}
          busy={busy}
          onChangePlacedTiles={setPlacedTiles}
          onSubmitBoardAction={onSubmitBoardAction}
        />
      )}

      {board.kind === 'balance_scale' && (
        <BalanceScaleBoard
          key={stepKey}
          board={board}
          busy={busy}
          onSubmitBoardAction={onSubmitBoardAction}
        />
      )}

      {board.kind === 'light_beam_lab' && (
        <LightBeamLabBoard
          key={stepKey}
          board={board}
          busy={busy}
          onSubmitBoardAction={onSubmitBoardAction}
        />
      )}

      {board.kind === 'compass_rose_lab' && (
        <CompassRoseLabBoard
          key={stepKey}
          board={board}
          busy={busy}
          onSubmitBoardAction={onSubmitBoardAction}
        />
      )}

      {board.kind === 'sketch_pad' && (board.guideLines?.length ?? 0) > 0 && (
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 1.6, color: '#334155' }}>
          {board.guideLines!.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}

      {board.caption && (
        <div style={{ marginTop: 'auto', fontSize: 12.5, color: '#475569', fontStyle: 'italic' }}>
          {board.caption}
        </div>
      )}

      <canvas
        ref={canvasRef}
        width={680}
        height={380}
        data-testid="chalkboard-ink-canvas"
        onPointerDown={(e) => {
          if (!inkMode) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = pt(e);
          drawRef.current = { active: true, x: p.x, y: p.y };
        }}
        onPointerMove={(e) => {
          if (!inkMode || !drawRef.current.active) return;
          const ctx = canvasRef.current?.getContext('2d');
          if (!ctx) return;
          const p = pt(e);
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(drawRef.current.x, drawRef.current.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          drawRef.current.x = p.x;
          drawRef.current.y = p.y;
        }}
        onPointerUp={() => {
          drawRef.current.active = false;
        }}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          zIndex: 2,
          pointerEvents: inkMode ? 'auto' : 'none',
          cursor: inkMode ? 'crosshair' : 'default',
          borderRadius: 14,
        }}
      />
    </div>
  );
};
