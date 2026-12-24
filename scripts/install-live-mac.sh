#!/usr/bin/env bash
set -euo pipefail

# Live overlay installer for XploreOS v0.3 on Fedora Atomic (bootc) 2015 MacBook Pro.
# Installs into mutable /opt/xploreos-v03, /usr/local/libexec/xploreos, and /etc without
# modifying read-only /usr, preserving Fedora 45 native addons (better-sqlite3, sharp).

STAGE_TGZ="${1:-/tmp/xploreos-v03-live.tar.gz}"
EXTRA_FLAG="${2:-}"
INSTALL_ROOT="/opt/xploreos-v03"
RUNNERS_DIR="/usr/local/libexec/xploreos"
STT_DIR="/var/lib/xploreos/stt"
OCR_DIR="/var/lib/xploreos/ocr"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "ERROR: Must be run with sudo / as root." >&2
  exit 1
fi

if [[ ! -f "${STAGE_TGZ}" ]]; then
  echo "ERROR: Deployment archive not found: ${STAGE_TGZ}" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIB_DIR="${XPLOREOS_INSTALL_LIB_DIR:-${SCRIPT_DIR}/lib}"
for lib_file in \
  "01-stage-overlay.sh" \
  "02-systemd-units.sh" \
  "03-plymouth-sway.sh" \
  "04-permissions-verify.sh"; do
  if [[ ! -f "${LIB_DIR}/${lib_file}" ]]; then
    echo "ERROR: Missing installer library module: ${LIB_DIR}/${lib_file}" >&2
    exit 1
  fi
  # shellcheck source=/dev/null
  source "${LIB_DIR}/${lib_file}"
done

stage_overlay_bundle
install_plymouth_overlay
install_sway_and_os_configs
provision_grokbot_thick_client
install_bluetooth_and_network_configs
provision_offline_media_and_ocr
install_and_restart_systemd_units
configure_printers_and_restart_greeter
verify_live_deployment "${EXTRA_FLAG}"
