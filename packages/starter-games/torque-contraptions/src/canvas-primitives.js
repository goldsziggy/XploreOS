/**
 * Torque & Trail Contraptions — 60fps Canvas Primitives & Palettes
 */

import { CANVAS_H, CANVAS_W, FLOOR_Y } from './physics.js';

export const THEME_PALETTES = {
  obsidian: { bg: '#0c1320', grid: 'rgba(56,189,248,0.08)', ink: '#f3f4f6', muted: '#94a3b8', floor: '#1e293b', metal: '#64748b' },
  toybox: { bg: '#f8fbff', grid: 'rgba(30,41,59,0.08)', ink: '#0f172a', muted: '#475569', floor: '#cbd5e1', metal: '#475569' },
  fieldcraft: { bg: '#f5f1e6', grid: 'rgba(28,42,36,0.08)', ink: '#1c2420', muted: '#526058', floor: '#d6cebc', metal: '#3e5248' },
  maker: { bg: '#eceef2', grid: 'rgba(24,27,32,0.09)', ink: '#181b20', muted: '#5b6270', floor: '#cbd2dc', metal: '#374151' },
};

export function drawWireWithPulses(ctx, points, active, blockedIndex = -1, t = 0) {
  if (points.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = active ? '#0284c7' : 'rgba(148,163,184,0.42)';
  ctx.lineWidth = active ? 5 : 4;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  ctx.stroke();

  if (active) {
    const segLengths = [];
    let total = 0;
    const limitIdx = blockedIndex > 0 ? Math.min(blockedIndex, points.length - 1) : points.length - 1;
    for (let i = 0; i < limitIdx; i += 1) {
      const dx = points[i + 1][0] - points[i][0];
      const dy = points[i + 1][1] - points[i][1];
      const len = Math.hypot(dx, dy);
      segLengths.push(len);
      total += len;
    }
    const spacing = 36;
    const speed = 130;
    const offset = (t * speed) % spacing;

    for (let d = offset; d < total; d += spacing) {
      let acc = 0;
      for (let i = 0; i < segLengths.length; i += 1) {
        if (d <= acc + segLengths[i]) {
          const frac = (d - acc) / Math.max(1, segLengths[i]);
          const px = points[i][0] + (points[i + 1][0] - points[i][0]) * frac;
          const py = points[i][1] + (points[i + 1][1] - points[i][1]) * frac;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.arc(px, py, 2, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        acc += segLengths[i];
      }
    }
  }
  ctx.restore();
}

export function drawGear(ctx, cx, cy, radius, teeth, angle, fill, stroke) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  const outer = radius + 7;
  const inner = radius - 2;
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.22) / teeth) * Math.PI * 2;
    const a2 = ((i + 0.5) / teeth) * Math.PI * 2;
    const a3 = ((i + 0.72) / teeth) * Math.PI * 2;
    if (i === 0) ctx.moveTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
    else ctx.lineTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
    ctx.lineTo(Math.cos(a1) * outer, Math.sin(a1) * outer);
    ctx.lineTo(Math.cos(a2) * outer, Math.sin(a2) * outer);
    ctx.lineTo(Math.cos(a3) * inner, Math.sin(a3) * inner);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();
  ctx.restore();
}

export function drawPayloadPod(ctx, x, y, pod, radius = 24, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);

  const bodyFill =
    pod.color === 'cyan'
      ? pod.material === 'metal' ? '#0284c7' : '#0891b2'
      : pod.material === 'metal' ? '#d97706' : '#b45309';
  const rimStroke = pod.material === 'metal' ? '#e2e8f0' : '#451a03';

  ctx.beginPath();
  if (pod.shape === 'sphere') {
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
  } else {
    const r = radius - 2;
    ctx.roundRect(-r, -r, r * 2, r * 2, 6);
  }
  ctx.fillStyle = bodyFill;
  ctx.fill();

  ctx.save();
  ctx.clip();
  if (pod.material === 'wood') {
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.42)';
    ctx.lineWidth = 2;
    for (let gy = -radius; gy <= radius; gy += 7) {
      ctx.beginPath();
      ctx.moveTo(-radius, gy);
      ctx.lineTo(radius, gy + 2);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(-radius, -radius);
    ctx.lineTo(0, -radius);
    ctx.lineTo(-radius, 0);
    ctx.closePath();
    ctx.fill();
  }

  if (pod.stripe === 'striped') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    for (let sx = -radius * 1.5; sx <= radius * 1.5; sx += 13) {
      ctx.beginPath();
      ctx.moveTo(sx, -radius);
      ctx.lineTo(sx + radius, radius);
      ctx.stroke();
    }
  }
  ctx.restore();

  ctx.beginPath();
  if (pod.shape === 'sphere') ctx.arc(0, 0, radius, 0, Math.PI * 2);
  else {
    const r = radius - 2;
    ctx.roundRect(-r, -r, r * 2, r * 2, 6);
  }
  ctx.lineWidth = pod.weight === 'heavy' ? 5 : 2;
  ctx.strokeStyle = pod.weight === 'heavy' ? '#1e293b' : rimStroke;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-14, -8, 28, 16, 4);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pod.weight === 'heavy' ? 'HVY' : 'LGT', 0, 0);

  ctx.restore();
}

export function drawBlueprintBackdrop(ctx, pal) {
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1;
  for (let x = 0; x <= CANVAS_W; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, CANVAS_H);
    ctx.stroke();
  }
  for (let y = 0; y <= CANVAS_H; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(CANVAS_W, y);
    ctx.stroke();
  }

  ctx.fillStyle = pal.floor;
  ctx.fillRect(0, FLOOR_Y, CANVAS_W, CANVAS_H - FLOOR_Y);
  ctx.strokeStyle = 'rgba(148,163,184,0.38)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y);
  ctx.lineTo(CANVAS_W, FLOOR_Y);
  ctx.stroke();
}

export function sampleTrajectory(points, elapsed) {
  if (!points || points.length === 0) return { x: 0, y: 0 };
  if (elapsed <= points[0].t) return points[0];
  const last = points[points.length - 1];
  if (elapsed >= last.t) return last;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    if (elapsed >= a.t && elapsed <= b.t) {
      const f = (elapsed - a.t) / Math.max(0.0001, b.t - a.t);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
  }
  return last;
}
