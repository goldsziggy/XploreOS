import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasMcpCommand } from '@xploreos/shared';
import { Check, ChevronRight, Mic, Minus, Plus, Radio, RotateCw, Volume2 } from 'lucide-react';
import {
  askKidMcpCoPilot,
  postKidCanvasState,
  postKidCurriculumProgress,
  type CurriculumAppWindowProps,
} from '../utils/curriculum-api';
import { CompassCoPilotBar } from '../components/CompassCoPilotBar';
import { speakText, startDictation, stopAllSpeech, stopDictation } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

// ============================================================
// ScrunchMap Radio Caller · Physical Map Mode
// Compact companion widget (~400px) for a physical desk ScrunchMap: an animated
// ranger compass (compass.set_bearing), deterministic expedition prompts
// (scrunchmap.start_hunt), a Geography Page Check-In (pages 1-135) and a tactile
// "Found It" keycap for voice check-ins. Fully offline/deterministic.
// ============================================================

const APP_SLUG = 'scrunchmap-caller';
const APP_TITLE = 'ScrunchMap Radio Caller';
const STORAGE_KEY = 'xploreos.scrunchmap-caller.v1';
const GEO_PAGES = 135;

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
type Dir = (typeof DIRS)[number];
const DIR_WORDS: Record<Dir, string> = {
  N: 'North',
  NE: 'North-East',
  E: 'East',
  SE: 'South-East',
  S: 'South',
  SW: 'South-West',
  W: 'West',
  NW: 'North-West',
};

interface Hunt {
  prompt: string;
  region: string;
  target: string;
  deg: number;
}

function hunt(prompt: string, region: string, target: string, deg: number): Hunt {
  return { prompt, region, target, deg };
}

export const SCRUNCHMAP_HUNTS: ReadonlyArray<Hunt> = [
  hunt('Find the Mediterranean Sea, then trace South-East toward the Nile Delta!', 'Africa & Europe', 'Nile Delta', 135),
  hunt("Locate the Andes Mountains along South America's west coast!", 'South America', 'Andes Mountains', 180),
  hunt('Find Egypt on your desk ScrunchMap, then trace South-East across the Red Sea!', 'Africa & Asia', 'Red Sea', 135),
  hunt('Put your finger on the Tigris and Euphrates rivers, then slide North-West to Turkey!', 'Middle East', 'Turkey', 315),
  hunt('Find the Great Lakes, then trace East to the Atlantic Ocean!', 'North America', 'Atlantic Ocean', 90),
  hunt('Locate the Himalaya Mountains, then trace South into India!', 'Asia', 'India', 180),
  hunt('Find the Amazon River and follow it East to the ocean!', 'South America', 'Amazon mouth', 90),
  hunt('Find Greece, then sail South-East to the island of Crete!', 'Europe', 'Crete', 135),
  hunt("Locate Italy's boot, then trace North over the Alps!", 'Europe', 'The Alps', 0),
  hunt('Find the Sahara Desert, then trace South to the Congo rainforest!', 'Africa', 'Congo rainforest', 180),
  hunt('Locate the Rocky Mountains, then trace West to the Pacific Ocean!', 'North America', 'Pacific coast', 270),
  hunt('Find Japan, then trace West across the sea to China!', 'Asia', 'China', 270),
  hunt('Find the Arabian Peninsula, then trace North-West to Jerusalem!', 'Middle East', 'Jerusalem', 315),
  hunt('Locate the Yellow River in China, then trace East to the Yellow Sea!', 'Asia', 'Yellow Sea', 90),
  hunt('Find the British Isles, then trace South-East across the water to France!', 'Europe', 'France', 135),
  hunt('Locate Australia, then trace South-East to New Zealand!', 'Oceania', 'New Zealand', 135),
  hunt('Find the Mississippi River and follow it South to the Gulf of Mexico!', 'North America', 'Gulf of Mexico', 180),
  hunt('Locate the Yucatan Peninsula, then trace North-West to Mexico City!', 'North America', 'Mexico City', 315),
  hunt('Find the Indus River, then trace South-West to the Arabian Sea!', 'Asia', 'Arabian Sea', 225),
  hunt('Locate the island of Madagascar, then trace North-West to mainland Africa!', 'Africa', 'Mozambique coast', 315),
  hunt('Find the Black Sea, then trace South-West to Greece!', 'Europe & Asia', 'Greece', 225),
  hunt('Find Antarctica at the bottom of your map, then trace North to the tip of South America!', 'Antarctica', 'Cape Horn', 0),
  hunt('Locate the Equator line, then trace North until you reach the Sahara!', 'Africa', 'Sahara Desert', 0),
  hunt('Find Norway, then trace South-West across the North Sea to Britain!', 'Europe', 'Britain', 225),
  hunt('Locate the Ural Mountains between Europe and Asia, then trace East into Siberia!', 'Europe & Asia', 'Siberia', 90),
  hunt('Find Iran (old Persia), then trace West to Mesopotamia!', 'Middle East', 'Mesopotamia', 270),
  hunt('Locate the Strait of Gibraltar, then trace East across the Mediterranean!', 'Europe & Africa', 'Mediterranean Sea', 90),
  hunt('Find Alaska, then trace South-East down into Canada!', 'North America', 'Canada', 135),
  hunt("Locate Cape Horn at South America's tip, then trace North up the coast!", 'South America', 'Chile coast', 0),
  hunt("Find the Cape of Good Hope, then trace North-East up Africa's east coast!", 'Africa', 'East African coast', 45),
  hunt('Locate the Caribbean Islands, then trace South-West to Panama!', 'Central America', 'Panama', 225),
  hunt('Find Iceland, then trace South-East to Scotland!', 'Europe', 'Scotland', 135),
  hunt('Locate the Ganges River, then trace East to the Bay of Bengal!', 'Asia', 'Bay of Bengal', 90),
  hunt('Find Mount Kilimanjaro, then trace North-East toward the Horn of Africa!', 'Africa', 'Horn of Africa', 45),
  hunt('Locate the Danube River, then follow it East to the Black Sea!', 'Europe', 'Black Sea', 90),
  hunt('Find Spain, then trace North-East over the Pyrenees into France!', 'Europe', 'Pyrenees', 45),
  hunt('Locate Korea, then trace East across the sea to Japan!', 'Asia', 'Japan', 90),
  hunt('Find Hawaii in the middle of the Pacific, then trace North-East to California!', 'Pacific Ocean', 'California', 45),
  hunt("Locate Brazil's big bulge, then trace North-West toward the Caribbean Sea!", 'South America', 'Caribbean Sea', 315),
  hunt('Find the Gobi Desert, then trace South to the Great Wall of China!', 'Asia', 'Great Wall of China', 180),
];

