# **XploreOS: Master System Architecture & Kids-macOS UX Specification**

> [!IMPORTANT]
> **v0.3 Superseding Notice:** XploreOS v0.3 supersedes the v0.2 stitched-parchment / gold holographic visual theme, legacy Launchpad portal layout, and pre-unification shell notes below. See **[docs/SPEC-v0.3-xai-unification.md](SPEC-v0.3-xai-unification.md)** for the authoritative v0.3 specification covering the **SpaceX/xAI obsidian-glass design system**, **Wayland/Swaybar OS unification**, **`grok-bot-cli` Ask Sparky integration**, **Handy `Right Cmd` offline Speech-to-Text**, **Parent Console (`:8443`) Master Overrides**, and **Tailscale + dynamic TLS SANs**.

**Target User:** Ages 5–11 (`little`, `explorers`, and `adventurers` age tiers; Early Computer Literacy)  
**Target Hardware:** 2015 Retina MacBook Pro (`MacBookPro12,1` 13-inch / `MacBookPro11,4–11,5` 15-inch)  
**Architecture Paradigm:** Immutable Fedora 45 Atomic (bootc / Universal Blue) \+ Sway Wayland Jail \+ Obsidian-Glass Kids-macOS Shell (`@xploreos/shell`, Fedora 45 Wayland Chromium Ozone default with Tauri v2 fallback) \+ Node.js/TypeScript Control Daemon & MCP Server

# **1\. Executive Summary & Design Philosophy**

XploreOS transforms a dedicated 2015 Retina MacBook Pro into a tamper-proof, ad-free educational appliance grounded in three core pillars (updated in **[SPEC-v0.3-xai-unification.md](SPEC-v0.3-xai-unification.md)**):

* **90s Edutainment Charm:** Effortless execution of classic JumpStart CD-ROMs, Humongous Entertainment adventures, GCompris, Tux Paint, and sideloaded HTML5 learning apps.  
* **SpaceX/xAI Avionics Calm & Earned Play Economy (v0.3):** Subtractive matte-obsidian glass (`#0E1117`), `1px` hairlines, Color-by-Exception telemetry (`Emerald`, `Amber`, `Crimson`), daylight ivory paper (`#FAF7F0`) for reading/writing, and a "No Work, No Play" Magic Coin Piggy Bank loop with 1-click Parent **Free Explore Mode**.  
* **Authentic Kids-macOS Computer Literacy:** Real spatial desktop conventions—top context-aware Menu Bar, persistent Workspace 2+ Swaybar (`xploreos-swaybar.py`), top-left red/yellow/green traffic-light window controls with 8-edge resize and snapping, per-child POSIX `Desk` Finder, floating translucent Dock, `Cmd+Tab` unified app switching, `Right Cmd` global offline dictation, Command-key shortcuts (`Cmd+S`, `Cmd+Z`, `Cmd+Space`), `About This Mac · System Telemetry`, and a Story Writer word processor.

# **2\. Base OS & 2015 MacBook Pro Hardware Layer**

Instead of maintaining a fragile custom Linux ISO, XploreOS is defined declaratively as an OCI bootable container image (`Containerfile`) built on **Universal Blue (`ghcr.io/ublue-os/base-main:45-20261211`, Fedora 45 Atomic `bootc`)** via GitHub Actions (`ghcr.io/<owner>/xploreos:latest`). Tag `41` is no longer published. The date tag is pinned; `latest` and bare `45` float.

