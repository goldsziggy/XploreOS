export interface SnapRegionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Captures a crisp PNG snapshot of the selected desktop region or window onto an offscreen canvas.
 * - If a live `<canvas>` (e.g. Xplore Sketch or a 2D game) intersects the capture rect, composites its pixels directly.
 * - Renders faithful window titlebar, wallpaper backdrop, and text card chrome with zero external deps and zero CORS taint.
 */
export function renderDesktopSnapDataUrl(
  rootEl: HTMLElement | null,
  rect: SnapRegionRect,
  meta: { childName: string; focusedTitle: string; themeLabel: string }
): string {
  const scale = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const w = Math.max(240, Math.min(1600, Math.round(rect.width)));
  const h = Math.max(160, Math.min(1000, Math.round(rect.height)));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.scale(scale, scale);

  // 1. Wallpaper substrate matching XploreOS obsidian/theme aesthetic
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#0E1117');
  grad.addColorStop(0.55, '#132234');
  grad.addColorStop(1, '#101826');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  let drewCanvas = false;
  if (rootEl) {
    const rootBox = rootEl.getBoundingClientRect();
    const targetLeft = rootBox.left + rect.x;
    const targetTop = rootBox.top + rect.y;
    const targetRight = targetLeft + rect.width;
    const targetBottom = targetTop + rect.height;

    // 2. Draw intersecting visible window shells
    const winEls = Array.from(rootEl.querySelectorAll<HTMLElement>('.xploreos-window'))
      .filter((el) => el.style.display !== 'none' && getComputedStyle(el).visibility !== 'hidden')
      .sort((a, b) => Number(a.style.zIndex || 0) - Number(b.style.zIndex || 0));

    for (const winEl of winEls) {
      const wb = winEl.getBoundingClientRect();
      if (wb.right <= targetLeft || wb.left >= targetRight || wb.bottom <= targetTop || wb.top >= targetBottom) {
        continue;
      }
      const dx = wb.left - targetLeft;
      const dy = wb.top - targetTop;

      // Window body
      ctx.save();
      ctx.fillStyle = '#141B26';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(dx, dy, wb.width, wb.height, 12);
      ctx.fill();
      ctx.stroke();
      ctx.clip();

      // Titlebar
      ctx.fillStyle = '#0F1520';
      ctx.fillRect(dx, dy, wb.width, 38);
      const dots = ['#F87171', '#FB923C', '#10B981'];
      dots.forEach((c, idx) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(dx + 18 + idx * 18, dy + 19, 5.5, 0, Math.PI * 2);
        ctx.fill();
      });
      const titleText = winEl.querySelector('.xploreos-window-title')?.textContent?.trim() || meta.focusedTitle;
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(titleText.slice(0, 48), dx + wb.width / 2, dy + 23);
      ctx.textAlign = 'left';

      // Composite any live <canvas> inside this window (e.g., Xplore Sketch!)
      const canvases = winEl.querySelectorAll('canvas');
      for (const srcCanvas of canvases) {
        const cb = srcCanvas.getBoundingClientRect();
        if (cb.width <= 0 || cb.height <= 0) continue;
        try {
          ctx.drawImage(srcCanvas, cb.left - targetLeft, cb.top - targetTop, cb.width, cb.height);
          drewCanvas = true;
        } catch {
          // Skip tainted canvas
        }
      }

      // If no canvas inside this window, summarize readable text content cleanly
      if (!drewCanvas) {
        const bodyText = (winEl.querySelector('.xploreos-window-body')?.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 420);
        if (bodyText) {
          ctx.fillStyle = '#CBD5E1';
          ctx.font = '400 13px system-ui, -apple-system, sans-serif';
          const words = bodyText.split(' ');
          let line = '';
          let yCursor = dy + 64;
          const maxLineW = Math.max(120, wb.width - 40);
          for (const word of words) {
            const test = line ? `${line} ${word}` : word;
            if (ctx.measureText(test).width > maxLineW && line) {
              ctx.fillText(line, dx + 20, yCursor);
              line = word;
              yCursor += 20;
              if (yCursor > dy + wb.height - 28) break;
            } else {
              line = test;
            }
          }
          if (line && yCursor <= dy + wb.height - 20) {
            ctx.fillText(line, dx + 20, yCursor);
          }
        }
      }
      ctx.restore();
    }
  }

  // Subtle corner stamp badge
  const stamp = `XploreOS Snap · ${meta.childName} · ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  ctx.fillStyle = 'rgba(14, 17, 23, 0.78)';
  ctx.beginPath();
  ctx.roundRect(12, h - 32, Math.min(w - 24, 310), 22, 11);
  ctx.fill();
  ctx.fillStyle = '#7DD3FC';
  ctx.font = '600 11px system-ui, -apple-system, sans-serif';
  ctx.fillText(stamp, 22, h - 17);

  return canvas.toDataURL('image/png');
}
