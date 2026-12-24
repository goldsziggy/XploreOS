/**
 * Wrap-Ups Drill — Tab 2: Integer Bar Workbench Board & Controller
 */

import { sdk } from '../../_sdk/xploreos-sdk.js';
import {
  LESSON_COUNT,
  RODS,
  bottomKnown,
  checkSlot,
  lessonHint,
  minimalRods,
  rodFor,
  rowScale,
  sumRods,
  topTotal,
} from '../generator.js';
import { MILESTONE_COINS, currentProblem, esc, getLesson } from './state.js';

export function createBarsController({ els, state, say, setFeedback, setHint, renderAll, saveProgress, awardMilestone, reportRound, pushState }) {
  function startProblem() {
    state.rods = [];
    state.ghost = null;
    state.problemStartMs = Date.now();
    setHint(lessonHint(currentProblem(state), state.rods));
  }

  function loadLesson(n, { announce = true } = {}) {
    const num = Math.min(LESSON_COUNT, Math.max(1, Math.round(Number(n) || 1)));
    state.lessonNo = num;
    state.lesson = getLesson(num);
    state.problemIndex = 0;
    state.solved = state.lesson.problems.map(() => false);
    state.mistakes = state.lesson.problems.map(() => 0);
    state.hints = state.lesson.problems.map(() => 0);
    state.lessonFinished = false;
    startProblem();
    if (announce) {
      setFeedback(`Lesson ${num}: ${state.lesson.title}. ${state.lesson.focus}`);
      say(`Lesson ${num}. ${state.lesson.title}. ${currentProblem(state).spoken}`);
    }
    renderAll();
    pushState();
  }

  function renderLessonStrip() {
    const done = state.progress.lessonsDone;
    els.lessonStrip.innerHTML = Array.from({ length: LESSON_COUNT }, (_, i) => {
      const n = i + 1;
      const cls = ['wu-lesson-chip'];
      if (n === state.lessonNo) cls.push('is-current');
      else if (done.includes(n)) cls.push('is-done');
      return `<button type="button" class="${cls.join(' ')}" data-lesson="${n}" title="Lesson ${n}: ${esc(getLesson(n).title)}" aria-pressed="${n === state.lessonNo}">${n}</button>`;
    }).join('');
    const cur = els.lessonStrip.querySelector('.is-current');
    if (cur && typeof cur.scrollIntoView === 'function') cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function rodSpan(v, leftU, pct, { removeIdx = null, locked = false } = {}) {
    const c = rodFor(v);
    const style = `left:${pct(leftU)};width:${pct(v)};--rod:${c.color};--rod-ink:${c.ink};--v:${v}`;
    if (removeIdx !== null) {
      return `<button type="button" class="wu-rod" data-remove="${removeIdx}" style="${style}" title="Take back the ${c.name.toLowerCase()} ${v}-rod" aria-label="Placed ${v} rod, tap to take back">${v}</button>`;
    }
    return `<div class="wu-rod${locked ? ' is-locked' : ''}" style="${style}" aria-label="${v} rod">${v}</div>`;
  }

  function lockedTerm(t, cursor, pct, out) {
    if (t === 0) {
      out.push(`<span class="wu-zero" style="left:${pct(cursor)}">+0</span>`);
      return cursor;
    }
    let c = cursor;
    for (const piece of minimalRods(t)) {
      out.push(rodSpan(piece, c, pct, { locked: true }));
      c += piece;
    }
    return c;
  }

  function renderMat() {
    const p = currentProblem(state);
    const solved = state.solved[state.problemIndex];
    const s = checkSlot(p, state.rods);
    const known = bottomKnown(p);
    const top = topTotal(p);
    const ghostSum = state.ghost && !solved ? sumRods(state.ghost) : 0;
    const scale = Math.max(rowScale(p), Math.ceil((known + s.sum + ghostSum) / 10) * 10);
    const pct = (u) => `${((u / scale) * 100).toFixed(3)}%`;
    const hasTen = scale === 20;

    const scaleMarks = [];
    for (let u = 0; u <= scale; u += scale > 10 ? 5 : 1) scaleMarks.push(`<span style="left:${pct(u)}">${u}</span>`);
    if (hasTen) {
      scaleMarks.push(`<span class="wu-band" style="left:calc(${pct(1)} + 2px)">TENS</span>`);
      scaleMarks.push(`<span class="wu-band" style="left:calc(${pct(11)} + 2px)">UNITS</span>`);
    }

    const topParts = [];
    if (p.topStyle === 'outline') {
      topParts.push(`<div class="wu-outline" style="width:${pct(top)}">${top}</div>`);
    } else {
      let c = 0;
      for (const t of p.top) c = lockedTerm(t, c, pct, topParts);
    }

    const bottomParts = [];
    let c = 0;
    for (const t of p.bottom) {
      if (t !== '?') {
        c = lockedTerm(t, c, pct, bottomParts);
        continue;
      }
      const slotLen = Math.max(s.sum + ghostSum, s.sum === 0 ? 1.4 : s.sum);
      const slotCls = ['wu-slot'];
      if (solved || s.ok) slotCls.push('is-ok');
      else if (s.over) slotCls.push('is-over');
      bottomParts.push(`<div class="${slotCls.join(' ')}" style="left:${pct(c)};width:${pct(slotLen)}">${s.sum === 0 && !ghostSum ? '?' : ''}</div>`);
      let rc = c;
      state.rods.forEach((v, idx) => {
        bottomParts.push(rodSpan(v, rc, pct, { removeIdx: solved ? null : idx }));
        rc += v;
      });
      if (state.ghost && !solved) {
        for (const g of state.ghost) {
          const gc = rodFor(g);
          bottomParts.push(`<div class="wu-ghost" data-ghost="${g}" style="left:${pct(rc)};width:${pct(g)};--rod:${gc.color};--v:${g}" title="Ghost rod hint — try matching this length" aria-hidden="true"></div>`);
          rc += g;
        }
      }
      c += slotLen;
    }

    const trackStyle = `--scale:${scale}`;
    els.mat.innerHTML = `
      <div class="wu-scale">${scaleMarks.join('')}</div>
      <div class="wu-row-label">${p.topStyle === 'outline' ? 'Target length' : 'Top bar'}</div>
      <div class="wu-track${hasTen ? ' has-ten' : ''}" style="${trackStyle}">${topParts.join('')}</div>
      <div class="wu-row-label">Your bar</div>
      <div class="wu-track${hasTen ? ' has-ten' : ''}" id="dropTrack" style="${trackStyle}">${bottomParts.join('')}</div>
      <div class="wu-goal" style="left:calc(18px + (100% - 36px) * ${(top / scale).toFixed(4)})"></div>
    `;
  }

  function renderEquation() {
    const p = currentProblem(state);
    const solved = state.solved[state.problemIndex];
    const html = esc(p.text).replace('?', solved ? `<span class="wu-q ok">${p.answer}</span>` : '<span class="wu-q">?</span>');
    els.equation.innerHTML = p.kind === 'build' && solved ? `Build ${p.answer} <span class="wu-q ok">✓</span>` : html;
    els.problemDots.innerHTML = state.lesson.problems
      .map((_, i) => `<span class="wu-dot${state.solved[i] ? ' is-solved' : ''}${i === state.problemIndex ? ' is-current' : ''}" title="Problem ${i + 1}"></span>`)
      .join('');
  }

  function renderTray() {
    const solved = state.solved[state.problemIndex];
    els.rodTray.innerHTML = RODS.map(
      (r) =>
        `<button type="button" class="wu-tray-rod${state.pulseRods.includes(r.value) ? ' is-pulse' : ''}" data-rod="${r.value}" style="--v:${r.value};--rod:${r.color};--rod-ink:${r.ink}" title="${r.name} ${r.value}-rod" aria-label="${r.name} ${r.value} rod" ${solved ? 'disabled' : ''}>${r.value}</button>`
    ).join('');
  }

  function renderBars() {
    if (!state.lesson) return;
    const solvedCount = state.solved.filter(Boolean).length;
    const solved = state.solved[state.problemIndex];
    renderLessonStrip();
    els.lessonTitle.textContent = `Lesson ${state.lessonNo} · ${state.lesson.title}`;
    els.lessonFocus.textContent = state.lesson.focus;
    els.lessonStatus.className = `xg-pill${state.lessonFinished ? ' ok' : ''}`;
    els.lessonStatus.textContent = state.lessonFinished
      ? '✓ Lesson complete'
      : `Problem ${state.problemIndex + 1} of ${state.lesson.problems.length} · ${solvedCount} solved`;
    renderEquation();
    renderMat();
    renderTray();
    els.checkBtn.hidden = solved;
    els.nextBtn.hidden = !solved;
    els.nextBtn.textContent = state.lessonFinished ? (state.lessonNo < LESSON_COUNT ? 'Next Lesson →' : 'Back to Lesson 1 →') : 'Next Problem →';
    els.undoRodBtn.disabled = solved || state.rods.length === 0;
    els.clearRodsBtn.disabled = solved || state.rods.length === 0;
    const s = checkSlot(currentProblem(state), state.rods);
    els.checkBtn.className = `xg-btn ${s.ok ? 'xg-btn-ok' : 'xg-btn-primary'}`;
  }

  function addRod(v) {
    const p = currentProblem(state);
    if (!p || state.solved[state.problemIndex]) return;
    const value = Number(v);
    if (!rodFor(value)) return;
    if (sumRods(state.rods) + value > 20 || state.rods.length >= 12) {
      sdk.sfx('lock-rattle');
      setFeedback('The bar is full — take a rod back first.', 'warn');
      return;
    }
    state.rods.push(value);
    sdk.sfx('window-snap');
    const s = checkSlot(p, state.rods);
    if (s.over) setFeedback('Whoa — your bar runs past the top bar. Tap a rod to take it back.', 'warn');
    else if (s.lengthOk) setFeedback(s.needsTrade ? 'Same length! Can you trade for fewer rods?' : 'The ends line up! Press Check (Enter).', s.needsTrade ? 'warn' : 'ok');
    else setFeedback(`Your bar: ${bottomKnown(p) + s.sum} long. Top bar: ${topTotal(p)} long.`);
    renderBars();
    pushState();
  }

  function removeRod(idx) {
    if (state.solved[state.problemIndex]) return;
    if (idx < 0 || idx >= state.rods.length) return;
    state.rods.splice(idx, 1);
    sdk.sfx('press-detent');
    renderBars();
    pushState();
  }

  function clearRods() {
    if (state.solved[state.problemIndex] || state.rods.length === 0) return;
    state.rods = [];
    sdk.sfx('press-detent');
    renderBars();
    pushState();
  }

  function undoRod() {
    if (state.rods.length === 0) return;
    removeRod(state.rods.length - 1);
  }

  async function finishLesson() {
    if (state.lessonFinished) return;
    state.lessonFinished = true;
    const lesson = state.lesson;
    const attempts = lesson.problems.map((p, i) => ({
      skillId: `math.bars.${p.kind}`,
      itemId: p.id,
      correct: true,
      firstTry: state.mistakes[i] === 0,
      hints: state.hints[i],
      ms: Math.max(400, Date.now() - state.problemStartMs),
      at: Date.now(),
    }));
    await reportRound(`lesson-${lesson.number}`, attempts);
    let msg = `Lesson ${lesson.number} complete — ${lesson.title}!`;
    if (!state.progress.lessonsDone.includes(lesson.number)) {
      state.progress.lessonsDone.push(lesson.number);
      const awarded = await awardMilestone(`Integer Bars Lesson ${lesson.number}`);
      if (awarded) msg = `★ +${MILESTONE_COINS} Coins! ${msg}`;
    }
    setFeedback(msg, 'ok');
    say(`Lesson ${lesson.number} complete!`);
    await saveProgress();
    renderAll();
    pushState();
  }

  async function checkProblem() {
    const p = currentProblem(state);
    const pi = state.problemIndex;
    if (!p || state.solved[pi]) return;
    const s = checkSlot(p, state.rods);
    if (!s.ok) {
      state.mistakes[pi] += 1;
      sdk.sfx('lock-rattle');
      const hint = lessonHint(p, state.rods);
      setFeedback(s.count === 0 ? 'Put some rods on your bar first!' : hint, 'warn');
      setHint(hint);
      pushState();
      return;
    }
    state.solved[pi] = true;
    state.ghost = null;
    sdk.sfx('coin-chime');
    const firstTry = state.mistakes[pi] === 0;
    const allDone = state.solved.every(Boolean);
    setFeedback(
      `${firstTry ? 'First try! ' : ''}${p.kind === 'build' ? `That's ${p.answer}!` : `${p.text.replace('?', String(p.answer))}`}${allDone ? '' : ' Tap Next Problem.'}`,
      'ok'
    );
    say(firstTry ? 'Spot on!' : 'You got it!');
    renderBars();
    pushState();
    if (allDone) await finishLesson();
  }

  function nextStep() {
    if (state.lessonFinished) {
      sdk.sfx('press-detent');
      loadLesson(state.lessonNo < LESSON_COUNT ? state.lessonNo + 1 : 1);
      void saveProgress();
      return;
    }
    const n = state.lesson.problems.length;
    for (let step = 1; step <= n; step += 1) {
      const idx = (state.problemIndex + step) % n;
      if (!state.solved[idx]) {
        state.problemIndex = idx;
        break;
      }
    }
    sdk.sfx('press-detent');
    startProblem();
    setFeedback(currentProblem(state).kind === 'build' ? 'Build the length of the dashed outline.' : 'Make your bar exactly as long as the top bar.');
    say(currentProblem(state).spoken);
    renderBars();
    pushState();
  }

  return { loadLesson, renderBars, addRod, removeRod, clearRods, undoRod, checkProblem, nextStep };
}
