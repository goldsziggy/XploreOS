/**
 * Next-Word Loom — Token Track & Softmax Probability Meter Renderer
 */

import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { tokenIdFor } from '../generator.js';
import { esc } from './scene-svg.js';

export function renderTokenTrack(dom, state, renderAll) {
  const r = state.round;
  const parts = [];

  if (r.mode === 'morphology') {
    parts.push(`<span class="xg-pill">${esc(r.introLine)}</span>`);
    r.morphSlots.forEach((slot, idx) => {
      if (idx > 0) parts.push('<span class="morph-plus">+</span>');
      if (slot.blank) {
        if (state.chosenWord) {
          const okCls = state.chosenWord === r.targetWord ? 'kind-woven-ok' : 'kind-woven-wild';
          parts.push(
            `<span class="tok-brick ${okCls} pop-snap">${esc(state.chosenWord)} <span class="tok-id">#${tokenIdFor(state.chosenWord)}</span></span>`
          );
        } else {
          parts.push(`<span class="tok-brick kind-slot">? ${esc(slot.slot)}</span>`);
        }
      } else {
        parts.push(
          `<span class="tok-brick kind-${slot.kind}">${esc(slot.text)} <span class="tok-id">#${slot.tokenId}</span></span>`
        );
      }
    });
    if (state.solved) {
      parts.push(`<span class="morph-plus">=</span><span class="xg-pill ok">✨ ${esc(r.assembledWord)}</span>`);
    }
  } else if (r.mode === 'steering') {
    parts.push(`<span class="tok-brick">Near <span class="tok-id">#${tokenIdFor('near')}</span></span>`);
    parts.push(`<span class="tok-brick">the <span class="tok-id">#${tokenIdFor('the')}</span></span>`);
    [0, 1, 2].forEach((idx) => {
      const val = state.chosenAnchors[idx];
      if (val) {
        parts.push(
          `<button type="button" class="tok-brick kind-anchor-placed pop-snap" data-remove-anchor="${idx}" title="Click to remove">${esc(val)} <span class="tok-id">#${tokenIdFor(val)}</span> ✕</button>`
        );
      } else {
        parts.push(`<span class="tok-brick kind-slot">Anchor ${idx + 1}</span>`);
      }
    });
    parts.push(`<span class="tok-brick">${esc(r.subject)} <span class="tok-id">#${tokenIdFor(r.subject)}</span></span>`);
    if (state.simResult?.outputTokens?.length) {
      parts.push('<span class="morph-plus">→</span>');
      const cls = state.simResult.status === 'success' ? 'kind-woven-ok' : 'kind-woven-wild';
      parts.push(
        `<span class="tok-brick ${cls} pop-snap">${esc(state.simResult.outputTokens.slice(2).join(' '))}</span>`
      );
    }
  } else {
    r.promptTokens.forEach((tok, idx) => {
      if (r.mode === 'homograph' && idx === r.anchorIndex) {
        const m = r.meanings[state.activeMeaningKey];
        parts.push(
          `<button type="button" class="tok-brick kind-context-anchor pop-snap" data-toggle-context="1" title="Click to switch context meaning">🔄 ${esc(m.anchor)} <span class="tok-id">#${tokenIdFor(m.anchor)}</span></button>`
        );
      } else {
        parts.push(
          `<span class="tok-brick kind-${tok.kind}">${esc(tok.text)} <span class="tok-id">#${tok.tokenId}</span></span>`
        );
      }
    });
    if (state.chosenWord) {
      const cls = state.chosenBand === 'wild' ? 'kind-woven-wild' : 'kind-woven-ok';
      parts.push(
        `<span class="tok-brick ${cls} pop-snap">${esc(state.chosenWord)} <span class="tok-id">#${tokenIdFor(state.chosenWord)}</span></span>`
      );
    } else {
      parts.push('<span class="tok-brick kind-slot">Next Token?</span>');
    }
  }

  dom.tokenTrack.innerHTML = parts.join('');

  const ctxBtn = dom.tokenTrack.querySelector('[data-toggle-context]');
  if (ctxBtn) {
    ctxBtn.addEventListener('click', () => {
      sdk.sfx('window-snap');
      state.activeMeaningKey = state.activeMeaningKey === 'A' ? 'B' : 'A';
      state.chosenWord = null;
      renderAll();
    });
  }

  dom.tokenTrack.querySelectorAll('[data-remove-anchor]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.removeAnchor);
      sdk.sfx('press-detent');
      state.chosenAnchors.splice(idx, 1);
      state.simResult = null;
      renderAll();
    });
  });
}

export function renderProbabilityMeter(dom, state, dist, onPick, renderAll) {
  const r = state.round;
  const locked = Boolean(r.lockedClicks);

  dom.lockPill.style.display = locked ? 'inline-flex' : 'none';
  dom.anchorBank.style.display = r.mode === 'steering' ? 'flex' : 'none';
  dom.meterTitle.textContent =
    r.mode === 'homograph'
      ? `SOFTMAX METER · CONTEXT = ${r.meanings[state.activeMeaningKey].label.toUpperCase()}`
      : 'SOFTMAX PROBABILITY METER (LIVE)';

  dom.meterGrid.innerHTML = dist
    .map((item) => {
      const bandLabel = item.band === 'high' ? 'EMERALD TOP' : item.band === 'wild' ? 'AMBER WILD' : 'PLAUSIBLE';
      const isSelected = state.chosenWord === item.text;
      const selClass = isSelected ? (item.band === 'wild' ? 'is-wild-selected' : 'is-selected') : '';
      return `
        <button
          type="button"
          class="prob-row ${selClass}"
          data-cand="${esc(item.text)}"
          data-band="${item.band}"
          ${locked || state.solved ? 'disabled' : ''}
        >
          <div class="prob-row-top">
            <span class="prob-word">
              <span>${esc(item.text)}</span>
              <span class="tok-id">#${item.tokenId}</span>
              <span class="prob-badge band-${item.band}">${bandLabel}</span>
            </span>
            <span class="prob-pct">${item.pct.toFixed(1)}%</span>
          </div>
          <div class="prob-track">
            <div class="prob-fill band-${item.band}" style="width:${Math.max(2, Math.min(100, item.pct))}%"></div>
          </div>
        </button>
      `;
    })
    .join('');

  if (!locked && !state.solved) {
    dom.meterGrid.querySelectorAll('[data-cand]').forEach((btn) => {
      btn.addEventListener('click', () => {
        onPick(btn.dataset.cand, btn.dataset.band, false);
      });
    });
  }

  if (r.mode === 'steering') {
    const usedSet = new Set(state.chosenAnchors);
    dom.anchorBankGrid.innerHTML = r.anchorBank
      .map((a) => {
        const used = usedSet.has(a.text);
        return `
          <button type="button" class="anchor-chip ${used ? 'is-used' : ''}" data-anchor-word="${esc(a.text)}" ${state.solved ? 'disabled' : ''}>
            <span>${esc(a.text)}</span>
            <span class="tok-id">#${a.tokenId}</span>
          </button>
        `;
      })
      .join('');

    dom.anchorBankGrid.querySelectorAll('[data-anchor-word]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = btn.dataset.anchorWord;
        const existingIdx = state.chosenAnchors.indexOf(w);
        if (existingIdx >= 0) {
          state.chosenAnchors.splice(existingIdx, 1);
          sdk.sfx('press-detent');
        } else {
          if (state.chosenAnchors.length >= 3) state.chosenAnchors.shift();
          state.chosenAnchors.push(w);
          sdk.sfx('window-snap');
        }
        state.simResult = null;
        renderAll();
      });
    });
  }
}