* **Immutable Root (`/usr`):** Mounted strictly read-only. A child cannot corrupt OS binaries or system configs. OS updates stage atomically in the background (`bootc upgrade`) with automatic GRUB rollback.  
* **Retina HiDPI & Classic 4:3 Scaling:** Wayland output runs at integer scale `2` (1280x800 logical on 13-inch 2560x1600; 1440x900 logical on 15-inch 2880x1800) for razor-sharp UI typography. Classic 640x480 games run inside `gamescope -f -W 2560 -H 1600 -w 640 -h 480 --scaler integer`.  
* **Broadcom BCM43602 Wi-Fi Stability:** Bake `/etc/modprobe.d/brcmfmac.conf` with `options brcmfmac feature_disable=0x82000` to prevent 5GHz roaming stalls after wake.  
* **Thermals, Power, Lid Sleep & GPU:** Enable `mbpfan`, `thermald`, and `upower` (`CriticalPowerAction=Suspend` at 5% via `/etc/UPower/UPower.conf`). Disable spurious `XHC1` and `LID0` wakeups and enforce `hid_apple.fnmode=1` (Mac media/brightness/keyboard-backlight/volume hotkeys by default) via `/etc/modprobe.d/hid_apple.conf` and `mbp2015-acpi.service`. Configure `logind` (`HandlePowerKey=suspend`, `HandleLidSwitch=suspend`). On 15-inch dual-GPU (`MacBookPro11,5`) units, disable the discrete Radeon GPU via kernel args to run cool on Intel Iris Pro (`i915`). Omit out-of-tree `facetimehd` webcam modules for hardware-level camera disablement.

# **3\. Walled Garden & Kernel-Level Containment**

* **Display & Session (`greetd` \-\> `Sway`):** Auto-logs into unprivileged child session UID `kid` (`1000`) running a locked Sway configuration owned by `root`. Sway IPC (`/run/user/1000/sway-ipc.*.sock`) gives `xploreos-agent` deterministic window focus tracking, fullscreen space switching, and `wlr-layer-shell` overlay banners.  
* **Input Escape Prevention (`keyd`):** Evdev remapping blocks `Ctrl+Alt+F1..F12` virtual terminal switching (`NAutoVTs=0` in `logind.conf`). Maps `F12` as a dedicated **Home / Desktop** key to switch cleanly back to the XploreOS desktop space.  
* **Kernel Network Air-Gap (`nftables`):** Rules in `/etc/nftables/xploreos-sandbox.nft` (`table inet xploreos_wall`) matching `meta skuid kid` drop 100% of direct outbound WAN/LAN traffic. The `kid` session can only reach `127.0.0.1:4000` (`xploreos-agent` loopback server and domain-allowlist proxy).  
* **`xdg-open` Sinkhole:** Replaces default browser/URI handlers (`/usr/libexec/xploreos/xdg-open-sinkhole.sh`) with a silent logger script so legacy CD-ROM "Visit Website" buttons never spawn an unguarded browser.  
* **Meltdown-Free `SIGSTOP` Freeze:** When daily time or play-block time expires, `xploreos-agent` fires 5-minute and 1-minute chimes, then sends `SIGSTOP` to freeze the active game intact in RAM behind a lock overlay—preserving unsaved progress until more coins are earned or parent bonus time is granted via MCP.

# **4\. Kids-macOS Desktop Environment (`xploreos-shell`)**

> *Updated for v0.3 — full layout & token details in [SPEC-v0.3-xai-unification.md](SPEC-v0.3-xai-unification.md).*

Built with **React \+ TypeScript** (`@xploreos/shell`, served over `http://127.0.0.1:4000/` in Wayland Chromium Ozone by default on Fedora 45 via `/usr/libexec/xploreos/shell.env`, with the native Tauri v2 `/usr/bin/xploreos-shell` binary selectable via `XPLOREOS_PREFER_WEB_SHELL=0`), the shell wraps the entire user workspace in calm, avionics-grade macOS conventions matching the physical MacBook Pro hardware:

* **Context-Aware Top Menu Bar & Persistent Native Swaybar:** Displays the `XploreOS` system menu (*About This Mac / Telemetry*, *Personalize...*, *Wi-Fi Setup*, *Sleep*, *Switch Explorer*, *Parent Mode*), active app menus (`Ask Sparky`, `Apps`, `Finder`, `Story Writer`, `Clubhouse Mail`), and right-side semantic telemetry pills (**`Today X/Y` progress pill**, **Coin Balance**, **Time Left / Free Explore**, **Quick Find**, **Control Center** with wide Crew-Dragon sliders, Battery, Clock). When native Wayland/Flatpak/`gamescope` apps run on Workspace 2+, `os/runners/xploreos-swaybar.py` keeps `Home (F12)`, Dictation status, Today progress, Coins, Time Left, Battery, and Clock persistently visible.  
* **Per-Child POSIX Finder & Cohesive Spatial Desktop:** Strictly jailed per child to `/var/home/kid/profiles/<childId>/Desk/` (`My Stories`, `My Art`, `School`, `Trash`) with live Tux Paint `inotify` art sync. Right-aligned desktop icons (`Xplore HD`, `My Stories`, `My Art`, `Games`), collapsible left `TODAY` checklist drawer, top-left Red/Yellow/Green traffic lights, 8-edge resize, double-click zoom, edge/half snapping, age-tier safe spawn corridors (`little` auto-collapses `TODAY` on `<= 1366px` viewports for wide workspaces), right-click context menus, rubber-band marquee selection, and `Spacebar` **Quick Look** previews.  
* **Floating Translucent Obsidian Dock & 30-Day Safe Trash:** Hover magnification, live running indicators across both built-in `MacWindow` apps and external Sway Wayland windows, unified `Cmd+Tab` switcher, and a vertical divider separating apps from `Trash` (backed by silent 30-day rolling snapshots in `/var/lib/xploreos/backups/`).  
* **Xplore Spotlight (`Cmd + Space` Quick Find) & Global `Right Cmd` Dictation:** Instant offline search across chrooted stories, artwork, and installed apps, plus OS-wide Handy-style `KEY_RIGHTMETA` offline Moonshine STT (`DictationHud.tsx`) injecting into any focused DOM or Wayland text field.  
* **Unified `Apps` Window & Trackpad Gestures:** Consolidates **All / Learn · +15 / Create / Play · 20** into a single dark-glass `MacWindow` with crisp 16:10 artwork cards (replacing the legacy v0.2 blurred parchment Launchpad portal). Four-finger horizontal swipe and `F12` switch cleanly between the desktop and fullscreen `gamescope`/Flatpak apps.

# **5\. Story Writer Word Processor**

Built inside `xploreos-shell` to teach keyboarding, file saving, and writing:

* **Lined Paper & Oversized Cursor:** High-contrast caret on wide-ruled paper with bold title formatting, font size boost (`A+`), rainbow text colors, and a **Stamps & Art** sidebar.  
* **Visual `Cmd` Shortcut Coaching:** Toolbar buttons show physical Mac shortcuts (`Cmd+S SAVE`, `Cmd+Z UNDO`). Pressing hardware shortcuts animates button depression with tactile audio feedback and opens a macOS titlebar Save Sheet for untitled files.  
* **Multi-Window Drag-and-Drop:** Supports dragging `.PNG` drawings saved from Tux Paint out of an overlapping `MY ART` Finder window (`text/xploreos-art-url`) directly onto the document canvas.  
* **Word-Highlighted `READ ALOUD`:** Streams sentences to local `piper-tts` while highlighting each spoken word in soft yellow—enabling auditory self-proofreading without discouraging red spellcheck squiggles.  
* **Anti-Mash Author Coin Milestone:** `xploreos-agent` scores unique space-separated phonetic tokens across 2–3+ sentences before minting the daily `+10 Coins` Story Author reward.

# **6\. "Earned Play" Coin Economy**

| Economy Tier | Example Apps | Coin Rule | Availability |
| :---- | :---- | :---- | :---- |
| **Learn** | Frankie's Lunchbox Lab, Spell-O-Matic, Bug Bot Clock, JumpStart 1st Grade, GCompris, Story Writer | Mints `+15 Coins` per 15 active minutes (or milestone events) up to daily cap | Always available outside bedtime |
| **Create** | Tux Paint, Xplore Finder, Clubhouse Mail | Neutral (`0` cost, `0` passive mint) | Available within daily screen budget |
| **Play** | Custard Pie Patrol\!, Space Racer, Pajama Sam, Arcade HTML5 games | Spends `20 Coins` per 15-minute session block | Padlocked until Piggy Bank \>= 20 Coins |

