# XploreOS — Agentic Context Map (`AGENTS.md`)

XploreOS is a kid-safe, offline-first educational appliance OS (Fedora/Sway + Tauri kid desktop on `:4000`, HTTPS Parent Gateway PWA on `:8443`, and a zero-backend static Web Demo). Read this map first, then the relevant package's `ARCHITECTURE.md` before editing.

## Monorepo Package Map

| Package | Role | Key Entry / Guide |
|---|---|---|
| `packages/shared` (`@xploreos/shared`) | Zod schemas, domain contracts, `XploreTransport` abstraction, `RuntimeCapabilities`, `MCP_CALLOUT_REGISTRY` | [ARCHITECTURE.md](packages/shared/ARCHITECTURE.md) |
| `packages/xploreos-agent` (`@xploreos/agent`) | Local Node/Express/SQLite daemon (`:4000` kid loopback, `:8443` parent TLS), Two-Plane Compass MCP server, hardware bridges | [ARCHITECTURE.md](packages/xploreos-agent/ARCHITECTURE.md) |
| `packages/xploreos-shell` (`@xploreos/shell`) | macOS-inspired Kid Desktop (Tauri + React + `MacWindow`), built-in creative/school apps, embedded Parent Mode | [ARCHITECTURE.md](packages/xploreos-shell/ARCHITECTURE.md) |
| `packages/parent-dashboard` (`@xploreos/parent-dashboard`) | Mobile-first `:8443` Parent Gateway PWA (Metro × Codex squircle grid-box, `<= 3` fixed segments/tile) | [ARCHITECTURE.md](packages/parent-dashboard/ARCHITECTURE.md) |
| `packages/web-demo` (`@xploreos/web-demo`) | Zero-backend static browser showcase: mounts real Kid Shell + Parent Gateway side-by-side over `SandboxTransport` | [ARCHITECTURE.md](packages/web-demo/ARCHITECTURE.md) |
| `packages/starter-games` | 15+ standalone HTML/ES-module learning games & shared `_sdk/` (`xploreos-sdk.js`, `procedural-director.js`, `game-theme.css`) | [ARCHITECTURE.md](packages/starter-games/ARCHITECTURE.md) |

## Domain-to-File Routing Table

| Domain | Shared Contracts | Agent Backend (`xploreos-agent/src`) | Kid Shell (`xploreos-shell/src`) | Parent Gateway (`parent-dashboard/src`) |
|---|---|---|---|---|
| **Economy & Rewards** | `domains/economy.ts`, `store.ts` | `services/economy.ts`, `services/reward-store.ts`, `services/screen-time.ts` | `apps/RewardStore.tsx`, `utils/api/economy.ts`, `components/parent-mode/EconomyTab.tsx` | `components/PiggyBankWorkspace.tsx`, `components/ScreenTimeWorkspace.tsx`, `api/children-economy.ts` |
| **Desk VFS & Sync** | `shell-apps.ts` | `services/desk-fs.ts`, `services/desk-cloud-sync.ts`, `services/printers.ts` | `apps/XploreFinder.tsx`, `apps/XplorePreview.tsx`, `apps/StoryWriter.tsx`, `utils/api/desk.ts` | `components/DeskCloudSyncCard.tsx`, `components/PrintersDriversCard.tsx` |
| **Mail CDR & Quarantine** | `domains/mail.ts` | `services/mail-cdr.ts`, `services/mail-routing.ts`, `services/mail-worker.ts` | `apps/ClubhouseMail.tsx`, `utils/api/mail.ts`, `components/parent-mode/MailTab.tsx` | `components/ClubhouseMailWorkspace.tsx`, `components/MailQuarantineCard.tsx`, `api/mail.ts` |
| **Curriculum & Worksheets** | `curriculum.ts`, `education-center.ts`, `worksheets.ts`, `homeschool.ts` | `services/curriculum-*.ts`, `services/education-*.ts`, `services/worksheet-*.ts`, `services/homeschool*.ts` | `apps/EducationCenter.tsx`, `apps/education-center/*`, `components/parent-mode/EducationTab.tsx`, `ParentWorksheetLab.tsx` | `components/TodaySchoolWorkspace.tsx`, `CurriculumStore.tsx`, `WorksheetLabStudio.tsx`, `WorksheetIngestTab.tsx` |
| **Compass Two-Plane MCP** | `compass.ts`, `domains/compass-mcp.ts`, `domains/grokbot.ts` | `mcp/server.ts`, `mcp/plane-kid-tutor.ts`, `mcp/plane-parent-store.ts`, `services/grokbot-bridge.ts`, `services/curriculum-mcp.ts` | `apps/GrokbotPal.tsx`, `components/CompassCoPilotBar.tsx`, `utils/api/compass.ts` | `components/AskCompassWorkspace.tsx`, `SkillPackManager.tsx`, `McpActionPreviewCard.tsx`, `api/compass.ts` |
| **Hardware, Thermals & Tailscale** | `domains/system.ts`, `capabilities.ts` | `services/system-telemetry.ts`, `services/system-controls.ts`, `services/tailscale.ts`, `services/parent-terminal.ts`, `services/tls.ts` | `components/ControlCenter.tsx`, `components/SystemTelemetry.tsx`, `components/parent-mode/HardwareTab.tsx` | `components/MacTailscaleWorkspace.tsx`, `ThermalControlPanel.tsx`, `TailscaleCard.tsx`, `ParentTerminalWindow.tsx` |
| **Web Demo Showcase** | `transport/*`, `capabilities.ts`, `compass.ts` | *(none — zero backend)* | Consumes `useTransport()` / `getActiveTransport()` | Consumes `useTransport()` / `getActiveTransport()` |

