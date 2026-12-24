/**
 * Wrap-Ups Drill — Tab 1: String-Wrap Fact Keys Board & Controller
 */

import { sdk } from '../../_sdk/xploreos-sdk.js';
import { FACT_KEYS, KEY_PIN_COUNT, keyHint, parseKeyId, verifyKey } from '../generator.js';
import { MILESTONE_COINS, VB, activeRow, esc, getKey, rowY, stringPath } from './state.js';

export function createKeysController({ els, state, say, setFeedback, setHint, renderAll, saveProgress, awardMilestone, reportRound, pushState }) {
  function keyShell(back) {
    const parts = [
      `<rect class="wu-key-body" x="20" y="8" width="400" height="464" rx="26"/>`,
      `<rect class="wu-key-groove" x="40" y="20" width="360" height="440" rx="18"/>`,
    ];
    for (let i = 0; i < KEY_PIN_COUNT; i += 1) {
      const y = rowY(i);
      parts.push(`<circle class="wu-notch" cx="20" cy="${y}" r="8"/><circle class="wu-notch" cx="420" cy="${y}" r="8"/>`);
    }
    if (back) {
      parts.push(`<text class="wu-row-num" x="220" y="466" text-anchor="middle">${esc(state.key.label)} · BACK</text>`);
    }
    return parts;
  }

  function loadKey(id, { announce = true } = {}) {
    const parsed = parseKeyId(id);
    if (!parsed) return;
    state.keyId = id;
    state.key = getKey(id);
    state.links = Array(KEY_PIN_COUNT).fill(null);
    state.linkOrder = [];
    state.flipped = false;
    state.firstCheck = null;
    state.keyFinished = false;
    state.keyHints = 0;
    state.keyStartMs = Date.now();
    state.pulseRows = [];
    setHint(keyHint(state.key, state.links));
    if (announce) {
      setFeedback(`${state.key.title}: wrap pin 1 first, then go down the key in order.`);
      say(`${state.key.title}. Start with pin 1: ${state.key.problems[0].spoken}.`);
    }
    renderAll();
    pushState();
  }

  function renderPicker() {
    const btn = (k) => {
      const cls = ['wu-key-btn'];
      if (k.id === state.keyId) cls.push('is-current');
      if (state.progress.keysClean.includes(k.id)) cls.push('is-clean');
      else if (state.progress.keysDone.includes(k.id)) cls.push('is-done');
      return `<button type="button" class="${cls.join(' ')}" data-key="${k.id}" aria-pressed="${k.id === state.keyId}" title="${k.op === '+' ? 'Addition' : 'Subtraction'} key ${esc(k.label)}">${esc(k.label)}</button>`;
    };
    els.addPicker.innerHTML = FACT_KEYS.filter((k) => k.op === '+').map(btn).join('');
    els.subPicker.innerHTML = FACT_KEYS.filter((k) => k.op === '-').map(btn).join('');
  }

  function renderFront() {
    const key = state.key;
    const active = state.keyFinished ? -1 : activeRow(state);
    const used = new Set(state.links.filter(Number.isInteger));
    const parts = keyShell(false);

    key.problems.forEach((_, i) => {
      const slot = state.links[i];
      if (!Number.isInteger(slot)) return;
      parts.push(`<path class="wu-string" d="${stringPath(VB.leftPin, rowY(i), VB.rightPin, rowY(slot))}"/>`);
    });
    parts.push(`<path id="dragLine" class="wu-string is-drag" d=""/>`);

    key.problems.forEach((p, i) => {
      const y = rowY(i);
      const linked = Number.isInteger(state.links[i]);
      const isActive = i === active;
      const pulse = state.pulseRows.includes(i);
      const cls = ['wu-pin-g', 'wu-left'];
      if (isActive) cls.push('is-active');
      if (linked) cls.push('is-linked');
      if (pulse) cls.push('is-pulse');
      parts.push(`<text class="wu-prob-text${linked ? ' is-done' : ''}" x="128" y="${y + 7}" text-anchor="end">${esc(p.text)}</text>`);
      parts.push(
        `<g class="${cls.join(' ')}" data-row="${i}" role="button" tabindex="-1" aria-label="Problem pin ${i + 1}: ${esc(p.spoken)}${linked ? ', wrapped' : ''}">` +
          `<circle class="wu-hit" cx="${VB.leftPin}" cy="${y}" r="20"/>` +
          (isActive || pulse ? `<circle class="wu-ring" cx="${VB.leftPin}" cy="${y}" r="15"/>` : '') +
          `<circle class="wu-pin" cx="${VB.leftPin}" cy="${y}" r="9"/></g>`
      );
    });

    key.answers.forEach((a, s) => {
      const y = rowY(s);
      const isUsed = used.has(s);
      const focusable = !isUsed && !state.keyFinished && active >= 0;
      parts.push(`<text class="wu-ans-text${isUsed ? ' is-used' : ''}" x="312" y="${y + 7}" text-anchor="start">${esc(a.value)}</text>`);
      parts.push(
        `<g class="wu-pin-g wu-right${isUsed ? ' is-used' : ''}" data-slot="${s}" role="button" tabindex="${focusable ? 0 : -1}" aria-label="Answer pin ${esc(a.value)}${isUsed ? ', already wrapped' : ''}">` +
          `<circle class="wu-hit" cx="${VB.rightPin}" cy="${y}" r="20"/>` +
          `<circle class="wu-pin" cx="${VB.rightPin}" cy="${y}" r="9"/></g>`
      );
    });

    els.frontSvg.innerHTML = parts.join('');
  }

  function renderBack() {
    const key = state.key;
    const v = verifyKey(key, state.links);
    const probX = VB.w - VB.leftPin;
    const ansX = VB.w - VB.rightPin;
    const parts = keyShell(true);

    if (v.complete) {
      key.problems.forEach((_, i) => {
        const d = stringPath(probX, rowY(i), ansX, rowY(key.solution[i]));
        parts.push(`<path class="wu-track-hi" d="${d}"/><path class="wu-track-lo" d="${d}"/>`);
      });
    }
    key.problems.forEach((_, i) => {
      const slot = state.links[i];
      if (!Number.isInteger(slot)) return;
      const cls = v.complete ? (v.results[i].ok ? 'ok' : 'bad') : 'is-pending';
      parts.push(`<path class="wu-string ${cls}" d="${stringPath(probX, rowY(i), ansX, rowY(slot))}"/>`);
    });
    for (let i = 0; i < KEY_PIN_COUNT; i += 1) {
      const y = rowY(i);
      const bad = v.complete && !v.results[i].ok;
      parts.push(`<circle class="wu-pin" cx="${probX}" cy="${y}" r="7"${bad ? ' style="stroke:var(--xg-warn);stroke-width:3.5"' : ''}/>`);
      parts.push(`<circle class="wu-pin" cx="${ansX}" cy="${y}" r="7"/>`);
      parts.push(`<text class="wu-row-num" x="${probX + 22}" y="${y + 4}">${i + 1}</text>`);
    }
    if (!v.complete) {
      parts.push(`<rect class="wu-back-note-box" x="70" y="206" width="300" height="68" rx="14"/>`);
      parts.push(`<text class="wu-back-note" x="220" y="235" text-anchor="middle">Wrap all 10 strings,</text>`);
      parts.push(`<text class="wu-back-note" x="220" y="257" text-anchor="middle">then flip to see the raised tracks.</text>`);
    }
    els.backSvg.innerHTML = parts.join('');
  }

  function renderKeys() {
    if (!state.key) return;
    const v = verifyKey(state.key, state.links);
    renderPicker();
    renderFront();
    renderBack();
    els.flipInner.classList.toggle('is-flipped', state.flipped);
    els.flipInner.querySelector('.wu-front')?.setAttribute('aria-hidden', String(state.flipped));
    els.flipInner.querySelector('.wu-back')?.setAttribute('aria-hidden', String(!state.flipped));
    els.keyTitle.textContent = state.key.title;

    if (state.flipped && v.complete) {
      els.keyStatus.className = `xg-pill ${v.clean ? 'ok' : 'warn'}`;
      els.keyStatus.textContent = v.clean ? '✓ All strings in their tracks' : `${v.wrongCount} string${v.wrongCount === 1 ? '' : 's'} crossed`;
    } else if (v.complete) {
      els.keyStatus.className = 'xg-pill ok';
      els.keyStatus.textContent = 'All 10 wrapped — flip it!';
    } else {
      els.keyStatus.className = 'xg-pill';
      els.keyStatus.textContent = `String ${v.linkedCount + 1} of ${KEY_PIN_COUNT}`;
    }
    els.keySub.textContent = state.flipped
      ? 'Back of the key: green strings sit in their raised tracks, amber strings cross them.'
      : 'Tap the answer for the glowing pin — or drag a string across from it.';

    els.unwrapBtn.hidden = !(state.flipped && v.complete && !v.clean);
    els.undoStringBtn.disabled = state.linkOrder.length === 0 || state.keyFinished;
    els.flipBtn.textContent = state.flipped ? '⟲ Flip to Front (F)' : '⟲ Flip Key (F)';
    els.flipBtn.className = `xg-btn xg-btn-sm ${v.complete && !state.flipped ? 'xg-btn-ok' : 'xg-btn-primary'}`;
  }

  function linkRow(row, slot) {
    if (state.keyFinished || !state.key) return;
    if (row !== activeRow(state)) return;
    if (state.links.includes(slot)) {
      sdk.sfx('lock-rattle');
      setFeedback('That answer pin already has a string. Pick another one!', 'warn');
      return;
    }
    if (state.flipped) state.flipped = false;
    state.links[row] = slot;
    state.linkOrder.push(row);
    sdk.sfx('window-snap');
    const next = activeRow(state);
    if (next < 0) {
      setFeedback('All 10 strings wrapped! Flip the key (F) to check the raised tracks on the back.', 'ok');
      say('All strings wrapped! Flip the key to check.');
    } else {
      setFeedback(`String ${row + 1} wrapped. Next: pin ${next + 1}, ${state.key.problems[next].text}.`);
    }
    setHint(keyHint(state.key, state.links));
    renderKeys();
    pushState();
  }

  function undoString() {
    if (state.keyFinished || state.linkOrder.length === 0) return;
    const row = state.linkOrder.pop();
    state.links[row] = null;
    state.flipped = false;
    sdk.sfx('press-detent');
    setFeedback(`Unwrapped pin ${row + 1}.`);
    setHint(keyHint(state.key, state.links));
    renderKeys();
    pushState();
  }

  function unwrapAmber() {
    const v = verifyKey(state.key, state.links);
    if (!v.complete || v.clean) return;
    for (const r of v.results) {
      if (!r.ok) {
        state.links[r.index] = null;
        state.linkOrder = state.linkOrder.filter((x) => x !== r.index);
      }
    }
    state.flipped = false;
    sdk.sfx('press-detent');
    setFeedback(`Unwrapped ${v.wrongCount} amber string${v.wrongCount === 1 ? '' : 's'}. Re-wrap them and flip again!`, 'warn');
    setHint(keyHint(state.key, state.links));
    renderKeys();
    pushState();
  }

  function resetKey() {
    sdk.sfx('press-detent');
    loadKey(state.keyId, { announce: false });
    setFeedback('Fresh key! Start at pin 1.');
  }

  function toggleFlip(force) {
    if (!state.key) return;
    const next = typeof force === 'boolean' ? force : !state.flipped;
    if (next === state.flipped) return;
    state.flipped = next;
    sdk.sfx('theme-switch');
    renderKeys();
    if (state.flipped) evaluateKey();
    pushState();
  }

  function evaluateKey() {
    const v = verifyKey(state.key, state.links);
    if (!v.complete) {
      setFeedback(`Only ${v.linkedCount} of ${KEY_PIN_COUNT} strings so far — the tracks rise when every string is wrapped.`);
      return;
    }
    if (!state.firstCheck) state.firstCheck = v.results.map((r) => r.ok);
    if (v.clean) {
      void finishKey();
      return;
    }
    sdk.sfx('lock-rattle');
    setFeedback(`${v.correctCount} strings sit in their tracks, ${v.wrongCount} cross. Tap Unwrap Amber and try those again.`, 'warn');
    setHint(keyHint(state.key, state.links, { flipped: true }));
    say(`${v.wrongCount} strings cross the tracks. Let's fix them.`);
  }

  async function finishKey() {
    if (state.keyFinished) return;
    state.keyFinished = true;
    const clean = state.firstCheck.every(Boolean);
    const key = state.key;
    const ms = Math.max(500, Date.now() - state.keyStartMs);
    const attempts = key.problems.map((p, i) => ({
      skillId: `math.facts.${key.op === '+' ? 'add' : 'sub'}.${key.n}`,
      itemId: `${key.id}:${p.text}`,
      correct: true,
      firstTry: Boolean(state.firstCheck[i]),
      hints: i === 0 ? state.keyHints : 0,
      ms: Math.round(ms / KEY_PIN_COUNT),
      at: Date.now(),
    }));
    sdk.sfx('coin-chime');
    renderKeys();
    await reportRound(key.id, attempts);

    if (!state.progress.keysDone.includes(key.id)) state.progress.keysDone.push(key.id);
    let msg = clean ? 'Clean key! Every string sat in its track on the first flip.' : 'Key fixed! All strings are in their tracks now.';
    if (clean && !state.progress.keysClean.includes(key.id)) {
      state.progress.keysClean.push(key.id);
      const awarded = await awardMilestone(`Clean Fact Key ${key.label}`);
      if (awarded) msg = `★ +${MILESTONE_COINS} Coins! ${msg}`;
    }
    const nextKey = FACT_KEYS.find((k) => !state.progress.keysClean.includes(k.id) && k.id !== key.id);
    setFeedback(`${msg}${nextKey ? ` Try key ${nextKey.label} next!` : ''}`, 'ok');
    setHint(keyHint(state.key, state.links, { flipped: true }));
    say(clean ? 'Clean key! Every string is in its track.' : 'All fixed! Great checking.');
    await saveProgress();
    renderAll();
    pushState();
  }

  return { loadKey, renderKeys, linkRow, undoString, unwrapAmber, resetKey, toggleFlip };
}
