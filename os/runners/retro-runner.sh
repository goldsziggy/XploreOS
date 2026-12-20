#!/usr/bin/env bash
set -euo pipefail

# Ensure retro-runner owns its process group for deterministic SIGSTOP/SIGCONT freezing
if command -v setsid >/dev/null 2>&1; then
  CUR_PGID="$(ps -o pgid= -p $$ 2>/dev/null | tr -d ' ' || true)"
  if [[ -n "${CUR_PGID}" && "${CUR_PGID}" != "$$" ]]; then
    exec setsid "$0" "$@"
  fi
fi

ENGINE="$1"
SLUG="$2"
MEDIA_PATH="$3"
LAUNCH_EXE="${4:-}"
PROFILE_ID="${5:-${XPLOREOS_PROFILE_ID:-child-explorer}}"

if ! [[ "${PROFILE_ID}" =~ ^[a-zA-Z0-9_-]{1,64}$ ]]; then
  PROFILE_ID="child-explorer"
fi

SAVE_DIR="/var/home/kid/profiles/${PROFILE_ID}/saves/${SLUG}"
mkdir -p "${SAVE_DIR}"

detect_output_resolution() {
  local res=""
  if command -v swaymsg >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
    res="$(swaymsg -t get_outputs 2>/dev/null | python3 -c '
import json, sys
try:
    outputs = json.load(sys.stdin)
    active = [o for o in outputs if o.get("active")]
    chosen = next((o for o in active if o.get("focused")), active[0] if active else None)
    if chosen:
        mode = chosen.get("current_mode") or {}
        w, h = int(mode.get("width") or 0), int(mode.get("height") or 0)
        if w >= 640 and h >= 480:
            print(f"{w} {h}")
            sys.exit(0)
        rect = chosen.get("rect") or {}
        scale = float(chosen.get("scale") or 1.0)
        w = int(round((rect.get("width") or 0) * scale))
        h = int(round((rect.get("height") or 0) * scale))
        if w >= 640 and h >= 480:
            print(f"{w} {h}")
            sys.exit(0)
except Exception:
    pass
' 2>/dev/null || true)"
  fi
  if [[ "${res}" =~ ^([0-9]+)[[:space:]]+([0-9]+)$ ]]; then
    echo "${BASH_REMATCH[1]} ${BASH_REMATCH[2]}"
  else
    echo "2560 1600"
  fi
}

read -r OUT_W OUT_H <<< "$(detect_output_resolution)"
GAMESCOPE_CMD=(gamescope -W "${OUT_W}" -H "${OUT_H}" -w 640 -h 480 --scaler integer --)

case "${ENGINE}" in
  scummvm)
    exec "${GAMESCOPE_CMD[@]}" scummvm --fullscreen --no-console --savepath="${SAVE_DIR}" --path="${MEDIA_PATH}" "${SLUG}"
    ;;
  dosbox-x-win95)
    CONF="${SAVE_DIR}/dosbox-x.conf"
    cp /var/lib/xploreos/templates/win95-jumpstart.conf "${CONF}"
    echo "imgmount D \"${MEDIA_PATH}\" -t iso -fs iso" >> "${CONF}"
    exec "${GAMESCOPE_CMD[@]}" dosbox-x -conf "${CONF}" -fullscreen -nopromptfolder
    ;;
  wine98)
    OVERLAY_WORK="/tmp/xploreos-wine-work-${PROFILE_ID}-${SLUG}"
    MERGED_PREFIX="/tmp/xploreos-wine-merged-${PROFILE_ID}-${SLUG}"
    mkdir -p "${OVERLAY_WORK}" "${MERGED_PREFIX}"
    fuse-overlayfs -o "lowerdir=/var/lib/xploreos/templates/wine98-prefix,upperdir=${SAVE_DIR},workdir=${OVERLAY_WORK}" "${MERGED_PREFIX}"
    trap 'fusermount3 -u "${MERGED_PREFIX}" >/dev/null 2>&1 || true' EXIT
    WINEPREFIX="${MERGED_PREFIX}" "${GAMESCOPE_CMD[@]}" wine "${LAUNCH_EXE}"
    ;;
  *)
    echo "Unsupported retro engine: ${ENGINE}" >&2
    exit 1
    ;;
esac
