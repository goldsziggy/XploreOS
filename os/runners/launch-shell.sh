#!/usr/bin/env bash
set -euo pipefail

LOG_FILE="/tmp/xploreos-shell.log"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -f "${SCRIPT_DIR}/shell.env" ]]; then
  # shellcheck disable=SC1091
  source "${SCRIPT_DIR}/shell.env" || true
fi
if [[ -r /etc/xploreos/shell.env ]]; then
  # Allow admin override in mutable /etc over immutable /usr/libexec/xploreos/shell.env
  # shellcheck disable=SC1091
  source /etc/xploreos/shell.env || true
fi
# Wait for xploreos-agent loopback (:4000) while Sway swaybg holds the XploreOS
# #0E1117 boot splash on screen so Chromium/Tauri never lands on ERR_CONNECTION_REFUSED
# and xploreos-shell-fallback.sh always resolves /api/kid/tls-spki cleanly.
if command -v curl >/dev/null 2>&1; then
  for _ in $(seq 1 200); do
    if curl -fsS --connect-timeout 1 -m 1 http://127.0.0.1:4000/api/kid/controls >/dev/null 2>&1; then
      break
    fi
    sleep 0.15
  done
fi

# Keep zero-copy DMA-BUF compositing on Intel i915/iris Wayland; only disable DMABUF
# when explicitly requested or when NVIDIA/nouveau kernel modules are loaded.
if [[ "${XPLOREOS_DISABLE_DMABUF:-0}" == "1" || -d /sys/module/nvidia || -d /sys/module/nouveau ]]; then
  export WEBKIT_DISABLE_DMABUF_RENDERER=1
else
  unset WEBKIT_DISABLE_DMABUF_RENDERER || true
fi

resolve_shell_bin() {
  if [[ -x /usr/local/bin/xploreos-shell ]]; then
    echo "/usr/local/bin/xploreos-shell"
  elif [[ -x /usr/bin/xploreos-shell ]]; then
    echo "/usr/bin/xploreos-shell"
  else
    echo ""
  fi
}

sway_alive() {
  [[ -n "${SWAYSOCK:-}" && -S "${SWAYSOCK}" ]]
}

CHILD_PID=""
STOPPING=0

cleanup() {
  STOPPING=1
  if [[ -n "${CHILD_PID}" ]] && kill -0 "${CHILD_PID}" 2>/dev/null; then
    kill "${CHILD_PID}" 2>/dev/null || true
    wait "${CHILD_PID}" 2>/dev/null || true
  fi
  exit 0
}
trap cleanup TERM INT HUP

# Clean any stray orphaned shell Chromium processes from prior sessions so SingletonLock never contends
pkill -u "$(id -un)" -f 'xploreos-shell-chromium' 2>/dev/null || true

USE_FALLBACK="${XPLOREOS_PREFER_WEB_SHELL:-0}"
RAPID_CRASHES=0

while (( STOPPING == 0 )); do
  START_TS="$(date +%s)"
  SHELL_BIN="$(resolve_shell_bin)"

  if [[ "${USE_FALLBACK}" == "0" ]] && [[ -n "${SHELL_BIN}" ]]; then
    echo "[xploreos] Launching native shell: ${SHELL_BIN}" >>"${LOG_FILE}"
    "${SHELL_BIN}" >>"${LOG_FILE}" 2>&1 &
    CHILD_PID=$!
  else
    echo "[xploreos] Launching Wayland web shell (${SCRIPT_DIR}/xploreos-shell-fallback.sh)" >>"${LOG_FILE}"
    "${SCRIPT_DIR}/xploreos-shell-fallback.sh" >>"${LOG_FILE}" 2>&1 &
    CHILD_PID=$!
  fi

  set +e
  wait "${CHILD_PID}"
  EXIT_CODE=$?
  set -e
  CHILD_PID=""

  if (( STOPPING == 1 )) || ! sway_alive; then
    exit 0
  fi

  ELAPSED=$(( $(date +%s) - START_TS ))
  echo "[xploreos] Shell exited (code=${EXIT_CODE}, uptime=${ELAPSED}s)" >>"${LOG_FILE}"

  if (( USE_FALLBACK == 0 )); then
    if (( ELAPSED < 10 )); then
      RAPID_CRASHES=$(( RAPID_CRASHES + 1 ))
    else
      RAPID_CRASHES=0
    fi
    if (( RAPID_CRASHES >= 3 )); then
      echo "[xploreos] Native shell crashed ${RAPID_CRASHES} times rapidly; switching to Chromium fallback" >>"${LOG_FILE}"
      USE_FALLBACK=1
    fi
  fi

  sleep 0.5
done
