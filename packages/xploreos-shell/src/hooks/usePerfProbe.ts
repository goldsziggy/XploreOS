import { useEffect } from 'react';
import { preloadWriter, type XploreosGpuInfo, type XploreosPerfProbe, type XploreosRafMetrics } from '../components/shell-lazy';

export function usePerfProbe(desktopMarqueeRafRef: React.MutableRefObject<number | null>): void {
  // Zero-overhead live GPU & rAF performance probe (0 idle work; invoked only on demand)
  useEffect(() => {
    const getGpuInfo = (): XploreosGpuInfo => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const gl = (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
        if (!gl) {
          return { vendor: 'unavailable', renderer: 'unavailable', hardwareAccelerated: false };
        }
        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        const vendor = String(
          debugInfo ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR) || 'unknown'
        );
        const renderer = String(
          debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || 'unknown'
        );
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        const softwarePattern = /swiftshader|llvmpipe|softpipe|software|basic render/i;
        const hardwareAccelerated = Boolean(renderer && renderer !== 'unavailable' && !softwarePattern.test(renderer));
        return { vendor, renderer, hardwareAccelerated };
      } catch {
        return { vendor: 'error', renderer: 'error', hardwareAccelerated: false };
      }
    };

    const measureRaf = (durationMs = 1500): Promise<XploreosRafMetrics> =>
      new Promise((resolve) => {
        const targetMs = Math.max(50, Number(durationMs) || 1500);
        const deltas: number[] = [];
        let startTs: number | null = null;
        let prevTs: number | null = null;

        const step = (ts: number) => {
          if (startTs === null) {
            startTs = ts;
            prevTs = ts;
            window.requestAnimationFrame(step);
            return;
          }
          if (prevTs !== null) {
            deltas.push(ts - prevTs);
          }
          prevTs = ts;
          if (ts - startTs < targetMs) {
            window.requestAnimationFrame(step);
            return;
          }
          const frames = deltas.length;
          if (frames === 0) {
            resolve({ frames: 0, avgMs: 0, p95Ms: 0, maxMs: 0, fps: 0 });
            return;
          }
          const sum = deltas.reduce((acc, d) => acc + d, 0);
          const avg = sum / frames;
          const sorted = [...deltas].sort((a, b) => a - b);
          const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
          resolve({
            frames,
            avgMs: Number(avg.toFixed(2)),
            p95Ms: Number(sorted[p95Idx].toFixed(2)),
            maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
            fps: avg > 0 ? Number((1000 / avg).toFixed(1)) : 0,
          });
        };

        window.requestAnimationFrame(step);
      });

    window.__xploreosPerf = { getGpuInfo, measureRaf };

    // Opt-in live hardware self-probe (only active when URL contains ?perfProbe=1; 0 overhead otherwise)
    let probeCancelled = false;
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('perfProbe') === '1') {
      void (async () => {
        const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
        const nextFrame = () => new Promise<number>((r) => window.requestAnimationFrame(r));
        await sleep(600);
        if (probeCancelled) return;
        for (let i = 0; i < 30 && !probeCancelled; i += 1) {
          if (document.querySelector('[data-testid="dock-icon-writer"]')) break;
          const pickerBtn =
            document.querySelector<HTMLElement>('[data-testid="profile-child-explorer"]') ||
            document.querySelector<HTMLElement>('[data-testid^="profile-child-"]');
          if (pickerBtn) {
            pickerBtn.click();
          }
          await sleep(120);
        }
        if (probeCancelled) return;

        // Let initial desktop hydration settle (just like a live user session) before benchmarking
        await sleep(2200);
        if (probeCancelled) return;

        // 1. Baseline idle rAF on settled desktop (zero DOM mutations)
        const idleRaf = await measureRaf(1000);
        if (probeCancelled) return;

        // 2. Measure Story Writer open latency after Dock hover preload (real user path)
        const writerDock = document.querySelector<HTMLElement>('[data-testid="dock-icon-writer"]');
        let windowOpenMs = -1;
        let windowReopenMs = -1;
        if (writerDock) {
          preloadWriter();
          await sleep(250);
          const t0 = performance.now();
          writerDock.click();
          for (let i = 0; i < 120; i += 1) {
            if (document.querySelector('[data-testid="story-writer"]')) {
              await nextFrame();
              windowOpenMs = Math.round((performance.now() - t0) * 10) / 10;
              break;
            }
            await nextFrame();
          }
          await sleep(300);
          // Close & reopen to measure warm window launch latency
          const closeBtn = document
            .querySelector('[data-testid="story-writer"]')
            ?.closest<HTMLElement>('.xploreos-window')
            ?.querySelector<HTMLElement>('button[aria-label="Close"]');
          if (closeBtn) {
            closeBtn.click();
            await sleep(200);
            const t1 = performance.now();
            writerDock.click();
            for (let i = 0; i < 120; i += 1) {
              if (document.querySelector('[data-testid="story-writer"]')) {
                await nextFrame();
                windowReopenMs = Math.round((performance.now() - t1) * 10) / 10;
                break;
              }
              await nextFrame();
            }
          }
        }
        if (probeCancelled) return;
        await sleep(300);

        // 3. Measure live translate3d window drag frame pacing synced to vsync rAF
        const winEl = document.querySelector('[data-testid="story-writer"]')?.closest<HTMLElement>('.xploreos-window');
        const titleEl =
          winEl?.querySelector<HTMLElement>('.xploreos-window-titlebar') ??
          document.querySelector<HTMLElement>('.xploreos-window-titlebar');
        let dragRaf: Record<string, unknown> = { error: 'no-titlebar' };
        let resizeRaf: Record<string, unknown> = { error: 'no-handle' };
        if (titleEl && winEl) {
          const rect = titleEl.getBoundingClientRect();
          const sx = rect.left + rect.width * 0.5;
          const sy = rect.top + rect.height * 0.5;
          titleEl.dispatchEvent(
            new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, clientX: sx, clientY: sy })
          );
          const hasDragClass = document.documentElement.classList.contains('is-dragging');
          let usedTranslate3d = false;
          let jsTotalMs = 0;
          let jsMaxMs = 0;
          const deltas: number[] = [];
          await nextFrame();
          let prevTs = performance.now();
          for (let i = 1; i <= 75; i += 1) {
            const ts = await nextFrame();
            deltas.push(ts - prevTs);
            prevTs = ts;
            const jsStart = performance.now();
            const dx = Math.sin((i / 75) * Math.PI * 2) * 160;
            const dy = (1 - Math.cos((i / 75) * Math.PI * 2)) * 36;
            titleEl.dispatchEvent(
              new PointerEvent('pointermove', {
                bubbles: true,
                button: 0,
                pointerId: 1,
                clientX: sx + dx,
                clientY: sy + dy,
              })
            );
            const jsDur = performance.now() - jsStart;
            jsTotalMs += jsDur;
            if (jsDur > jsMaxMs) jsMaxMs = jsDur;
            if (winEl.style.transform.includes('translate3d')) usedTranslate3d = true;
          }
          titleEl.dispatchEvent(
            new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1, clientX: sx, clientY: sy })
          );
          const sorted = [...deltas].sort((a, b) => a - b);
          const avg = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length);
          const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
          dragRaf = {
            frames: deltas.length,
            avgMs: Number(avg.toFixed(2)),
            p95Ms: Number(p95.toFixed(2)),
            maxMs: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
            fps: avg > 0 ? Number((1000 / avg).toFixed(1)) : 0,
            jsAvgMs: Number((jsTotalMs / Math.max(1, deltas.length)).toFixed(2)),
            jsMaxMs: Number(jsMaxMs.toFixed(2)),
            hasDragClass,
            usedTranslate3d,
          };

          // 4. Measure 8-edge SE resize frame pacing
          await sleep(200);
          const seHandle = winEl.querySelector<HTMLElement>('[data-resize-handle="se"]');
          if (seHandle) {
            const hr = seHandle.getBoundingClientRect();
            const hx = hr.left + hr.width * 0.5;
            const hy = hr.top + hr.height * 0.5;
            seHandle.dispatchEvent(
              new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 2, clientX: hx, clientY: hy })
            );
            const rDeltas: number[] = [];
            await nextFrame();
            let rPrev = performance.now();
            for (let i = 1; i <= 45; i += 1) {
              const ts = await nextFrame();
              rDeltas.push(ts - rPrev);
              rPrev = ts;
              const rx = Math.sin((i / 45) * Math.PI * 2) * 80;
              const ry = Math.sin((i / 45) * Math.PI * 2) * 40;
              seHandle.dispatchEvent(
                new PointerEvent('pointermove', {
                  bubbles: true,
                  button: 0,
                  pointerId: 2,
                  clientX: hx + rx,
                  clientY: hy + ry,
                })
              );
            }
            seHandle.dispatchEvent(
              new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 2, clientX: hx, clientY: hy })
            );
            const rSorted = [...rDeltas].sort((a, b) => a - b);
            const rAvg = rDeltas.reduce((a, b) => a + b, 0) / Math.max(1, rDeltas.length);
            const rP95 = rSorted[Math.min(rSorted.length - 1, Math.floor(rSorted.length * 0.95))] ?? 0;
            resizeRaf = {
              frames: rDeltas.length,
              avgMs: Number(rAvg.toFixed(2)),
              p95Ms: Number(rP95.toFixed(2)),
              maxMs: Number((rSorted[rSorted.length - 1] ?? 0).toFixed(2)),
              fps: rAvg > 0 ? Number((1000 / rAvg).toFixed(1)) : 0,
            };
          }
        }
        // Query WebGL GPU renderer LAST so context creation never perturbs drag measurements
        const gpu = getGpuInfo();
        if (!probeCancelled) {
          console.error(
            `XPLOREOS_PERF_PROBE=${JSON.stringify({ gpu, idleRaf, windowOpenMs, windowReopenMs, dragRaf, resizeRaf })}`
          );
        }
      })();
    }

    return () => {
      probeCancelled = true;
      delete window.__xploreosPerf;
      if (desktopMarqueeRafRef.current !== null) {
        window.cancelAnimationFrame(desktopMarqueeRafRef.current);
        desktopMarqueeRafRef.current = null;
      }
    };
  }, []);
}
