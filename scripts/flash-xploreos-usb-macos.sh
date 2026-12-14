#!/usr/bin/env bash
set -euo pipefail

# XploreOS macOS USB Installer Flasher for 2015 Retina MacBook Pro
# Usage: ./scripts/flash-xploreos-usb-macos.sh [path/to/install.iso]

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "ERROR: This flasher script must be run on macOS (detected: $(uname -s))." >&2
  exit 1
fi

ISO_PATH="${1:-./output/bootiso/install.iso}"
if [[ ! -f "${ISO_PATH}" ]]; then
  echo "ERROR: ISO image not found at '${ISO_PATH}'." >&2
  echo "Usage: $0 /path/to/install.iso" >&2
  exit 1
fi

if [[ ! -s "${ISO_PATH}" ]]; then
  echo "ERROR: ISO image '${ISO_PATH}' is empty." >&2
  exit 1
fi

echo "=================================================================="
echo "  XploreOS 2015 Retina MacBook Pro USB Installer Flasher (macOS)"
echo "=================================================================="
echo "ISO Image: ${ISO_PATH}"
echo ""
echo "Scanning for EXTERNAL PHYSICAL disks..."
echo ""

EXTERNAL_LIST="$(diskutil list external physical)"
if [[ -z "${EXTERNAL_LIST}" ]]; then
  echo "ERROR: No external physical USB disks detected. Plug in a USB drive and try again." >&2
  exit 1
fi
echo "${EXTERNAL_LIST}"
echo ""

read -r -p "Enter the target external disk identifier (e.g., disk2): " RAW_INPUT
DISK_ID="${RAW_INPUT#/dev/}"
DISK_ID="${DISK_ID#r}"

if [[ ! "${DISK_ID}" =~ ^disk([0-9]+)$ ]]; then
  echo "ERROR: Invalid whole-disk identifier '${RAW_INPUT}'. Expected format like 'disk2' (no partition suffix)." >&2
  exit 1
fi
DISK_NUM="${BASH_REMATCH[1]}"

# Hard safety refusal for internal system drives disk0 and disk1
if [[ "${DISK_ID}" == "disk0" || "${DISK_ID}" == "disk1" ]]; then
  echo "REFUSED: '${DISK_ID}' is blocked to protect internal macOS system storage." >&2
  exit 1
fi

# Verify disk appears in the external physical listing
if ! printf '%s\n' "${EXTERNAL_LIST}" | grep -qE "^/dev/${DISK_ID}[[:space:]]"; then
  echo "REFUSED: '/dev/${DISK_ID}' is NOT listed under 'diskutil list external physical'." >&2
  exit 1
fi

DISK_INFO="$(diskutil info "/dev/${DISK_ID}")"

# Strict metadata verification via diskutil info
if printf '%s\n' "${DISK_INFO}" | grep -qiE 'Device Location:[[:space:]]*Internal|Internal:[[:space:]]*Yes|Virtual:[[:space:]]*Yes|Whole:[[:space:]]*No'; then
  echo "REFUSED: '/dev/${DISK_ID}' failed external physical whole-disk verification." >&2
  exit 1
fi

if ! printf '%s\n' "${DISK_INFO}" | grep -qiE 'Device Location:[[:space:]]*External|Internal:[[:space:]]*No'; then
  echo "REFUSED: Could not confirm '/dev/${DISK_ID}' is an external non-internal drive." >&2
  exit 1
fi

MEDIA_NAME="$(printf '%s\n' "${DISK_INFO}" | awk -F': *' '/Device \/ Media Name:/ {print $2; exit}')"
DISK_SIZE="$(printf '%s\n' "${DISK_INFO}" | awk -F': *' '/Disk Size:/ {print $2; exit}')"
PROTOCOL="$(printf '%s\n' "${DISK_INFO}" | awk -F': *' '/Protocol:/ {print $2; exit}')"

echo ""
echo "TARGET USB DRIVE VERIFIED:"
echo "  Identifier : /dev/${DISK_ID} (raw write device: /dev/rdisk${DISK_NUM})"
echo "  Media Name : ${MEDIA_NAME:-Unknown}"
echo "  Protocol   : ${PROTOCOL:-Unknown}"
echo "  Disk Size  : ${DISK_SIZE:-Unknown}"
echo ""
echo "WARNING: ALL DATA ON /dev/${DISK_ID} WILL BE PERMANENTLY ERASED!"
read -r -p "Type the exact disk identifier '${DISK_ID}' to continue: " CONFIRM_ID

if [[ "${CONFIRM_ID}" != "${DISK_ID}" ]]; then
  echo "Aborted: confirmation '${CONFIRM_ID}' did not match '${DISK_ID}'." >&2
  exit 1
fi

echo ""
echo "Unmounting /dev/${DISK_ID}..."
diskutil unmountDisk "/dev/${DISK_ID}"

echo "Flashing ${ISO_PATH} -> /dev/rdisk${DISK_NUM} (bs=4m)..."
sudo dd if="${ISO_PATH}" of="/dev/rdisk${DISK_NUM}" bs=4m status=progress
sync

echo ""
echo "Ejecting /dev/${DISK_ID}..."
diskutil eject "/dev/${DISK_ID}"

cat <<'EOF'

==================================================================
  XploreOS USB Installer Ready!
  2015 Retina MacBook Pro EFI Startup Manager Boot Steps
==================================================================
1. Power off your 2015 Retina MacBook Pro (MacBookPro12,1 / 11,4 / 11,5).
2. Plug this XploreOS USB drive into a USB-A port on the MacBook Pro.
3. Press the Power button, then IMMEDIATELY press and hold the
   Option (⌥) key until the Apple EFI Startup Manager icons appear.
4. Use the arrow keys to select "EFI Boot" (orange external USB drive)
   and press Return.
5. The unattended XploreOS Kickstart installer will automatically:
   - Partition the internal SSD with GPT + EFI System Partition + ext4
   - Deploy the immutable Fedora Atomic / bootc XploreOS image
   - Provision UID 1000 'kid' (auto-login) and 'parentadmin' (wheel)
   - Reboot automatically when installation completes.
6. Remove the USB drive once the MacBook restarts into XploreOS.
7. Connect to your home Wi-Fi / LAN and open https://xploreos.local:8443
   from a parent device to configure Clubhouse Mail & apps.
==================================================================
EOF
