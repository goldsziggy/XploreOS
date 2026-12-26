import { sdk } from '/games/_sdk/xploreos-sdk.js';
import { DifficultyDirector, mountModeBar } from '/games/_sdk/procedural-director.js';
import {
  ARENA_W,
  ARENA_H,
  PADDLE_Y,
  BASKET_X,
  BASKET_Y,
  generateRound,
  verifyRound,
} from '/games/pie-patrol/generator.js';

const THEME_PALETTES = {
  obsidian: {
    skyTop: '#0e1117',
    skyMid: '#151e2e',
    ground: '#1d283a',
    grid: 'rgba(56, 189, 248, 0.08)',
    paddle: '#38bdf8',
    paddleTrim: '#e0f2fe',
    basket: '#f59e0b',
    basketRim: '#fef3c7',
    text: '#f3f4f6',
    accent: '#38bdf8',
    danger: '#ef4444',
    ok: '#10b981',
  },
  toybox: {
    skyTop: '#dbeafe',
    skyMid: '#fef9c3',
    ground: '#86efac',
    grid: 'rgba(30, 41, 59, 0.08)',
    paddle: '#fb923c',
    paddleTrim: '#1e293b',
    basket: '#facc15',
    basketRim: '#1e293b',
    text: '#0f172a',
    accent: '#0284c7',
    danger: '#e11d48',
    ok: '#16a34a',
  },
  fieldcraft: {
    skyTop: '#e8e2d5',
    skyMid: '#dfe6da',
    ground: '#c6d6be',
    grid: 'rgba(28, 42, 36, 0.09)',
    paddle: '#2d7a53',
    paddleTrim: '#1c2a24',
    basket: '#c87d20',
    basketRim: '#1c2a24',
    text: '#1c2420',
    accent: '#2d7a53',
    danger: '#b9382c',
    ok: '#2d7a53',
  },
  maker: {
    skyTop: '#d8dce3',
    skyMid: '#e8ebf0',
    ground: '#cfd5df',
    grid: 'rgba(24, 27, 32, 0.1)',
    paddle: '#ff5a1f',
    paddleTrim: '#202328',
    basket: '#202328',
    basketRim: '#ff5a1f',
    text: '#181b20',
    accent: '#ff5a1f',
    danger: '#dc2626',
    ok: '#10b981',
  },
};

const topBarEl = document.getElementById('topBar');
const canvas = document.getElementById('gameCanvas');
const gctx = canvas.getContext('2d');
const waveBadgeEl = document.getElementById('waveBadge');
const windVaneEl = document.getElementById('windVane');
const multiplierPillEl = document.getElementById('multiplierPill');
const quipEl = document.getElementById('quipBanner');
const leaderboardListEl = document.getElementById('leaderboardList');
const restartBtn = document.getElementById('restartBtn');
const pauseBtn = document.getElementById('pauseBtn');

let ctx = null;
let director = null;
let modeBar = null;
let palette = THEME_PALETTES.obsidian;

let wave = null;
let waveIndex = 0;
let waveFrame = 0;
let spawnCursor = 0;
let deliveredThisWave = 0;
let liveWind = 0;

let score = 0;
let lives = 3;
let combo = 0;
let maxCombo = 0;
let activeMult = 1;
let multTimer = 0; // frames remaining for golden multiplier boost
let paddleX = 280;
let keysDown = { left: false, right: false };
let paused = false;
let gameOver = false;
let splatFlash = 0;
let waveBannerFrames = 0;
let items = [];
let particles = [];
let leaderboard = [];

const FIXED_DT = 1 / 60;
let lastTs = 0;
let accum = 0;

function applyCanvasPalette(visualTheme) {
  palette = THEME_PALETTES[visualTheme] || THEME_PALETTES.obsidian;
}

