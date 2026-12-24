# `@xploreos/web-demo` — Architecture

Zero-backend static showcase for XploreOS. Mounts the **real** `@xploreos/shell` Kid Desktop and `@xploreos/parent-dashboard` Parent Gateway side-by-side (or toggled) in a single browser tab, connected via an in-memory `SandboxTransport` and cross-iframe `demo-bus` so parent actions (coins, locks, worksheets, Compass MCP nudges) reflect live in the Kid Desktop with zero server dependencies.

## Directory Layout

- `src/entries/` — Multi-entry Vite HTML/React bootstraps:
  - `main-entry.tsx`: Outer showcase stage (`DemoStageShell`), split-view layout, scenario presets, and callout toggle.
  - `kid-entry.tsx`: Installs `SandboxTransport` (`surface: 'kid'`), mounts real `@xploreos/shell` + `McpDemoCalloutOverlay`.
  - `parent-entry.tsx`: Installs `SandboxTransport` (`surface: 'parent'`), mounts real `@xploreos/parent-dashboard` + `McpDemoCalloutOverlay`.
- `src/engine/` — Pure browser-side simulation of `xploreos-agent`:
  - `sandbox-transport.ts`: Implements `XploreTransport` (`request`, `subscribe`, `WEB_DEMO_CAPABILITIES`), dispatching to domain handlers.
  - `demo-db.ts`, `demo-seed.ts`, `demo-seed-apps.ts`, `demo-seed-catalog.ts`, `demo-seed-system.ts`, `demo-types.ts`: Seeded profiles, economy, curriculum, worksheets, mail, and telemetry state.
  - `demo-bus.ts`: `BroadcastChannel` / `postMessage` sync between Kid and Parent frames.
  - `demo-compass-mcp.ts` & `demo-compass-lines.json`: Deterministic offline simulation of Two-Plane Compass MCP tool calls & voice chips.
  - `demo-pdf-builder.ts` & `sandbox-helpers.ts`: In-browser printable worksheet PDF generation.
  - `handlers/`: Route-parity modules (`kid-core.ts`, `kid-compass.ts`, `kid-desk-worksheets.ts`, `admin-core.ts`, `admin-compass.ts`, `admin-curriculum-worksheets.ts`).
- `src/components/` — `DemoStageShell.tsx`, `McpDemoCallout.tsx` (renders numbered pins for all 11 `MCP_CALLOUT_REGISTRY` IDs), `DemoVoiceChips.tsx`.
- `src/stubs/` — `empty-terminal.ts` & `empty.css` Vite aliases ensuring `xterm` / PTY code is stripped from static bundles.
- `scripts/copy-demo-assets.mjs` — Copies starter games, `_sdk/`, and branding/cover assets into `public/`.

## Hard Invariants

1. **Zero Backend / Zero Live Secrets:** Must build with `VITE_WEB_DEMO=1` (`pnpm build:web-demo`) and run purely from static files (`dist/`).
2. **Real UI Reuse:** Never fork shell or parent-dashboard components—import them directly and satisfy their data needs through `SandboxTransport` handlers.
3. **Hardware/PTY Exclusion:** `WEB_DEMO_CAPABILITIES` disables `hasPtyTerminal`, `hasNativeFlatpak`, `hasHardwareThermals`, `hasTailscale`, and `hasLiveGrokbotCli`; Vite aliases stub terminal packages.
4. **11 Callout Pins:** `McpDemoCalloutOverlay` scans `[data-mcp-callout]` elements against `MCP_CALLOUT_REGISTRY` in `@xploreos/shared`.
