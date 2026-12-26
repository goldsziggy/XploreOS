#!/usr/bin/env bash
set -euo pipefail

# Fallback kiosk launcher if the native Tauri binary is unavailable during bringup.
# Loads from xploreos-agent loopback HTTP so root-relative /assets/* and /games/* paths
# resolve cleanly and comply with the managed Chromium URLAllowlist policy.
SHELL_URL="${XPLOREOS_SHELL_URL:-http://127.0.0.1:4000/}"
if [[ -n "${XPLOREOS_CHROMIUM_PROFILE_DIR:-}" ]]; then
  PROFILE_DIR="${XPLOREOS_CHROMIUM_PROFILE_DIR}"
elif [[ -w /var/home/kid/.cache ]] || [[ -d /var/home/kid && -w /var/home/kid ]]; then
  PROFILE_DIR="/var/home/kid/.cache/xploreos-shell-chromium"
else
  PROFILE_DIR="${XDG_CACHE_HOME:-${HOME}/.cache}/xploreos-shell-chromium"
fi
mkdir -p "${PROFILE_DIR}"

# Clean any stale Singleton* lockfiles after hard reboot only if no Chromium process is running.
if command -v pgrep >/dev/null 2>&1 \
  && ! pgrep -x chromium-browser >/dev/null 2>&1 \
  && ! pgrep -x chromium >/dev/null 2>&1 \
  && ! pgrep -x chrome >/dev/null 2>&1; then
  rm -f "${PROFILE_DIR}"/Singleton*
fi

# Purge browser navigation history, bookmarks, and session restore files on launch while preserving
# IndexedDB, Local Storage, and cache so offline kid game saves stay intact.
if [[ -d "${PROFILE_DIR}/Default" ]]; then
  rm -rf \
    "${PROFILE_DIR}/Default/History" \
    "${PROFILE_DIR}/Default/History-journal" \
    "${PROFILE_DIR}/Default/Visited Links" \
    "${PROFILE_DIR}/Default/Top Sites" \
    "${PROFILE_DIR}/Default/Top Sites-journal" \
    "${PROFILE_DIR}/Default/Bookmarks" \
    "${PROFILE_DIR}/Default/Bookmarks.bak" \
    "${PROFILE_DIR}/Default/Sessions" \
    "${PROFILE_DIR}/Default/Current Session" \
    "${PROFILE_DIR}/Default/Current Tabs" \
    "${PROFILE_DIR}/Default/Last Session" \
    "${PROFILE_DIR}/Default/Last Tabs" 2>/dev/null || true
fi

# Query the local agent's self-signed TLS SPKI pin so PIN-unlocked On-Mac Parent Mode
# can connect strictly to wss://127.0.0.1:8443/ws/admin/terminal without weakening TLS globally.
SPKI_ARGS=()
if command -v curl >/dev/null 2>&1; then
  SPKI_RAW="$(curl -fsS --connect-timeout 1 -m 1 http://127.0.0.1:4000/api/kid/tls-spki 2>/dev/null || true)"
  SPKI_PIN=""
  if [[ -n "${SPKI_RAW}" ]]; then
    if [[ "${SPKI_RAW}" == \{* ]] && command -v python3 >/dev/null 2>&1; then
      SPKI_PIN="$(printf '%s' "${SPKI_RAW}" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("spki") or d.get("spkiPin") or d.get("spkiSha256") or d.get("pin") or "")' 2>/dev/null || true)"
    else
      SPKI_PIN="$(printf '%s' "${SPKI_RAW}" | tr -d '[:space:]"')"
    fi
  fi
  if [[ "${SPKI_PIN}" =~ ^[A-Za-z0-9+/]{40,64}={0,2}$ ]]; then
    SPKI_ARGS+=(--ignore-certificate-errors-spki-list="${SPKI_PIN}")
  fi
fi

# Prefer the native Chromium binary directly so Fedora's /usr/bin/chromium-browser wrapper
# cannot inject conflicting --enable-extensions/--enable-sync/duplicate --enable-features flags
# or extra cat subshell wrappers.
if [[ -x /usr/lib64/chromium-browser/chromium-browser ]]; then
  CHROMIUM_BIN="/usr/lib64/chromium-browser/chromium-browser"
else
  CHROMIUM_BIN="$(command -v chromium-browser || command -v chromium)"
  export CHROMIUM_USER_FLAGS=" "
fi
exec "${CHROMIUM_BIN}" \
  --ozone-platform=wayland \
  --force-dark-mode \
  --enable-features=AllowQt,WaylandLinuxDrmSyncobj,WaylandPerSurfaceScale,WaylandUiScale,AcceleratedVideoDecodeLinuxGL,AcceleratedVideoDecodeLinuxZeroCopyGL,AcceleratedVideoEncoder,UseOzonePlatform,VaapiVideoDecoder,CanvasOopRasterization,WebUIDarkMode \
  --disable-features=LensOverlay,OptimizationGuideOnDeviceModel,PromptAPIForGeminiNano,Compose,TabOrganization,Vulkan,Translate,BackForwardCache,OverscrollHistoryNavigation,GlobalMediaControls,MediaRouter \
  --ignore-gpu-blocklist \
  --enable-gpu-rasterization \
  --enable-zero-copy \
  --disk-cache-size=67108864 \
  --disable-background-networking \
  --disable-sync \
  --disable-extensions \
  --disable-component-update \
  --disable-session-crashed-bubble \
  --disable-translate \
  --disable-notifications \
  --no-default-browser-check \
  --class=xploreos-shell \
  --user-data-dir="${PROFILE_DIR}" \
  --app="${SHELL_URL}" \
  --kiosk \
  --use-fake-ui-for-media-stream \
  --no-first-run \
  --disable-pinch \
  --overscroll-history-navigation=0 \
  ${SPKI_ARGS[@]+"${SPKI_ARGS[@]}"} \
  "$@"
