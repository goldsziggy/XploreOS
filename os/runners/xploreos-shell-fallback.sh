#!/usr/bin/env bash
set -euo pipefail

# Fallback kiosk launcher if the native Tauri binary is unavailable during bringup
PROFILE_DIR="/tmp/xploreos-shell-fallback"
mkdir -p "${PROFILE_DIR}"
CHROMIUM_BIN="$(command -v chromium-browser || command -v chromium)"
exec "${CHROMIUM_BIN}" \
  --ozone-platform=wayland \
  --user-data-dir="${PROFILE_DIR}" \
  --app="file:///usr/share/xploreos/shell-dist/index.html" \
  --kiosk \
  --no-first-run \
  --disable-pinch \
  --overscroll-history-navigation=0