const HUNT_COUNT = SCRUNCHMAP_HUNTS.length;

function normDeg(deg: number): number {
  return ((Math.round(deg) % 360) + 360) % 360;
}

export function bearingLabel(deg: number): Dir {
  return DIRS[Math.round(normDeg(deg) / 45) % 8];
}

/** Parse "SE", "south-east", "Southeast", "135", 135 into degrees. */
function parseBearing(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return normDeg(raw);
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const num = text.match(/-?\d+(?:\.\d+)?/);
  if (num) return normDeg(Number(num[0]));
  return bearingFromText(text);
}

function bearingFromText(text: string): number | null {
  const lower = text.toLowerCase();
  const combo = lower.match(/\b(north|south)[\s-]?(east|west)\b/);
  if (combo) {
    const key = `${combo[1]}${combo[2]}`;
    return { northeast: 45, southeast: 135, southwest: 225, northwest: 315 }[key] ?? null;
  }
  const abbr = text.trim().toUpperCase();
  const idx = (DIRS as readonly string[]).indexOf(abbr);
  if (idx >= 0) return idx * 45;
  const single = lower.match(/\b(north|east|south|west)\b/);
  if (single) return { north: 0, east: 90, south: 180, west: 270 }[single[1]] ?? null;
  return null;
}

function tagArg(displayTag: string | undefined): string | null {
  if (!displayTag) return null;
  const m = displayTag.match(/\(([^)]*)\)/);
  const inner = m?.[1]?.trim().replace(/^['"]|['"]$/g, '');
  return inner ? inner : null;
}

function readNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function readString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function localHuntHint(h: Hunt, deg: number): string {
  const dir = DIR_WORDS[bearingLabel(deg)];
  return `Find North on your map first. Now turn your finger ${dir}. What do you pass on the way to ${h.target}?`;
}

interface ScrunchSaved {
  huntIndex: number;
  page: number;
  found: number;
  pending: Array<{ huntIndex: number; page: number; transcript: string; savedAt: string }>;
}

function loadSaved(): ScrunchSaved {
  const empty: ScrunchSaved = { huntIndex: 0, page: 1, found: 0, pending: [] };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const p = JSON.parse(raw) as Partial<ScrunchSaved>;
    return {
      huntIndex: typeof p.huntIndex === 'number' ? ((Math.floor(p.huntIndex) % HUNT_COUNT) + HUNT_COUNT) % HUNT_COUNT : 0,
      page: typeof p.page === 'number' ? Math.min(GEO_PAGES, Math.max(1, Math.floor(p.page))) : 1,
      found: typeof p.found === 'number' ? Math.max(0, Math.floor(p.found)) : 0,
      pending: Array.isArray(p.pending) ? p.pending.slice(-20) : [],
    };
  } catch {
    return empty;
  }
}

function persist(saved: ScrunchSaved): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // Storage blocked: keep going in memory.
  }
}

