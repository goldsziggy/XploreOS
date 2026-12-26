#!/usr/bin/env bash
set -euo pipefail

# XploreOS Wayland Session Launcher (via greetd)
export XDG_SESSION_TYPE=wayland
export XDG_CURRENT_DESKTOP=sway
export MOZ_ENABLE_WAYLAND=1
export GDK_BACKEND=wayland
export QT_QPA_PLATFORM=wayland
# Keep zero-copy DMA-BUF compositing on Intel i915/iris Wayland; only disable DMABUF
# when explicitly requested or when NVIDIA/nouveau kernel modules are loaded.
if [[ "${XPLOREOS_DISABLE_DMABUF:-0}" == "1" || -d /sys/module/nvidia || -d /sys/module/nouveau ]]; then
  export WEBKIT_DISABLE_DMABUF_RENDERER=1
else
  unset WEBKIT_DISABLE_DMABUF_RENDERER || true
fi

exec sway -c /etc/sway/config >>/tmp/xploreos-sway.log 2>&1
