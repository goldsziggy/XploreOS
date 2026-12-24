#!/usr/bin/env bash
set -euo pipefail

# Ensure own process group for deterministic SIGSTOP/SIGCONT lifecycle management
if command -v setsid >/dev/null 2>&1; then
  CUR_PGID="$(ps -o pgid= -p $$ 2>/dev/null | tr -d ' ' || true)"
  if [[ -n "${CUR_PGID}" && "${CUR_PGID}" != "$$" ]]; then
    exec setsid "$0" "$@"
  fi
fi

APP_URL="$1"
SLUG="$2"
PROFILE_ID="${3:-${XPLOREOS_PROFILE_ID:-default}}"

if ! [[ "${PROFILE_ID}" =~ ^[a-zA-Z0-9_-]{1,64}$ ]]; then
  PROFILE_ID="default"
fi

PROFILE_DIR="/tmp/xploreos-webprofile-${PROFILE_ID}-${SLUG}"
mkdir -p "${PROFILE_DIR}"
CHROMIUM_BIN="$(command -v chromium-browser || command -v chromium)"
exec "${CHROMIUM_BIN}" \
  --ozone-platform=wayland \
  --disable-features=LensOverlay,Translate,BackForwardCache,OverscrollHistoryNavigation,GlobalMediaControls,MediaRouter \
  --disable-extensions \
  --disable-sync \
  --disable-translate \
  --disable-notifications \
  --disable-session-crashed-bubble \
  --no-default-browser-check \
  --class="xploreos-webapp-${SLUG}" \
  --user-data-dir="${PROFILE_DIR}" \
  --app="${APP_URL}" \
  --no-first-run \
  --disable-pinch \
  --overscroll-history-navigation=0
