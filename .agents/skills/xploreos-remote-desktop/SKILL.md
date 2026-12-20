---
name: xploreos-remote-desktop
description: View or capture the live XploreOS Sway/Wayland screen on a 2015 MacBook Pro over SSH using the optional Remote Desktop view package (wayvnc + grim). Use when visually debugging boot issues, fullscreen sizing, HiDPI scaling, UI layout, or hotkeys on real Mac hardware.
---

# XploreOS Remote Desktop View (Optional)

XploreOS supports an **optional, localhost-only** Wayland Remote Desktop view (`wayvnc` + `grim`) for visually inspecting the live `kid` Sway desktop on real MacBook Pro hardware.

- **Off by default:** `INSTALL_REMOTE_DESKTOP=0` in `os/Containerfile` and `install_remote_desktop: false` in `.github/workflows/build-xploreos-os.yml`. Production kid appliances do **not** include VNC/screenshot tooling unless explicitly opted in.
- **Security model:** `wayvnc` is **never** auto-started on boot and always binds strictly to **`127.0.0.1:5900`**. Always access it through an SSH tunnel and stop it when finished.
- **Helper script:** `/usr/local/libexec/xploreos/remote-desktop.sh` (`os/runners/remote-desktop.sh`).

## 1. Check Whether It Is Installed

Over SSH as `parentadmin`:

```bash
ssh parentadmin@<MAC_IP> "sudo /usr/local/libexec/xploreos/remote-desktop.sh status"
```

This prints:
- Whether `wayvnc` and `grim` are installed
- The resolved `kid` UID, `SWAYSOCK`, and `WAYLAND_DISPLAY`
- Whether `wayvnc` is currently running
- Active Sway outputs (`width`, `height`, `scale`)

## 2. Capture a Single Screenshot (Preferred for Agents)

```bash
ssh parentadmin@<MAC_IP> "sudo /usr/local/libexec/xploreos/remote-desktop.sh screenshot /tmp/xploreos-screen.png"
scp parentadmin@<MAC_IP>:/tmp/xploreos-screen.png ./xploreos-screen.png
```

Inspect the saved PNG directly to verify layout, HiDPI scaling, fullscreen bounds, overlays, OSDs, or error dialogs.

## 3. Open a Live VNC View (Over SSH Tunnel)

1. Start `wayvnc` on localhost only:
   ```bash
   ssh parentadmin@<MAC_IP> "sudo /usr/local/libexec/xploreos/remote-desktop.sh start 5900"
   ```
2. Forward port `5900` over SSH from your workstation:
   ```bash
   ssh -N -L 5900:127.0.0.1:5900 parentadmin@<MAC_IP>
   ```
3. Point any VNC viewer (or Screen Sharing on macOS via `vnc://127.0.0.1:5900`) at `127.0.0.1:5900`.
4. **Always stop `wayvnc` when done:**
   ```bash
   ssh parentadmin@<MAC_IP> "sudo /usr/local/libexec/xploreos/remote-desktop.sh stop"
   ```

## 4. Fallback When `INSTALL_REMOTE_DESKTOP` Was Not Enabled

Even on a default production image (`INSTALL_REMOTE_DESKTOP=0`), you can still inspect window state and geometry over SSH via Sway IPC:

```bash
# Find active kid Sway IPC socket
KID_UID="$(id -u kid)"
SWAYSOCK="$(ls -t /run/user/${KID_UID}/sway-ipc.*.sock | head -n 1)"

# Inspect output resolution/scale and window rects/geometry
sudo runuser -u kid -- env SWAYSOCK="${SWAYSOCK}" swaymsg -t get_outputs
sudo runuser -u kid -- env SWAYSOCK="${SWAYSOCK}" swaymsg -t get_tree
```

## 5. How to Build an Image With Remote Desktop Enabled

- **GitHub Actions (`workflow_dispatch`):** Run *Build XploreOS bootc Image & 2015 MacBook Pro USB ISO* manually and check **`install_remote_desktop`**.
  ```bash
  gh workflow run build-xploreos-os.yml --repo goldsziggy/XploreOS -f install_remote_desktop=true
  ```
- **Local Podman build:**
  ```bash
  podman build -f os/Containerfile \
    --build-arg INSTALL_REMOTE_DESKTOP=1 \
    --build-arg AGENT_DIR=build/xploreos-agent \
    --build-arg SHELL_BIN=packages/xploreos-shell/src-tauri/target/release/xploreos-shell \
    -t ghcr.io/<owner>/xploreos:rd-debug .
  ```
- Never expose `wayvnc` on `0.0.0.0` or add firewall rules allowing `kid` outbound VNC traffic.
