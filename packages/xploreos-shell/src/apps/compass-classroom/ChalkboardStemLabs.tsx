import React, { useState } from 'react';
import type { InteractiveBoardSpec } from '@xploreos/shared';
import { Compass as CompassIcon, Flashlight, Send } from 'lucide-react';
import { speakText } from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';
import type { BoardActionPatch } from './ChalkboardManipulatives';

type LightMaterial = 'glass' | 'wax_paper' | 'wood';
type CardinalDir = 'N' | 'E' | 'S' | 'W';

const PHONEME_AUDIO_MAP: Record<string, string> = {
  sh: 'shh',
  ch: 'chuh',
  ck: 'kuh',
  igh: 'eye',
  ai: 'ay',
  ea: 'ee',
  i: 'ih',
  a: 'ah',
  s: 'sss',
  d: 'duh',
  n: 'nnn',
  t: 'tuh',
  p: 'puh',
  h: 'huh',
};

export function speakPhonemeTile(tile: string): void {
  const clean = tile.trim().toLowerCase();
  if (!clean) return;
  const spoken = PHONEME_AUDIO_MAP[clean] ?? clean;
  void speakText(spoken);
}

const LIGHT_MATERIALS: ReadonlyArray<{
  id: LightMaterial;
  label: string;
  scienceTerm: string;
  wallResult: string;
  submitValue: string;
  barrierFill: string;
  barrierStroke: string;
  rightBeamOpacity: number;
  shadowWall: boolean;
}> = [
  {
    id: 'glass',
    label: 'Clear Glass',
    scienceTerm: 'Transparent',
    wallResult: 'Bright beam shines straight through!',
    submitValue: 'clear window glass',
    barrierFill: '#e0f2fe',
    barrierStroke: '#0284c7',
    rightBeamOpacity: 0.9,
    shadowWall: false,
  },
  {
    id: 'wax_paper',
    label: 'Wax Paper',
    scienceTerm: 'Translucent',
    wallResult: 'Soft, cloudy glow passes through.',
    submitValue: 'wax paper',
    barrierFill: '#fef3c7',
    barrierStroke: '#d97706',
    rightBeamOpacity: 0.35,
    shadowWall: false,
  },
  {
    id: 'wood',
    label: 'Wooden Block',
    scienceTerm: 'Opaque',
    wallResult: 'Light stops! Dark shadow cast on wall.',
    submitValue: 'dark shadow',
    barrierFill: '#92400e',
    barrierStroke: '#451a03',
    rightBeamOpacity: 0,
    shadowWall: true,
  },
];

/* 5. Interactive Science Light Beam & Shadow Bench */
export const LightBeamLabBoard: React.FC<{
  board: InteractiveBoardSpec;
  busy: boolean;
  onSubmitBoardAction: (patch: BoardActionPatch) => void;
}> = ({ board, busy, onSubmitBoardAction }) => {
  const [selected, setSelected] = useState<LightMaterial>('glass');
  const [tested, setTested] = useState<LightMaterial[]>(['glass']);
  const current = LIGHT_MATERIALS.find((m) => m.id === selected) ?? LIGHT_MATERIALS[0];

  const pickMaterial = (mat: LightMaterial) => {
    uiSfx.clickThunk();
    setSelected(mat);
    setTested((prev) => (prev.includes(mat) ? prev : [...prev, mat]));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="board-light-beam">
      <div className="cls-lab-stage">
        <svg viewBox="0 0 360 128" style={{ width: '100%', height: 128, display: 'block' }} aria-label="Flashlight beam experiment">
          <rect x="0" y="0" width="360" height="128" rx="12" fill="#0f172a" />
          {/* Left beam from flashlight to barrier */}
          <polygon points="74,56 174,34 174,94 74,72" fill="#fde047" opacity="0.88" />
          {/* Right beam (depends on material) */}
          {current.rightBeamOpacity > 0 && (
            <polygon
              points="196,34 334,20 334,108 196,94"
              fill={current.id === 'wax_paper' ? '#fef08a' : '#fde047'}
              opacity={current.rightBeamOpacity}
            />
          )}
          {/* Dark shadow zone when opaque */}
          {current.shadowWall && (
            <polygon points="196,36 334,22 334,106 196,92" fill="#020617" opacity="0.86" />
          )}
          {/* Flashlight body */}
          <rect x="16" y="51" width="44" height="26" rx="6" fill="#38bdf8" stroke="#0284c7" strokeWidth="2" />
          <polygon points="60,48 76,43 76,85 60,80" fill="#e2e8f0" stroke="#64748b" strokeWidth="2" />
          <circle cx="32" cy="64" r="4" fill="#fef08a" />
          {/* Barrier block in center */}
          <rect
            x="174"
            y="24"
            width="22"
            height="80"
            rx="4"
            fill={current.barrierFill}
            stroke={current.barrierStroke}
            strokeWidth="2.5"
          />
          {/* Wall on right */}
          <rect x="334" y="10" width="16" height="108" rx="4" fill="#cbd5e1" />
          <rect
            x="334"
            y="22"
            width="16"
            height="84"
            rx="2"
            fill={current.shadowWall ? '#1e293b' : current.id === 'wax_paper' ? '#fef9c3' : '#fde047'}
          />
        </svg>
      </div>

      <div className="cls-lab-readout" data-testid="board-light-readout">
        <Flashlight size={15} color="#d97706" />
        <span>
          <strong>{current.label}</strong> ({current.scienceTerm}): {current.wallResult}
        </span>
      </div>

      <div className="cls-board-interactive" style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
        {LIGHT_MATERIALS.map((mat) => (
          <button
            key={mat.id}
            type="button"
            className={`cls-btn ${selected === mat.id ? 'is-primary' : ''}`}
            data-testid={`board-light-mat-${mat.id}`}
            style={
              selected === mat.id
                ? undefined
                : { background: '#ffffff', color: '#0f172a', borderColor: '#94a3b8' }
            }
            onClick={() => pickMaterial(mat.id)}
          >
            <span>{mat.label}</span>
          </button>
        ))}
        <button
          type="button"
          className="cls-btn is-emerald"
          data-testid="board-light-submit"
          disabled={busy}
          onClick={() =>
            onSubmitBoardAction({
              answerText:
                board.targetMaterial === 'wood' && selected === 'wood'
                  ? 'dark shadow'
                  : current.submitValue,
            })
          }
        >
          <Send size={13} />
          <span>Use {current.label}</span>
        </button>
      </div>
      {tested.length < 3 && (
        <div style={{ fontSize: 12, color: '#475569' }}>
          Tested {tested.length}/3 materials — tap each barrier to compare the wall!
        </div>
      )}
    </div>
  );
};

