# XploreOS v0.3 — Kids-macOS Appliance, SpaceX/xAI Obsidian UI, `grok-bot-cli` & Offline STT

**Target Hardware:** 2015 Retina MacBook Pro (`MacBookPro12,1` 13" / `MacBookPro11,4`–`11,5` 15") running immutable Fedora 45 Atomic (`bootc`) + Sway Wayland  
**Target Users:** Ages 5–11 (`little`, `explorers`, and `adventurers` age-tier scaling) learning authentic desktop computing inside a kernel-hardened walled garden  
**Design & Architecture Spec:** [docs/SPEC-v0.3-xai-unification.md](docs/SPEC-v0.3-xai-unification.md) (supersedes v0.2 visual sections in [docs/SPEC.md](docs/SPEC.md))

---

## What's New in v0.3

1. **SpaceX/xAI Obsidian-Glass Design Language (Zero Rocket Clichés):**
   - Matte-obsidian desktop canvas (`#0E1117`) with subtle warm/cool ambient gradients, `1px` translucent glass hairlines, and **Color by Exception** telemetry pills (Emerald `#10B981`, Amber `#F59E0B`, Crimson `#EF4444`).
   - High-confidence Crew-Dragon-style wide pill sliders in **Control Center** (`Sound`, `Display`, `Keyboard`, `Night Warmth`, Wi-Fi) and matte-glass keycaps (`⌘S Save`, `⌘Z Undo`) in **Story Writer**.
   - High-contrast **daylight ivory paper** (`#FAF7F0` paper, `#18181B` ink) inside Story Writer for reading/writing comfort, and live WebSocket hot-switching across `little`, `explorers`, and `adventurers` age tiers.
   - Normalized `-16 LUFS` ElevenLabs avionics UI cues (`packages/xploreos-shell/public/assets/sfx/`).

2. **OS & Wayland Compositor Unification:**
   - **Persistent Workspace 2+ Chrome:** `os/runners/xploreos-swaybar.py` renders an obsidian telemetry bar (`Home (F12)`, active app title, Dictation state, `Today X/Y`, Coins, Time Left / Free Explore, Battery, Clock) over native Wayland/Flatpak/`gamescope` apps.
   - **Unified Window & Process Lifecycle:** `SwayIpcService` tracks built-in `MacWindow` apps alongside external Sway windows with live Dock indicators, `Cmd+Tab` switching, `F12` Home return, and deterministic `SIGSTOP`/`SIGCONT` freeze/resume.
   - **Real Desktop Mechanics:** Single cohesive desktop (right-aligned spatial icons, collapsible left `TODAY` drawer, unified `Apps` launcher, floating Dock), 8-edge window resizing, titlebar double-click zoom, edge/half snapping, age-tier safe spawn corridors, right-click context menus, rubber-band marquee selection, and custom dark-glass scrollbars.
   - **Hardware & Runtime Polish:** Fedora 45 Wayland Chromium Ozone default (`/usr/libexec/xploreos/shell.env` -> `http://127.0.0.1:4000/` with `/usr/bin/xploreos-shell` selectable via `XPLOREOS_PREFER_WEB_SHELL=0`), dynamic 13"/15" `gamescope` resolution detection, per-child POSIX `Desk` isolation (`/var/home/kid/profiles/<childId>/Desk/`), live Tux Paint `inotify` sync into `Desk/My Art/`, `About This Mac · System Telemetry`, single-channel TTS arbitration, and near-zero idle CPU on Intel `i915`.

3. **`Ask Sparky` Powered by `grok-bot-cli`:**
   - Runs `grok-bot-cli` inside root-isolated `xploreos-agent` while `UID kid` remains 100% WAN-blocked by `nftables` (`table inet xploreos_wall`).
   - Supports age-calibrated system prompts, outbound PII redaction, markdown/URL stripping, streaming chunks to `GrokbotPal.tsx`, live SQLite audit logs on `:8443`, graceful offline preview fallback, and instant `SIGKILL` on **Pause AI**.

4. **Handy-Style Global Offline Speech-to-Text (`Right Cmd` Default):**
   - Non-blocking hot-plug Linux `evdev` listener captures `KEY_RIGHTMETA` (`Right Cmd` hold-to-talk + double-tap-to-latch) globally without colliding with `Left Cmd` shortcuts (`Cmd+S`, `Cmd+Z`, `Cmd+Space`, `Cmd+Tab`).
   - Runs fast local offline STT (`sherpa-onnx-offline` + Moonshine `tiny-en-int8`) on CPU with a floating obsidian waveform pill HUD (`DictationHud.tsx`) and injects text universally into Tauri/web DOM inputs (`DICTATION_TEXT` WS) and native Wayland windows (`wtype` / `/dev/uinput`).

5. **Parent Console (`https://xploreos.local:8443`) Master Overrides & Optional Tailscale:**
   - **Master Override Strip** (plus MCP `master_override` tool): 1-click **Free Explore Mode**, **Clear All Locks**, **Resume Paused App (`SIGCONT`)**, **Dismiss Time-Up**, **Override Bedtime**, **Unlock All Play**, **Clear PIN Lockout**, and live coin/time grants reflecting on the kid desktop in `< 300ms`.
   - **Optional Tailscale Remote Access:** Toggle `tailscale up` / `down`, authenticate via Auth Key or login URL, view Tailnet IP & MagicDNS HTTPS link, regenerate `:8443` TLS certs with dynamic LAN + Tailscale SANs, and verify the kernel `nftables` `kid` air-gap over `tailscale0`.

6. **Bundled Offline Starter Games & Sandboxed Clubhouse Mail:**
   - Offline starter games (`lunchbox-lab`, `spell-o-matic`, `clockwork-bug-bot`, `pie-patrol`, `keyboard-meadow`, `greenhollow`) bridged via `packages/starter-games/_sdk/xploreos-sdk.js`.
   - Hyper-sandboxed **Clubhouse Mail** with daemon-isolated IMAP/SMTP, allowlist + SPF/DKIM gating, plain-text/HTML stripping, and `sharp`/`ffmpeg` CDR.

---

## Development, Deployment & Cloud Sync

```powershell
# Build all workspace packages (@xploreos/shared, agent, shell, parent-dashboard)
pnpm -r build

# Run unit tests (add Git's openssl.exe to PATH on Windows)
$env:PATH = "C:\Program Files\Git\usr\bin;" + $env:PATH
pnpm test

# Deploy live overlay to 2015 MacBook Pro over SSH
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\deploy-live-mac.ps1
# Then on the Mac: sudo bash /tmp/install-live-mac.sh /tmp/xploreos-v03-live.tar.gz

# Sync clean git archive, docs, and repo mirror to Google Drive
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\sync-to-gdrive.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\rclone-mirror.ps1
```