* **Anti-AFK Input Verification:** `xploreos-agent` pairs Sway IPC focused window tracking with `/dev/input` (`libinput`) event presence in 60-second buckets so an idle learning screen does not farm coins.  
* **WebApp Milestone Bridge:** Sideloaded HTML5 learning apps invoke `window.XploreOS.completeMilestone(slug, coins, label)` (`POST 127.0.0.1:4000/api/kid/milestone` \+ `XPLOREOS_MILESTONE` postMessage) for instant coin chimes, rate-limited per app manifest.

# **7\. Clubhouse Mail (Hyper-Sandboxed CDR Email Client)**

Relatives use standard Gmail/Apple Mail while the child session remains 100% air-gapped from raw email HTML, links, and unknown senders:

* **Daemon-Isolated IMAP/SMTP:** Only `xploreos-agent` (`imapflow` \+ `nodemailer`) accesses external mail servers using credentials in `/etc/xploreos/mail.env` (`0600`).  
* **Sender Allowlist & SPF/DKIM Gate:** Emails from unapproved addresses or failing SPF/DKIM authentication enter `quarantined` status in SQLite for parent review via Web UI or MCP.  
* **Hardened MIME & HTML Destruction (`postal-mime`):** Extracts plain text only, strips quoted reply chains, and replaces all URLs/domains with `[link hidden by Parent]`.  
* **Media Content Disarm & Reconstruction (CDR):** Drops PDFs, ZIPs, SVGs, and executables. Decodes image pixels via `sharp` into clean flat `.webp` files (stripping all EXIF/metadata) and transcodes audio attachments via `ffmpeg` into clean `.ogg` clips.  
* **Postcard Composer:** Kids tap an illustrated portrait (`Grandma`, `Dad`, `Mom`), type a note, attach artwork from `My Art`, or hold Push-to-Talk for a 30-second `.m4a` voice note (rate-limited to 3 outbound messages per contact per hour).

# **8\. Multi-Runtime App Engine**

All apps use a unified `/var/lib/xploreos/apps/<slug>/manifest.json` dispatched by `xploreos-agent`:

* **`retro-runner` (`/usr/libexec/xploreos/retro-runner.sh`):**  
  * *16-bit Win 3.1/95 JumpStart CDs:* `DOSBox-X` booting a stripped Win95/3.11 `.vhd` straight into the game `.exe` via `AUTOEXEC` inside `gamescope`.  
  * *32-bit Win98/XP Edutainment:* `Wine` (`win98` prefix with QuickTime/Indeo codecs) mounted read-only via `fuse-overlayfs` with isolated per-game writable save folders in `/var/home/kid/.local/share/xploreos-saves/<slug>/`.  
  * *Point-and-Click Classics:* Native `ScummVM` (`--fullscreen --no-console`).  
* **`webapp-runner` (`/usr/libexec/xploreos/webapp-runner.sh`):** Serves sideloaded `.zip` HTML5 apps locally from `127.0.0.1:4000/apps/<slug>/` or launches allowlisted remote apps in Chromium `--app` kiosk mode backed by `/etc/chromium/policies/managed/xploreos.json` (`URLBlocklist: ["*"]`, explicit `URLAllowlist`, DevTools disabled).  
* **`flatpak-runner` (`/usr/libexec/xploreos/flatpak-runner.sh`):** System Flatpaks (`org.kde.gcompris`, `org.tuxpaint.Tuxpaint`) locked down with `flatpak run --unshare=network`.

# **9\. Control Plane, SQLite Schema & MCP Server (`xploreos-agent`)**

Running on Fastify \+ Drizzle SQLite (`/var/lib/xploreos/xploreos.sqlite`) \+ `@modelcontextprotocol/sdk` (`xploreos-control-plane`) over LAN (`https://xploreos.local:8443`) and Tailscale:

* **Core Tables:** `apps`, `coin_ledger`, `mail_contacts`, `mail_messages`, `activity_sessions`, `system_policies`.  
* **MCP Resources:** `xploreos://device/status`, `xploreos://apps/catalog`, `xploreos://economy/piggybank`, `xploreos://mail/quarantine`, `xploreos://mail/contacts`, `xploreos://telemetry/summary`.  
* **MCP Tools:** `deploy_webapp`, `register_retro_game`, `set_app_visibility`, `configure_app_economy`, `adjust_piggybank_coins`, `adjust_screen_time`, `manage_mail_contact`, `moderate_quarantined_mail`, `send_parent_postcard`, `send_writing_prompt`, `send_screen_message`, `system_control`.

# **10\. Monorepo Layout**

* `os/Containerfile` — Fedora Atomic `bootc` OS definition for 2015 MacBook Pro  
* `os/etc/` — `keyd`, `nftables/xploreos-sandbox.nft`, `brcmfmac.conf`, `sway`, `greetd`, `chromium/policies/managed/xploreos.json`, `xploreos-agent.service`, and `mbp2015-acpi.service`  
* `os/runners/` — `retro-runner.sh`, `webapp-runner.sh`, `flatpak-runner.sh`, `xdg-open-sinkhole.sh`  
* `packages/shared/` (`@xploreos/shared`) — Unified TypeScript schemas (Zod manifests, IPC payloads, economy & mail types)  
* `packages/xploreos-agent/` (`@xploreos/agent`) — Root control daemon, Drizzle SQLite DB, CDR Mail service, Earned Play tracker, Parent REST/WS API, and Streamable HTTP MCP Server  
* `packages/xploreos-shell/` (`@xploreos/shell`) — Tauri v2 \+ React Kids-macOS Desktop, Menu Bar, Dock, Xplore Finder, Launchpad, Quick Find, Story Writer, and Clubhouse Mail UI  
* `packages/starter-games/` — Four bundled JumpStart-style offline HTML5 humor games  
* `packages/parent-dashboard/` (`@xploreos/parent-dashboard`) — React LAN/Tailscale management UI for sideloading, coin rewards, and mail moderation

# **11\. Tactile & Avionics Micro-Interaction System (v0.3)**

> *Superseded v0.2 gold-bevel/holographic card physics; see [SPEC-v0.3-xai-unification.md](SPEC-v0.3-xai-unification.md) for full v0.3 token tables.*

To deliver immediate physical feedback at a locked 60fps on 2015 Intel `i915` hardware without visual clutter or infinite CSS animations, every interactive surface in `xploreos-shell` (`.xploreos-*` in `tactile.css` & `themes.css`) implements a calm 4-state avionics interaction model (`idle`, `hover`, `active`, `focus-visible`) paired with subtle `-16 LUFS` ElevenLabs Opus cues (`sound-fx.ts` -> `public/assets/sfx/*.ogg`):

| UI Surface | Idle State | Hover / Focus State | Click / Active (Pressed) State | Audio Cue |
| :---- | :---- | :---- | :---- | :---- |
| **Floating Obsidian Dock Icons** | Translucent dark-slate glass tile (`44–54px` by age tier) with `1px` hairline border and running-app indicator dot | Crisp lift (`translateY(-6px) scale(1.09)`), subtle neighbor shift, elevated dark-glass tooltip pill | Tactile squash (`scale(0.94)`), focus/restore window or switch Sway workspace | Subtle hover tick (`hover-tick.ogg`); avionics detent (`press-detent.ogg`) |
| **Desktop Drive & Folder Icons** | Right-aligned matte-glass icons (`Xplore HD`, `My Stories`, `My Art`, `Games`) with high-contrast sans labels | Soft translucent glass plate highlight (`rgba(255,255,255,0.07)`) and hairline rim | Single-click cyan selection plate (supports rubber-band marquee & arrow-key nav); double-click opens window | Subtle hover tick; detent on open |
| **macOS Window Traffic Lights** | Clean Red, Yellow, and Green titlebar controls | Group-hover reveals `×`, `−`, and `+` glyphs across all 3 buttons simultaneously | Inset press feedback; triggers Close, Minimize-to-Dock, or Maximize/Restore | Window snap cue (`window-snap.ogg`) |
| **Toolbar Keycaps & Control Center Sliders** | Matte-glass shortcut keycaps (`⌘S Save`, `⌘Z Undo`) and wide Crew-Dragon horizontal pill sliders (`>= 44px` hit targets) | Brightened slate border and thumb scale | Physical keycap depression (`scale(0.97)`), synced to mouse click or hardware `Cmd+S` / `Cmd+Z` | Mechanical detent (`press-detent.ogg`) |
| **Unified `Apps` Artwork Cards** | Dark-slate card with crisp 16:10 cover artwork and semantic tier pill (Emerald `+15 Coins`, Cyan `Create`, Amber `20 Coins` lock) | Clean lift (`translateY(-3px)`) and brightened `1px` hairline border (zero continuous GPU-heavy sheen animations) | Tactile press (`scale(0.97)`); locked `play` cards rattle horizontally (`lockedRattle`) if balance `< 20` coins and Free Explore is off | Subtle hover tick; coin chime (`coin-chime.ogg`) on unlock/milestone |