function updateStats() {
  if (!modeBar) return;
  const best = leaderboard[0]?.score ?? 0;
  const hearts = '❤️'.repeat(Math.max(0, lives)) + '🖤'.repeat(Math.max(0, 3 - lives));
  modeBar.setStatHtml(
    `<span class="xg-pill">Wave ${waveIndex}</span>` +
      `<span class="xg-pill ok">Score ${score}</span>` +
      `<span class="xg-pill warn">Best ${Math.max(best, score)}</span>` +
      `<span class="xg-pill">${hearts}</span>`
  );
  if (activeMult > 1) {
    multiplierPillEl.textContent = `✨ ${activeMult}× GOLDEN BOOST (${Math.ceil(multTimer / 60)}s)`;
    multiplierPillEl.className = 'xg-pill warn';
  } else if (combo >= 2) {
    multiplierPillEl.textContent = `🔥 ${combo}× Bounce Combo!`;
    multiplierPillEl.className = 'xg-pill ok';
  } else {
    multiplierPillEl.textContent = `Deliver ${deliveredThisWave}/${wave?.goalDeliveries ?? 3}`;
    multiplierPillEl.className = 'xg-pill';
  }
}

function updateWindHud() {
  const kt = Math.round(Math.abs(liveWind) * 1000);
  if (kt === 0) {
    windVaneEl.textContent = '🧭 Wind: Calm (0 kt)';
    windVaneEl.className = 'xg-pill';
    return;
  }
  const arrow = liveWind > 0 ? '━━▶' : '◀━━';
  windVaneEl.textContent = `💨 ${arrow} ${kt} kt`;
  windVaneEl.className = 'xg-pill warn';
}

function renderLeaderboard() {
  if (!leaderboard.length) {
    leaderboardListEl.innerHTML = '<li class="pp-lb-empty">No high scores yet — bounce some custard pies!</li>';
    return;
  }
  leaderboardListEl.innerHTML = leaderboard
    .slice(0, 5)
    .map(
      (entry, i) => `
      <li class="pp-lb-row">
        <span class="pp-lb-rank">#${i + 1}</span>
        <span class="pp-lb-name">${entry.name} <small>(${entry.tier})</small></span>
        <strong class="pp-lb-score">${entry.score}</strong>
      </li>`
    )
    .join('');
}

async function recordLeaderboardScore() {
  if (score <= 0) return;
  const entry = {
    name: ctx?.displayName || 'Explorer',
    score,
    tier: director.tier,
    waves: waveIndex,
    maxCombo,
    at: new Date().toISOString().slice(0, 10),
  };
  const next = [...leaderboard, entry]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  leaderboard = next;
  renderLeaderboard();
  await sdk.save('leaderboard', leaderboard);
}

function spawnParticles(x, y, color, count = 10) {
  for (let i = 0; i < count; i += 1) {
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const spd = 1.6 + Math.random() * 3.4;
    particles.push({
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 1.2,
      life: 24 + Math.floor(Math.random() * 14),
      maxLife: 38,
      color,
      r: 3 + Math.random() * 3,
    });
  }
}

function startNextWave(resetRun = false) {
  if (resetRun) {
    score = 0;
    lives = 3;
    combo = 0;
    maxCombo = 0;
    activeMult = 1;
    multTimer = 0;
    waveIndex = 0;
    gameOver = false;
    paused = false;
    items = [];
    particles = [];
    pauseBtn.textContent = '⏸ Pause';
  }

  waveIndex += 1;
  wave = director.nextRound(generateRound, verifyRound);
  waveFrame = 0;
  spawnCursor = 0;
  deliveredThisWave = 0;
  liveWind = wave.windForce;
  waveBannerFrames = 110;
  paddleX = Math.min(paddleX, ARENA_W - wave.paddleWidth - 16);

  waveBadgeEl.textContent = `Wave ${waveIndex}: ${wave.waveName}`;
  quipEl.textContent =
    wave.tier === 'hard'
      ? `Wave ${waveIndex}: Watch out for ⚓ decoy anvils and 🎂 split-pies!`
      : wave.tier === 'medium'
        ? `Wave ${waveIndex}: Feel the crosswind! Catch 🥇/👑 golden pies for 2×–3× points!`
        : `Wave ${waveIndex}: Bounce custard pies into the right-side basket!`;
  quipEl.className = 'xg-banner';

  updateWindHud();
  updateStats();
  ensureFrameLoop();
}

