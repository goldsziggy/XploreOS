/**
 * Wrap-Ups Drill — Pointer Drag, Button & Keyboard Input Wiring
 */

import { sdk } from '../../_sdk/xploreos-sdk.js';
import { KEY_PIN_COUNT, rodFor } from '../generator.js';
import { VB, activeRow, currentProblem, rowY, stringPath } from './state.js';

function svgPoint(svg, clientX, clientY) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { x: pt.x, y: pt.y };
}

export function bindInputs({ els, state, setTab, saveProgress, keys, bars, copilot }) {
  els.tabs.forEach((btn) => btn.addEventListener('click', () => setTab(btn.dataset.tab)));

  const onPickKey = (e) => {
    const btn = e.target.closest('[data-key]');
    if (!btn) return;
    sdk.sfx('press-detent');
    keys.loadKey(btn.dataset.key);
    void saveProgress();
  };
  els.addPicker.addEventListener('click', onPickKey);
  els.subPicker.addEventListener('click', onPickKey);

  els.frontSvg.addEventListener('pointerdown', (e) => {
    const left = e.target.closest('.wu-left.is-active');
    if (!left) return;
    e.preventDefault();
    state.drag = { type: 'pin', row: Number(left.dataset.row), moved: false, sx: e.clientX, sy: e.clientY };
    try { els.frontSvg.setPointerCapture(e.pointerId); } catch {}
  });

  els.frontSvg.addEventListener('pointermove', (e) => {
    const d = state.drag;
    if (!d || d.type !== 'pin') return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
    d.moved = true;
    const pt = svgPoint(els.frontSvg, e.clientX, e.clientY);
    const line = els.frontSvg.querySelector('#dragLine');
    if (line) line.setAttribute('d', stringPath(VB.leftPin, rowY(d.row), pt.x, pt.y));
  });

  els.frontSvg.addEventListener('pointerup', (e) => {
    const d = state.drag;
    if (!d || d.type !== 'pin') return;
    state.drag = null;
    try { els.frontSvg.releasePointerCapture(e.pointerId); } catch {}
    const line = els.frontSvg.querySelector('#dragLine');
    if (line) line.setAttribute('d', '');
    if (!d.moved) return;
    state.suppressClick = true;
    window.setTimeout(() => { state.suppressClick = false; }, 0);
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-slot]');
    if (hit) keys.linkRow(d.row, Number(hit.dataset.slot));
    else {
      const pt = svgPoint(els.frontSvg, e.clientX, e.clientY);
      if (Math.abs(pt.x - VB.rightPin) < 46) {
        const slot = Math.round((pt.y - VB.top) / VB.gap);
        if (slot >= 0 && slot < KEY_PIN_COUNT) keys.linkRow(d.row, slot);
      }
    }
  });

  els.frontSvg.addEventListener('pointercancel', (e) => {
    state.drag = null;
    const line = els.frontSvg.querySelector('#dragLine');
    if (line) line.setAttribute('d', '');
    try { els.frontSvg.releasePointerCapture(e.pointerId); } catch {}
  });

  els.frontSvg.addEventListener('click', (e) => {
    if (state.suppressClick) return;
    const left = e.target.closest('.wu-left.is-active');
    if (left && state.key) {
      const p = state.key.problems[Number(left.dataset.row)];
      if (p) void sdk.speak(p.spoken);
      return;
    }
    const right = e.target.closest('[data-slot]');
    if (!right || right.classList.contains('is-used')) return;
    const row = activeRow(state);
    if (row >= 0) keys.linkRow(row, Number(right.dataset.slot));
  });

  els.frontSvg.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const right = e.target.closest?.('[data-slot]');
    if (!right) return;
    e.preventDefault();
    e.stopPropagation();
    const row = activeRow(state);
    if (row >= 0 && !right.classList.contains('is-used')) keys.linkRow(row, Number(right.dataset.slot));
  });

  els.undoStringBtn.addEventListener('click', keys.undoString);
  els.unwrapBtn.addEventListener('click', keys.unwrapAmber);
  els.resetKeyBtn.addEventListener('click', keys.resetKey);
  els.flipBtn.addEventListener('click', () => keys.toggleFlip());

  els.lessonStrip.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-lesson]');
    if (!chip) return;
    sdk.sfx('press-detent');
    bars.loadLesson(Number(chip.dataset.lesson));
    void saveProgress();
  });

  els.mat.addEventListener('click', (e) => {
    const rod = e.target.closest('[data-remove]');
    if (rod) bars.removeRod(Number(rod.dataset.remove));
  });

  els.rodTray.addEventListener('click', (e) => {
    if (e.detail !== 0) return;
    const btn = e.target.closest('[data-rod]');
    if (btn && !btn.disabled) bars.addRod(Number(btn.dataset.rod));
  });

  els.rodTray.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('[data-rod]');
    if (!btn || btn.disabled || e.button > 0) return;
    e.preventDefault();
    state.drag = { type: 'rod', value: Number(btn.dataset.rod), sx: e.clientX, sy: e.clientY, moved: false, ghostEl: null, btn };
    try { btn.setPointerCapture(e.pointerId); } catch {}
  });

  const overMat = (x, y) => {
    const r = els.mat.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };

  els.rodTray.addEventListener('pointermove', (e) => {
    const d = state.drag;
    if (!d || d.type !== 'rod') return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
    if (!d.moved) {
      d.moved = true;
      const c = rodFor(d.value);
      const el = document.createElement('div');
      el.className = 'wu-drag-rod';
      el.style.setProperty('--rod', c.color);
      el.style.setProperty('--rod-ink', c.ink);
      el.style.width = `${d.btn.getBoundingClientRect().width}px`;
      el.textContent = String(d.value);
      document.body.appendChild(el);
      d.ghostEl = el;
    }
    d.ghostEl.style.left = `${e.clientX - 18}px`;
    d.ghostEl.style.top = `${e.clientY - 18}px`;
    els.mat.classList.toggle('is-drop', overMat(e.clientX, e.clientY));
  });

  const endRodDrag = (e, cancelled) => {
    const d = state.drag;
    if (!d || d.type !== 'rod') return;
    state.drag = null;
    try { d.btn.releasePointerCapture(e.pointerId); } catch {}
    d.ghostEl?.remove();
    els.mat.classList.remove('is-drop');
    if (cancelled) return;
    if (!d.moved || overMat(e.clientX, e.clientY)) bars.addRod(d.value);
  };
  els.rodTray.addEventListener('pointerup', (e) => endRodDrag(e, false));
  els.rodTray.addEventListener('pointercancel', (e) => endRodDrag(e, true));

  els.undoRodBtn.addEventListener('click', bars.undoRod);
  els.clearRodsBtn.addEventListener('click', bars.clearRods);
  els.checkBtn.addEventListener('click', () => void bars.checkProblem());
  els.nextBtn.addEventListener('click', bars.nextStep);
  els.readEqBtn.addEventListener('click', () => {
    const p = currentProblem(state);
    if (p) void sdk.speak(p.spoken);
  });
  els.nudgeBtn.addEventListener('click', () => void copilot.nudge({ nudge: true }));

  if (els.talkBtn) {
    els.talkBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      state.talkPointerHandled = true;
      if (state.talking) void copilot.stopTalk();
      else void copilot.startTalk();
    });
    els.talkBtn.addEventListener('pointerup', () => {
      if (state.talking && Date.now() - state.talkStartedAt > 260) void copilot.stopTalk();
    });
    els.talkBtn.addEventListener('pointerleave', () => {
      if (state.talking && Date.now() - state.talkStartedAt > 260) void copilot.stopTalk();
    });
    els.talkBtn.addEventListener('pointercancel', () => {
      if (state.talking) void copilot.stopTalk();
    });
    els.talkBtn.addEventListener('click', () => {
      if (state.talkPointerHandled) {
        state.talkPointerHandled = false;
        return;
      }
      if (state.talking) void copilot.stopTalk();
      else void copilot.startTalk();
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'MetaRight') {
      if (!e.repeat && !state.talking) {
        e.preventDefault();
        void copilot.startTalk();
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'f' || e.key === 'F') {
      if (state.tab === 'keys') {
        e.preventDefault();
        keys.toggleFlip();
      }
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (state.tab === 'keys') keys.undoString();
      else bars.undoRod();
      return;
    }
    if (e.key === 'Enter') {
      if (document.activeElement?.tagName === 'BUTTON' || document.activeElement?.closest?.('[data-slot]')) return;
      if (state.tab === 'bars') {
        e.preventDefault();
        if (state.solved[state.problemIndex]) bars.nextStep();
        else void bars.checkProblem();
      } else if (activeRow(state) < 0 && !state.flipped) {
        e.preventDefault();
        keys.toggleFlip(true);
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'MetaRight' && state.talking) {
      e.preventDefault();
      void copilot.stopTalk();
    }
  });

  window.addEventListener('blur', () => {
    if (state.talking) void copilot.stopTalk();
  });
}
