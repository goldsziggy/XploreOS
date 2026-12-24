/**
 * Wrap-Ups Drill — Shared Constants, Caches, State Factory & Pure Helpers
 */

import { sdk } from '../../_sdk/xploreos-sdk.js';
import { generateKey, generateLesson, parseKeyId } from '../generator.js';

export const MILESTONE_COINS = 15;
export const SAVE_KEY = 'progress';
export const VB = { w: 440, top: 42, gap: 44, leftPin: 150, rightPin: 290 };
export const rowY = (i) => VB.top + i * VB.gap;

export const COPILOT = {
  nudgeLabel: '✦ Nudge Me',
  talkLabel: 'Hold Right Cmd to Talk',
  offlineBadge: 'Local Coach',
  liveBadge: 'Compass MCP · Live',
};

const keyCache = new Map();
const lessonCache = new Map();

export function getKey(id) {
  if (!keyCache.has(id)) {
    const parsed = parseKeyId(id) || { op: '+', n: 1 };
    keyCache.set(id, generateKey(parsed.op, parsed.n));
  }
  return keyCache.get(id);
}

export function getLesson(n) {
  if (!lessonCache.has(n)) lessonCache.set(n, generateLesson(n));
  return lessonCache.get(n);
}

export function createInitialState() {
  return {
    ctx: null,
    tab: 'keys',
    keyId: 'add-1',
    key: null,
    links: [],
    linkOrder: [],
    flipped: false,
    firstCheck: null,
    keyFinished: false,
    keyHints: 0,
    keyStartMs: 0,
    pulseRows: [],
    lessonNo: 1,
    lesson: null,
    problemIndex: 0,
    rods: [],
    solved: [],
    mistakes: [],
    hints: [],
    problemStartMs: 0,
    lessonFinished: false,
    ghost: null,
    pulseRods: [],
    progress: { keysClean: [], keysDone: [], lessonsDone: [] },
    lastCommand: null,
    seenCommands: new Set(),
    mcpLive: false,
    busy: false,
    talking: false,
    talkStartedAt: 0,
    talkPointerHandled: false,
    drag: null,
    suppressClick: false,
  };
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function mcp() {
  return sdk.mcp ?? (typeof window !== 'undefined' ? window.XploreOS?.mcp : null) ?? null;
}

export function stringPath(x1, y1, x2, y2) {
  const mx = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
}

export function activeRow(state) {
  if (!state.key) return -1;
  return state.key.problems.findIndex((_, i) => !Number.isInteger(state.links[i]));
}

export function currentProblem(state) {
  return state.lesson?.problems[state.problemIndex] ?? null;
}