# **12\. Bundled Starter "JumpStart-Style" Humor Games**

XploreOS ships with four offline, zero-dependency HTML5 games pre-registered in `xploreos-agent` and served from `/var/lib/xploreos/apps/<slug>/` (`http://127.0.0.1:4000/apps/<slug>/index.html`). All four games share the unified tactile hover/click icon physics, `XploreSFX` Web Audio slapstick sound effects, offline speech synthesis, and the `window.XploreOS.completeMilestone()` Earned Play bridge:

1. **Frankie's Lunchbox Lab (`lunchbox-lab` — `learn` tier, `+15 Coins`):** Inspired by JumpStart 1st Grade Cafeteria; teaches addition and mental math up to 20 with wobbling ceiling-bonk sandwich stacks and cartoon burp/chomp gags.  
2. **Professor Hoot's Silly Spell-O-Matic (`spell-o-matic` — `learn` tier, `+15 Coins`):** Inspired by JumpStart Phonics Workshop; teaches CVC/CVCE phonics and medial vowels with hilarious brass contraption misfires (barking hotdogs, tap-dancing pancake hats) and spoken read-aloud.  
3. **Sir Clanks-a-Lot's Clockwork Quest (`clockwork-bug-bot` — `learn` tier, `+15 Coins`):** Combines analog clock setting (`3:30`) with step-by-step arrow grid sequencing and mud-puddle spring-splat slapstick gags.  
4. **Custard Pie Patrol\! (`pie-patrol` — `play` tier, `20 Coins` per 15-minute block):** Fast 60fps keyboard/trackpad trampoline custard-pie arcade reward game validating the Earned Play unlock loop out of the box.

# **13\. Clubhouse Mail Window & XploreOS Parent Control Plane Web UI (`:8443`)**

## **A. Clubhouse Mail Kid Window (`packages/xploreos-shell/src/apps/ClubhouseMail.tsx`)**

* **Zero Free-Text Addressing:** Left sidebar renders approved gold-framed portrait cards (`Grandma`, `Dad`, `Mom`) synced from `GET http://127.0.0.1:4000/api/kid/mail`, updating the unread count badge on the XploreOS Dock.  
* **Sentence-Highlighted Read-Aloud & Quest Bounties:** Clicking `READ TO ME` highlights each sanitized plain-text sentence in warm yellow while speaking via offline TTS. Parent Quest postcards attach a `rewardCoins` bounty (`POST /api/kid/mail/:id/claim`) that mints coins into the Piggy Bank once claimed.  
* **Multimodal Kid Postcard Composer:** Combines a giant 1-click emoji sticker bar, `ADD MY ART` visual picker for drawings saved in `My Art/`, and a 30-second `HOLD TO TALK` push-to-talk voice note recorder. `xploreos-agent` enforces a 3-messages-per-contact-per-hour anti-spam throttle, holding excess bursts in `pending_parent_review`.

## **B. XploreOS Parent Control Plane SPA (`packages/parent-dashboard/` at `https://xploreos.local:8443`)**

