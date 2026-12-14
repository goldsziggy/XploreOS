#!/usr/bin/env bash
set -euo pipefail
APP_URL="$1"
SLUG="$2"
PROFILE_DIR="/tmp/xploreos-webprofile-${SLUG}"
mkdir -p "${PROFILE_DIR}"
CHROMIUM_BIN="$(command -v chromium-browser || command -v chromium)"
exec "${CHROMIUM_BIN}" --user-data-dir="${PROFILE_DIR}" --app="${APP_URL}" --kiosk --no-first-run --disable-pinch --overscroll-history-navigation=0
