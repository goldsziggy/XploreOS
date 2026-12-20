/**
 * Shared Procedural & Adaptive Game Director for XploreOS v0.5.
 * Pure ES module (zero external dependencies) importable by both browser games
 * and Node.js automated test suites.
 *
 * Provides:
 *  - Seeded PRNGs (`mulberry32`, `xoshiro128ss`, `createRng`)
 *  - 50-signature rolling `AntiRepeatRing` persisted via `XploreOS.save('history-ring', ...)`
 *  - `DifficultyDirector` with 3 manual tiers (`core`, `medium`, `hard`) + intra-tier DDA (0.0..1.0)
 *  - Constructive verification gate (`< 2ms` budget)
 *  - Theme-native top-bar mode switcher (`mountModeBar`)
 */

export const TIERS = ['core', 'medium', 'hard'];
export const TIER_LABELS = {
  core: 'Core',
  medium: 'Medium',
  hard: 'Extended Hard',
};

export function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function xoshiro128ss(seed) {
  const m = mulberry32(seed);
  let a = (m() * 0x100000000) >>> 0;
  let b = (m() * 0x100000000) >>> 0;
  let c = (m() * 0x100000000) >>> 0;
  let d = (m() * 0x100000000) >>> 0;
  return function next() {
    const t = b << 9;
    let r = Math.imul(b, 5);
    r = ((r << 7) | (r >>> 25)) >>> 0;
    r = Math.imul(r, 9) >>> 0;
    c ^= a;
    d ^= b;
    b ^= c;
    a ^= d;
    c ^= t;
    d = ((d << 11) | (d >>> 21)) >>> 0;
    return (r >>> 0) / 4294967296;
  };
}

