import { isPsxMouseGame } from './types.js';

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonInline(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

export function buildEmulatorJsIndexHtml(opts: {
  slug: string;
  title: string;
  ejsCore: string;
  romFilename: string;
  biosFilename?: string | null;
  coverFilename?: string | null;
}): string {
  const safeTitle = escapeHtmlAttr(opts.title);
  const biosLine = opts.biosFilename
    ? `        window.EJS_biosUrl = ${safeJsonInline(`./${opts.biosFilename}`)};\n`
    : '';
  const bgLine = opts.coverFilename
    ? `        window.EJS_backgroundImage = ${safeJsonInline(`./${opts.coverFilename}`)};\n`
    : '';
  const isHeavy3dCore = ['psx', 'n64', 'nds', 'segaSaturn'].includes(opts.ejsCore);
  const psxDefaultOptionsLine =
    opts.ejsCore === 'psx'
      ? `        window.EJS_defaultOptions = {\n          pcsx_rearmed_frameskip_type: 'auto',\n          pcsx_rearmed_frameskip_threshold: '33',\n          pcsx_rearmed_spu_interpolation: 'off',\n          pcsx_rearmed_spu_reverb: 'disabled',\n          pcsx_rearmed_dithering: 'disabled',\n          pcsx_rearmed_cd_readahead: '16',\n        };\n`
      : '';
  const dprCapSnippet = isHeavy3dCore
    ? `      // Cap 3D WebGL emulator canvas DPR to 1x so 2x Retina displays don't 4x fillrate overhead
      try {
        if ((window.devicePixelRatio || 1) > 1) {
          Object.defineProperty(window, 'devicePixelRatio', { get: () => 1, configurable: true });
        }
      } catch {}\n`
    : '';

  return `<!doctype html>
<!-- xploreos-emu-v2 -->
<html lang="en" data-visual-theme="obsidian">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${safeTitle}</title>
  <style>
    :root {
      --xplore-bg: #0e1117;
      --xplore-accent: #f59e0b;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: var(--xplore-bg);
      color: #f3f4f6;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    #game {
      width: 100%;
      height: 100%;
      display: block;
      outline: none;
    }
  </style>
</head>
<body>
  <div id="game" tabindex="0"></div>
  <script>
    (function () {
      const APP_SLUG = ${safeJsonInline(opts.slug)};
      const APP_TITLE = ${safeJsonInline(opts.title)};
      const EJS_CORE = ${safeJsonInline(opts.ejsCore)};
      const ROM_FILE = ${safeJsonInline(`./${opts.romFilename}`)};
${dprCapSnippet}

      function hashProfileGameId(profileId, slug) {
        const key = String(profileId || 'default') + ':' + String(slug || 'game');
        let h = 2166136261;
        for (let i = 0; i < key.length; i += 1) {
          h ^= key.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return ((h >>> 0) % 2147483640) + 1;
      }

      function applyAudio(audio) {
        if (!audio || typeof audio !== 'object') return;
        const muted = Boolean(audio.muted) || Number(audio.volumePercent) === 0;
        const vol = muted ? 0 : Math.max(0, Math.min(1, Number(audio.volumePercent ?? 100) / 100));
        try {
          if (window.EJS_emulator && typeof window.EJS_emulator.setVolume === 'function') {
            window.EJS_emulator.setVolume(vol);
          }
        } catch {}
      }

      function applyTheme(payload) {
        if (!payload || typeof payload !== 'object') return;
        if (payload.visualTheme) document.documentElement.dataset.visualTheme = String(payload.visualTheme);
        const accent = payload.tokens && payload.tokens.color && payload.tokens.color.gold;
        if (typeof accent === 'string' && accent) {
          document.documentElement.style.setProperty('--xplore-accent', accent);
        }
      }

      function focusEmulator() {
        try {
          window.focus();
          const target = document.querySelector('#game canvas') || document.getElementById('game');
          if (target && typeof target.focus === 'function') target.focus();
        } catch {}
      }

      function requestShellContext() {
        if (window.parent === window) return Promise.resolve(null);
        return new Promise((resolve) => {
          const requestId = 'emu-ctx-' + Date.now();
          let done = false;
          const finish = (ctx) => {
            if (done) return;
            done = true;
            window.removeEventListener('message', onMsg);
            resolve(ctx || null);
          };
          const timer = window.setTimeout(() => finish(null), 350);
          function onMsg(ev) {
            const data = ev && ev.data;
            if (!data || typeof data !== 'object') return;
            if (data.type === 'XPLOREOS_CONTEXT' && (!data.requestId || data.requestId === requestId)) {
              window.clearTimeout(timer);
              finish(data.context || null);
            }
          }
          window.addEventListener('message', onMsg);
          try {
            window.parent.postMessage({ type: 'XPLOREOS_READY', requestId }, '*');
          } catch {
            window.clearTimeout(timer);
            finish(null);
          }
        });
      }

      window.addEventListener('message', (ev) => {
        const data = ev && ev.data;
        if (!data || typeof data !== 'object') return;
        if (data.type === 'XPLOREOS_THEME') applyTheme(data);
        else if (data.type === 'XPLOREOS_AUDIO') applyAudio(data.audio);
        else if (data.type === 'XPLOREOS_FLUSH') {
          try {
            window.parent.postMessage({ type: 'XPLOREOS_FLUSHED', requestId: data.requestId, result: null }, '*');
          } catch {}
        }
      });

      window.addEventListener('load', focusEmulator);
      window.addEventListener('pointerdown', focusEmulator);

      requestShellContext().then((ctx) => {
        if (ctx) {
          applyTheme(ctx);
          if (ctx.audio) applyAudio(ctx.audio);
        }
        const params = new URLSearchParams(window.location.search);
        const profileId =
          params.get('profileId') ||
          (ctx && (ctx.profileId || ctx.id || ctx.displayName)) ||
          'default';

        window.EJS_player = '#game';
        window.EJS_core = EJS_CORE;
        window.EJS_gameUrl = ROM_FILE;
${biosLine}${bgLine}        window.EJS_pathtodata = '/emubrowser-runtime/data/';
        window.EJS_startOnLoaded = true;
        window.EJS_gameName = APP_TITLE;
        window.EJS_color = '#f59e0b';
        window.EJS_gameID = hashProfileGameId(profileId, APP_SLUG);
        window.EJS_threads = false;
        window.EJS_noAutoFocus = false;
${psxDefaultOptionsLine}        window.EJS_Buttons = {
          playPause: true,
          restart: true,
          mute: true,
          settings: true,
          fullscreen: true,
          saveState: true,
          loadState: true,
          screenRecord: false,
          gamepad: true,
          cheat: false,
          volume: true,
          saveSavFiles: true,
          loadSavFiles: true,
          quickSave: true,
          quickLoad: true,
          screenshot: true,
          cacheManager: false,
        };
        window.EJS_ready = function () {
          focusEmulator();
          if (ctx && ctx.audio) applyAudio(ctx.audio);
        };
        window.EJS_onGameStart = function () {
          focusEmulator();
        };

        const loader = document.createElement('script');
        loader.src = '/emubrowser-runtime/data/loader.js';
        loader.async = false;
        document.body.appendChild(loader);
      });
    })();
  </script>
</body>
</html>
`;
}

export function buildJsDosIndexHtml(opts: {
  slug: string;
  title: string;
  bundleFilename: string;
  backend?: string;
  coverFilename?: string | null;
}): string {
  const safeTitle = escapeHtmlAttr(opts.title);
  const backend = opts.backend || 'dosboxX';
  const bgProp = opts.coverFilename ? `          background: ${safeJsonInline(`./${opts.coverFilename}`)},\n` : '';

  return `<!doctype html>
<html lang="en" data-visual-theme="obsidian">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>${safeTitle}</title>
  <link rel="stylesheet" href="/emubrowser-runtime/js-dos/js-dos.css" />
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #0e1117;
      color: #f3f4f6;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    #dos {
      width: 100%;
      height: 100%;
      outline: none;
    }
  </style>
</head>
<body>
  <div id="dos" tabindex="0"></div>
  <script src="/emubrowser-runtime/js-dos/js-dos.js"></script>
  <script>
    (function () {
      const APP_SLUG = ${safeJsonInline(opts.slug)};
      const BUNDLE_URL = ${safeJsonInline(`./${opts.bundleFilename}`)};
      const BACKEND = ${safeJsonInline(backend)};

      function focusDos() {
        try {
          window.focus();
          const target = document.querySelector('#dos canvas') || document.getElementById('dos');
          if (target && typeof target.focus === 'function') target.focus();
        } catch {}
      }

      function requestShellContext() {
        if (window.parent === window) return Promise.resolve(null);
        return new Promise((resolve) => {
          const requestId = 'dos-ctx-' + Date.now();
          let done = false;
          const finish = (ctx) => {
            if (done) return;
            done = true;
            window.removeEventListener('message', onMsg);
            resolve(ctx || null);
          };
          const timer = window.setTimeout(() => finish(null), 350);
          function onMsg(ev) {
            const data = ev && ev.data;
            if (!data || typeof data !== 'object') return;
            if (data.type === 'XPLOREOS_CONTEXT' && (!data.requestId || data.requestId === requestId)) {
              window.clearTimeout(timer);
              finish(data.context || null);
            }
          }
          window.addEventListener('message', onMsg);
          try {
            window.parent.postMessage({ type: 'XPLOREOS_READY', requestId }, '*');
          } catch {
            window.clearTimeout(timer);
            finish(null);
          }
        });
      }

      window.addEventListener('message', (ev) => {
        const data = ev && ev.data;
        if (!data || typeof data !== 'object') return;
        if (data.type === 'XPLOREOS_THEME' && data.visualTheme) {
          document.documentElement.dataset.visualTheme = String(data.visualTheme);
        } else if (data.type === 'XPLOREOS_FLUSH') {
          try {
            window.parent.postMessage({ type: 'XPLOREOS_FLUSHED', requestId: data.requestId, result: null }, '*');
          } catch {}
        }
      });

      window.addEventListener('load', focusDos);
      window.addEventListener('pointerdown', focusDos);

      requestShellContext().then((ctx) => {
        if (ctx && ctx.visualTheme) {
          document.documentElement.dataset.visualTheme = String(ctx.visualTheme);
        }
        const params = new URLSearchParams(window.location.search);
        const profileId =
          params.get('profileId') ||
          (ctx && (ctx.profileId || ctx.id || ctx.displayName)) ||
          'default';

        const el = document.getElementById('dos');
        if (typeof window.Dos === 'function' && el) {
          window.Dos(el, {
            url: BUNDLE_URL,
            pathPrefix: '/emubrowser-runtime/js-dos/emulators/',
            backend: BACKEND,
            autoStart: true,
            kiosk: true,
            theme: 'dark',
            noCloud: true,
            noNetworking: true,
            quickSave: true,
            room: 'xploreos-' + profileId + '-' + APP_SLUG,
${bgProp}          });
          window.setTimeout(focusDos, 400);
        }
      });
    })();
  </script>
</body>
</html>
`;
}

export function buildNativePsxPackageExtras(slug: string, title: string, platformLabel: string): {
  launchExe: 'mouse' | 'gamepad';
  featureBullets: string[];
  controlsMap: Array<{ keys: string; gamepad?: string; action: string }>;
} {
  if (isPsxMouseGame(slug, title)) {
    return {
      launchExe: 'mouse',
      featureBullets: [
        `${platformLabel} classic accelerated natively at 60 FPS HD (DuckStation)`,
        'Full PlayStation Mouse support — point and click with trackpad or USB mouse',
        'Private per-explorer Memory Cards & Save States stored locally on device',
      ],
      controlsMap: [
        { keys: 'Trackpad / Mouse', action: 'Move hand cursor smoothly' },
        { keys: 'Left Click / Tap', action: 'Explore scenes & interact with objects' },
        { keys: 'Right Click / Two-Finger Tap', action: 'Game options / zip mode' },
        { keys: 'Esc', action: 'Pause menu & release mouse cursor' },
        { keys: 'F12', action: 'Return to XploreOS Desktop' },
      ],
    };
  }
  return {
    launchExe: 'gamepad',
    featureBullets: [
      `${platformLabel} classic accelerated natively at 60 FPS HD (DuckStation)`,
      'Full keyboard & USB/8BitDo gamepad support with hardware OpenGL scaling',
      'Private per-explorer Memory Cards & Save States stored locally on device',
    ],
    controlsMap: [
      { keys: 'Arrow Keys / WASD', gamepad: 'D-Pad / Left Stick', action: 'Move' },
      { keys: 'K or Z', gamepad: 'A / Cross', action: 'Confirm / Jump / Action' },
      { keys: 'L or X', gamepad: 'B / Circle', action: 'Cancel / Back' },
      { keys: 'J / I', gamepad: 'X / Y', action: 'Square / Triangle' },
      { keys: 'Enter / Esc / F12', gamepad: 'Start', action: 'Start / Pause / Home' },
    ],
  };
}
