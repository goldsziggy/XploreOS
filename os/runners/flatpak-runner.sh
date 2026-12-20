#!/usr/bin/env bash
set -euo pipefail

# Ensure own process group for deterministic SIGSTOP/SIGCONT lifecycle management
if command -v setsid >/dev/null 2>&1; then
  CUR_PGID="$(ps -o pgid= -p $$ 2>/dev/null | tr -d ' ' || true)"
  if [[ -n "${CUR_PGID}" && "${CUR_PGID}" != "$$" ]]; then
    exec setsid "$0" "$@"
  fi
fi

FLATPAK_ID="$1"
shift

PROFILE_ID="${XPLOREOS_PROFILE_ID:-child-explorer}"
if ! [[ "${PROFILE_ID}" =~ ^[a-zA-Z0-9_-]{1,64}$ ]]; then
  PROFILE_ID="child-explorer"
fi

KID_HOME="/var/home/kid"
ART_DIR="${KID_HOME}/profiles/${PROFILE_ID}/Desk/My Art"

is_flatpak_installed() {
  local app_id="$1"
  command -v flatpak >/dev/null 2>&1 && flatpak info "${app_id}" >/dev/null 2>&1
}

case "${FLATPAK_ID}" in
  org.tuxpaint.Tuxpaint|tuxpaint)
    mkdir -p "${ART_DIR}"
    if is_flatpak_installed "org.tuxpaint.Tuxpaint"; then
      exec flatpak run \
        --unshare=network \
        --filesystem="${ART_DIR}:rw" \
        org.tuxpaint.Tuxpaint \
        --savedir "${ART_DIR}" \
        --windowed \
        "$@"
    elif command -v tuxpaint >/dev/null 2>&1; then
      exec tuxpaint --savedir "${ART_DIR}" --windowed "$@"
    else
      echo "Tux Paint is not installed (neither Flatpak org.tuxpaint.Tuxpaint nor native tuxpaint)." >&2
      exit 127
    fi
    ;;

  org.kde.gcompris|gcompris|gcompris-qt)
    if is_flatpak_installed "org.kde.gcompris"; then
      exec flatpak run --unshare=network org.kde.gcompris -w "$@"
    elif command -v gcompris-qt >/dev/null 2>&1; then
      exec gcompris-qt -w "$@"
    elif command -v gcompris >/dev/null 2>&1; then
      exec gcompris -w "$@"
    else
      echo "GCompris is not installed (neither Flatpak org.kde.gcompris nor native gcompris-qt)." >&2
      exit 127
    fi
    ;;

  *)
    if is_flatpak_installed "${FLATPAK_ID}"; then
      exec flatpak run --unshare=network "${FLATPAK_ID}" "$@"
    elif command -v "${FLATPAK_ID}" >/dev/null 2>&1; then
      exec "${FLATPAK_ID}" "$@"
    else
      echo "Flatpak/app '${FLATPAK_ID}' is not installed." >&2
      exit 127
    fi
    ;;
esac