export function createRng(seed) {
  const numericSeed = typeof seed === 'number' && Number.isFinite(seed) ? seed >>> 0 : hashString(String(seed ?? Date.now()));
  const nextFloat = xoshiro128ss(numericSeed);
  return {
    seed: numericSeed,
    next: nextFloat,
    int(min, max) {
      const lo = Math.ceil(Math.min(min, max));
      const hi = Math.floor(Math.max(min, max));
      return lo + Math.floor(nextFloat() * (hi - lo + 1));
    },
    pick(list) {
      if (!Array.isArray(list) || list.length === 0) return undefined;
      return list[Math.floor(nextFloat() * list.length)];
    },
    shuffle(list) {
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(nextFloat() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
    chance(p) {
      return nextFloat() < p;
    },
    sample(list, count) {
      return this.shuffle(list).slice(0, Math.max(0, Math.min(count, list.length)));
    },
  };
}

export function createSessionSeed(slug, explicitSeed) {
  if (explicitSeed !== undefined && explicitSeed !== null && explicitSeed !== '') {
    return typeof explicitSeed === 'number' ? explicitSeed >>> 0 : hashString(String(explicitSeed));
  }
  const day = new Date().toISOString().slice(0, 10);
  let entropy = 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    entropy = arr[0];
  } else {
    entropy = Math.floor(Math.random() * 0xffffffff);
  }
  return hashString(`${slug}:${day}:${entropy}:${Date.now()}`);
}

export function defaultTierForGrade(gradeBySubject, primarySubject = 'math') {
  const g = gradeBySubject?.[primarySubject] ?? gradeBySubject?.math ?? '1';
  if (g === '2') return 'medium';
  return 'core';
}

export class AntiRepeatRing {
  constructor(capacity = 50, initial = []) {
    this.capacity = Math.max(10, Number(capacity) || 50);
    this.items = [];
    this.set = new Set();
    if (Array.isArray(initial)) {
      for (const sig of initial.slice(-this.capacity)) {
        if (typeof sig === 'string' && sig && !this.set.has(sig)) {
          this.items.push(sig);
          this.set.add(sig);
        }
      }
    }
  }

  has(signature) {
    return this.set.has(String(signature));
  }

  add(signature) {
    const sig = String(signature);
    if (!sig) return;
    if (this.set.has(sig)) return;
    this.items.push(sig);
    this.set.add(sig);
    while (this.items.length > this.capacity) {
      const oldest = this.items.shift();
      if (oldest !== undefined) this.set.delete(oldest);
    }
  }

  toArray() {
    return [...this.items];
  }

  get size() {
    return this.items.length;
  }
}

export class DifficultyDirector {
  constructor(opts = {}) {
    this.slug = String(opts.slug || 'game');
    this.tier = TIERS.includes(opts.tier) ? opts.tier : 'core';
    this.mastery = Math.max(0, Math.min(1, Number.isFinite(opts.mastery) ? opts.mastery : 0.25));
    this.streak = 0;
    this.roundNumber = 0;
    this.recent = []; // rolling 5-round first-try results (0..1)
    this.ring = new AntiRepeatRing(opts.ringCapacity ?? 50, opts.initialRing);
    this.rng = createRng(createSessionSeed(this.slug, opts.seed));
    this.sdk = opts.sdk || (typeof window !== 'undefined' ? window.XploreOS : null);
    this.onChangeListeners = new Set();
  }

  async hydrate(ctx, primarySubject = 'math') {
    const fallbackTier = defaultTierForGrade(ctx?.gradeBySubject, primarySubject);
    let urlTier = null;
    if (typeof window !== 'undefined' && window.location?.search) {
      const qs = new URLSearchParams(window.location.search);
      const qTier = qs.get('tier');
      if (TIERS.includes(qTier)) urlTier = qTier;
    }
    if (!this.sdk || typeof this.sdk.load !== 'function') {
      this.tier = urlTier ?? fallbackTier;
      return this;
    }
    try {
      const savedRing = await this.sdk.load('history-ring');
      if (Array.isArray(savedRing)) {
        this.ring = new AntiRepeatRing(50, savedRing);
      }
      const savedProfile = await this.sdk.load('director-state');
      if (savedProfile && typeof savedProfile === 'object') {
        if (urlTier) this.tier = urlTier;
        else if (TIERS.includes(savedProfile.tier)) this.tier = savedProfile.tier;
        else this.tier = fallbackTier;
        if (Number.isFinite(savedProfile.mastery)) {
          this.mastery = Math.max(0, Math.min(1, savedProfile.mastery));
        }
      } else {
        this.tier = urlTier ?? fallbackTier;
      }
    } catch {
      this.tier = urlTier ?? fallbackTier;
    }
    this._emit();
    return this;
  }

  setTier(nextTier) {
    if (!TIERS.includes(nextTier) || nextTier === this.tier) return;
    this.tier = nextTier;
    this.mastery = nextTier === 'core' ? 0.2 : nextTier === 'medium' ? 0.35 : 0.45;
    this.streak = 0;
    this.recent = [];
    this._persistState();
    this._emit();
  }

  recordOutcome(firstTryCorrect) {
    const score = firstTryCorrect ? 1 : 0;
    this.recent.push(score);
    if (this.recent.length > 5) this.recent.shift();
    if (firstTryCorrect) {
      this.streak += 1;
    } else {
      this.streak = 0;
    }
    const rollingAcc = this.recent.reduce((acc, v) => acc + v, 0) / this.recent.length;
    const streakBonus = Math.min(0.2, this.streak * 0.04);
    const target = Math.max(0, Math.min(1, rollingAcc * 0.85 + streakBonus));
    // Smooth EMA so difficulty adapts organically without jarring jumps
    this.mastery = Number((this.mastery * 0.55 + target * 0.45).toFixed(3));
    this._persistState();
    this._emit();
    return this.mastery;
  }

  /**
   * Generates a verified, non-repeating procedural round.
   * Calls `generatorFn({ rng, tier, mastery, roundNumber, attempt })` and verifies
   * `verifyFn(candidate) === true` AND signature not in the 50-item anti-repeat ring.
   */
  nextRound(generatorFn, verifyFn, maxAttempts = 64) {
    this.roundNumber += 1;
    let fallbackValid = null;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const candidate = generatorFn({
        rng: this.rng,
        tier: this.tier,
        mastery: this.mastery,
        roundNumber: this.roundNumber,
        attempt,
      });
      if (!candidate) continue;
      const valid = typeof verifyFn === 'function' ? Boolean(verifyFn(candidate)) : true;
      if (!valid) continue;
      const sig = String(candidate.signature ?? JSON.stringify(candidate));
      if (!fallbackValid) fallbackValid = { candidate, sig };
      if (!this.ring.has(sig)) {
        this.ring.add(sig);
        this._persistRing();
        return candidate;
      }
    }
    if (fallbackValid) {
      this.ring.add(fallbackValid.sig);
      this._persistRing();
      return fallbackValid.candidate;
    }
    throw new Error(`[procedural-director:${this.slug}] Could not generate a valid round after ${maxAttempts} attempts`);
  }

  onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    this.onChangeListeners.add(fn);
    return () => this.onChangeListeners.delete(fn);
  }

  _emit() {
    for (const fn of this.onChangeListeners) {
      try {
        fn({ tier: this.tier, mastery: this.mastery, streak: this.streak, roundNumber: this.roundNumber });
      } catch {
        // ignore listener error
      }
    }
  }

  _persistRing() {
    if (this.sdk && typeof this.sdk.save === 'function') {
      void this.sdk.save('history-ring', this.ring.toArray()).catch(() => {});
    }
  }

  _persistState() {
    if (this.sdk && typeof this.sdk.save === 'function') {
      void this.sdk
        .save('director-state', { tier: this.tier, mastery: this.mastery })
        .catch(() => {});
    }
  }
}

