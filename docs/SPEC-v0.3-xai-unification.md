# **XploreOS v0.3 — SpaceX & xAI Design Principles, OS Unification & Engineering Spec**

**Target Appliance:** `192.168.1.156` (`xploreos.local`) — 2015 Retina MacBook Pro (`MacBookPro12,1` 13" / `MacBookPro11,4–11,5` 15")

**Base Stack:** Fedora 45 Atomic (`bootc` / Universal Blue) \+ Sway Wayland \+ Tauri v2 (`@xploreos/shell`) \+ Fastify/SQLite/MCP (`@xploreos/agent`) \+ Parent Console (`@xploreos/parent-dashboard` on `:8443`)

**Core Mandate:** Make XploreOS feel and behave like a genuine, calm, high-craft operating system—never a noisy web portal or patronizing toy—while empowering curious 6–7-year-olds to explore freely inside a kernel-hardened walled garden.

# **1\. SpaceX & xAI Design Principles (Zero Rocket Clichés)**

Rather than literal space props (no rockets, spacesuits, or porthole frames), XploreOS v0.3 adopts the first-principles industrial and interface discipline of SpaceX Crew Dragon avionics and xAI Grok:

* **"The Best Part Is No Part" (Subtractive Chrome):** Strip away stitched parchment borders, riveted brass plaques, heavy 3D cartoon bevels, and competing home-screen widgets. Anchor the desktop on a calm matte-obsidian canvas (`#0E1117`) with a subtle atmospheric aurora gradient, `1px` translucent glass hairlines (`rgba(255, 255, 255, 0.10)`), and a collapsible **Today (`2/4`)** checklist drawer.  
* **Color by Exception (Semantic Telemetry):** Keep the Menu Bar, Dock, and window frames neutral monochrome charcoal-slate (`#141922` at `82%` opacity with backdrop blur) so color carries immediate meaning:  
  * **Emerald (`#10B981`):** Completed tasks, earned coins (`+15 Coins`), active safety guardrails, `MCP Connected`.  
  * **Amber (`#F59E0B`):** Attention states, active spoken-word Read-Aloud highlight, remaining time warnings (`38m left`), paused/locked states.  
  * **Crimson (`#EF4444`):** Explicit pause/stop controls (`Pause AI`, `Block`) and critical battery (`<= 10%`).  
* **High-Confidence Direct Manipulation:** Preserve large, trackpad-friendly hit targets (`>= 44px`), physical keyboard shortcut coaching (`Cmd+S Save`, `Cmd+Z Undo`, `Cmd+Space`), and crisp 4-state press physics, expressed through precision matte-glass keycaps and wide horizontal pill-track sliders (`Sound`, `Display`, `Keyboard`).  
* **Quiet, Curiosity-First Intelligence (`Ask Sparky`):** Replace spinning sticker halos with a calm luminous geometric ring, generous negative space, high-legibility geometric sans-serif Q\&A typography, understated follow-up chips, and a wide waveform dictation bar.  
* **Daylight Ivory Paper Where Reading & Writing Happen:** Pair dark-glass window chrome with a warm, high-contrast ivory page (`#FAF7F0` background, `#18181B` ink) inside `Story Writer` and reading surfaces so emerging readers get effortless black-on-cream contrast without eye strain.

## **Design Token Baseline (`themes.css` & `tactile.css`)**

| Design Token | Value | Scope & Architectural Intent |
| :---- | :---- | :---- |
| `--xplore-canvas-bg` | `#0E1117` | Root desktop substrate |
| `--xplore-surface-glass` | `rgba(20, 25, 34, 0.82)` | Dock, Menu Bar, inactive chrome |
| `--xplore-surface-elevated` | `rgba(28, 35, 48, 0.90)` | Active dialogs, popovers, menus |
| `--xplore-border-hairline` | `rgba(255, 255, 255, 0.11)` | 1px precision separation lines |
| `--xplore-paper-ivory` | `#FAF7F0` | Content reading & writing surfaces |
| `--xplore-paper-ink` | `#18181B` | High-contrast literacy typography |
| `--xplore-text-primary` | `#F3F4F6` | System UI primary typography |
| `--xplore-text-muted` | `#9CA3AF` | Secondary telemetry and labels |
| `--xplore-semantic-ok` | `#10B981` | Positive states and completions |
| `--xplore-semantic-warn` | `#F59E0B` | System attention and highlights |
| `--xplore-semantic-stop` | `#EF4444` | Hard boundaries and battery low |