function stepPhysics() {
  if (paused || gameOver || !wave) return;

  waveFrame += 1;
  if (waveBannerFrames > 0) waveBannerFrames -= 1;
  if (splatFlash > 0) splatFlash -= 1;

  if (multTimer > 0) {
    multTimer -= 1;
    if (multTimer === 0) {
      activeMult = 1;
      updateStats();
    }
  }

  // Smooth keyboard steering
  const moveSpeed = 10.5;
  if (keysDown.left) paddleX -= moveSpeed;
  if (keysDown.right) paddleX += moveSpeed;
  paddleX = Math.max(12, Math.min(ARENA_W - wave.paddleWidth - 96, paddleX));

  // Dynamic wind gust oscillation in Medium & Hard
  if (wave.windShiftInterval > 0 && waveFrame % wave.windShiftInterval === 0) {
    liveWind = Number((-liveWind * (0.85 + Math.random() * 0.3)).toFixed(4));
    updateWindHud();
  }

  // Emit scheduled spawns for this wave
  while (spawnCursor < wave.spawns.length && waveFrame >= wave.spawns[spawnCursor].delayFrames) {
    const sp = wave.spawns[spawnCursor++];
    items.push({
      ...sp,
      bounces: 0,
      hasSplit: false,
      radius: sp.kind === 'anvil' ? 20 : 18,
    });
  }

  const nextItems = [];
  for (const it of items) {
    const g = it.kind === 'anvil' ? wave.gravity * 1.38 : wave.gravity;
    const wf = it.kind === 'anvil' ? liveWind * 0.25 : liveWind;
    const prevVy = it.vy;
    it.vx += wf;
    it.vy += g;
    it.x += it.vx;
    it.y += it.vy;

    // Wall reflection on left edge
    if (it.x < 22) {
      it.x = 22;
      it.vx = Math.abs(it.vx) * 0.85;
    }

    // Split-trajectory pie bursts into 2 diverging mini pies near apex after first bounce!
    if (it.splitsOnApex && !it.hasSplit && it.bounces >= 1 && prevVy < 0 && it.vy >= 0) {
      it.hasSplit = true;
      sdk.sfx('window-snap');
      spawnParticles(it.x, it.y, palette.accent, 12);
      nextItems.push({
        ...it,
        emoji: '🧁',
        kind: 'pie',
        splitsOnApex: false,
        vx: Math.max(2.1, it.vx + 1.3),
        vy: -2.4,
      });
      nextItems.push({
        ...it,
        emoji: '🧁',
        kind: 'pie',
        splitsOnApex: false,
        vx: Math.max(0.8, it.vx - 1.1),
        vy: -3.2,
      });
      continue;
    }

    // Trampoline bounce check
    if (
      it.vy > 0 &&
      it.y >= PADDLE_Y - 22 &&
      it.y <= PADDLE_Y + 18 &&
      it.x >= paddleX - 16 &&
      it.x <= paddleX + wave.paddleWidth + 16
    ) {
      if (it.isHazard) {
        lives -= 1;
        combo = 0;
        activeMult = 1;
        multTimer = 0;
        splatFlash = 26;
        sdk.sfx('lock-rattle');
        spawnParticles(it.x, PADDLE_Y, palette.danger, 14);
        quipEl.textContent =
          it.kind === 'anvil'
            ? 'CLANG!! Never bounce a heavy decoy anvil — dodge it!'
            : 'SPLAT!! Dizzy stink-bug right on the trampoline!';
        quipEl.className = 'xg-banner stop';
        updateStats();
        if (lives <= 0) {
          triggerGameOver();
          return;
        }
        continue;
      }

      // Clean pie bounce!
      it.bounces += 1;
      combo += 1;
      if (combo > maxCombo) maxCombo = combo;
      const hitOffset = (it.x - (paddleX + wave.paddleWidth / 2)) / (wave.paddleWidth / 2);
      it.vy = wave.bounceVy - Math.min(1.2, it.bounces * 0.25);
      it.vx = Math.max(1.8, Math.min(6.4, it.vx + 1.15 + hitOffset * 1.4));
      it.y = PADDLE_Y - 23;
      sdk.sfx('press-detent');
      spawnParticles(it.x, PADDLE_Y - 8, palette.paddle, 8);

      if (it.multiplier >= 2) {
        activeMult = Math.max(activeMult, it.multiplier);
        multTimer = 420; // 7 seconds
        quipEl.textContent = `GOLDEN BOUNCE! ${activeMult}× Score Multiplier active!`;
        quipEl.className = 'xg-banner warn';
      } else if (it.bounces >= 2) {
        const bonus = 2 * activeMult;
        score += bonus;
        quipEl.textContent = `MULTI-BOUNCE COMBO! +${bonus} style points!`;
        quipEl.className = 'xg-banner ok';
      } else {
        quipEl.textContent = 'BOING! Extra whipped-cream arc toward the basket!';
        quipEl.className = 'xg-banner';
      }
      updateStats();
    }

    // Delivery basket check (right side)
    if (!it.isHazard && it.x >= BASKET_X - 18 && it.x <= ARENA_W + 10 && it.y >= BASKET_Y - 26 && it.y <= BASKET_Y + 140) {
      const basePts = it.multiplier >= 3 ? 5 : it.multiplier >= 2 ? 3 : 1;
      const bounceBonus = it.bounces >= 2 ? 2 : 0;
      const gained = (basePts + bounceBonus) * activeMult;
      score += gained;
      deliveredThisWave += 1;
      sdk.sfx('coin-chime');
      spawnParticles(BASKET_X + 26, BASKET_Y + 40, palette.ok, 14);
      quipEl.textContent = `DELIVERED! +${gained} pts (${activeMult}× multiplier, ${combo} combo)!`;
      quipEl.className = 'xg-banner ok';
      updateStats();
      continue;
    }

    // Off-screen / floor drop
    if (it.y > ARENA_H + 24 || it.x > ARENA_W + 30) {
      if (!it.isHazard && it.y > ARENA_H + 24) {
        combo = 0;
        lives -= 1;
        splatFlash = 16;
        sdk.sfx('lock-rattle');
        quipEl.textContent = 'SPLAT on the floor! Catch pies before they drop!';
        quipEl.className = 'xg-banner warn';
        updateStats();
        if (lives <= 0) {
          triggerGameOver();
          return;
        }
      }
      continue;
    }

    nextItems.push(it);
  }
  items = nextItems;

  // Update particles
  particles = particles.filter((p) => {
    p.x += p.vx;
    p.y += p.vy;
    p.vy += 0.14;
    p.life -= 1;
    return p.life > 0;
  });

  // Check wave completion -> advance smoothly to next procedural wave!
  if (spawnCursor >= wave.spawns.length && items.length === 0) {
    const waveSuccess = deliveredThisWave >= wave.goalDeliveries;
    director.recordOutcome(waveSuccess);
    if (waveSuccess) {
      score += 10 * activeMult;
      sdk.sfx('coin-chime');
    } else {
      sdk.sfx('window-snap');
    }
    startNextWave(false);
  }
}

