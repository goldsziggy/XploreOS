# `@xploreos/shell` — Architecture

The Kid Desktop OS shell (React + Vite + Tauri in `src-tauri/`). Implements an authentic macOS-style desktop paradigm (`MacWindow`, top menu bar, dock, Cmd+Tab switcher, Control Center, 5 visual themes) backed by `XploreTransport`.

## Directory Layout

- `src/main.tsx` & `src/App.tsx` — Root desktop shell, window manager, menu bar, dock, hotkeys, and active profile session.
- `src/context/TransportContext.tsx` — React context exposing `useTransport()` and `useCapabilities()` over `@xploreos/shared`'s active transport.
- `src/utils/api/` — Modular transport-backed domain clients (`core.ts`, `bootstrap.ts`, `economy.ts`, `desk.ts`, `mail.ts`, `games.ts`, `compass.ts`, `worksheets.ts`, `speech.ts`, `system.ts`, `system-controls.ts`, `parent-bridge.ts`, `parent-bridge-compass.ts`), re-exported by `src/utils/api.ts`.
- `src/utils/` — Desktop runtime helpers: `mac-keymap.ts`, `kiosk-guard.ts`, `activity-heartbeat.ts`, `checklist-launch.ts`, `gamepad-nav.ts`, `sound-fx.ts`, `curriculum-api.ts`.
- `src/apps/` — Built-in windowed kid applications:
  - School & AI: `EducationCenter.tsx` (+ `education-center/`), `GrokbotPal.tsx`, `StoryWriter.tsx`, `SlideStudio.tsx`, `PhonogramChunkStudio.tsx`, `AncientChronicle.tsx`, `MakerQuestSnap.tsx`, `ScrunchMapCaller.tsx`.
  - OS & Play: `XploreFinder.tsx`, `XplorePreview.tsx`, `ClubhouseMail.tsx`, `GamesLibrary.tsx`, `GameOpenBox.tsx`, `RewardStore.tsx`.
- `src/components/` — Chrome & overlays: `MacWindow.tsx`, `AppsLauncher.tsx`, `CompassCoPilotBar.tsx`, `ControlCenter.tsx`, `DailyChecklist.tsx`, `DictationHud.tsx`, `ProfilePicker.tsx`, `BootSplashOverlay.tsx`, `TimeUpOverlay.tsx`, `PinPad.tsx`, `SaveFileDialog.tsx`.
- `src/components/parent-mode/` — Embedded on-device Parent Mode modular tabs (`OverviewTab`, `ChildrenTab`, `EconomyTab`, `EducationTab`, `CompassTab`, `AppsGamesTab`, `MailTab`, `ScreenTimeTab`, `HardwareTab`, `SystemTab`, `ParentWorksheetLab`, `useParentModeState`, `useParentModeController`).
- `src/styles/shell/` & `src/styles/games-shelf/` — Modular CSS tokens, 5 theme sheets (`XploreOS Logo Glass` default, `Obsidian`, `Toybox`, `Fieldcraft`, `Maker`), and window/dock rules.

## Hard Invariants

1. **Transport-Only I/O:** Use `src/utils/api/*` or `useTransport()`. Never call raw `fetch('/api/...')` or `new WebSocket(...)` in components.
2. **Zero Moving Blur:** Never add `backdrop-filter: blur(...)` in `src/styles/`—keeps integrated Intel i915 laptops at a locked 60fps.
3. **Web Demo Gate:** Guard `ParentTerminalWindow`, PTY, and hardware-only tabs with `capabilities.hasPtyTerminal && import.meta.env.VITE_WEB_DEMO !== '1'`.
4. **Callout Anchors:** Preserve Kid Shell `data-mcp-callout` attributes (`menubar-ask-compass`, `copilot-nudge-me`, `edu-generate-practice`, `writer-compass-seed`, `compass-svg-stamp`, `voice-right-cmd`).
