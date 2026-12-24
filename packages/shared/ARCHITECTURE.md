# `@xploreos/shared` — Architecture

Shared TypeScript contracts, Zod validation schemas, transport interfaces, and UI geometry constants consumed by `xploreos-agent`, `xploreos-shell`, `parent-dashboard`, and `web-demo`.

## Directory Layout

- `src/index.ts` — Barrel re-export of all schemas, domain types, transport helpers, and capability guards.
- `src/transport/` — Unified network/sandbox seam:
  - `types.ts`: `XploreTransport` interface (`request`, `subscribe`, `getCapabilities`, `getAssetUrl`).
  - `http-ws-transport.ts`: Live appliance HTTP + WebSocket implementation (`:4000` / `:8443`).
  - `registry.ts`: Singleton `getActiveTransport()`, `setActiveTransport()`, `onActiveTransportChange()`.
- `src/capabilities.ts` — `RuntimeCapabilities`, `APPLIANCE_CAPABILITIES`, `WEB_DEMO_CAPABILITIES`, `isWebDemoRuntime()`, `getDefaultCapabilities()`.
- `src/domains/` — Focused domain schemas split by bounded context:
  - `apps-games.ts`, `compass-mcp.ts`, `curriculum.ts`, `economy.ts`, `grokbot.ts`, `mail.ts`, `profiles.ts`, `system.ts`, `worksheets.ts`, `ws-events.ts`.
- Top-level domain modules:
  - `compass.ts` — Canonical `MCP_CALLOUT_REGISTRY` (all 11 `data-mcp-callout` IDs) and Compass helper types.
  - `ui-contracts.ts` — Shared 3×4 PIN keypad contract (`PIN_KEYPAD_CELLS`, `applyPinKeyAction`), `GRID_BOX_TOKENS`, `COMPASS_COPILOT_CONTRACT`.
  - `gateway.ts` — Parent Gateway tile IDs, canonical v0.9 `<= 3` segment definitions, hash normalization.
  - `curriculum.ts`, `education-center.ts`, `worksheets.ts`, `homeschool.ts`, `store.ts`, `games.ts`, `profiles.ts`, `shell-apps.ts`, `themes.ts`, `activity-and-print.ts`, `admin-url.ts`.

## Core Invariants

1. **Zero Runtime Side Effects:** Pure TypeScript + Zod; safe to import in Node (`xploreos-agent`), browser ESM (`xploreos-shell`, `parent-dashboard`), and static builds (`web-demo`).
2. **Single Source of Truth:** All REST/WS payloads, capability flags, PIN keypad geometry, and `MCP_CALLOUT_REGISTRY` descriptors live here—never duplicate them in UI packages.
3. **Transport Decoupling:** `getActiveTransport()` defaults lazily to `HttpWsTransport`; `web-demo` swaps in `SandboxTransport` via `setActiveTransport()` before mounting React roots.
4. **ESM Extensions:** Internal relative imports use `.js` extensions for Node ESM + `tsc` compatibility.
