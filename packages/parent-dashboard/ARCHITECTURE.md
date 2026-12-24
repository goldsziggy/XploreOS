# `@xploreos/parent-dashboard` — Architecture

The `:8443` Parent Gateway mobile-first PWA. Uses the **Metro × Codex squircle grid-box** design language—distinct from the macOS Kid Shell—with PIN authentication, natural-language Command Pill, and `<= 3` fixed segments per tile workspace.

## Directory Layout

- `src/main.tsx` & `src/App.tsx` — Gateway shell, PIN auth gate (`GatewayAuthGate`), hash routing, pinned-tile Hub (`GatewayHub`), and workspace switcher (`TileWorkspace`).
- `src/context/TransportContext.tsx` — React context exposing `useTransport()` and `useCapabilities()`.
- `src/api/` — Modular transport-backed admin API clients (`core.ts`, `auth-overview.ts`, `children-economy.ts`, `apps-games.ts`, `compass.ts`, `compass-session.ts`, `compass-defaults.ts`, `compass-normalizers.ts`, `mail.ts`, `store.ts`, `system.ts`, `normalizers.ts`, `device-normalizers.ts`), re-exported by `src/api.ts`.
- `src/utils/` — Pure gateway logic:
  - `command-parser.ts` — Natural-language Command Pill parser (coins, Free Explore, thermals, Ask Compass rules, curriculum/worksheet MCP diffs).
  - `gateway-tiles.ts`, `pinned-tiles.ts`, `hash-route.ts` — Canonical tile registry, 3-pin cap, legacy `#/tile/ask-sparky` → `ask-compass` normalization.
  - `curriculum-api.ts`, `worksheets-api.ts`, `rfb-client.ts`, `qr-svg.ts`.
- `src/components/` — Squircle tile workspaces & panels:
  - **Navigation & Command:** `TopGatewayBar.tsx`, `BottomTabBar.tsx`, `CommandPill.tsx`, `McpActionPreviewCard.tsx`, `MasterOverrideBar.tsx`, `QuickOverridesSheet.tsx`.
  - **Workspaces:** `TodaySchoolWorkspace.tsx`, `EducationAndTodayWorkspace.tsx`, `AskCompassWorkspace.tsx`, `PiggyBankWorkspace.tsx`, `ScreenTimeWorkspace.tsx`, `GamesLibraryWorkspace.tsx`, `ClubhouseMailWorkspace.tsx`, `ThemeKeysWorkspace.tsx`, `MacTailscaleWorkspace.tsx`.
  - **Curriculum & Worksheets:** `CurriculumStore.tsx`, `WorksheetLabStudio.tsx`, `WorksheetIngestTab.tsx`, `WorksheetReviewCard.tsx`, `TodayGuidedDeck.tsx`, `PlanAndRecordsView.tsx`.
  - **Compass & Hardware:** `SkillPackManager.tsx`, `GrokbotOnboardingWizard.tsx`, `ThermalControlPanel.tsx`, `TailscaleCard.tsx`, `ParentTerminalGate.tsx`, `ParentTerminalWindow.tsx`.
- `src/styles/` — `gateway-tokens.css`, `auth-keypad.css`, `base/*`, `gateway/*`.

## Hard Invariants

1. **`<= 3` Segments Per Tile:** Enforced by `src/utils/gateway-segments.test.ts`. Never reintroduce legacy 5–7 tab strips.
2. **Zero `backdrop-filter: blur`:** Enforced by `src/utils/ui-alignment.test.ts` on `gateway.css` and `auth-keypad.css`.
3. **Transport & Web Demo Security Gate:** All API calls route through `getActiveTransport()`. Terminal/PTY/SSH/Tailscale controls MUST check `capabilities.hasPtyTerminal && import.meta.env.VITE_WEB_DEMO !== '1'`.
4. **Callout Anchors:** Preserve Parent Gateway `data-mcp-callout` attributes (`gateway-command-pill`, `worksheet-adaptive-followup`, `worksheet-lab-compile`, `store-mcp-rebalance`, `compass-skill-packs-tab`).
