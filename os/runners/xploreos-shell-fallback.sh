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

CHROMIUM_BIN="$(command -v chromium-browser || command -v chromium)"
exec "${CHROMIUM_BIN}" \
  --ozone-platform=wayland \
  --enable-features=AllowQt,WaylandLinuxDrmSyncobj,WaylandPerSurfaceScale,WaylandUiScale,AcceleratedVideoDecodeLinuxGL,AcceleratedVideoDecodeLinuxZeroCopyGL,AcceleratedVideoEncoder,UseOzonePlatform,VaapiVideoDecoder,CanvasOopRasterization \
  --disable-features=LensOverlay,OptimizationGuideOnDeviceModel,PromptAPIForGeminiNano,Compose,TabOrganization,Vulkan \
  --ignore-gpu-blocklist \
  --enable-gpu-rasterization \
  --enable-zero-copy \
  --disk-cache-size=67108864 \
  --disable-background-networking \
  --disable-sync \
  --disable-extensions \
  --disable-component-update \
  --class=xploreos-shell \
  --user-data-dir="${PROFILE_DIR}" \
  --app="${SHELL_URL}" \
  --kiosk \
  --use-fake-ui-for-media-stream \
  --no-first-run \
  --disable-pinch \
  --overscroll-history-navigation=0 \
  "$@"
