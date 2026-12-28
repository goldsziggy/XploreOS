import React, { useMemo, useState } from 'react';
import type { InteractiveBoardSpec } from '@xploreos/shared';
import { ArrowRight, Check, Heart, Minus, Plus, RotateCcw, Scale, Send, Sparkles } from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';
import { speakPhonemeTile } from './ChalkboardStemLabs';
import './manipulatives.css';

export interface BoardActionPatch {
  movedDots?: number;
  currentAt?: number;
  placedTiles?: string[];
  answerText?: string;
}

function evalSimpleAdditiveExpr(expr?: string): number | null {
  if (!expr) return null;
  const cleaned = expr.replace(/\s+/g, '');
  if (!/^\d+(?:[+-]\d+)*$/.test(cleaned)) return null;
  const tokens = cleaned.match(/[+-]?\d+/g);
  if (!tokens) return null;
  return tokens.reduce((sum, tok) => sum + Number(tok), 0);
}

/* 1. Interactive Ten-Frame Bridge (click dots directly OR button) */
export const TenFrameBridgeBoard: React.FC<{
  board: InteractiveBoardSpec;
  movedDots: number;
  busy: boolean;
  onChangeMovedDots: (next: number) => void;
}> = ({ board, movedDots, busy, onChangeMovedDots }) => {
  const firstCount = board.firstCount ?? 9;
  const secondCount = board.secondCount ?? 6;
  const maxMove = Math.min(10 - firstCount, secondCount);
  const topFilled = firstCount + movedDots;
  const bottomLeft = Math.max(0, secondCount - movedDots);
  const madeTen = topFilled === 10 && movedDots > 0;

  const hopOneUp = () => {
    if (movedDots >= maxMove || busy) return;
    const next = Math.min(maxMove, movedDots + 1);
    onChangeMovedDots(next);
    if (firstCount + next === 10) uiSfx.coinMintFanfare();
    else uiSfx.clickThunk();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="board-ten-frame">
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, fontWeight: 800, color: madeTen ? '#047857' : '#1d4ed8' }}>
            Top Ten-Frame ({topFilled} / 10)
          </span>
          {madeTen && (
            <span className="cls-friendly-ten-pill" data-testid="board-friendly-ten-badge">
              <Sparkles size={12} /> Friendly 10 Complete!
            </span>
          )}
        </div>
        <div className="cls-tenframe-grid">
          {Array.from({ length: 10 }, (_, i) => {
            const isOrig = i < firstCount;
            const isBridged = i >= firstCount && i < topFilled;
            const isEmptyTarget = !isOrig && !isBridged && movedDots < maxMove && !busy;
            return (
              <button
                key={i}
                type="button"
                className={`cls-tenframe-cell ${isEmptyTarget ? 'is-target-slot' : ''} ${madeTen ? 'is-full-ten' : ''}`}
                disabled={!isEmptyTarget}
                aria-label={isEmptyTarget ? 'Tap to hop a dot into this empty ten-frame slot' : `Slot ${i + 1}`}
                onClick={hopOneUp}
              >
                {isOrig && <span className="cls-dot is-blue" />}
                {isBridged && <span className="cls-dot is-bridged" />}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 6, color: '#b91c1c' }}>
          Bottom Frame ({bottomLeft} leftover{movedDots < maxMove ? ' · tap a red dot to hop it up!' : ''})
        </div>
        <div className="cls-tenframe-grid">
          {Array.from({ length: 10 }, (_, i) => {
            const hasRed = i < bottomLeft;
            const canTapRed = hasRed && movedDots < maxMove && !busy;
            return (
              <button
                key={i}
                type="button"
                className={`cls-tenframe-cell ${canTapRed ? 'is-clickable-dot' : ''}`}
                disabled={!canTapRed}
                aria-label={canTapRed ? 'Tap red dot to move into top ten-frame' : `Bottom slot ${i + 1}`}
                onClick={hopOneUp}
              >
                {hasRed && <span className="cls-dot is-red" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="cls-board-interactive" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          className="cls-btn is-emerald"
          data-testid="board-move-dot-btn"
          disabled={movedDots >= maxMove || busy}
          onClick={hopOneUp}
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
            onChangeMovedDots(0);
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
  );
};

/* 2. Open Number Line with Friendly-Ten Landmarks & SVG Hop Arcs */
export const NumberLineHopBoard: React.FC<{
  board: InteractiveBoardSpec;
  currentAt: number;
  hops: Array<{ from: number; to: number; delta: number }>;
  busy: boolean;
  onHop: (delta: number) => void;
  onReset: () => void;
  onSubmitBoardAction: (patch: BoardActionPatch) => void;
}> = ({ board, currentAt, hops, busy, onHop, onReset, onSubmitBoardAction }) => {
  const nlMin = board.min ?? 20;
  const nlMax = board.max ?? 60;
  const span = Math.max(1, nlMax - nlMin);
  const startAt = board.startAt ?? nlMin;
  const toX = (v: number) => 4 + Math.max(0, Math.min(1, (v - nlMin) / span)) * 92;

  const landmarks = useMemo(() => {
    const ticks: number[] = [];
    const firstTen = Math.ceil(nlMin / 10) * 10;
    for (let t = firstTen; t <= nlMax; t += 10) ticks.push(t);
    if (!ticks.includes(nlMin)) ticks.unshift(nlMin);
    if (!ticks.includes(nlMax)) ticks.push(nlMax);
    return ticks;
  }, [nlMax, nlMin]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="board-number-line">
      <div style={{ position: 'relative', height: 118, marginTop: 6 }}>
        {/* SVG Jump Arcs & Landmark Ticks */}
        <svg viewBox="0 0 100 62" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
          <line x1="4" y1="42" x2="96" y2="42" stroke="#1e293b" strokeWidth="1.6" strokeLinecap="round" />
          {landmarks.map((t) => {
            const x = toX(t);
            const isTen = t % 10 === 0;
            return (
              <g key={t}>
                <line x1={x} y1={isTen ? 37 : 39} x2={x} y2={isTen ? 47 : 45} stroke={isTen ? '#059669' : '#64748b'} strokeWidth={isTen ? '1.3' : '0.8'} />
              </g>
            );
          })}
          {hops.map((h, idx) => {
            const x1 = toX(h.from);
            const x2 = toX(h.to);
            const midX = (x1 + x2) / 2;
            const arcLift = Math.max(10, Math.min(26, Math.abs(x2 - x1) * 0.55 + 10));
            return (
              <path
                key={`${idx}-${h.from}-${h.to}`}
                d={`M ${x1} 40 Q ${midX} ${40 - arcLift} ${x2} 40`}
                fill="none"
                stroke={h.delta >= 0 ? '#0284c7' : '#d97706'}
                strokeWidth="1.2"
                strokeDasharray="2 1.2"
              />
            );
          })}
        </svg>

        {landmarks.map((t) => (
          <div
            key={`lbl-${t}`}
            style={{
              position: 'absolute',
              left: `${toX(t)}%`,
              top: 88,
              transform: 'translateX(-50%)',
              fontSize: 11,
              fontWeight: t % 10 === 0 ? 800 : 600,
              color: t % 10 === 0 ? '#047857' : '#64748b',
            }}
          >
            {t}
          </div>
        ))}

        {/* Start Marker */}
        <div style={{ position: 'absolute', left: `${toX(startAt)}%`, top: 72, transform: 'translateX(-50%)', textAlign: 'center' }}>
          <div style={{ width: 10, height: 10, borderRadius: 99, background: '#475569', margin: '0 auto' }} />
        </div>

        {/* Active Flag */}
        <div
          style={{
            position: 'absolute',
            left: `${toX(currentAt)}%`,
            top: 8,
            transform: 'translateX(-50%)',
            textAlign: 'center',
            transition: 'left 180ms ease',
          }}
        >
          <div style={{ padding: '3px 10px', borderRadius: 999, background: '#0284c7', color: '#ffffff', fontSize: 13, fontWeight: 800 }}>
            {currentAt}
          </div>
          <div style={{ width: 2, height: 34, background: '#0284c7', margin: '0 auto' }} />
        </div>
      </div>

      {hops.length > 0 && (
        <div style={{ fontSize: 12, fontWeight: 700, color: '#0369a1' }} data-testid="board-hop-trail">
          Path: {startAt} {hops.map((h) => (h.delta > 0 ? `+${h.delta}` : `${h.delta}`)).join(' ')} = {currentAt}
        </div>
      )}

      <div className="cls-board-interactive" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {(board.stepChoices ?? [10, 1, -1]).map((delta) => (
          <button
            key={delta}
            type="button"
            className="cls-btn is-primary"
            data-testid={`board-hop-${delta}`}
            disabled={busy}
            onClick={() => onHop(delta)}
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
        {hops.length > 0 && (
          <button
            type="button"
            className="cls-btn"
            data-testid="board-reset-numberline"
            style={{ background: '#ffffff', color: '#0f172a', borderColor: '#94a3b8' }}
            onClick={onReset}
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>
        )}
      </div>
    </div>
  );
};

/* 3. Bug-Free Interactive Elkonin Sound Boxes (Build / Inspect / Heart-Pick) */
export const ElkoninSoundBoard: React.FC<{
  board: InteractiveBoardSpec;
  placedTiles: string[];
  busy: boolean;
  onChangePlacedTiles: React.Dispatch<React.SetStateAction<string[]>>;
  onSubmitBoardAction: (patch: BoardActionPatch) => void;
}> = ({ board, placedTiles, busy, onChangePlacedTiles, onSubmitBoardAction }) => {
  const [tappedIndices, setTappedIndices] = useState<number[]>([]);
  const [pickedHeartTile, setPickedHeartTile] = useState<string | null>(null);
  const boxCount = board.boxCount ?? 3;
  const heartSet = new Set(board.heartIndices ?? []);

  const mode: 'build' | 'inspect' | 'heart_pick' =
    board.interactiveMode ??
    ((board.placedTiles?.length ?? 0) >= boxCount
      ? heartSet.size > 0
        ? 'heart_pick'
        : 'inspect'
      : 'build');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="board-elkonin" data-elkonin-mode={mode}>
      {board.wordClue && (
        <div style={{ fontSize: 13, color: '#475569' }}>
          Clue: <strong>{board.wordClue}</strong>
        </div>
      )}

      <div className="cls-elkonin-row">
        {Array.from({ length: boxCount }, (_, i) => {
          const isHeart = heartSet.has(i);
          const tileVal = placedTiles[i] ?? '';
          const tapped = tappedIndices.includes(i);
          const heartSelected = isHeart && pickedHeartTile === tileVal;
          return (
            <button
              key={i}
              type="button"
              className={`cls-elkonin-box ${tapped ? 'is-counted' : ''} ${heartSelected ? 'is-heart-selected' : ''}`}
              data-testid={`elkonin-box-${i}`}
              onClick={() => {
                uiSfx.clickThunk();
                if (tileVal) speakPhonemeTile(tileVal);
                if (mode === 'inspect') {
                  setTappedIndices((prev) => (prev.includes(i) ? prev : [...prev, i]));
                } else if (mode === 'heart_pick') {
                  if (tileVal) setPickedHeartTile(tileVal);
                } else if (tileVal) {
                  onChangePlacedTiles((prev) => prev.filter((_, idx) => idx !== i));
                }
              }}
            >
              {isHeart && (
                <Heart size={14} fill="#ef4444" color="#ef4444" style={{ position: 'absolute', top: 5, right: 6 }} />
              )}
              <span>{tileVal}</span>
              {mode === 'inspect' && tapped && (
                <span className="cls-elkonin-count-badge">{tappedIndices.indexOf(i) + 1}</span>
              )}
            </button>
          );
        })}
      </div>

      {mode === 'inspect' && (
        <div className="cls-board-interactive" style={{ fontSize: 12.5, fontWeight: 700, color: '#0369a1' }} data-testid="elkonin-inspect-guide">
          {tappedIndices.length === 0
            ? 'Tap each sound box left-to-right to clap and count the sounds, then pick your answer!'
            : `Counted ${tappedIndices.length} of ${boxCount} sound boxes — pick your sound count on the left!`}
        </div>
      )}

      {mode === 'heart_pick' && (
        <div className="cls-board-interactive" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: '#be123c' }}>
            Tap the tricky box with the ❤️ heart above it!
          </span>
          {pickedHeartTile && (
            <button
              type="button"
              className="cls-btn is-emerald"
              data-testid="board-check-heart"
              disabled={busy}
              onClick={() => onSubmitBoardAction({ answerText: pickedHeartTile })}
            >
              <Check size={13} />
              <span>Check Heart Part ({pickedHeartTile})</span>
            </button>
          )}
        </div>
      )}

      {mode === 'build' && (
        <>
          <div className="cls-board-interactive" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(board.tileChoices ?? []).map((tile, idx) => (
              <button
                key={`${tile}-${idx}`}
                type="button"
                className="cls-tile-btn"
                data-testid={`elkonin-tile-${tile}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  speakPhonemeTile(tile);
                  onChangePlacedTiles((prev) => (prev.length < boxCount ? [...prev, tile] : prev));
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
              onClick={() => onSubmitBoardAction({ placedTiles, answerText: placedTiles.join('-') })}
            >
              <Send size={13} />
              <span>Check Word ({placedTiles.join(' · ') || 'empty'})</span>
            </button>
            <button
              type="button"
              className="cls-btn"
              style={{ background: '#ffffff', color: '#0f172a', borderColor: '#94a3b8' }}
              onClick={() => onChangePlacedTiles([])}
            >
              <RotateCcw size={13} />
              <span>Clear Boxes</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
};

/* 4. Interactive Physics-Tilting Balance Scale */
export const BalanceScaleBoard: React.FC<{
  board: InteractiveBoardSpec;
  busy: boolean;
  onSubmitBoardAction: (patch: BoardActionPatch) => void;
}> = ({ board, busy, onSubmitBoardAction }) => {
  const [addedWeight, setAddedWeight] = useState(0);
  const leftExpr = board.leftExpr ?? '7 + 5';
  const rightKnown = board.rightKnown ?? 10;
  const leftTotal = evalSimpleAdditiveExpr(leftExpr) ?? 12;
  const rightTotal = rightKnown + addedWeight;
  const diff = leftTotal - rightTotal;
  const isBalanced = diff === 0;
  const tiltDeg = Math.max(-9, Math.min(9, -diff * 3.5));

  const adjustWeight = (delta: number) => {
    const next = Math.max(0, Math.min(12, addedWeight + delta));
    setAddedWeight(next);
    if (rightKnown + next === leftTotal) uiSfx.coinMintFanfare();
    else uiSfx.clickThunk();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '8px 0' }} data-testid="board-balance-scale">
      <div
        className={`cls-scale-status ${isBalanced ? 'is-balanced' : ''}`}
        data-testid="board-balance-status"
      >
        <Scale size={14} />
        <span>
          {isBalanced
            ? `Balanced! ${leftExpr} = ${rightKnown} + ${addedWeight}`
            : diff > 0
              ? 'Left side is heavier — tap +1 Weight on the right!'
              : 'Right side is heavier — take 1 weight off!'}
        </span>
      </div>

      <div className="cls-scale-stage">
        <div className="cls-scale-beam-wrap" style={{ transform: `rotate(${tiltDeg}deg)` }}>
          <div className="cls-scale-pans">
            <span className="cls-scale-pan is-left">{leftExpr}</span>
            <span style={{ fontSize: 24, fontWeight: 900, color: isBalanced ? '#059669' : '#475569' }}>
              {isBalanced ? '=' : diff > 0 ? '>' : '<'}
            </span>
            <span className={`cls-scale-pan is-right ${isBalanced ? 'is-balanced' : ''}`}>
              {rightKnown} + [{addedWeight > 0 ? ` ${addedWeight} ` : ' ? '}]
            </span>
          </div>
          <div className={`cls-scale-beam ${isBalanced ? 'is-balanced' : ''}`} />
        </div>
        <div className="cls-scale-fulcrum" />
      </div>

      {/* Visual +1 Weight Blocks Added */}
      <div style={{ display: 'flex', gap: 5, minHeight: 24, flexWrap: 'wrap', justifyContent: 'center' }}>
        {Array.from({ length: addedWeight }, (_, i) => (
          <span key={i} className="cls-weight-chip">+1</span>
        ))}
      </div>

      <div className="cls-board-interactive" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button
          type="button"
          className="cls-btn is-primary"
          data-testid="board-balance-add"
          disabled={busy || addedWeight >= 12}
          onClick={() => adjustWeight(1)}
        >
          <Plus size={14} />
          <span>Add +1 Weight</span>
        </button>
        <button
          type="button"
          className="cls-btn"
          data-testid="board-balance-sub"
          style={{ background: '#ffffff', color: '#0f172a', borderColor: '#94a3b8' }}
          disabled={busy || addedWeight === 0}
          onClick={() => adjustWeight(-1)}
        >
          <Minus size={14} />
          <span>-1</span>
        </button>
        <button
          type="button"
          className="cls-btn is-emerald"
          data-testid="board-check-balance"
          disabled={busy || addedWeight === 0}
          onClick={() => onSubmitBoardAction({ answerText: String(addedWeight) })}
        >
          <Send size={13} />
          <span>Check Balance ({addedWeight})</span>
        </button>
      </div>
    </div>
  );
};