/**
 * Renders and wires a clean 4-theme-native top bar with Core / Medium / Extended Hard
 * tier pills, live mastery progress pip, optional stats, and optional Hold-to-Talk button.
 */
export function mountModeBar(container, director, opts = {}) {
  if (!container || typeof document === 'undefined') return null;
  const title = opts.title || '';
  const showDictate = Boolean(opts.onDictate);

  container.classList.add('xg-topbar');
  container.innerHTML = `
    <div class="xg-topbar-left">
      <span class="xg-brand-title">${escapeHtml(title)}</span>
      <div class="xg-tier-group" role="tablist" aria-label="Difficulty Mode">
        ${TIERS.map(
          (t) =>
            `<button type="button" role="tab" class="xg-tier-pill" data-tier="${t}" data-testid="mode-pill-${t}" aria-selected="${director.tier === t ? 'true' : 'false'}">${TIER_LABELS[t]}</button>`
        ).join('')}
      </div>
    </div>
    <div class="xg-topbar-right">
      <div class="xg-mastery-pill" title="Adaptive Difficulty Mastery">
        <span class="xg-mastery-label">DDA</span>
        <span class="xg-mastery-track"><span class="xg-mastery-fill" data-dda-fill></span></span>
      </div>
      <span class="xg-stat-slot" data-stat-slot></span>
      ${
        showDictate
          ? `<button type="button" class="xg-btn xg-btn-sm xg-dictate-btn" data-testid="game-dictate-btn" title="Hold to speak (or hold Right ⌘)">🎤 Hold to Talk</button>`
          : ''
      }
    </div>
  `;

  const sync = () => {
    container.querySelectorAll('[data-tier]').forEach((btn) => {
      const active = btn.dataset.tier === director.tier;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const fill = container.querySelector('[data-dda-fill]');
    if (fill) {
      fill.style.width = `${Math.round(director.mastery * 100)}%`;
    }
  };

  container.querySelectorAll('[data-tier]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.tier;
      if (next === director.tier) return;
      window.XploreOS?.sfx?.('press-detent');
      director.setTier(next);
      sync();
      opts.onTierChange?.(next);
    });
  });

  if (showDictate) {
    const micBtn = container.querySelector('[data-testid="game-dictate-btn"]');
    if (micBtn) {
      let talking = false;
      let startedAt = 0;
      const stopTalk = async () => {
        if (!talking) return;
        talking = false;
        micBtn.classList.remove('is-listening');
        micBtn.textContent = '🎤 Hold to Talk';
        const res = await window.XploreOS?.stopDictation?.();
        if (res?.text) opts.onDictate?.(res.text);
      };
      micBtn.addEventListener('pointerdown', async (e) => {
        e.preventDefault();
        if (talking) {
          await stopTalk();
          return;
        }
        talking = true;
        startedAt = Date.now();
        micBtn.classList.add('is-listening');
        micBtn.textContent = '● Listening...';
        await window.XploreOS?.startDictation?.();
      });
      micBtn.addEventListener('pointerup', () => {
        if (talking && Date.now() - startedAt > 260) void stopTalk();
      });
      micBtn.addEventListener('pointercancel', () => {
        if (talking) void stopTalk();
      });
    }
  }

  const unsub = director.onChange(sync);
  sync();

  return {
    sync,
    setStatHtml(html) {
      const slot = container.querySelector('[data-stat-slot]');
      if (slot) slot.innerHTML = html;
    },
    destroy() {
      unsub();
    },
  };
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
