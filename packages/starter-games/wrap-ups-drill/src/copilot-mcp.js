/**
 * Wrap-Ups Drill — Compass MCP Co-Pilot & Voice Dictation Controller
 * Preserves live canvas MCP hooks (mathbars.ghost_rod, flip, select_key, lesson, pulse, getState).
 */

import { sdk } from '../../_sdk/xploreos-sdk.js';
import {
  KEY_PIN_COUNT,
  LESSON_COUNT,
  SLUG,
  checkSlot,
  keyHint,
  lessonHint,
  minimalRods,
  sumRods,
  verifyKey,
} from '../generator.js';
import { COPILOT, activeRow, currentProblem, mcp } from './state.js';

function collectNumbers(value, out = []) {
  if (typeof value === 'number' && Number.isFinite(value)) out.push(value);
  else if (typeof value === 'string') {
    for (const m of value.match(/-?\d+(?:\.\d+)?/g) || []) out.push(Number(m));
  } else if (Array.isArray(value)) value.forEach((v) => collectNumbers(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectNumbers(v, out));
  return out;
}

function tagNumbers(cmd) {
  const tag = String(cmd?.displayTag || '');
  const inside = /\(([^)]*)\)/.exec(tag);
  return collectNumbers(inside ? inside[1] : '');
}

function pickNumber(cmd, keys) {
  const args = cmd?.args && typeof cmd.args === 'object' ? cmd.args : {};
  for (const k of keys) {
    const n = Number(args[k]);
    if (args[k] !== undefined && args[k] !== null && args[k] !== '' && Number.isFinite(n)) return n;
  }
  const fromArgs = collectNumbers(args);
  if (fromArgs.length) return fromArgs[0];
  const fromTag = tagNumbers(cmd);
  return fromTag.length ? fromTag[0] : null;
}

function pickNumberList(cmd, keys) {
  const args = cmd?.args && typeof cmd.args === 'object' ? cmd.args : {};
  for (const k of keys) {
    if (args[k] !== undefined) {
      const list = collectNumbers(args[k]);
      if (list.length) return list;
    }
  }
  const fromArgs = collectNumbers(args);
  return fromArgs.length ? fromArgs : tagNumbers(cmd);
}

