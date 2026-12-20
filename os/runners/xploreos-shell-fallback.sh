#!/usr/bin/env bash
set -euo pipefail

# Fallback kiosk launcher if the native Tauri binary is unavailable during bringup.
# Loads from xploreos-agent loopback HTTP so root-relative /assets/* and /games/* paths
# resolve cleanly and comply with the managed Chromium URLAllowlist policy.
SHELL_URL="${XPLOREOS_SHELL_URL:-http://127.0.0.1:4000/}"
PROFILE_DIR="/tmp/xploreos-shell-fallback"
mkdir -p "${PROFILE_DIR}"
CHROMIUM_BIN="$(command -v chromium-browser || command -v chromium)"
exec "${CHROMIUM_BIN}" \
  --ozone-platform=wayland \
  --class=xploreos-shell \
  --user-data-dir="${PROFILE_DIR}" \
  --app="${SHELL_URL}" \
  --kiosk \
  --no-first-run \
  --disable-pinch \
  --overscroll-history-navigation=0