# **2\. Cloud UI Mockup Artifacts (`XploreOS/UI Mocks`)**

* [14\_XploreOS\_xAI\_Calm\_Desktop\_and\_Ask\_Sparky.jpg](https://drive.google.com/file/d/13OKTdPkMc0MKQ6-mELxquDpxGkHB7vSs/view?usp=drivesdk) — Calm obsidian-glass desktop, top telemetry pills (`Today 2/4`, `42 Coins`, `38m`), collapsible left Today drawer with flat-vector Tumble badge, right-aligned clean folders, translucent Dock, and centered `Ask Sparky` curiosity window.  
* [15\_XploreOS\_xAI\_Apps\_and\_Avionics\_Control\_Center.jpg](https://drive.google.com/file/d/1nIsCNYblAsv7DvufN3i7-f0BxdRcwPFS/view?usp=drivesdk) — Unified `Apps` window with segmented filters (`All`, `Learn`, `Create`, `Play`) and Crew-Dragon-inspired `Control Center` popover with wide pill-track sliders (`Sound`, `Display`, `Keyboard`, `Night Warmth`).  
* [16\_XploreOS\_xAI\_MultiWindow\_Literacy\_Studio.jpg](https://drive.google.com/file/d/1mc0CFD61e-Yt9WGoIIcWXUPfmH5dJtSm/view?usp=drivesdk) — Real spatial desktop multi-window literacy: `Story Writer` (warm ivory lined paper, `Cmd+S` / `Cmd+Z` matte keycaps, amber Read-Aloud sentence highlight) receiving a dragged `.png` drawing from `Finder — My Art`, alongside `Clubhouse Mail`.  
* [17\_XploreOS\_xAI\_Parent\_Telemetry\_Console\_8443.jpg](https://drive.google.com/file/d/12xtuzs487qKPuZ3pCYdlkULi77piZvDJ/view?usp=drivesdk) — Dark-glass bento `XploreOS Parent Console (:8443)` with live device telemetry header, `Ask Sparky` guardrails and live transcript audit, Earned Play Ledger with `Resume Paused App (SIGCONT)`, `.ZIP` HTML5 dropzone, and CDR Mail Quarantine.

# **3\. Core OS Unification & Architectural Requirements**

## **A. Eliminate the Split-World Wayland vs. DOM Seam**

* **Persistent System Layer Chrome (`wlr-layer-shell` / Sway IPC):** Ensure the Top Menu Bar, Hardware OSD (volume, brightness, keyboard backlight, dictation waveform), and Time-Up Lock Curtain remain accessible and deterministically layered even when native Flatpaks (`Tux Paint`, `GCompris`), `gamescope` retro titles, or `webapp-runner` windows are focused.  
* **Unified Window & App Lifecycle:** Track both built-in `MacWindow` apps and external Sway Wayland surfaces in one unified running-app registry (Dock running indicators, `Cmd+Tab` app switcher, deterministic focus return on `SIGSTOP` freeze or `F12` Home key).  
* **Desktop Windowing Polish:** Implement real 8-edge/corner resizing, window snapping, z-index focus management, right-click context menus (*New Folder*, *Rename*, *Duplicate*, *Quick Look*, *Move to Trash*), desktop rubber-band selection, keyboard arrow navigation, and custom dark-glass scrollbars.

## **B. Collapse Competing Home-Screen Launchers & Fix Runtime Bugs**

* **One Desktop, Not Five Portals:** Remove overlapping portal widgets from the root desktop. Present one clean spatial desktop (`Xplore HD`, `My Stories`, `My Art`, `Games`), one collapsible left `Today` checklist drawer, and one unified `Apps` launcher (absorbing curriculum worlds cleanly without nested launcher confusion).  
* **Fix Fallback Kiosk Asset Resolution:** Update `xploreos-shell-fallback.sh` to load from `http://127.0.0.1:4000/shell/` (served by `xploreos-agent`) rather than `file:///usr/share/xploreos/shell-dist/index.html`, fixing broken root-relative `/assets/...` and `/games/guides/...` paths.  
* **60fps Retina Graphics & Dynamic 13"/15" Scaling:** Remove continuous infinite multi-drop-shadow CSS keyframe loops that bog down 2015 Intel `i915` rendering, validate WebKitGTK/Wayland GPU flags, and dynamically detect active Sway output dimensions (`2560x1600` on 13" vs. `2880x1800` on 15") in `retro-runner.sh` instead of hardcoding `2560x1600`.  
* **Per-Child POSIX Filesystem & Flatpak Art Sync:** Namespace `Desk/` and game saves per active child profile (`/var/home/kid/profiles/<childId>/Desk/` symlinked or bind-mounted on profile switch) and bind-mount/watch Tux Paint's saved drawings directly into `Desk/My Art/` via `inotify` so saved art appears in `XploreFinder` immediately.  
* **Fix Double-TTS Bug (`xploreos-sdk.js`) & Cohesive Audio:** Return immediately after `window.parent.postMessage({ type: 'XPLOREOS_SPEAK', text: line }, '*')` when running inside the shell (`!alone`) so browser `speechSynthesis` never double-speaks over `piper-tts` / ElevenLabs clips. Use ElevenLabs for missing UI voiceovers and subtle instrumentation sound effects.

## **C. Walled-Garden Exploration Philosophy (Minimal Internal Friction)**

* Because kernel `nftables` (`xploreos_wall`), `keyd`, `xdg-open-sinkhole`, and read-only `/usr` enforce a hard outer boundary, minimize internal locks inside the OS.  
* Kids can freely explore `Finder`, create folders/files, customize wallpapers/themes/guides, adjust sound/brightness/night-warmth, inspect system telemetry ("About This Mac / XploreOS"), use `Story Writer`, `Tux Paint`, `Ask Sparky`, and all learning/creation tools without friction.  
* Reserve gates strictly for:  
  1. Parent Admin PIN / system network credentials.  
  2. CDR quarantine of unverified external mail.  
  3. Optional parent-configured Play-tier budget—with a 1-click **"Free Explore Mode"** toggle in the Parent Console that removes all Play-tier padlocks and timers whenever desired.

## **D. Rework AI Companion to `grok-bot-cli` (`https://github.com/ScriptedAlchemy/grok-bot-cli`)**

* Refactor `packages/xploreos-agent`'s GrokBot service to wrap and invoke `grok-bot-cli` (`https://github.com/ScriptedAlchemy/grok-bot-cli`) as a managed subprocess/adapter running in the privileged `xploreos-agent` network context (keeping `UID 1000` `kid` strictly air-gapped).  
* Enforce kid-safe system instructions, PII redaction, external URL stripping, age-tier tone adaptation, streaming responses to `GrokbotPal.tsx` (`Ask Sparky`), and full SQLite transcript logging \+ instant kill-switch control from `:8443`.

## **E. System-Wide "Handy"-Style Speech-to-Text (`Right Cmd` Default Hotkey)**

* Build an OS-wide push-to-talk / toggle Speech-to-Text service modeled after Handy, bound by default to **`Right Command` (`KEY_RIGHTMETA`)**.  
* Capture global `Right Cmd` press/release at the `evdev` / Sway / daemon layer so dictation works everywhere—inside `Story Writer`, `Ask Sparky`, `Clubhouse Mail`, `Quick Find`, and external Wayland/XWayland apps (injecting transcribed text cleanly into the focused input or Wayland virtual keyboard).  
* Display a minimal, non-stealing dark-glass waveform pill HUD while listening/transcribing, backed by fast local offline STT (Whisper.cpp / Moonshine / Parakeet on CPU) or daemon-managed fallback, with parent hotkey configuration in `:8443`.

## **F. Parent Console (`:8443`) Absolute Lock Override & Optional Tailscale Integration**

* **Master Override Controls:** Guarantee and test that the Parent Console (`:8443`) and MCP tools can override or clear *every* lock state on the machine in real time: unfreeze `SIGSTOP` processes (`SIGCONT`), dismiss `TimeUpOverlay`, unlock any or all Play-tier apps, enable "Free Explore Mode", grant bonus time/coins, and clear PIN lockouts.  
* **Optional Tailscale Integration:** Add a clean **Tailscale Remote Access** card in the Parent Console (`:8443`) allowing parents to enable/disable `tailscaled`, authenticate via auth key or interactive login link, view live Tailnet status/IP/MagicDNS hostname (`https://<tailnet-name>:8443`), and auto-provision the self-signed TLS certificate SANs for the Tailscale IP and MagicDNS domain—while keeping `nftables` rules blocking `UID kid` from initiating any outbound Tailnet connections.

