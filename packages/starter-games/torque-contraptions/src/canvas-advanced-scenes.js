/**
 * Torque & Trail Contraptions — Medium & Hard Tier 60fps Canvas Scenes
 * Electro-Mechanical Crane Chain + Mystery Logic Airlock.
 */

import { FLOOR_Y, formatRuleLabel, simulateRamp } from './physics.js';
import { drawPayloadPod, drawWireWithPulses, sampleTrajectory } from './canvas-primitives.js';

export function drawMediumChainScene(ctx, state, pal, t, elapsed) {
  const s1 = state.round.stage1;
  const s2 = state.round.stage2;
  const part = s2.bridgeChoices.find((b) => b.id === state.selectedBridgeId) || s2.bridgeChoices[0];
  const preview = simulateRamp({
    angleDeg: state.angleDeg,
    rampLength: s1.rampLength,
    shelfHeight: s1.shelfHeight,
    launchX: s1.launchX,
  });

  const switchX = s1.switchX;
  const gapLeft = 398;
  const gapRight = 474;
  const craneX = 524;
  const binX = 586;

  const wirePre = [
    [switchX, FLOOR_Y - 4],
    [switchX, FLOOR_Y + 20],
    [gapLeft - 10, FLOOR_Y + 20],
    [gapLeft - 10, 175],
    [gapLeft, 175],
  ];
  const wirePost = [
    [gapRight, 175],
    [craneX, 175],
    [craneX, 78],
  ];

  const switchClosed = state.simData?.switchHit && (state.roundSolved || elapsed >= (state.simData.rampTotalTime || 0.9));
  drawWireWithPulses(ctx, wirePre, Boolean(switchClosed), -1, t);
  drawWireWithPulses(ctx, wirePost, Boolean(state.circuitActive), -1, t);

  ctx.fillStyle = part.color;
  ctx.beginPath();
  ctx.roundRect(gapLeft, 165, gapRight - gapLeft, 20, 5);
  ctx.fill();
  ctx.strokeStyle = state.circuitActive ? '#38bdf8' : state.circuitBlockedAtGap ? '#ef4444' : pal.ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(part.name, (gapLeft + gapRight) / 2, 156);

  if (state.circuitBlockedAtGap) {
    ctx.fillStyle = '#ef4444';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('✕ INSULATOR BLOCK', (gapLeft + gapRight) / 2, 200);
  }

  ctx.fillStyle = pal.metal;
  ctx.fillRect(s1.launchX - 14, preview.launchY, 28, s1.shelfHeight);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(preview.startX, preview.startY);
  ctx.lineTo(preview.launchX, preview.launchY);
  ctx.stroke();

  ctx.fillStyle = switchClosed ? '#38bdf8' : '#f59e0b';
  ctx.fillRect(switchX - s1.switchWidth / 2, FLOOR_Y - 12, s1.switchWidth, 12);
  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 10px monospace';
  ctx.fillText('SWITCH', switchX, FLOOR_Y + 14);

  if (state.ghost?.type === 'medium' && state.ghost.points?.length > 1) {
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(state.ghost.points[0].x, state.ghost.points[0].y);
    for (let i = 1; i < state.ghost.points.length; i += 1) {
      ctx.lineTo(state.ghost.points[i].x, state.ghost.points[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  const marblePos =
    state.simRunning && state.simData?.points
      ? sampleTrajectory(state.simData.points, elapsed)
      : { x: preview.startX, y: preview.startY };
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(marblePos.x, marblePos.y - 9, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.stroke();

  let lift = 0;
  if (state.circuitActive) {
    const afterSwitch = Math.max(0, elapsed - (state.simData?.rampTotalTime || 0.8));
    lift = state.roundSolved ? 1 : Math.min(1, afterSwitch / 0.85);
  }
  const magnetX = craneX + (binX - craneX) * Math.max(0, (lift - 0.45) / 0.55);
  const magnetY = 92;

  ctx.strokeStyle = pal.metal;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(craneX - 24, 68);
  ctx.lineTo(binX + 36, 68);
  ctx.stroke();

  ctx.fillStyle = state.circuitActive ? '#38bdf8' : '#475569';
  ctx.beginPath();
  ctx.roundRect(magnetX - 24, magnetY, 48, 22, 6);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.stroke();

  if (state.circuitActive) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    const pulse = (t * 2.5) % 1;
    ctx.beginPath();
    ctx.arc(magnetX, magnetY + 26, 12 + pulse * 18, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
  ctx.fillRect(binX - 28, FLOOR_Y - 46, 56, 46);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 3;
  ctx.strokeRect(binX - 28, FLOOR_Y - 46, 56, 46);
  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 10px monospace';
  ctx.fillText('CARGO BIN', binX, FLOOR_Y + 14);

  const enoughPower = state.coilPower >= s2.requiredCoil;
  let crateX = craneX;
  let crateY = FLOOR_Y - 38;
  if (state.circuitActive && enoughPower) {
    if (lift < 0.45) {
      crateY = FLOOR_Y - 38 - (lift / 0.45) * 145;
    } else if (lift < 0.85) {
      crateX = magnetX;
      crateY = FLOOR_Y - 183;
    } else {
      crateX = binX;
      crateY = FLOOR_Y - 183 + ((lift - 0.85) / 0.15) * 145;
    }
  } else if (state.circuitActive && !enoughPower) {
    crateY = FLOOR_Y - 38 - Math.abs(Math.sin(t * 14)) * 8;
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 11px monospace';
    ctx.fillText('NEEDS TURBO COIL!', craneX, FLOOR_Y - 52);
  }

  ctx.fillStyle = s2.heavyCrate ? '#475569' : '#64748b';
  ctx.beginPath();
  ctx.roundRect(crateX - 19, crateY, 38, 38, 5);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 10px monospace';
  ctx.fillText(s2.heavyCrate ? 'HEAVY' : 'CARGO', crateX, crateY + 22);
}

export function drawAirlockScene(ctx, state, pal, t, elapsed) {
  const scannerX = 305;
  const trackY = 195;

  drawWireWithPulses(
    ctx,
    [
      [50, 56],
      [scannerX, 56],
      [scannerX, 118],
    ],
    true,
    -1,
    t * (state.simRunning ? 2.2 : 0.9)
  );
  drawWireWithPulses(
    ctx,
    [
      [scannerX, 272],
      [scannerX, 344],
      [560, 344],
    ],
    state.roundSolved || Boolean(state.simData?.pass),
    -1,
    t * 1.4
  );

  ctx.strokeStyle = pal.metal;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(48, trackY + 28);
  ctx.lineTo(scannerX, trackY + 28);
  ctx.stroke();

  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(scannerX + 52, trackY - 12);
  ctx.lineTo(575, 115);
  ctx.stroke();
  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('✓ VAULT (PASS)', 552, 92);

  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(scannerX + 52, trackY + 28);
  ctx.lineTo(575, 290);
  ctx.stroke();
  ctx.fillStyle = '#ef4444';
  ctx.fillText('✕ REJECT CHUTE', 552, 312);

  if (state.ghost?.type === 'airlock') {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(105, trackY);
    ctx.lineTo(scannerX, trackY);
    ctx.lineTo(520, state.ghost.pass ? 128 : 272);
    ctx.stroke();
    drawPayloadPod(ctx, 520, state.ghost.pass ? 128 : 272, state.ghost.pod, 18, 0.45);
    ctx.restore();
  }

  ctx.fillStyle = state.roundSolved ? 'rgba(16,185,129,0.22)' : 'rgba(56,189,248,0.12)';
  ctx.beginPath();
  ctx.roundRect(scannerX - 52, 118, 104, 154, 12);
  ctx.fill();
  ctx.strokeStyle = state.roundSolved ? '#10b981' : '#38bdf8';
  ctx.lineWidth = 3;
  ctx.stroke();

  const scanY = 135 + ((Math.sin(t * 6) + 1) / 2) * 118;
  ctx.strokeStyle = state.simRunning ? '#38bdf8' : 'rgba(56,189,248,0.35)';
  ctx.lineWidth = state.simRunning ? 3 : 1.5;
  ctx.beginPath();
  ctx.moveTo(scannerX - 42, scanY);
  ctx.lineTo(scannerX + 42, scanY);
  ctx.stroke();

  ctx.fillStyle = pal.ink;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    state.roundSolved ? `UNLOCKED: ${formatRuleLabel(state.round.airlock.hiddenRule)}` : 'MYSTERY LOGIC GATE',
    scannerX,
    106
  );

  let podX = 108;
  let podY = trackY;
  let podToDraw = state.testPod;
  if (state.simRunning && state.simData?.pod) {
    podToDraw = state.simData.pod;
    const f = Math.min(1, elapsed / state.simDuration);
    if (f < 0.4) {
      const p = f / 0.4;
      podX = 108 + (scannerX - 108) * p;
      podY = trackY;
    } else if (f < 0.65) {
      podX = scannerX;
      podY = trackY;
    } else {
      const p = (f - 0.65) / 0.35;
      podX = scannerX + (530 - scannerX) * p;
      podY = trackY + ((state.simData.pass ? 128 : 272) - trackY) * p;
    }
  }
  drawPayloadPod(ctx, podX, podY, podToDraw, 25, 1);
}