function triggerGameOver() {
  gameOver = true;
  director.recordOutcome(false);
  void recordLeaderboardScore();
  quipEl.textContent = `Run finished at ${score} pts across ${waveIndex} waves! Press Space or New Run to beat your record!`;
  quipEl.className = 'xg-banner stop';
  if (ctx?.readAloud !== false) {
    void sdk.speak(`Great arcade run! You scored ${score} points across ${waveIndex} waves!`);
  }
}

function drawArena() {
  // Sky gradient (4-theme dynamic!)
  const grad = gctx.createLinearGradient(0, 0, 0, ARENA_H);
  grad.addColorStop(0, palette.skyTop);
  grad.addColorStop(0.78, palette.skyMid);
  grad.addColorStop(1, palette.ground);
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, ARENA_W, ARENA_H);

  // Subtle geometric grid
  gctx.strokeStyle = palette.grid;
  gctx.lineWidth = 1;
  for (let x = 40; x < ARENA_W; x += 40) {
    gctx.beginPath();
    gctx.moveTo(x, 0);
    gctx.lineTo(x, ARENA_H);
    gctx.stroke();
  }
  for (let y = 40; y < ARENA_H; y += 40) {
    gctx.beginPath();
    gctx.moveTo(0, y);
    gctx.lineTo(ARENA_W, y);
    gctx.stroke();
  }

  // Wind streamlines when wind active
  if (Math.abs(liveWind) > 0.005) {
    const dir = liveWind > 0 ? 1 : -1;
    gctx.strokeStyle = palette.accent;
    gctx.globalAlpha = 0.25;
    gctx.lineWidth = 2;
    for (let i = 0; i < 6; i += 1) {
      const y = 60 + i * 54;
      const x = ((waveFrame * 3.5 * dir + i * 130) % ARENA_W + ARENA_W) % ARENA_W;
      gctx.beginPath();
      gctx.moveTo(x, y);
      gctx.lineTo(x + dir * 42, y);
      gctx.stroke();
    }
    gctx.globalAlpha = 1;
  }

  // Delivery basket
  gctx.fillStyle = palette.basket;
  gctx.strokeStyle = palette.basketRim;
  gctx.lineWidth = 3;
  gctx.beginPath();
  gctx.roundRect(BASKET_X, BASKET_Y, 72, 134, 14);
  gctx.fill();
  gctx.stroke();
  gctx.font = '34px sans-serif';
  gctx.textAlign = 'center';
  gctx.fillText('🧺', BASKET_X + 36, BASKET_Y + 74);
  gctx.fillStyle = palette.text;
  gctx.font = 'bold 12px sans-serif';
  gctx.fillText('GOAL', BASKET_X + 36, BASKET_Y + 110);

  // Trampoline + raccoon & badger crew
  const pw = wave?.paddleWidth ?? 150;
  gctx.fillStyle = palette.paddle;
  gctx.strokeStyle = palette.paddleTrim;
  gctx.lineWidth = 3;
  gctx.beginPath();
  gctx.roundRect(paddleX, PADDLE_Y, pw, 22, 11);
  gctx.fill();
  gctx.stroke();
  gctx.font = '26px sans-serif';
  gctx.fillText('🦝', paddleX + 20, PADDLE_Y - 4);
  gctx.fillText('🦡', paddleX + pw - 20, PADDLE_Y - 4);

  // Items
  gctx.textAlign = 'center';
  for (const it of items) {
    if (it.kind === 'anvil') {
      gctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      gctx.beginPath();
      gctx.arc(it.x, it.y - 6, 22, 0, Math.PI * 2);
      gctx.fill();
    } else if (it.multiplier >= 2 || it.splitsOnApex) {
      gctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
      gctx.beginPath();
      gctx.arc(it.x, it.y - 6, 22, 0, Math.PI * 2);
      gctx.fill();
    }
    gctx.font = '34px sans-serif';
    gctx.fillText(it.emoji, it.x, it.y + 8);
  }

  // Particles
  for (const p of particles) {
    gctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    gctx.fillStyle = p.color;
    gctx.beginPath();
    gctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    gctx.fill();
  }
  gctx.globalAlpha = 1;

  // Splat flash
  if (splatFlash > 0) {
    gctx.fillStyle = palette.danger;
    gctx.globalAlpha = Math.min(0.28, splatFlash / 70);
    gctx.fillRect(0, 0, ARENA_W, ARENA_H);
    gctx.globalAlpha = 1;
  }

  // Wave intro banner
  if (waveBannerFrames > 0 && wave && !gameOver) {
    gctx.fillStyle = palette.skyTop;
    gctx.globalAlpha = Math.min(0.85, waveBannerFrames / 35);
    gctx.beginPath();
    gctx.roundRect(ARENA_W / 2 - 190, 26, 380, 48, 12);
    gctx.fill();
    gctx.globalAlpha = 1;
    gctx.fillStyle = palette.text;
    gctx.font = 'bold 20px sans-serif';
    gctx.fillText(`WAVE ${waveIndex}: ${wave.waveName.toUpperCase()}`, ARENA_W / 2, 57);
  }

  // Pause / Game Over overlay
  if (paused || gameOver) {
    gctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    gctx.fillRect(0, 0, ARENA_W, ARENA_H);
    gctx.fillStyle = '#ffffff';
    gctx.font = 'bold 34px sans-serif';
    gctx.fillText(gameOver ? `RUN OVER · ${score} PTS` : 'PAUSED', ARENA_W / 2, ARENA_H / 2 - 12);
    gctx.font = 'bold 18px sans-serif';
    gctx.fillText(
      gameOver ? 'Press Space or click New Run to play again!' : 'Press Space or click Resume',
      ARENA_W / 2,
      ARENA_H / 2 + 28
    );
  }
}

