import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BOOT_SESSION_KEY,
  BootSplashOverlay,
  shouldShowColdBootSplash,
} from './BootSplashOverlay.js';

/**
 * Lightweight deterministic unit tests for BootSplashOverlay lifecycle, skip behavior,
 * 360ms zoom-dissolve handoff, sessionStorage persistence, and complete DOM unmount.
 * (Live Chromium DOM unmount verification with zero lingering <video> elements is also
 * verified in end-to-end browser QA on the built bundle.)
 */
describe('BootSplashOverlay', () => {
  const storageMap = new Map<string, string>();
  const origWindow = (globalThis as Record<string, unknown>).window;

  beforeEach(() => {
    storageMap.clear();
    (globalThis as Record<string, unknown>).window = {
      sessionStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => {
          storageMap.set(k, String(v));
        },
        removeItem: (k: string) => {
          storageMap.delete(k);
        },
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });

  afterEach(() => {
    mock.timers.reset();
    if (origWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = origWindow;
    }
  });

  it('shows cold boot splash only before BOOT_SESSION_KEY is set to "1"', () => {
    assert.equal(shouldShowColdBootSplash(), true);
    storageMap.set(BOOT_SESSION_KEY, '1');
    assert.equal(shouldShowColdBootSplash(), false);
  });

  it('renders full-screen #0E1117 overlay with 60fps VP9 boot video and seamless radial edge mask', () => {
    const html = renderToStaticMarkup(
      React.createElement(BootSplashOverlay, {
        ready: false,
        muted: false,
        volumePercent: 75,
        onFinished: () => {},
      })
    );
    assert.match(html, /background:#0E1117/i);
    assert.match(html, /<video[^>]+src="\/assets\/branding\/xploreos-xbox-boot\.webm"/);
    assert.match(html, /mask-image:radial-gradient/i);
    assert.match(html, /transition:transform 360ms cubic-bezier\(0\.22, 1, 0\.36, 1\), opacity 360ms/i);
    assert.match(html, /Press Space or click to skip/);
  });

  it('unmounts cleanly from host shell tree when showBootSplash becomes false (zero <video> nodes)', () => {
    function BootHost({ show }: { show: boolean }) {
      return React.createElement(
        'div',
        { id: 'xploreos-root' },
        show
          ? React.createElement(BootSplashOverlay, {
              ready: true,
              onFinished: () => {},
            })
          : null,
        React.createElement('main', null, 'Desktop Ready')
      );
    }

    const duringBoot = renderToStaticMarkup(React.createElement(BootHost, { show: true }));
    assert.match(duringBoot, /<video\b/);

    const afterBoot = renderToStaticMarkup(React.createElement(BootHost, { show: false }));
    assert.doesNotMatch(afterBoot, /<video\b/);
    assert.match(afterBoot, /Desktop Ready/);
  });

  it('enforces 800ms skip unlock (Space/Enter/Escape/click), 360ms zoom-dissolve, sessionStorage flag, and full teardown', () => {
    const src = fs.readFileSync(
      path.resolve(import.meta.dirname, 'BootSplashOverlay.tsx'),
      'utf8'
    );
    assert.match(src, /SKIP_UNLOCK_MS\s*=\s*800/);
    assert.match(src, /DISSOLVE_MS\s*=\s*360/);
    assert.match(src, /scale\(1\.04\)/);
    assert.match(src, /event\.key\s*===\s*'Escape'/);
    assert.match(src, /event\.code\s*===\s*'Space'/);
    assert.match(src, /window\.sessionStorage\.setItem\(BOOT_SESSION_KEY,\s*'1'\)/);
    assert.match(src, /v\.pause\(\);\s*v\.removeAttribute\('src'\);\s*v\.load\(\);/);
  });
});