const CSS = `
.xsm-root {
  --xsm-ivory: #FAF7F0;
  --xsm-ink: #18181B;
  --xsm-orange: #EA580C;
  --xsm-amber: #F59E0B;
  height: 100%;
  min-width: 340px;
  overflow-y: auto;
  overflow-x: hidden;
  display: flex; flex-direction: column; gap: 10px;
  padding: 10px 12px 12px;
  box-sizing: border-box;
  background: var(--xplore-surface-window, #F4F1EA);
  color: var(--xplore-text-primary, #18181B);
  font-family: var(--xplore-font-sans, system-ui, sans-serif);
}
.xsm-root *, .xsm-root *::before, .xsm-root *::after { box-sizing: border-box; }
.xsm-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.xsm-mode { font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--xplore-text-muted, #71717A); }
.xsm-tag {
  font-family: var(--xplore-font-mono, ui-monospace, monospace); font-size: 10.5px;
  padding: 3px 7px; border-radius: 6px; max-width: 62%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  background: var(--xsm-ivory); color: var(--xsm-ink); border: 1px solid var(--xplore-border-hairline, rgba(0,0,0,0.14));
  transition: box-shadow 220ms ease, border-color 220ms ease;
}
.xsm-tag[data-fresh='true'] { border-color: var(--xsm-amber); box-shadow: 0 0 0 3px rgba(245,158,11,0.25); }
.xsm-tag[data-idle='true'] { opacity: 0.55; }

.xsm-main { display: grid; grid-template-columns: 168px minmax(0, 1fr); gap: 10px; align-items: start; }
.xsm-dialcol { display: flex; flex-direction: column; align-items: center; gap: 8px; }
.xsm-dial {
  position: relative; width: 160px; height: 160px; border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #F4F4F5, #A1A1AA 72%, #71717A);
  box-shadow: 0 4px 10px rgba(0,0,0,0.25), inset 0 1px 1px rgba(255,255,255,0.8);
}
.xsm-face {
  position: absolute; inset: 10px; border-radius: 50%;
  background:
    repeating-conic-gradient(from -1deg, rgba(255,255,255,0.55) 0 2deg, transparent 2deg 15deg),
    radial-gradient(circle, #3F3F46 0%, #27272A 60%, #18181B 100%);
  box-shadow: inset 0 2px 6px rgba(0,0,0,0.6);
}
.xsm-pt {
  position: absolute; left: 50%; top: 50%; width: 26px; height: 18px; margin: -9px 0 0 -13px;
  display: flex; align-items: center; justify-content: center;
  border: none; background: transparent; padding: 0; cursor: pointer;
  color: #E4E4E7; font: inherit; font-size: 10px; font-weight: 700; border-radius: 4px;
}
.xsm-pt[data-cardinal='true'] { font-size: 13px; color: #FAFAFA; }
.xsm-pt[data-on='true'] { color: var(--xsm-amber); }
.xsm-pt:hover { background: rgba(255,255,255,0.12); }
.xsm-needle {
  position: absolute; left: 50%; top: 50%; width: 14px; height: 112px; margin: -56px 0 0 -7px;
  transition: transform 1100ms cubic-bezier(.34,1.45,.5,1);
  pointer-events: none;
}
.xsm-needle::before, .xsm-needle::after {
  content: ''; position: absolute; left: 0; width: 0; height: 0;
  border-left: 7px solid transparent; border-right: 7px solid transparent;
}
.xsm-needle::before { top: 0; border-bottom: 56px solid var(--xsm-orange); filter: drop-shadow(0 1px 1px rgba(0,0,0,0.4)); }
.xsm-needle::after { bottom: 0; border-top: 56px solid #D4D4D8; }
.xsm-hub {
  position: absolute; left: 50%; top: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #FAFAFA, #71717A); box-shadow: 0 1px 2px rgba(0,0,0,0.5);
}
.xsm-knob {
  position: absolute; right: -4px; top: -4px; width: 26px; height: 26px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0;
  border: 1px solid rgba(0,0,0,0.25); color: #3F3F46;
  background: radial-gradient(circle at 35% 30%, #FAFAFA, #A1A1AA);
  box-shadow: 0 1px 3px rgba(0,0,0,0.3);
}
.xsm-knob:active { transform: rotate(30deg); }
.xsm-readout {
  font-family: var(--xplore-font-mono, ui-monospace, monospace); font-size: 15px; font-weight: 700;
  padding: 3px 12px; border-radius: 6px; background: #18181B; color: #FB923C; letter-spacing: 0.04em;
  box-shadow: inset 0 1px 3px rgba(0,0,0,0.6);
}

.xsm-card {
  background: var(--xsm-ivory); color: var(--xsm-ink); border-radius: 12px; padding: 10px 11px;
  border: 1px solid rgba(24,24,27,0.12); box-shadow: 0 1px 3px rgba(0,0,0,0.08);
  display: flex; flex-direction: column; gap: 6px; min-height: 196px;
}
.xsm-card-label { font-size: 9.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #71717A; }
.xsm-prompt { font-size: 14px; font-weight: 800; line-height: 1.3; margin: 0; }
.xsm-map { width: 100%; height: auto; border-radius: 8px; display: block; }
.xsm-route { transition: transform 1100ms cubic-bezier(.34,1.45,.5,1); }
.xsm-card-actions { display: flex; gap: 6px; margin-top: auto; }
.xsm-mini {
  display: inline-flex; align-items: center; gap: 4px; padding: 4px 8px; border-radius: 7px; cursor: pointer;
  font: inherit; font-size: 11px; font-weight: 700;
  background: #fff; color: var(--xsm-ink); border: 1px solid rgba(24,24,27,0.16);
}
.xsm-mini:hover { background: #F4F4F5; }

.xsm-bottom { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr); gap: 10px; align-items: center; }
.xsm-radio { display: flex; align-items: center; gap: 8px; }
.xsm-grille {
  width: 52px; height: 30px; border-radius: 4px; flex: 0 0 auto;
  background-image: radial-gradient(circle, var(--xplore-text-muted, #52525B) 1.3px, transparent 1.6px);
  background-size: 6px 6px; opacity: 0.8;
}
.xsm-status { display: flex; align-items: flex-start; gap: 5px; font-size: 9.5px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--xplore-text-muted, #71717A); line-height: 1.25; }
.xsm-led { width: 7px; height: 7px; border-radius: 50%; margin-top: 2px; background: var(--xplore-text-muted, #A1A1AA); flex: 0 0 auto; }
.xsm-status[data-live='true'] .xsm-led { background: var(--xsm-amber); box-shadow: 0 0 6px rgba(245,158,11,0.8); }
.xsm-keycap {
  width: 100%; padding: 11px 10px; border-radius: 10px; cursor: pointer; user-select: none; touch-action: none;
  font: inherit; font-size: 13.5px; font-weight: 800; letter-spacing: 0.01em;
  display: flex; align-items: center; justify-content: center; gap: 6px;
  color: #27272A; background: linear-gradient(180deg, #FAFAF9, #E7E5E4);
  border: 1px solid #A8A29E; border-bottom-width: 4px;
  box-shadow: 0 2px 0 rgba(0,0,0,0.12), inset 0 1px 0 #fff;
  transition: transform 90ms ease, border-bottom-width 90ms ease, background 160ms ease;
}
.xsm-keycap[data-on='true'] { transform: translateY(3px); border-bottom-width: 1px; background: linear-gradient(180deg, #FFEDD5, #FED7AA); border-color: var(--xsm-orange); }
.xsm-keycap[data-done='true'] { background: linear-gradient(180deg, #D1FAE5, #A7F3D0); border-color: var(--xplore-semantic-ok, #10B981); }
.xsm-keycap:disabled { opacity: 0.6; cursor: default; }

.xsm-page {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 7px 10px; border-radius: 10px;
  background: var(--xplore-surface-tile, rgba(0,0,0,0.03)); border: 1px solid var(--xplore-border-hairline, rgba(0,0,0,0.1));
}
.xsm-page-label { font-size: 11px; line-height: 1.3; }
.xsm-page-label strong { display: block; font-size: 12px; }
.xsm-page-label span { color: var(--xplore-text-muted, #71717A); }
.xsm-stepper { display: flex; align-items: center; gap: 4px; }
.xsm-step {
  width: 26px; height: 26px; border-radius: 7px; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0;
  border: 1px solid var(--xplore-border-hairline, rgba(0,0,0,0.15)); background: var(--xplore-surface-input, #fff); color: var(--xplore-text-primary, #18181B);
}
.xsm-step:disabled { opacity: 0.4; cursor: default; }
.xsm-pageval {
  min-width: 62px; text-align: center; font-family: var(--xplore-font-mono, ui-monospace, monospace); font-size: 12px; font-weight: 700;
  padding: 4px 6px; border-radius: 6px; background: var(--xsm-ivory); color: var(--xsm-ink); border: 1px solid rgba(24,24,27,0.14);
}
.xsm-log { font-size: 11px; color: var(--xplore-text-muted, #71717A); min-height: 14px; }
.xsm-log em { color: var(--xplore-text-primary, #18181B); font-style: normal; font-weight: 600; }
.xsm-note {
  width: 100%; border-radius: 8px; padding: 6px 9px;
  font: inherit; font-size: 12px;
  background: var(--xsm-ivory); color: var(--xsm-ink);
  border: 1px solid rgba(24,24,27,0.15); outline: none;
}
.xsm-note:focus { border-color: var(--xsm-amber); box-shadow: 0 0 0 2px rgba(245,158,11,0.22); }
.xsm-note::placeholder { color: #8A8A8F; }

.xsm-root[data-visual-theme='toybox'] .xsm-card,
.xsm-root[data-visual-theme='toybox'] .xsm-page { border: 2px solid #18181B; box-shadow: 3px 3px 0 #18181B; }
.xsm-root[data-visual-theme='toybox'] .xsm-keycap { border-color: #18181B; }
.xsm-root[data-visual-theme='toybox'] .xsm-dial { background: radial-gradient(circle at 35% 30%, #FFF7D6, #FACC15 70%, #CA8A04); }
.xsm-root[data-visual-theme='fieldcraft'] .xsm-dial { background: radial-gradient(circle at 35% 30%, #E7E2CF, #8B8463 72%, #57533D); }
.xsm-root[data-visual-theme='fieldcraft'] .xsm-face { background: repeating-conic-gradient(from -1deg, rgba(255,255,255,0.5) 0 2deg, transparent 2deg 15deg), radial-gradient(circle, #33402F 0%, #232C20 70%, #161C14 100%); }
.xsm-root[data-visual-theme='obsidian'] .xsm-dial { background: radial-gradient(circle at 35% 30%, #52525B, #27272A 72%, #09090B); }

@media (max-width: 380px) {
  .xsm-main { grid-template-columns: 1fr; justify-items: center; }
  .xsm-bottom { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .xsm-needle, .xsm-route { transition: none; }
}
`;