let rafId = 0;
let hostPaused = false;

function stopFrameLoop() {
  if (!rafId) return;
  cancelAnimationFrame(rafId);
  rafId = 0;
}

function ensureFrameLoop() {
  if (paused || gameOver || hostPaused || document.hidden) {
    stopFrameLoop();
    if (!document.hidden && !hostPaused) drawArena();
    return;
  }
  if (rafId) return;
  lastTs = 0;
  accum = 0;
  rafId = requestAnimationFrame(frameLoop);
}

function frameLoop(ts) {
  rafId = 0;
  if (hostPaused || document.hidden) return;
  if (!lastTs) lastTs = ts;
  const elapsed = Math.min(0.1, (ts - lastTs) / 1000);
  lastTs = ts;
  accum += elapsed;
  while (accum >= FIXED_DT) {
    stepPhysics();
    accum -= FIXED_DT;
  }
  drawArena();
  if (!paused && !gameOver && !hostPaused && !document.hidden) {
    rafId = requestAnimationFrame(frameLoop);
  }
}

canvas.addEventListener('pointermove', (e) => {
  if (!wave || paused || gameOver) return;
  const rect = canvas.getBoundingClientRect();
  const scaleX = ARENA_W / rect.width;
  const px = (e.clientX - rect.left) * scaleX - wave.paddleWidth / 2;
  paddleX = Math.max(12, Math.min(ARENA_W - wave.paddleWidth - 96, px));
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysDown.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysDown.right = true;
  if (e.key === ' ') {
    e.preventDefault();
    if (gameOver) {
      sdk.sfx('window-snap');
      startNextWave(true);
    } else {
      paused = !paused;
      sdk.sfx('press-detent');
      pauseBtn.textContent = paused ? '▶️ Resume' : '⏸ Pause';
      ensureFrameLoop();
    }
  }
});

