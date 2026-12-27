import React, { useEffect, useRef, useState } from 'react';
import type { InteractiveBoardSpec } from '@xploreos/shared';
import { ArrowRight, Eraser, Heart, PenTool, RotateCcw, Send } from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';

export interface InteractiveChalkboardProps {
  stepKey: string;
  board: InteractiveBoardSpec;
  busy: boolean;
  onSubmitBoardAction: (patch: {
    movedDots?: number;
    currentAt?: number;
    placedTiles?: string[];
    answerText?: string;
  }) => void;
}

export const InteractiveChalkboard: React.FC<InteractiveChalkboardProps> = ({
  stepKey,
  board,
  busy,
  onSubmitBoardAction,
}) => {
  const [movedDots, setMovedDots] = useState(board.movedDots ?? 0);
  const [currentAt, setCurrentAt] = useState(board.currentAt ?? board.startAt ?? 0);
  const [placedTiles, setPlacedTiles] = useState<string[]>(board.placedTiles ?? []);
  const [inkMode, setInkMode] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  useEffect(() => {
    setMovedDots(board.movedDots ?? 0);
    setCurrentAt(board.currentAt ?? board.startAt ?? 0);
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

  const firstCount = board.firstCount ?? 9;
  const secondCount = board.secondCount ?? 6;
  const maxMove = Math.min(10 - firstCount, secondCount);
  const topFilled = firstCount + movedDots;
  const bottomLeft = Math.max(0, secondCount - movedDots);

  const nlMin = board.min ?? 20;
  const nlMax = board.max ?? 60;
  const nlPct = (v: number) => `${Math.max(4, Math.min(96, ((v - nlMin) / Math.max(1, nlMax - nlMin)) * 100))}%`;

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

      {/* 1. Interactive Ten-Frame Bridge */}
      {board.kind === 'ten_frame_bridge' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="board-ten-frame">
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6, color: '#1d4ed8' }}>
              Top Ten-Frame ({topFilled} / 10)
            </div>
            <div className="cls-tenframe-grid">
              {Array.from({ length: 10 }, (_, i) => {
                const isOrig = i < firstCount;
                const isBridged = i >= firstCount && i < topFilled;
                return (
                  <div key={i} className="cls-tenframe-cell">
                    {isOrig && <span className="cls-dot is-blue" />}
                    {isBridged && <span className="cls-dot is-bridged" />}
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6, color: '#b91c1c' }}>
              Bottom Frame ({bottomLeft} leftover)
            </div>
            <div className="cls-tenframe-grid">
              {Array.from({ length: 10 }, (_, i) => (
                <div key={i} className="cls-tenframe-cell">
                  {i < bottomLeft && <span className="cls-dot is-red" />}
                </div>
              ))}
            </div>
          </div>

          <div className="cls-board-interactive" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="cls-btn is-emerald"
              data-testid="board-move-dot-btn"
              disabled={movedDots >= maxMove || busy}
              onClick={() => {
                uiSfx.clickThunk();
                setMovedDots((n) => Math.min(maxMove, n + 1));
              }}
            >
              <ArrowRight size={14} />
              <span>Move 1 Dot Up ({movedDots}/{maxMove})</span>
            </button>
            <button
              type="button"
              className="cls-btn"
              style={{ background: '#ffffff', color: '#0f172a', borderColor: '#94a3b8' }}
              disabled={movedDots === 0}
              onClick={() => {
                uiSfx.clickThunk();
                setMovedDots(0);
              }}
            >
              <RotateCcw size={13} />
              <span>Reset Dots</span>
            </button>
            {movedDots > 0 && (
              <span style={{ fontSize: 13.5, fontWeight: 800, color: '#047857' }}>
                Now showing: {topFilled} + {bottomLeft} = ?
              </span>
            )}
          </div>
        </div>
      )}

      {/* 2. Interactive Number Line Hops */}
      {board.kind === 'number_line_jump' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="board-number-line">
          <div style={{ position: 'relative', height: 96, marginTop: 12 }}>
            <div style={{ position: 'absolute', left: '4%', right: '4%', top: 56, height: 4, background: '#1e293b', borderRadius: 2 }} />
            <div
              style={{
                position: 'absolute',
                left: nlPct(board.startAt ?? nlMin),
                top: 44,
                transform: 'translateX(-50%)',
                textAlign: 'center',
              }}
            >
              <div style={{ width: 12, height: 12, borderRadius: 99, background: '#64748b', margin: '0 auto' }} />
              <div style={{ fontSize: 12, fontWeight: 700, marginTop: 12 }}>Start {board.startAt}</div>
            </div>
            <div
              style={{
                position: 'absolute',
                left: nlPct(currentAt),
                top: 16,
                transform: 'translateX(-50%)',
                textAlign: 'center',
                transition: 'left 180ms ease',
              }}
            >
              <div
                style={{
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: '#0284c7',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 800,
                }}
              >
                {currentAt}
              </div>
              <div style={{ width: 2, height: 18, background: '#0284c7', margin: '0 auto' }} />
            </div>
          </div>

          <div className="cls-board-interactive" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(board.stepChoices ?? [10, 1, -1]).map((delta) => (
              <button
                key={delta}
                type="button"
                className="cls-btn is-primary"
                data-testid={`board-hop-${delta}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setCurrentAt((v) => Math.max(nlMin, Math.min(nlMax, v + delta)));
                }}
              >
                {delta > 0 ? `+${delta}` : delta}
              </button>
            ))}
            <button
              type="button"
              className="cls-btn is-emerald"
              data-testid="board-check-numberline"
              disabled={busy}
              onClick={() => onSubmitBoardAction({ currentAt, answerText: String(currentAt) })}
            >
              <Send size={13} />
              <span>Check Landing ({currentAt})</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. Interactive Elkonin Sound Boxes */}
      {board.kind === 'elkonin_boxes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="board-elkonin">
          {board.wordClue && (
            <div style={{ fontSize: 13, color: '#475569' }}>
              Clue: <strong>{board.wordClue}</strong>
            </div>
          )}
          <div className="cls-elkonin-row">
            {Array.from({ length: board.boxCount ?? 3 }, (_, i) => {
              const isHeart = (board.heartIndices ?? []).includes(i);
              return (
                <div key={i} className="cls-elkonin-box">
                  {isHeart && (
                    <Heart
                      size={14}
                      fill="#ef4444"
                      color="#ef4444"
                      style={{ position: 'absolute', top: 5, right: 6 }}
                    />
                  )}
                  <span>{placedTiles[i] ?? ''}</span>
                </div>
              );
            })}
          </div>
          <div className="cls-board-interactive" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(board.tileChoices ?? []).map((tile, idx) => (
              <button
                key={`${tile}-${idx}`}
                type="button"
                className="cls-tile-btn"
                data-testid={`elkonin-tile-${tile}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setPlacedTiles((prev) =>
                    prev.length < (board.boxCount ?? 3) ? [...prev, tile] : prev
                  );
                }}
              >
                {tile}
              </button>
            ))}
          </div>
          <div className="cls-board-interactive" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="cls-btn is-emerald"
              data-testid="board-check-elkonin"
              disabled={placedTiles.length === 0 || busy}
              onClick={() =>
                onSubmitBoardAction({ placedTiles, answerText: placedTiles.join('-') })
              }
            >
              <Send size={13} />
              <span>Check Word ({placedTiles.join(' · ') || 'empty'})</span>
            </button>
            <button
              type="button"
              className="cls-btn"
              style={{ background: '#ffffff', color: '#0f172a', borderColor: '#94a3b8' }}
              onClick={() => setPlacedTiles([])}
            >
              <RotateCcw size={13} />
              <span>Clear Boxes</span>
            </button>
          </div>
        </div>
      )}

      {/* 4. Visual Balance Scale */}
      {board.kind === 'balance_scale' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '12px 0' }} data-testid="board-balance-scale">
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 22, fontWeight: 800 }}>
            <span style={{ padding: '10px 18px', borderRadius: 12, background: '#dbeafe', border: '2px solid #2563eb' }}>
              {board.leftExpr ?? '7 + 5'}
            </span>
            <span style={{ fontSize: 28 }}>=</span>
            <span style={{ padding: '10px 18px', borderRadius: 12, background: '#dcfce7', border: '2px solid #059669' }}>
              {board.rightKnown ?? 10} + [ ? ]
            </span>
          </div>
          <div style={{ width: '72%', height: 6, background: '#334155', borderRadius: 4 }} />
          <div style={{ width: 0, height: 0, borderLeft: '18px solid transparent', borderRight: '18px solid transparent', borderBottom: '26px solid #475569' }} />
        </div>
      )}

      {/* 5. Sketch / Reflection Guide */}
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

      {/* Freehand Chalk Sketch Overlay Canvas */}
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