* **Overview & Economy Controls:** Live Piggy Bank coin balance, 1-click `+15 Chore Bonus` / `+25 Reading Bonus` / `-10 Deduct` buttons with custom spoken TTS screen announcements, `SIGCONT` frozen game resume, and a **Quest Postcard / Story Prompt** sender with coin bounties.  
* **Drag-and-Drop App Sideloader:** Drag-and-drop `.zip` HTML5 bundle uploader (`POST /api/admin/apps/sideload-zip` unpacking offline to `/var/lib/xploreos/apps/<slug>/`), remote domain-allowlisted WebApp registrar (updating `/etc/chromium/policies/managed/xploreos.json`), and instant Launchpad shelf visibility toggles.  
* **CDR Quarantine Moderator:** Displays held inbound/outbound mail with raw sender address and stripped-HTML/link preview (`[link hidden by Parent]`), offering 1-click `Approve & Whitelist`, `Approve Once`, `Block`, and a `Simulate Inbound Email` CDR pipeline test button.

# **14\. GitHub Actions `bootc` Container & 2015 MacBook Pro USB Installer Pipeline**

5. **Workflow (`.github/workflows/build-xploreos-os.yml`):**  
   * **Job 1 (`build-bootc-container`):** Compiles `@xploreos/shared`, `@xploreos/parent-dashboard`, `@xploreos/agent`, and `@xploreos/shell`, builds `os/Containerfile` (`ghcr.io/ublue-os/base-main:45-20261211`, Fedora 45) via Podman, runs `bootc container lint`, and pushes `ghcr.io/<owner>/xploreos:latest`.  
   * **Job 2 (`build-macbook-usb-iso`):** Loads the built OCI image into rootful Podman storage, builds the Anaconda live environment from `os/iso/Containerfile` (`localhost/xploreos-installer:iso`), and invokes `ghcr.io/osbuild/image-builder-cli@sha256:f2e7b53ece78943f58afa15d6bae020f96643d7a51dce8e1bed2c463dbf094b8 build --in-vm --bootc-ref localhost/xploreos-installer:iso --bootc-installer-payload-ref <xploreos image> ... bootc-installer` (KVM via `/dev/kvm`) with `os/iso/config.toml` (`--bootc-default-fs ext4`) to publish `install.iso`. `bootc-image-builder:latest` rejects `--in-vm`, and `anaconda-iso` is refused for a bootc source. The pinned builder deploys `--bootc-ref` as the installer root instead of depsolving Anaconda RPMs, so the kids' image is only the payload. Hosted runners reject osbuild's Podman-store mount and `setgroups` while deploying the container, and image-builder cannot virtualize that build pipeline. The job publishes both images and runs image-builder inside its own KVM guest (`os/iso/launch-builder-vm.sh`), where those operations succeed. `bootc-image-builder:latest` rejects `--in-vm`, and `anaconda-iso` is refused for a bootc source.  
6. **2015 MacBook Pro Kickstart (`os/iso/config.toml`):**  
   * Injects `hid_apple.fnmode=1 intel_iommu=on` through the kickstart `bootloader --append` line (enabling native Mac top-row Brightness/Keyboard-Backlight/Volume hotkeys without holding `Fn`, plus a documented `radeon.modeset=0 amdgpu.modeset=0` toggle for dual-GPU 15-inch `MacBookPro11,5` units). `bootc-installer` rejects `customizations.kernel.append` when kickstart contents are set.  
   * Automates GPT \+ EFI System Partition layout (`clearpart --all --initlabel --disklabel=gpt`, `reqpart --add-boot`), locks direct root password console login, provisions air-gapped UID 1000 (`kid`) and `wheel` (`parentadmin`), and initializes `/var/home/kid/Desk` and `/var/lib/xploreos`.  
7. **macOS USB Flasher (`scripts/flash-xploreos-usb-macos.sh`):**  
   * Verifies target disk is an external physical USB device (refusing `disk0`/`disk1`), flashes `install.iso` via raw `/dev/rdiskN` (`bs=4m status=progress`), and prints **Option (`⌥`)** EFI Startup Manager boot steps for the 2015 Retina MacBook Pro.