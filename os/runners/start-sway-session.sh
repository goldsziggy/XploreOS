#!/usr/bin/env bash
set -euo pipefail

# XploreOS Wayland Session Launcher for 2015 Retina MacBook Pro (via greetd)
export XDG_SESSION_TYPE=wayland
export XDG_CURRENT_DESKTOP=sway
export MOZ_ENABLE_WAYLAND=1
export GDK_BACKEND=wayland
export QT_QPA_PLATFORM=wayland
# Prevents blank/crashing WebKitGTK 4.1 webviews on Intel Haswell/Broadwell (i915) Wayland
# unless explicitly opted into DMABUF testing via XPLOREOS_DMABUF=1
if [[ "${XPLOREOS_DMABUF:-0}" != "1" ]]; then
  export WEBKIT_DISABLE_DMABUF_RENDERER=1
fi

exec sway -c /etc/sway/config >>/tmp/xploreos-sway.log 2>&1
