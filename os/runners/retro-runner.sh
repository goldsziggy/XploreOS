#!/usr/bin/env bash
set -euo pipefail
ENGINE="$1"
SLUG="$2"
MEDIA_PATH="$3"
LAUNCH_EXE="${4:-}"
SAVE_DIR="/var/home/kid/.local/share/xploreos-saves/${SLUG}"
mkdir -p "${SAVE_DIR}"
GAMESCOPE_CMD=(gamescope -f -W 2560 -H 1600 -w 640 -h 480 --scaler integer --)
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
    OVERLAY_WORK="/tmp/xploreos-wine-work-${SLUG}"
    MERGED_PREFIX="/tmp/xploreos-wine-merged-${SLUG}"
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
