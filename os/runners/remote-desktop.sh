#!/usr/bin/env bash
set -euo pipefail

# Optional XploreOS Remote Desktop View helper (localhost-only WayVNC + grim screenshot).
# Installed packages are gated behind build arg INSTALL_REMOTE_DESKTOP=1 (off by default).
# Usage (as root / sudo over SSH):
#   remote-desktop.sh status
#   remote-desktop.sh screenshot [/tmp/xploreos-screen.png]
#   remote-desktop.sh start [5900]
#   remote-desktop.sh stop

ACTION="${1:-status}"
ARG2="${2:-}"

resolve_kid_uid() {
  id -u kid 2>/dev/null || echo ""
}

resolve_sway_env() {
  local uid="$1"
  local sock=""
  local disp=""
  if [[ -n "${uid}" && -d "/run/user/${uid}" ]]; then
    sock="$(ls -t "/run/user/${uid}"/sway-ipc.*.sock 2>/dev/null | head -n 1 || true)"
    disp="$(ls -t "/run/user/${uid}"/wayland-* 2>/dev/null | grep -v '\.lock$' | head -n 1 || true)"
    if [[ -n "${disp}" ]]; then
      disp="$(basename "${disp}")"
    fi
  fi
  echo "${sock}|${disp}"
}

KID_UID="$(resolve_kid_uid)"
ENV_PAIR="$(resolve_sway_env "${KID_UID}")"
SWAYSOCK="${ENV_PAIR%%|*}"
WAYLAND_DISPLAY="${ENV_PAIR##*|}"

case "${ACTION}" in
  status)
    echo "=== Remote Desktop Capability ==="
    if command -v wayvnc >/dev/null 2>&1; then
      echo "wayvnc: installed ($(command -v wayvnc))"
    else
      echo "wayvnc: NOT installed (rebuild image with INSTALL_REMOTE_DESKTOP=1)"
    fi
    if command -v grim >/dev/null 2>&1; then
      echo "grim:   installed ($(command -v grim))"
    else
      echo "grim:   NOT installed (rebuild image with INSTALL_REMOTE_DESKTOP=1)"
    fi
    echo "kid_uid: ${KID_UID:-missing}"
    echo "SWAYSOCK: ${SWAYSOCK:-unset}"
    echo "WAYLAND_DISPLAY: ${WAYLAND_DISPLAY:-unset}"
    if pgrep -x wayvnc >/dev/null 2>&1; then
      echo "wayvnc_running: yes"
      ps -ef | grep -E '[w]ayvnc' || true
    else
      echo "wayvnc_running: no"
    fi
    if [[ -n "${SWAYSOCK}" ]]; then
      echo "=== Active Outputs ==="
      runuser -u kid -- env SWAYSOCK="${SWAYSOCK}" swaymsg -t get_outputs 2>/dev/null \
        | grep -E '"name"|"width"|"height"|"scale"' | head -n 12 || true
    fi
    ;;

  screenshot)
    OUT_PATH="${ARG2:-/tmp/xploreos-screen.png}"
    if ! command -v grim >/dev/null 2>&1; then
      echo "ERROR: grim is not installed. Rebuild the image with INSTALL_REMOTE_DESKTOP=1." >&2
      exit 1
    fi
    if [[ -z "${KID_UID}" || -z "${WAYLAND_DISPLAY}" ]]; then
      echo "ERROR: No active kid Wayland session found." >&2
      exit 1
    fi
    runuser -u kid -- env \
      XDG_RUNTIME_DIR="/run/user/${KID_UID}" \
      WAYLAND_DISPLAY="${WAYLAND_DISPLAY}" \
      SWAYSOCK="${SWAYSOCK}" \
      grim "${OUT_PATH}"
    chmod 0644 "${OUT_PATH}"
    echo "SCREENSHOT_SAVED=${OUT_PATH}"
    ;;

  start)
    PORT="${ARG2:-5900}"
    if ! [[ "${PORT}" =~ ^[0-9]+$ ]] || (( PORT < 1024 || PORT > 65535 )); then
      echo "ERROR: Invalid port '${PORT}'. Choose 1024-65535." >&2
      exit 1
    fi
    if ! command -v wayvnc >/dev/null 2>&1; then
      echo "ERROR: wayvnc is not installed. Rebuild the image with INSTALL_REMOTE_DESKTOP=1." >&2
      exit 1
    fi
    if [[ -z "${KID_UID}" || -z "${WAYLAND_DISPLAY}" ]]; then
      echo "ERROR: No active kid Wayland session found." >&2
      exit 1
    fi
    if pgrep -x wayvnc >/dev/null 2>&1; then
      echo "wayvnc is already running."
      exit 0
    fi
    # Bind strictly to 127.0.0.1 so VNC is only reachable over an SSH tunnel (never exposed on LAN).
    rm -f /tmp/xploreos-wayvnc.log
    nohup runuser -u kid -- env \
      XDG_RUNTIME_DIR="/run/user/${KID_UID}" \
      WAYLAND_DISPLAY="${WAYLAND_DISPLAY}" \
      SWAYSOCK="${SWAYSOCK}" \
      wayvnc 127.0.0.1 "${PORT}" >/tmp/xploreos-wayvnc.log 2>&1 </dev/null &
    sleep 1
    if pgrep -x wayvnc >/dev/null 2>&1; then
      echo "WAYVNC_LISTENING=127.0.0.1:${PORT}"
      echo "Connect via SSH tunnel: ssh -N -L ${PORT}:127.0.0.1:${PORT} parentadmin@<MAC_IP>"
    else
      echo "ERROR: wayvnc failed to start. Log:" >&2
      cat /tmp/xploreos-wayvnc.log 2>&1 || true
      exit 1
    fi
    ;;

  stop)
    if pkill -x wayvnc 2>/dev/null; then
      echo "WAYVNC_STOPPED"
    else
      echo "wayvnc was not running."
    fi
    ;;

  *)
    echo "Usage: $0 {status|screenshot [path]|start [port]|stop}" >&2
    exit 1
    ;;
esac