window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysDown.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysDown.right = false;
});

restartBtn.addEventListener('click', () => {
  sdk.sfx('window-snap');
  startNextWave(true);
});

pauseBtn.addEventListener('click', () => {
  if (gameOver) {
    startNextWave(true);
    return;
  }
  paused = !paused;
  sdk.sfx('press-detent');
  pauseBtn.textContent = paused ? '▶️ Resume' : '⏸ Pause';
  ensureFrameLoop();
});

sdk.onPauseChange((isPaused) => {
  hostPaused = Boolean(isPaused);
  if (hostPaused) {
    stopFrameLoop();
  } else {
    ensureFrameLoop();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopFrameLoop();
  } else {
    ensureFrameLoop();
  }
});

async function boot() {
  ctx = await sdk.ready();
  applyCanvasPalette(ctx.visualTheme);
  sdk.onThemeChange((update) => {
    applyCanvasPalette(update.visualTheme);
    if (!rafId && !document.hidden) drawArena();
  });

  director = new DifficultyDirector({ slug: 'pie-patrol', sdk });
  await director.hydrate(ctx, 'logic');

  const savedLb = await sdk.load('leaderboard');
  if (Array.isArray(savedLb)) leaderboard = savedLb;
  renderLeaderboard();

  modeBar = mountModeBar(topBarEl, director, {
    title: '🥧 Custard Pie Patrol!',
    onTierChange: () => {
      sdk.sfx('window-snap');
      startNextWave(true);
    },
  });

  startNextWave(true);
  ensureFrameLoop();
}

void boot();