function commandHintText(cmd) {
  const a = cmd?.args && typeof cmd.args === 'object' ? cmd.args : {};
  for (const v of [a.hint, a.question, a.followUpQuestion, cmd?.followUpQuestion, cmd?.spokenHint, a.text, a.prompt]) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

export function createCopilotController({ els, state, setHint, setCopilotMode, renderAll, setTab, getKeys, getBars }) {
  let pulseTimer = 0;

  function getState() {
    const base = { appSlug: SLUG, tab: state.tab, at: Date.now() };
    if (state.tab === 'keys' && state.key) {
      const v = verifyKey(state.key, state.links);
      const row = activeRow(state);
      return {
        ...base,
        mode: 'string-wrap-fact-keys',
        keyId: state.key.id,
        keyLabel: state.key.label,
        op: state.key.op,
        n: state.key.n,
        activePin: row >= 0 ? row + 1 : null,
        activeProblem: row >= 0 ? state.key.problems[row].text : null,
        wrapped: v.linkedCount,
        total: KEY_PIN_COUNT,
        flipped: state.flipped,
        checked: Boolean(state.firstCheck),
        crossedPins: state.flipped && v.complete ? v.results.filter((r) => !r.ok).map((r) => r.index + 1) : [],
        finished: state.keyFinished,
        cleanKeys: state.progress.keysClean.length,
        hintAttemptCount: state.keyHints,
      };
    }
    const p = currentProblem(state);
    if (!p) return base;
    const s = checkSlot(p, state.rods);
    return {
      ...base,
      mode: 'integer-bar-workbench',
      lesson: state.lessonNo,
      lessonTitle: state.lesson.title,
      problemNumber: state.problemIndex + 1,
      problemCount: state.lesson.problems.length,
      equation: p.text,
      kind: p.kind,
      topBar: p.top,
      bottomBar: p.bottom,
      placedRods: [...state.rods],
      placedLength: s.sum,
      targetLength: p.answer,
      lengthMatches: s.lengthOk,
      needsTrade: s.needsTrade,
      solved: Boolean(state.solved[state.problemIndex]),
      mistakes: state.mistakes[state.problemIndex] ?? 0,
      ghostRod: state.ghost ? sumRods(state.ghost) : null,
      lessonsDone: state.progress.lessonsDone.length,
      hintAttemptCount: state.hints[state.problemIndex] ?? 0,
    };
  }

  function pushState() {
    try {
      mcp()?.pushState?.(getState());
    } catch {
      // standalone preview
    }
  }

  function localHint() {
    return state.tab === 'keys'
      ? keyHint(state.key, state.links, { flipped: state.flipped })
      : lessonHint(currentProblem(state), state.rods);
  }

  function setPulse(kind, list) {
    window.clearTimeout(pulseTimer);
    if (kind === 'rows') state.pulseRows = list;
    else state.pulseRods = list;
    renderAll();
    pulseTimer = window.setTimeout(() => {
      state.pulseRows = [];
      state.pulseRods = [];
      renderAll();
    }, 3400);
  }

  function applyCommand(cmd) {
    if (!cmd || typeof cmd !== 'object') return;
    const id = cmd.commandId ? String(cmd.commandId) : '';
    if (id) {
      if (state.seenCommands.has(id)) return;
      state.seenCommands.add(id);
    }
    state.lastCommand = cmd;
    const tool = String(cmd.toolName || '').toLowerCase();
    const isLocal = !id || id.startsWith('local-');
    setCopilotMode(!isLocal);

    if (tool.includes('ghost')) {
      const raw = pickNumber(cmd, ['value', 'rod', 'length', 'missing', 'n', 'size']);
      const v = raw === null ? null : Math.round(Math.abs(raw));
      if (v && v >= 1 && v <= 20) {
        if (state.tab !== 'bars') setTab('bars', { silent: true });
        if (!state.solved[state.problemIndex]) state.ghost = minimalRods(v);
      }
    } else if (tool.includes('flip')) {
      if (state.tab !== 'keys') setTab('keys', { silent: true });
      getKeys().toggleFlip(true);
    } else if (/(select|open|set|load)_?key/.test(tool)) {
      const a = cmd.args || {};
      const n = Math.round(pickNumber(cmd, ['n', 'number', 'key', 'value']) ?? NaN);
      const opRaw = String(a.op ?? a.operation ?? cmd.displayTag ?? '');
      const op = /sub|minus|-|\u2212/.test(opRaw) && !/add|plus/.test(String(a.op ?? '')) ? '-' : '+';
      if (n >= 1 && n <= 10) {
        if (state.tab !== 'keys') setTab('keys', { silent: true });
        getKeys().loadKey(`${op === '-' ? 'sub' : 'add'}-${n}`, { announce: false });
      }
    } else if (tool.includes('lesson')) {
      const n = Math.round(pickNumber(cmd, ['lesson', 'number', 'n', 'value']) ?? NaN);
      if (n >= 1 && n <= LESSON_COUNT) {
        if (state.tab !== 'bars') setTab('bars', { silent: true });
        getBars().loadLesson(n, { announce: false });
      }
    } else if (tool.includes('pulse') || tool.includes('highlight')) {
      const list = pickNumberList(cmd, ['pins', 'rows', 'rods', 'tiles', 'values', 'value']).map((x) => Math.round(x));
      if (tool.includes('rod') || tool.startsWith('mathbars')) setPulse('rods', list.filter((x) => x >= 1 && x <= 10));
      else setPulse('rows', list.filter((x) => x >= 1 && x <= KEY_PIN_COUNT).map((x) => x - 1));
    }

    const text = isLocal ? localHint() : commandHintText(cmd) || localHint();
    setHint(text);
    renderAll();
    pushState();
  }

  async function nudge({ nudge: isNudge = true, prompt } = {}) {
    if (state.busy) return;
    state.busy = true;
    els.nudgeBtn.disabled = true;
    els.nudgeBtn.textContent = '✦ Thinking…';
    els.wave?.classList.add('is-busy');
    sdk.sfx('press-detent');
    if (state.tab === 'keys') state.keyHints += 1;
    else if (state.hints.length) state.hints[state.problemIndex] += 1;
    const attemptCount = state.tab === 'keys' ? state.keyHints : state.hints[state.problemIndex] ?? 1;

    let cmd = null;
    try {
      const res = await mcp()?.askCoPilot?.({ nudge: isNudge, prompt, hintAttemptCount: attemptCount, state: getState() });
      cmd = res && typeof res === 'object' ? (res.command && typeof res.command === 'object' ? res.command : res) : null;
    } catch {
      cmd = null;
    }

    if (cmd && (cmd.toolName || cmd.displayTag || cmd.spokenHint)) {
      const live = Boolean(cmd.commandId) && !String(cmd.commandId).startsWith('local-');
      setCopilotMode(live);
      if (cmd.commandId && state.seenCommands.has(String(cmd.commandId))) {
        if (!live) {
          const text = localHint();
          setHint(text);
          void sdk.speak(text);
        }
      } else {
        applyCommand(cmd);
        if (!live) void sdk.speak(els.hintText.textContent || localHint());
      }
    } else {
      setCopilotMode(false);
      const text = localHint();
      setHint(text);
      void sdk.speak(text);
    }

    state.busy = false;
    els.nudgeBtn.disabled = false;
    els.nudgeBtn.textContent = COPILOT.nudgeLabel;
    if (!state.talking) els.wave?.classList.remove('is-busy');
  }

  function setTalkingUi(active) {
    state.talking = Boolean(active);
    els.talkBtn?.setAttribute('aria-pressed', String(state.talking));
    els.wave?.classList.toggle('is-busy', state.talking || state.busy);
    if (els.talkText) els.talkText.textContent = state.talking ? 'Listening…' : COPILOT.talkLabel;
  }

  function handleVoiceInput(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return false;
    const lower = text.toLowerCase();
    if (/\bflip\b/.test(lower) && state.tab === 'keys') {
      getKeys().toggleFlip();
      return true;
    }
    if (/\bcheck\b/.test(lower) && state.tab === 'bars') {
      void getBars().checkProblem();
      return true;
    }
    if (/\bundo\b/.test(lower)) {
      if (state.tab === 'keys') getKeys().undoString();
      else getBars().undoRod();
      return true;
    }
    if (/\bnext\b/.test(lower) && state.tab === 'bars' && state.solved[state.problemIndex]) {
      getBars().nextStep();
      return true;
    }
    void nudge({ nudge: false, prompt: text });
    return true;
  }

  async function startTalk() {
    if (state.talking) return;
    state.talkStartedAt = Date.now();
    setTalkingUi(true);
    sdk.sfx('dictation-start');
    let started = null;
    try {
      started = await sdk.startDictation?.();
    } catch {
      started = null;
    }
    if (!started?.ok) {
      setTalkingUi(false);
      setCopilotMode(false);
      void nudge({ nudge: true });
    }
  }

  async function stopTalk() {
    if (!state.talking) return;
    setTalkingUi(false);
    sdk.sfx('dictation-stop');
    let res = null;
    try {
      res = await sdk.stopDictation?.();
    } catch {
      res = null;
    }
    if (res?.text && res.text.trim()) handleVoiceInput(res.text);
    else void nudge({ nudge: true });
  }

  return { getState, pushState, localHint, applyCommand, nudge, handleVoiceInput, startTalk, stopTalk };
}