export const ScrunchMapCaller: React.FC<CurriculumAppWindowProps> = ({
  visualTheme,
  aiDisplayName = 'Compass',
  enrollmentId,
  mcpCommand,
  mcpLive,
  dictation,
  onDictationTranscript,
  onCoinsUpdated,
  onCurriculumUpdated,
  onNotify,
}) => {
  const initial = useMemo(loadSaved, []);
  const [huntIndex, setHuntIndex] = useState(initial.huntIndex);
  const [customHunt, setCustomHunt] = useState<Hunt | null>(null);
  const [page, setPage] = useState(initial.page);
  const [found, setFound] = useState(initial.found);
  const [pending, setPending] = useState<ScrunchSaved['pending']>(initial.pending);
  const [bearing, setBearing] = useState<number>(() => SCRUNCHMAP_HUNTS[initial.huntIndex].deg);
  const [rotation, setRotation] = useState<number>(() => SCRUNCHMAP_HUNTS[initial.huntIndex].deg);
  const [lastCommand, setLastCommand] = useState<CanvasMcpCommand | null>(null);
  const [tagFresh, setTagFresh] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [keyDown, setKeyDown] = useState(false);
  const [justFound, setJustFound] = useState(false);
  const [talking, setTalking] = useState(false);
  const [radioNote, setRadioNote] = useState('');
  const [lastLog, setLastLog] = useState<string | null>(null);
  const [focusWithin, setFocusWithin] = useState(false);

  const mountedRef = useRef(true);
  const noteInputRef = useRef<HTMLInputElement | null>(null);
  const appliedIds = useRef<Set<string>>(new Set());
  const keyHoldRef = useRef<{ active: boolean; dictating: boolean }>({ active: false, dictating: false });
  const talkRef = useRef(false);
  const savingRef = useRef(false);
  const rotationRef = useRef(rotation);

  const activeHunt = customHunt ?? SCRUNCHMAP_HUNTS[huntIndex];
  const label = bearingLabel(bearing);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopAllSpeech();
      if (keyHoldRef.current.dictating || talkRef.current) void stopDictation();
    };
  }, []);

  useEffect(() => {
    persist({ huntIndex, page, found, pending });
  }, [huntIndex, page, found, pending]);

  /** Rotate the needle along the shortest path (no long-way spins). */
  const turnTo = useCallback((deg: number) => {
    const target = normDeg(deg);
    const cur = rotationRef.current;
    const delta = ((((target - cur) % 360) + 540) % 360) - 180;
    const next = cur + delta;
    rotationRef.current = next;
    setRotation(next);
    setBearing(target);
  }, []);

  const flashTag = useCallback((cmd: CanvasMcpCommand) => {
    setLastCommand(cmd);
    setTagFresh(true);
    window.setTimeout(() => {
      if (mountedRef.current) setTagFresh(false);
    }, 1600);
  }, []);

  const applyCommand = useCallback(
    (cmd: CanvasMcpCommand, opts: { fromNudge?: boolean } = {}) => {
      if (!cmd || cmd.appSlug !== APP_SLUG) return;
      if (appliedIds.current.has(cmd.commandId)) return;
      appliedIds.current.add(cmd.commandId);
      flashTag(cmd);
      const tool = cmd.toolName.toLowerCase();
      const args = (cmd.args ?? {}) as Record<string, unknown>;

      if (tool.includes('set_bearing') || tool.startsWith('compass.')) {
        let deg: number | null = null;
        for (const k of ['deg', 'degrees', 'bearing', 'heading', 'value', 'angle']) {
          deg = parseBearing(args[k]);
          if (deg !== null) break;
        }
        if (deg === null) deg = parseBearing(args.label ?? args.direction);
        if (deg === null) deg = parseBearing(tagArg(cmd.displayTag));
        if (deg !== null) {
          turnTo(deg);
          uiSfx.windowSnap();
        }
      }

      if (tool.includes('start_hunt') || tool.startsWith('scrunchmap.')) {
        const idx = readNumber(args.huntIndex ?? args.hunt ?? args.index);
        const prompt = readString(args.prompt) ?? readString(args.text);
        const pg = readNumber(args.page);
        if (pg !== null) setPage(Math.min(GEO_PAGES, Math.max(1, Math.round(pg))));
        if (prompt) {
          const region = readString(args.region) ?? 'Expedition';
          const deg = parseBearing(args.deg) ?? bearingFromText(prompt) ?? bearing;
          const target = readString(args.target) ?? region;
          setCustomHunt({ prompt, region, target, deg });
          turnTo(deg);
          uiSfx.manualPageTurn();
        } else if (idx !== null) {
          const i = ((Math.round(idx) - 1) % HUNT_COUNT + HUNT_COUNT) % HUNT_COUNT;
          setCustomHunt(null);
          setHuntIndex(i);
          turnTo(SCRUNCHMAP_HUNTS[i].deg);
          uiSfx.manualPageTurn();
        }
      }

      if (tool.includes('page')) {
        const pg = readNumber(args.page ?? args.value) ?? readNumber(tagArg(cmd.displayTag));
        if (pg !== null) setPage(Math.min(GEO_PAGES, Math.max(1, Math.round(pg))));
      }

      if (cmd.spokenHint && !opts.fromNudge) setHint(cmd.spokenHint);
    },
    [bearing, flashTag, turnTo]
  );

  useEffect(() => {
    if (!mcpCommand || mcpCommand.appSlug !== APP_SLUG) return;
    applyCommand(mcpCommand);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mcpCommand?.commandId]);

  const canvasState = useMemo(
    () => ({
      huntNumber: customHunt ? null : huntIndex + 1,
      huntCount: HUNT_COUNT,
      prompt: activeHunt.prompt,
      region: activeHunt.region,
      target: activeHunt.target,
      targetBearing: activeHunt.deg,
      bearing,
      bearingLabel: label,
      geographyPage: page,
      geographyPages: GEO_PAGES,
      found,
      pendingSync: pending.length,
    }),
    [activeHunt, bearing, customHunt, found, huntIndex, label, page, pending.length]
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void postKidCanvasState({
        appSlug: APP_SLUG,
        appTitle: APP_TITLE,
        enrollmentId: enrollmentId ?? null,
        unitNumber: page,
        prompt: activeHunt.prompt,
        state: canvasState,
        updatedAt: new Date().toISOString(),
      });
    }, 700);
    return () => window.clearTimeout(id);
  }, [activeHunt.prompt, canvasState, enrollmentId, page]);

  const nextHunt = useCallback(() => {
    const i = (huntIndex + 1) % HUNT_COUNT;
    setCustomHunt(null);
    setHuntIndex(i);
    turnTo(SCRUNCHMAP_HUNTS[i].deg);
    uiSfx.manualPageTurn();
  }, [huntIndex, turnTo]);

  const completeCheckIn = useCallback(
    async (transcript: string) => {
      if (savingRef.current) return;
      savingRef.current = true;
      const spoken = transcript.trim();
      const h = activeHunt;
      const huntNo = customHunt ? 0 : huntIndex + 1;
      const note = `ScrunchMap hunt${huntNo ? ` ${huntNo}` : ''}: ${h.prompt} · Geography page ${page}/${GEO_PAGES}`;
      setFound((n) => n + 1);
      setJustFound(true);
      setRadioNote('');
      setLastLog(spoken ? `“${spoken}”` : `Found ${h.target}!`);
      window.setTimeout(() => {
        if (mountedRef.current) setJustFound(false);
      }, 1400);
      try {
        let saved = false;
        if (enrollmentId) {
          const res = await postKidCurriculumProgress({
            enrollmentId,
            unitNumber: page,
            unitsDelta: 1,
            status: 'done',
            transcript: spoken || `Found ${h.target} heading ${DIR_WORDS[bearingLabel(h.deg)]}.`,
            notes: note,
          });
          if (!mountedRef.current) return;
          if (res.ok) {
            saved = true;
            if (typeof res.balance === 'number') onCoinsUpdated?.(res.balance, res.coinsAwarded ?? 0, 'ScrunchMap expedition');
            onCurriculumUpdated?.();
            if ((res.coinsAwarded ?? 0) > 0) {
              uiSfx.coinMintFanfare();
              onNotify(`Found it! +${res.coinsAwarded} Coins for your expedition.`);
            } else if (res.submissionId) {
              uiSfx.windowSnap();
              onNotify('Sent to your Guide for review — +15 Coins after approval!');
            } else {
              uiSfx.windowSnap();
              onNotify(`Expedition logged · Geography page ${page} checked in!`);
            }
          }
        }
        if (!saved) {
          setPending((prev) =>
            [...prev, { huntIndex, page, transcript: spoken, savedAt: new Date().toISOString() }].slice(-20)
          );
          uiSfx.windowSnap();
          onNotify('Saved on this Device — will sync when your Guide connects');
        }
        void speakText(`Found it! Great exploring. ${h.target} checked in.`);
        // Advance to the next deterministic expedition + next workbook page.
        setPage((p) => Math.min(GEO_PAGES, p + 1));
        const i = (huntIndex + 1) % HUNT_COUNT;
        setCustomHunt(null);
        setHuntIndex(i);
        window.setTimeout(() => {
          if (mountedRef.current) turnTo(SCRUNCHMAP_HUNTS[i].deg);
        }, 900);
      } finally {
        savingRef.current = false;
      }
    },
    [activeHunt, customHunt, enrollmentId, huntIndex, onCoinsUpdated, onCurriculumUpdated, onNotify, page, turnTo]
  );

  const pressKeycap = useCallback(async () => {
    if (keyHoldRef.current.active || savingRef.current) return;
    keyHoldRef.current = { active: true, dictating: false };
    setKeyDown(true);
    stopAllSpeech();
    uiSfx.clickThunk();
    const res = await startDictation();
    if (res.ok && !res.offline) {
      if (keyHoldRef.current.active) {
        keyHoldRef.current.dictating = true;
        uiSfx.dictationStart();
      } else {
        // Released before the mic opened: close it again.
        void stopDictation();
      }
    }
  }, []);

  const releaseKeycap = useCallback(async () => {
    if (!keyHoldRef.current.active) return;
    const wasDictating = keyHoldRef.current.dictating;
    keyHoldRef.current = { active: false, dictating: false };
    setKeyDown(false);
    let text = '';
    if (wasDictating) {
      uiSfx.dictationStop();
      const res = await stopDictation();
      text = res.ok ? res.text?.trim() ?? '' : '';
      if (text && onDictationTranscript) {
        // Mark transcriptId as handled by ScrunchMap so it doesn't leak into a sibling window.
        onDictationTranscript(text, res.transcriptId, noteInputRef.current);
      }
    }
    if (!mountedRef.current) return;
    const combined = text || radioNote.trim();
    setRadioNote('');
    void completeCheckIn(combined);
  }, [completeCheckIn, onDictationTranscript, radioNote]);

  // Global Right Cmd held while this widget has focus = voice check-in.
  const prevStatus = useRef(dictation?.status);
  useEffect(() => {
    const prev = prevStatus.current;
    const cur = dictation?.status;
    prevStatus.current = cur;
    if (keyHoldRef.current.active || talkRef.current || !focusWithin) return;
    if ((prev === 'listening' || prev === 'transcribing') && (cur === 'injected' || cur === 'idle')) {
      const text = dictation?.lastTranscript?.trim() ?? '';
      if (text) void completeCheckIn(text);
    }
  }, [completeCheckIn, dictation?.lastTranscript, dictation?.status, focusWithin]);

  const nudge = useCallback(async (hintAttemptCount?: number, customPrompt?: string) => {
    setBusy(true);
    const local = localHuntHint(activeHunt, activeHunt.deg);
    try {
      const res = await askKidMcpCoPilot({
        appSlug: APP_SLUG,
        nudge: true,
        prompt: customPrompt,
        hintAttemptCount,
        state: canvasState,
        enrollmentId: enrollmentId ?? undefined,
      });
      if (!mountedRef.current) return;
      if (res.ok && res.command) applyCommand(res.command, { fromNudge: true });
      let text = local;
      if (res.ok && res.mode === 'live') {
        text = res.spokenHint ?? res.followUpQuestion ?? local;
      } else if (res.command) {
        // Offline tutor: show the deterministic compass cue and turn toward the target.
        flashTag({ ...res.command, displayTag: `[mcp: compass.set_bearing(${activeHunt.deg})]` });
        turnTo(activeHunt.deg);
      }
      setHint(text);
      void speakText(text);
    } catch {
      if (mountedRef.current) {
        setHint(local);
        void speakText(local);
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [activeHunt, applyCommand, canvasState, enrollmentId, flashTag, turnTo]);

  // Compass bar "talk": ask Compass a spoken question about the expedition.
  const startTalk = useCallback(async () => {
    if (talkRef.current) return;
    talkRef.current = true;
    setTalking(true);
    stopAllSpeech();
    uiSfx.dictationStart();
    const res = await startDictation();
    if (!res.ok || res.offline) {
      talkRef.current = false;
      if (mountedRef.current) setTalking(false);
      onNotify('Microphone is resting — tap ✦ Nudge Me for a hint instead.');
    }
  }, [onNotify]);

  const stopTalk = useCallback(async () => {
    if (!talkRef.current) return;
    talkRef.current = false;
    setTalking(false);
    uiSfx.dictationStop();
    const res = await stopDictation();
    const text = res.ok ? res.text?.trim() ?? '' : '';
    if (text && onDictationTranscript) {
      onDictationTranscript(text, res.transcriptId, noteInputRef.current);
      setRadioNote('');
    }
    if (!mountedRef.current || !text) return;
    setBusy(true);
    try {
      const ask = await askKidMcpCoPilot({
        appSlug: APP_SLUG,
        prompt: text,
        state: canvasState,
        enrollmentId: enrollmentId ?? undefined,
      });
      if (!mountedRef.current) return;
      if (ask.ok && ask.command) applyCommand(ask.command, { fromNudge: true });
      const reply =
        ask.ok && ask.mode === 'live'
          ? ask.spokenHint ?? ask.followUpQuestion ?? localHuntHint(activeHunt, activeHunt.deg)
          : localHuntHint(activeHunt, activeHunt.deg);
      setHint(reply);
      void speakText(reply);
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [activeHunt, applyCommand, canvasState, enrollmentId, onDictationTranscript]);

  const dialPoints = DIRS.map((d, i) => {
    const angle = i * 45;
    const r = d.length === 1 ? 52 : 50;
    const rad = (angle * Math.PI) / 180;
    return { d, angle, x: Math.sin(rad) * r, y: -Math.cos(rad) * r };
  });

  const listeningAny = keyDown || talking || dictation?.status === 'listening';

  return (
    <div
      className="xsm-root"
      tabIndex={-1}
      data-visual-theme={visualTheme}
      data-testid="scrunchmap-caller-root"
      onFocus={() => setFocusWithin(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusWithin(false);
      }}
    >
      <style>{CSS}</style>

      <div className="xsm-head">
        <span className="xsm-mode">Physical Map Mode</span>
        <span
          className="xsm-tag"
          data-fresh={tagFresh ? 'true' : 'false'}
          data-idle={lastCommand ? 'false' : 'true'}
          title={lastCommand?.displayTag ?? `${aiDisplayName} MCP idle`}
        >
          {lastCommand?.displayTag ?? `[mcp: compass.set_bearing(${bearing})]`}
        </span>
      </div>

      <div className="xsm-main">
        <div className="xsm-dialcol">
          <div className="xsm-dial" role="group" aria-label={`Compass, heading ${DIR_WORDS[label]} ${bearing} degrees`}>
            <div className="xsm-face" />
            {dialPoints.map((p) => (
              <button
                key={p.d}
                type="button"
                className="xsm-pt"
                data-cardinal={p.d.length === 1 ? 'true' : 'false'}
                data-on={p.d === label ? 'true' : 'false'}
                style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
                onClick={() => {
                  uiSfx.clickThunk();
                  turnTo(p.angle);
                }}
                aria-label={`Point ${DIR_WORDS[p.d]}`}
              >
                {p.d}
              </button>
            ))}
            <div className="xsm-needle" style={{ transform: `rotate(${rotation}deg)` }} />
            <div className="xsm-hub" />
            <button
              type="button"
              className="xsm-knob"
              aria-label="Turn compass 45 degrees"
              title="Turn 45°"
              onClick={() => {
                uiSfx.clickThunk();
                turnTo(bearing + 45);
              }}
            >
              <RotateCw size={13} />
            </button>
          </div>
          <div className="xsm-readout" aria-live="polite">
            {label} {bearing}°
          </div>
        </div>

        <div className="xsm-card xploreos-ivory-paper">
          <div className="xsm-card-label">
            {customHunt ? `${aiDisplayName} Expedition` : `Hunt ${huntIndex + 1}/${HUNT_COUNT}`} · {activeHunt.region}
          </div>
          <p className="xsm-prompt">{activeHunt.prompt}</p>
          <svg className="xsm-map" viewBox="0 0 160 84" aria-hidden="true">
            <rect x="0" y="0" width="160" height="84" rx="6" fill="#E8F1F2" />
            <path d="M8 18 C 22 6, 46 8, 54 20 S 60 44, 44 52 S 14 50, 10 38 Z" fill="#E9DFC4" stroke="#B9A77A" strokeWidth="0.8" />
            <path d="M70 10 C 92 4, 118 10, 124 24 S 114 46, 96 44 S 66 30, 70 10 Z" fill="#E9DFC4" stroke="#B9A77A" strokeWidth="0.8" />
            <path d="M88 50 C 104 46, 128 52, 132 64 S 116 82, 100 78 S 80 60, 88 50 Z" fill="#E9DFC4" stroke="#B9A77A" strokeWidth="0.8" />
            <path d="M134 30 C 146 28, 154 36, 150 46 S 136 52, 134 42 Z" fill="#E9DFC4" stroke="#B9A77A" strokeWidth="0.8" />
            <g className="xsm-route" style={{ transform: `rotate(${rotation}deg)`, transformOrigin: '80px 42px' }}>
              <path d="M80 42 C 78 32, 84 24, 80 12" fill="none" stroke="#18181B" strokeWidth="1.6" strokeDasharray="3 2.5" strokeLinecap="round" />
              <path d="M75.5 15 L80 7 L84.5 15 Z" fill="#EA580C" />
            </g>
            <circle cx="80" cy="42" r="3.2" fill="#EA580C" stroke="#fff" strokeWidth="1" />
            <text x="150" y="12" fontSize="8" fontWeight="700" fill="#52525B" textAnchor="middle">N</text>
            <path d="M150 14 L150 22" stroke="#52525B" strokeWidth="1" />
          </svg>
          <div className="xsm-card-actions">
            <button
              type="button"
              className="xsm-mini"
              onClick={() => {
                uiSfx.clickThunk();
                void speakText(activeHunt.prompt);
              }}
            >
              <Volume2 size={12} /> Read
            </button>
            <button type="button" className="xsm-mini" onClick={nextHunt}>
              Next Hunt <ChevronRight size={12} />
            </button>
          </div>
        </div>
      </div>

      <div className="xsm-bottom">
        <div className="xsm-radio">
          <div className="xsm-grille" aria-hidden="true" />
          <div className="xsm-status" data-live={mcpLive ? 'true' : 'false'}>
            <span className="xsm-led" />
            <span>
              {mcpLive ? 'Radio' : 'Local'}
              <br />
              {mcpLive ? 'Connected' : 'Tutor'}
            </span>
          </div>
        </div>
        <button
          type="button"
          className="xsm-keycap"
          data-on={keyDown ? 'true' : 'false'}
          data-done={justFound ? 'true' : 'false'}
          aria-label="Found it. Hold to check in by voice"
          onPointerDown={(e) => {
            e.preventDefault();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              /* pointer capture unsupported */
            }
            void pressKeycap();
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            void releaseKeycap();
          }}
          onPointerCancel={() => void releaseKeycap()}
          onKeyDown={(e) => {
            if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
              e.preventDefault();
              void pressKeycap();
            }
          }}
          onKeyUp={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              void releaseKeycap();
            }
          }}
        >
          {justFound ? <Check size={16} /> : keyDown ? <Mic size={16} /> : <Radio size={15} />}
          {justFound ? 'Checked In!' : keyDown ? 'Listening… Release' : 'Found It · Hold Right Cmd'}
        </button>
      </div>

      <div className="xsm-page">
        <div className="xsm-page-label">
          <strong>Geography Page Check-In</strong>
          <span>
            Skill Sharpeners Geography · {found} found
            {pending.length > 0 ? ` · ${pending.length} on this Device` : ''}
          </span>
        </div>
        <div className="xsm-stepper">
          <button
            type="button"
            className="xsm-step"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <Minus size={13} />
          </button>
          <span className="xsm-pageval">
            p. {page}/{GEO_PAGES}
          </span>
          <button
            type="button"
            className="xsm-step"
            aria-label="Next page"
            disabled={page >= GEO_PAGES}
            onClick={() => setPage((p) => Math.min(GEO_PAGES, p + 1))}
          >
            <Plus size={13} />
          </button>
        </div>
      </div>

      <input
        ref={noteInputRef}
        type="text"
        className="xsm-note"
        value={radioNote}
        onChange={(e) => setRadioNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && radioNote.trim()) {
            e.preventDefault();
            void completeCheckIn(radioNote);
          }
        }}
        placeholder="Radio check-in note (hold Right Cmd or type what you spotted)…"
        aria-label="Radio check-in note"
      />

      {lastLog && (
        <div className="xsm-log" aria-live="polite">
          Radio log: <em>{lastLog}</em>
        </div>
      )}

      <CompassCoPilotBar
        appSlug={APP_SLUG}
        appTitle={APP_TITLE}
        visualTheme={visualTheme}
        displayName={aiDisplayName}
        mcpLive={mcpLive}
        lastCommand={lastCommand}
        hintText={hint ?? localHuntHint(activeHunt, activeHunt.deg)}
        problemKey={`${huntIndex}-${page}`}
        promptChips={['Which direction?', 'Nearby landmark?']}
        nudgeLabel="✦ Nudge Me"
        talkLabel="Hold Right Cmd to Talk"
        busy={busy}
        isListening={listeningAny}
        onNudge={(attempt) => void nudge(attempt)}
        onSelectPromptChip={(prompt, attempt) => void nudge(attempt, prompt)}
        onStartTalk={() => void startTalk()}
        onStopTalk={() => void stopTalk()}
        onReadAloud={() => void speakText(hint ?? activeHunt.prompt)}
      />
    </div>
  );
};

export default ScrunchMapCaller;
