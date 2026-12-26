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
APP_SLUG="$2"
PROFILE_ID="${3:-${XPLOREOS_PROFILE_ID:-default}}"

if ! [[ "${PROFILE_ID}" =~ ^[a-zA-Z0-9_-]{1,64}$ ]]; then
  PROFILE_ID="default"
fi
if ! [[ "${APP_SLUG}" =~ ^[a-zA-Z0-9._-]{1,64}$ ]]; then
  APP_SLUG="webapp"
fi

export HOME="${HOME:-/var/home/kid}"
PROFILE_DIR="${XDG_CACHE_HOME:-${HOME}/.cache}/xploreos-webapps/${APP_SLUG}"
mkdir -p "${PROFILE_DIR}"
CHROMIUM_BIN="$(command -v chromium-browser || command -v chromium)"
exec "${CHROMIUM_BIN}" \
  --ozone-platform=wayland \
  --disk-cache-size=33554432 \
  --media-cache-size=16777216 \
  --ignore-gpu-blocklist \
  --enable-gpu-rasterization \
  --enable-zero-copy \
  --disable-features=LensOverlay,Translate,BackForwardCache,OverscrollHistoryNavigation,GlobalMediaControls,MediaRouter \
  --disable-extensions \
  --disable-sync \
  --disable-translate \
  --disable-notifications \
  --disable-session-crashed-bubble \
  --no-default-browser-check \
  --class="xploreos-webapp-${APP_SLUG}" \
  --user-data-dir="${PROFILE_DIR}" \
  --app="${APP_URL}" \
  --no-first-run \
  --disable-pinch \
  --overscroll-history-navigation=0
