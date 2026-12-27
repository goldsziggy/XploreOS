# `packages/starter-games` — Architecture

Standalone, offline-first HTML5/ES-module educational games hosted at `/games/<slug>/` by both `xploreos-agent` and `web-demo`. Every game runs identically inside the Kid Desktop iframe and in headless Node.js automated stress tests.

## Directory Layout

- `_sdk/` — Shared game runtime & design system:
  - `xploreos-sdk.js`: PostMessage bridge to Kid Shell (`sdk.ready()`, `sdk.report()`, `sdk.queue()`, `sdk.completeMilestone()`, `sdk.speak()`, `sdk.sfx()`, `sdk.save()/load()`, `sdk.exportDeskFile()`, `sdk.getTelemetry()`, `sdk.mcp`, `sdk.onThemeChange()`).
  - `procedural-director.js`: Seeded RNG (`createRng`), `AntiRepeatRing`, `DifficultyDirector` (`core` / `medium` / `hard` tiers), and `mountModeBar()`.
  - `game-theme.css` & `meadow.css`: 5-theme parity tokens (`xplore` default, `obsidian`, `toybox`, `fieldcraft`, `maker`) with zero `backdrop-filter: blur`.
  - `ui.js`, `shortcuts.js`, `guide-pack.js`, `legacy-theme.js`.
- `guides/` — Illustrated companion guide sprite packs (`bramble`, `juniper`, `pebble`, `tumble`, `wren`).
- Game directories (`<slug>/`), each containing `manifest.json`, `index.html`, `generator.js`, `app.js`, plus modular `data/*.js` and `src/*.js`:
  - **Modularized flagship games:**
    - `verification-bureau/` (`data/facts-*.js`, `data/training-domains.js`, `src/verifier.js`, `src/render-core.js`, `src/render-audit.js`)
    - `token-loom/` (`data/core-domains.js`, `data/homographs.js`, `data/morphology-steering.js`, `src/engine.js`, `src/render-board.js`, `src/scene-svg.js`)
    - `torque-contraptions/` (`src/physics.js`, `src/canvas-primitives.js`, `src/canvas-core-scenes.js`, `src/canvas-advanced-scenes.js`, `src/rail-hud.js`, `src/simulation.js`)
    - `wrap-ups-drill/` (`src/state.js`, `src/keys-board.js`, `src/bars-board.js`, `src/copilot-mcp.js`, `src/input.js`)
  - **Other bundled games:** `clockwork-bug-bot`, `dispatch-desk`, `glyphkin`, `greenhollow`, `keyboard-meadow`, `luk-logic-deck`, `lunchbox-lab`, `pie-patrol`, `prompt-foundry`, `spell-o-matic`, `supply-galley`, `tenfold`.

## Hard Invariants

1. **Zero-DOM `generator.js`:** Must remain a pure ES module exporting `generateRound` and `verifyRound` with zero DOM dependencies so `v05-suite.test.ts` can import it in Node.js and run 200-round zero-repeat stress tests.
2. **File Size Budget:** Keep every `.js` module `<= 350 LOC / 14 KB` target (`<= 525 LOC / 22 KB` hard ceiling) using clean relative ES module splits (`./data/*.js`, `./src/*.js`).
3. **Speech & CSS Hygiene:** Always use `sdk.speak()` (never `window.speechSynthesis`), zero `backdrop-filter: blur`, and zero legacy `#FFF8E3` parchment fills.
4. **Co-Pilot & Branding Contracts:** Preserve interactive `<button id="talkBtn">` in `wrap-ups-drill/index.html`, live MCP hooks (`getState()`, `mathbars.ghost_rod`, `registerApp`), and zero user-facing `"Sparky"` copy.
