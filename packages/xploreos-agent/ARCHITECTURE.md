# `@xploreos/agent` — Architecture

Local appliance daemon running on the XploreOS Mac/Linux host. Serves the Kid Desktop API on loopback (`http://127.0.0.1:4000`), the TLS-secured Parent Gateway on LAN/Tailscale (`https://<host>:8443`), WebSocket state streams, static starter games, and the Two-Plane Compass MCP server.

## Directory Layout

- `src/index.ts` — Express + HTTPS + WebSocket server bootstrap, route mounting, static serving (`/games/*`, shell/dashboard `dist/`).
- `src/db/schema.ts` — SQLite schema (`better-sqlite3`): profiles, economy ledger, apps, mail, curriculum, worksheets, activity, audit logs.
- `src/starter-seed.ts` & `src/seeds/grades-1-2-honors-oer.ts` — Bundled starter-game manifests and OER curriculum seed data.
- `src/mcp/` — Two-Plane Compass MCP Server:
  - `server.ts`: MCP JSON-RPC tool dispatcher & plane isolation.
  - `plane-kid-tutor.ts`: **Plane A** (read-only kid context + Socratic canvas nudges like `mathbars.ghost_rod`, zero admin mutation).
  - `plane-parent-store.ts`: **Plane B** (authenticated parent commands: coins, curriculum pacing, worksheets, overrides).
  - `audit-logger.ts`: Structured MCP tool invocation audit trail.
- `src/services/` — Domain services:
  - **Economy & Profiles:** `profiles.ts`, `economy.ts`, `reward-store.ts`, `screen-time.ts`, `app-gate.ts`, `activity-tracker.ts`.
  - **Desk & Mail:** `desk-fs.ts` (jailed VFS), `desk-cloud-sync.ts`, `printers.ts`, `mail-cdr.ts` (content disarm/reconstruction), `mail-routing.ts`, `mail-worker.ts`.
  - **Education & Worksheets:** `curriculum-store.ts`, `curriculum-scheduler.ts`, `curriculum-mcp.ts`, `curriculum-pdf-importer.ts`, `education-catalog.ts`, `education-routes.ts`, `homeschool.ts`, `homeschool-routes.ts`, `learning-store.ts`, `learning-routes.ts`, `worksheet-store.ts`, `worksheet-generator.ts`, `worksheet-pdf-builder.ts`, `worksheet-svg-primitives.ts`, `worksheet-ingest.ts`, `worksheet-grader.ts`, `worksheet-routes.ts`, `ocr-runner.ts`.
  - **Compass / GrokBot:** `grokbot-bridge.ts`, `grokbot-cli-adapter.ts`, `grokbot-session.ts`, `grokbot-skill-injector.ts`, `compass-directive-resolver.ts`, `skills.ts`, `grokbot/*`.
  - **Hardware & System:** `admin-auth.ts`, `tls.ts`, `tailscale.ts`, `system-telemetry.ts`, `system-controls.ts`, `sway-ipc.ts`, `parent-terminal.ts`, `dictation.ts`, `gamepads.ts`, `sideloader.ts`, `emubrowser/*`, `game-packaging/*`.
- `skill-packs/xploreos-compass/` — Manifest + 7 curated Markdown Compass skill modules (`00` safety core always locked ON).

## Security & Operational Invariants

1. **Dual-Listener Isolation:** Kid routes live strictly on `127.0.0.1:4000`; parent routes require PIN/session auth (`admin-auth.ts`) over TLS `:8443`.
2. **Plane A vs. Plane B Enforcement:** Kid tutor tools in `plane-kid-tutor.ts` must NEVER invoke Plane B mutations or bypass Socratic hold.
3. **Boot Reliability:** Loopback `:4000` must come up without waiting for external internet or Tailscale (`branding-and-boot.test.ts`).
4. **Testing:** `pnpm --filter @xploreos/agent test` runs Node `--test` suites including the 200-round procedural stress test across all starter games (`v05-suite.test.ts`).