## Hard Architectural Rules

1. **`XploreTransport` Rule:** UI components and domain API wrappers MUST NEVER call raw `fetch('/api/...')` or `new WebSocket(...)` directly. Always route through `getActiveTransport()` or `useTransport()` (from `@xploreos/shared` / `TransportContext.tsx`) so live hardware (`HttpWsTransport`) and the static showcase (`SandboxTransport`) behave identically.
2. **File & Token Budget Gate:** Run `pnpm check:budgets` (`node scripts/check-file-budgets.mjs`) before finishing edits. Budgets across `.ts`, `.tsx`, `.js`, `.css`, `.sh`:
   - **Target:** `<= 350 LOC / <= 14 KB`
   - **Warn:** `> 375 LOC or > 15 KB`
   - **Hard Error:** `> 525 LOC or > 22 KB` (fails CI unless allowlisted for burn-down).
3. **Two-Paradigm UX & 60fps CSS:**
   - **Kid Shell (`:4000`):** Authentic macOS desktop (`MacWindow`, top menu bar, dock, 5 visual themes: XploreOS Logo Glass default, Obsidian, Toybox, Fieldcraft, Maker).
   - **Parent Gateway (`:8443`):** Metro × Codex squircle grid-box, capped at `<= 3` fixed segments per tile (`gateway-segments.test.ts`).
   - **Zero Blur on Moving Surfaces:** NEVER add `backdrop-filter: blur(...)` to windows, sheets, cards, or game overlays (`ui-alignment.test.ts` & `v05-suite.test.ts` fail on blur).
4. **Web Demo Security Gate:** Gate ALL terminal, PTY, SSH, Flatpak, hardware thermal, and Tailscale mutations behind:
   `capabilities.hasPtyTerminal && import.meta.env.VITE_WEB_DEMO !== '1'`
   (plus matching capability flags in `RuntimeCapabilities`). Never bundle `xterm` or PTY code into the static web-demo build.
5. **Branding Hygiene:** Zero user-facing `"Sparky"` strings (`branding-and-boot.test.ts`). Always use **Compass** / **Ask Compass**. Keep Python Swaybar/PTY runners strictly ASCII-safe.
6. **Starter Games Contracts:** Every game in `packages/starter-games/<slug>/` exports pure ESM `generateRound` & `verifyRound` from `generator.js` (zero DOM deps, tested over 200 rounds in `v05-suite.test.ts`), uses `sdk.speak()` (never raw `window.speechSynthesis`), and preserves interactive `<button id="talkBtn">` in `wrap-ups-drill/index.html`.

## Canonical `data-mcp-callout` Registry (11 IDs)

Defined in `packages/shared/src/compass.ts` (`MCP_CALLOUT_REGISTRY`) and rendered in Web Demo by `McpDemoCalloutOverlay`. Preserve these exact DOM attributes when refactoring UI:

- **Kid Shell (Plane A — Socratic Tutor & Creative Tools):**
  1. `menubar-ask-compass` — Top menu bar Ask Compass trigger
  2. `copilot-nudge-me` — Curriculum Co-Pilot `✦ Nudge Me` button
  3. `edu-generate-practice` — Education Center AI practice generator
  4. `writer-compass-seed` — Story Writer Compass story-starter seed
  5. `compass-svg-stamp` — Creative / Preview Compass SVG stamp hook
  6. `voice-right-cmd` — Push-to-talk Right-Cmd voice dictation trigger
- **Parent Gateway (Plane B — Parent Operations & Store):**
  7. `gateway-command-pill` — Natural-language Command Pill with preview/apply diff
  8. `worksheet-adaptive-followup` — Adaptive easier/same/harder worksheet follow-up
  9. `worksheet-lab-compile` — Worksheet Lab prompt-to-PDF compilation
  10. `store-mcp-rebalance` — Education Center / Curriculum Store MCP pacing rebalance
  11. `compass-skill-packs-tab` — Ask Compass 7-module Skill Pack Manager tab

## Common Commands

```bash
pnpm test              # Run agent, shell, and parent-dashboard test suites
pnpm build             # Build all workspace packages
pnpm build:web-demo    # Build zero-backend static Web Demo bundle
pnpm check:budgets     # Enforce <= 525 LOC / 22 KB modular file-size ceiling
pnpm dev:agent         # Start local agent daemon (:4000 / :8443)
pnpm dev:shell         # Start Kid Shell Vite dev server
pnpm dev:parent        # Start Parent Gateway Vite dev server
pnpm dev:web-demo      # Start side-by-side Web Demo Vite dev server
```