const COMPASS_DIRS: ReadonlyArray<{
  code: CardinalDir;
  name: string;
  deg: number;
  hint: string;
}> = [
  { code: 'N', name: 'North', deg: 0, hint: 'Straight UP toward the top of your map' },
  { code: 'E', name: 'East', deg: 90, hint: 'Straight RIGHT — sunrise side!' },
  { code: 'S', name: 'South', deg: 180, hint: 'Straight DOWN toward the bottom' },
  { code: 'W', name: 'West', deg: 270, hint: 'Straight LEFT — sunset side!' },
];

/* 6. Interactive Geography Compass Rose */
export const CompassRoseLabBoard: React.FC<{
  board: InteractiveBoardSpec;
  busy: boolean;
  onSubmitBoardAction: (patch: BoardActionPatch) => void;
}> = ({ board, busy, onSubmitBoardAction }) => {
  const [selected, setSelected] = useState<CardinalDir>(board.highlightDirection ?? 'N');
  const active = COMPASS_DIRS.find((d) => d.code === selected) ?? COMPASS_DIRS[0];

  const selectDir = (dir: CardinalDir) => {
    uiSfx.clickThunk();
    setSelected(dir);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }} data-testid="board-compass-rose">
      <div className="cls-compass-wrap">
        <button
          type="button"
          className={`cls-compass-dir is-n ${selected === 'N' ? 'is-active' : ''}`}
          data-testid="board-compass-N"
          onClick={() => selectDir('N')}
        >
          N
        </button>
        <button
          type="button"
          className={`cls-compass-dir is-e ${selected === 'E' ? 'is-active' : ''}`}
          data-testid="board-compass-E"
          onClick={() => selectDir('E')}
        >
          E
        </button>
        <button
          type="button"
          className={`cls-compass-dir is-s ${selected === 'S' ? 'is-active' : ''}`}
          data-testid="board-compass-S"
          onClick={() => selectDir('S')}
        >
          S
        </button>
        <button
          type="button"
          className={`cls-compass-dir is-w ${selected === 'W' ? 'is-active' : ''}`}
          data-testid="board-compass-W"
          onClick={() => selectDir('W')}
        >
          W
        </button>

        <div className="cls-compass-dial" aria-hidden="true">
          <div
            className="cls-compass-needle"
            style={{ transform: `rotate(${active.deg}deg)` }}
          >
            <span className="cls-compass-needle-tip" />
            <span className="cls-compass-needle-tail" />
          </div>
          <span className="cls-compass-hub" />
        </div>
      </div>

      <div className="cls-lab-readout" data-testid="board-compass-readout">
        <CompassIcon size={15} color="#0284c7" />
        <span>
          Needle pointing <strong>{active.name} ({active.code})</strong> — {active.hint}
        </span>
      </div>

      <div className="cls-board-interactive" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button
          type="button"
          className="cls-btn is-emerald"
          data-testid="board-compass-submit"
          disabled={busy}
          onClick={() => onSubmitBoardAction({ answerText: active.name.toLowerCase() })}
        >
          <Send size={13} />
          <span>Check Bearing ({active.name})</span>
        </button>
      </div>
    </div>
  );
};
