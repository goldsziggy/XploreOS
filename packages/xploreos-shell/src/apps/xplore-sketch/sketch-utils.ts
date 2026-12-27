export type SketchTool = 'pen' | 'marker' | 'eraser' | 'line' | 'rect' | 'circle' | 'fill' | 'stamp';

export type SketchStampId = 'star' | 'rocket' | 'heart' | 'sun' | 'tree' | 'compass';

export const SKETCH_SWATCHES: ReadonlyArray<{ hex: string; name: string }> = [
  { hex: '#0F172A', name: 'Ink Black' },
  { hex: '#EF4444', name: 'Crimson' },
  { hex: '#F97316', name: 'Tangerine' },
  { hex: '#FACC15', name: 'Sunflower' },
  { hex: '#10B981', name: 'Emerald' },
  { hex: '#38BDF8', name: 'Sky Blue' },
  { hex: '#3B82F6', name: 'Cobalt' },
  { hex: '#8B5CF6', name: 'Violet' },
  { hex: '#EC4899', name: 'Berry' },
  { hex: '#92400E', name: 'Bark Brown' },
  { hex: '#94A3B8', name: 'Silver' },
  { hex: '#FFFFFF', name: 'Paper White' },
];

export const SKETCH_STAMPS: ReadonlyArray<{ id: SketchStampId; label: string }> = [
  { id: 'star', label: 'Star' },
  { id: 'rocket', label: 'Rocket' },
  { id: 'heart', label: 'Heart' },
  { id: 'sun', label: 'Sun' },
  { id: 'tree', label: 'Tree' },
  { id: 'compass', label: 'Compass' },
];

export function hexToRgba(hex: string): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return [15, 23, 42, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

/** Fast non-recursive scanline flood fill on Canvas ImageData. */
export function floodFillCanvas(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string,
  tolerance = 28
): boolean {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return false;

  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const startIdx = (sy * w + sx) * 4;
  const sr = data[startIdx];
  const sg = data[startIdx + 1];
  const sb = data[startIdx + 2];
  const sa = data[startIdx + 3];
  const [fr, fg, fb, fa] = hexToRgba(fillHex);

  if (Math.abs(sr - fr) <= 2 && Math.abs(sg - fg) <= 2 && Math.abs(sb - fb) <= 2 && Math.abs(sa - fa) <= 2) {
    return false;
  }

  const visited = new Uint8Array(w * h);
  const stack: number[] = [sx, sy];

  const matchesStart = (idx4: number) =>
    Math.abs(data[idx4] - sr) <= tolerance &&
    Math.abs(data[idx4 + 1] - sg) <= tolerance &&
    Math.abs(data[idx4 + 2] - sb) <= tolerance &&
    Math.abs(data[idx4 + 3] - sa) <= tolerance;

  while (stack.length > 0) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    let lx = x;
    while (lx >= 0 && !visited[y * w + lx] && matchesStart((y * w + lx) * 4)) lx -= 1;
    lx += 1;
    let rx = x;
    while (rx < w && !visited[y * w + rx] && matchesStart((y * w + rx) * 4)) rx += 1;
    rx -= 1;

    let spanAbove = false;
    let spanBelow = false;
    for (let cx = lx; cx <= rx; cx += 1) {
      const p = y * w + cx;
      visited[p] = 1;
      const i4 = p * 4;
      data[i4] = fr;
      data[i4 + 1] = fg;
      data[i4 + 2] = fb;
      data[i4 + 3] = fa;

      if (y > 0) {
        const up = (y - 1) * w + cx;
        const upMatch = !visited[up] && matchesStart(up * 4);
        if (!spanAbove && upMatch) {
          stack.push(cx, y - 1);
          spanAbove = true;
        } else if (spanAbove && !upMatch) {
          spanAbove = false;
        }
      }
      if (y + 1 < h) {
        const dn = (y + 1) * w + cx;
        const dnMatch = !visited[dn] && matchesStart(dn * 4);
        if (!spanBelow && dnMatch) {
          stack.push(cx, y + 1);
          spanBelow = true;
        } else if (spanBelow && !dnMatch) {
          spanBelow = false;
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return true;
}

/** Crisp vector sticker stamps drawn directly onto 2D canvas. */
export function drawSketchStamp(
  ctx: CanvasRenderingContext2D,
  stamp: SketchStampId,
  x: number,
  y: number,
  radius: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(1.5, radius * 0.08);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (stamp === 'star') {
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? radius : radius * 0.45;
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (stamp === 'heart') {
    const s = radius * 0.9;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.85);
    ctx.bezierCurveTo(-s * 1.2, s * 0.15, -s * 0.9, -s * 0.95, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.9, -s * 0.95, s * 1.2, s * 0.15, 0, s * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (stamp === 'sun') {
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI / 4) * i;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * radius * 0.68, Math.sin(a) * radius * 0.68);
      ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2.5, radius * 0.12);
      ctx.stroke();
    }
  } else if (stamp === 'tree') {
    ctx.fillStyle = '#92400E';
    ctx.fillRect(-radius * 0.16, radius * 0.25, radius * 0.32, radius * 0.65);
    ctx.fillStyle = color === '#92400E' ? '#10B981' : color;
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.lineTo(radius * 0.78, radius * 0.35);
    ctx.lineTo(-radius * 0.78, radius * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (stamp === 'rocket') {
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.quadraticCurveTo(radius * 0.52, -radius * 0.3, radius * 0.36, radius * 0.55);
    ctx.lineTo(-radius * 0.36, radius * 0.55);
    ctx.quadraticCurveTo(-radius * 0.52, -radius * 0.3, 0, -radius);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(0, -radius * 0.12, radius * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.moveTo(-radius * 0.22, radius * 0.58);
    ctx.lineTo(0, radius);
    ctx.lineTo(radius * 0.22, radius * 0.58);
    ctx.closePath();
    ctx.fill();
  } else {
    // Compass star
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.9, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, radius * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.78);
    ctx.lineTo(radius * 0.22, 0);
    ctx.lineTo(0, radius * 0.78);
    ctx.lineTo(-radius * 0.22, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
