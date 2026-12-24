/**
 * Torque & Trail Contraptions — Core Tier 60fps Canvas Scenes
 * Ramp Launch, Movable-Fulcrum Torque Lever, Meshing Gear Winch.
 */

import { CANVAS_W, FLOOR_Y, simulateGears, simulateLever, simulateRamp } from './physics.js';
import { drawGear, drawWireWithPulses, sampleTrajectory } from './canvas-primitives.js';

export function drawRampScene(ctx, state, pal, t, elapsed) {
  const rp = state.round.ramp;
  const preview = simulateRamp({
    angleDeg: state.angleDeg,
    rampLength: rp.rampLength,
    shelfHeight: rp.shelfHeight,
    launchX: rp.launchX,
  });

  drawWireWithPulses(
    ctx,
    [
      [rp.padX, FLOOR_Y + 8],
      [rp.padX, FLOOR_Y + 24],
      [CANVAS_W - 44, FLOOR_Y + 24],
      [CANVAS_W - 44, 62],
    ],
    state.circuitActive,
    -1,
    t
  );

  ctx.fillStyle = state.circuitActive ? '#10b981' : '#334155';
  ctx.beginPath();
  ctx.arc(CANVAS_W - 44, 52, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = state.circuitActive ? '#a7f3d0' : '#64748b';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = pal.metal;
  ctx.fillRect(rp.launchX - 18, preview.launchY, 36, rp.shelfHeight);
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(rp.launchX - 18, preview.launchY, 36, rp.shelfHeight);

  const padLeft = rp.padX - rp.padWidth / 2;
  ctx.fillStyle = state.circuitActive ? '#10b981' : '#059669';
  ctx.fillRect(padLeft, FLOOR_Y - 10, rp.padWidth, 12);
  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 2;
  ctx.strokeRect(padLeft, FLOOR_Y - 10, rp.padWidth, 12);
  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TARGET', rp.padX, FLOOR_Y + 18);

  if (state.ghost?.type === 'ramp' && state.ghost.points?.length > 1) {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(state.ghost.points[0].x, state.ghost.points[0].y);
    for (let i = 1; i < state.ghost.points.length; i += 1) {
      ctx.lineTo(state.ghost.points[i].x, state.ghost.points[i].y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(state.ghost.landX, FLOOR_Y - 9, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(`LAST ${state.ghost.angleDeg}°`, state.ghost.landX, FLOOR_Y - 22);
    ctx.restore();
  }

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(preview.startX, preview.startY);
  ctx.lineTo(preview.launchX, preview.launchY);
  ctx.stroke();

  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 13px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${state.angleDeg}°`, preview.launchX - 58, preview.launchY - 8);

  const marblePos =
    state.simRunning && state.simData?.points
      ? sampleTrajectory(state.simData.points, elapsed)
      : state.roundSolved && state.simData?.points
        ? state.simData.points[state.simData.points.length - 1]
        : { x: preview.startX, y: preview.startY };

  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(marblePos.x, marblePos.y - 10, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function drawLeverScene(ctx, state, pal, t, elapsed) {
  const lv = state.round.lever;
  const sim = simulateLever({ w1: lv.w1, x1: lv.x1, w2: lv.w2, x2: lv.x2, fulcrum: state.fulcrum });
  const beamLeftX = 96;
  const pegStep = 56;
  const fulcrumX = beamLeftX + state.fulcrum * pegStep;
  const fulcrumY = FLOOR_Y - 58;

  drawWireWithPulses(
    ctx,
    [
      [fulcrumX, fulcrumY + 42],
      [fulcrumX, FLOOR_Y + 22],
      [CANVAS_W - 44, FLOOR_Y + 22],
      [CANVAS_W - 44, 62],
    ],
    state.circuitActive,
    -1,
    t
  );
  ctx.fillStyle = state.circuitActive ? '#10b981' : '#334155';
  ctx.beginPath();
  ctx.arc(CANVAS_W - 44, 52, 16, 0, Math.PI * 2);
  ctx.fill();

  let curAngle = 0;
  if (state.simRunning) {
    const f = Math.min(1, elapsed / 0.7);
    const ease = 1 - Math.pow(1 - f, 3);
    curAngle = sim.tipAngle * ease;
  }

  if (state.ghost?.type === 'lever') {
    const gx = beamLeftX + state.ghost.fulcrum * pegStep;
    ctx.save();
    ctx.translate(gx, fulcrumY);
    ctx.rotate(state.ghost.tipAngle);
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-state.ghost.fulcrum * pegStep - 12, 0);
    ctx.lineTo((lv.pegs - 1 - state.ghost.fulcrum) * pegStep + 12, 0);
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.moveTo(fulcrumX, fulcrumY + 6);
  ctx.lineTo(fulcrumX - 24, FLOOR_Y);
  ctx.lineTo(fulcrumX + 24, FLOOR_Y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  ctx.translate(fulcrumX, fulcrumY);
  ctx.rotate(curAngle);

  const leftEdge = -state.fulcrum * pegStep - 20;
  const totalLen = (lv.pegs - 1) * pegStep + 40;
  ctx.fillStyle = state.circuitActive ? '#10b981' : '#38bdf8';
  ctx.beginPath();
  ctx.roundRect(leftEdge, -8, totalLen, 16, 6);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let p = 0; p < lv.pegs; p += 1) {
    const px = (p - state.fulcrum) * pegStep;
    ctx.fillStyle = p === state.fulcrum ? '#f59e0b' : '#0f172a';
    ctx.beginPath();
    ctx.arc(px, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.ink;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(p + 1), px, 22);
  }

  const drawWeight = (pegIdx, w, fill) => {
    const wx = (pegIdx - state.fulcrum) * pegStep;
    const size = 28 + w * 2.2;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(wx - size / 2, -8 - size, size, size, 6);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${w}kg`, wx, -8 - size / 2);
  };

  drawWeight(lv.x1, lv.w1, '#2563eb');
  drawWeight(lv.x2, lv.w2, '#ea580c');
  ctx.restore();
}

export function drawGearsScene(ctx, state, pal, t, elapsed) {
  const gr = state.round.gears;
  const sim = simulateGears({ z1: gr.z1, driveRpm: gr.driveRpm, z2: state.selectedZ2, targetRpm: gr.targetRpm });

  const r1 = 22 + gr.z1 * 1.6;
  const r2 = 22 + state.selectedZ2 * 1.6;
  const cx1 = 165;
  const cy1 = 172;
  const cx2 = cx1 + r1 + r2 + 6;
  const cy2 = cy1;

  const spinFactor = state.simRunning || state.roundSolved ? 1 : 0.15;
  const rot1 = t * (gr.driveRpm / 22) * spinFactor;
  const rot2 = -rot1 * (gr.z1 / state.selectedZ2);

  const padX = 485;
  drawWireWithPulses(
    ctx,
    [
      [padX, FLOOR_Y + 8],
      [padX, FLOOR_Y + 24],
      [CANVAS_W - 44, FLOOR_Y + 24],
      [CANVAS_W - 44, 62],
    ],
    state.circuitActive,
    -1,
    t
  );
  ctx.fillStyle = state.circuitActive ? '#10b981' : '#334155';
  ctx.beginPath();
  ctx.arc(CANVAS_W - 44, 52, 16, 0, Math.PI * 2);
  ctx.fill();

  drawGear(ctx, cx1, cy1, r1, Math.min(20, gr.z1), rot1, '#f59e0b', '#78350f');
  drawGear(ctx, cx2, cy2, r2, Math.min(22, state.selectedZ2), rot2, '#38bdf8', '#0c4a6e');

  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`DRIVE Z₁=${gr.z1}`, cx1, cy1 + r1 + 22);
  ctx.fillText(`${gr.driveRpm} RPM`, cx1, cy1 + r1 + 37);
  ctx.fillText(`OUT Z₂=${state.selectedZ2}`, cx2, cy2 + r2 + 22);
  ctx.fillText(`${sim.outputRpm} RPM`, cx2, cy2 + r2 + 37);

  ctx.fillStyle = state.circuitActive ? '#10b981' : '#059669';
  ctx.fillRect(padX - 32, FLOOR_Y - 10, 64, 12);
  ctx.fillStyle = pal.ink;
  ctx.fillText(`TARGET (${gr.targetRpm} RPM)`, padX, FLOOR_Y + 18);

  if (state.ghost?.type === 'gears') {
    const gx = padX + state.ghost.offsetPx;
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.strokeRect(gx - 18, FLOOR_Y - 46, 36, 36);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(`LAST ${state.ghost.z2}T`, gx, FLOOR_Y - 52);
    ctx.restore();
  }

  const progress = state.simRunning ? Math.min(1, elapsed / 1.1) : state.roundSolved ? 1 : 0;
  const crateX = padX + sim.offsetPx * progress;
  const crateY = 92 + (FLOOR_Y - 46 - 92) * progress;

  ctx.strokeStyle = pal.muted;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx2, cy2 - r2);
  ctx.lineTo(crateX, 74);
  ctx.lineTo(crateX, crateY);
  ctx.stroke();

  ctx.fillStyle = state.circuitActive ? '#10b981' : '#ea580c';
  ctx.beginPath();
  ctx.roundRect(crateX - 18, crateY, 36, 36, 5);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.stroke();
}
