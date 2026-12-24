#!/usr/bin/env bash
set -euo pipefail

# Live overlay installer for XploreOS v0.3 on Fedora Atomic (bootc) 2015 MacBook Pro.
# Installs into mutable /opt/xploreos-v03, /usr/local/libexec/xploreos, and /etc without
# modifying read-only /usr, preserving Fedora 45 native addons (better-sqlite3, sharp).

STAGE_TGZ="${1:-/tmp/xploreos-v03-live.tar.gz}"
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

echo "[deploy] Unpacking ${STAGE_TGZ} -> ${INSTALL_ROOT}"
rm -rf "${INSTALL_ROOT}.new"
mkdir -p "${INSTALL_ROOT}.new"
tar -xzf "${STAGE_TGZ}" -C "${INSTALL_ROOT}.new"

# Preserve Linux x86_64 native node_modules from immutable /usr/lib/xploreos-agent/node_modules
mkdir -p "${INSTALL_ROOT}.new/agent/node_modules/@xploreos"
if [[ -d /usr/lib/xploreos-agent/node_modules ]]; then
  for pkg in /usr/lib/xploreos-agent/node_modules/*; do
    base="$(basename "${pkg}")"
    [[ "${base}" == "@xploreos" || "${base}" == "grok-bot-cli" ]] && continue
    ln -sfn "${pkg}" "${INSTALL_ROOT}.new/agent/node_modules/${base}"
  done
fi
rm -rf "${INSTALL_ROOT}.new/agent/node_modules/@xploreos/shared"
cp -a "${INSTALL_ROOT}.new/shared" "${INSTALL_ROOT}.new/agent/node_modules/@xploreos/shared"
rm -rf "${INSTALL_ROOT}.new/agent/node_modules/grok-bot-cli"
cp -a "${INSTALL_ROOT}.new/grok-bot-cli" "${INSTALL_ROOT}.new/agent/node_modules/grok-bot-cli"
if [[ -d "${INSTALL_ROOT}.new/agent-extra-modules" ]]; then
  for extra_pkg in "${INSTALL_ROOT}.new/agent-extra-modules"/*; do
    [[ -e "${extra_pkg}" ]] || continue
    extra_base="$(basename "${extra_pkg}")"
    if [[ "${extra_base}" == @* ]]; then
      mkdir -p "${INSTALL_ROOT}.new/agent/node_modules/${extra_base}"
      for scoped_pkg in "${extra_pkg}"/*; do
        [[ -e "${scoped_pkg}" ]] || continue
        scoped_base="$(basename "${scoped_pkg}")"
        rm -rf "${INSTALL_ROOT}.new/agent/node_modules/${extra_base}/${scoped_base}"
        cp -a "${scoped_pkg}" "${INSTALL_ROOT}.new/agent/node_modules/${extra_base}/${scoped_base}"
      done
    else
      rm -rf "${INSTALL_ROOT}.new/agent/node_modules/${extra_base}"
      cp -a "${extra_pkg}" "${INSTALL_ROOT}.new/agent/node_modules/${extra_base}"
    fi
  done
fi
mkdir -p "${INSTALL_ROOT}.new/agent/node_modules/.bin"
ln -sfn "${INSTALL_ROOT}/agent/node_modules/grok-bot-cli/dist/bin/gbot.mjs" "${INSTALL_ROOT}.new/agent/node_modules/.bin/gbot"
chmod 0755 "${INSTALL_ROOT}.new/agent/node_modules/grok-bot-cli/dist/bin/gbot.mjs" 2>/dev/null || true

# Merge starter-games: preserve base guides from /usr/share/xploreos/starter-games while overlaying _sdk + ALL 12 games
mkdir -p "${INSTALL_ROOT}.new/starter-games"
if [[ -d /usr/share/xploreos/starter-games ]]; then
  cp -a /usr/share/xploreos/starter-games/. "${INSTALL_ROOT}.new/starter-games/"
fi
if [[ -d "${INSTALL_ROOT}.new/starter-games-overlay" ]]; then
  cp -a "${INSTALL_ROOT}.new/starter-games-overlay/." "${INSTALL_ROOT}.new/starter-games/"
  rm -rf "${INSTALL_ROOT}.new/starter-games-overlay"
fi
# Also update _sdk inside /var/lib/xploreos/apps if present
if [[ -d "${INSTALL_ROOT}.new/starter-games/_sdk" && -d /var/lib/xploreos/apps/_sdk ]]; then
  cp -a "${INSTALL_ROOT}.new/starter-games/_sdk/." /var/lib/xploreos/apps/_sdk/
fi

# Ensure bundled agent skill-packs are present under ${INSTALL_ROOT}/agent/skill-packs
if [[ ! -d "${INSTALL_ROOT}.new/agent/skill-packs" && -d /usr/lib/xploreos-agent/skill-packs ]]; then
  mkdir -p "${INSTALL_ROOT}.new/agent/skill-packs"
  cp -a /usr/lib/xploreos-agent/skill-packs/. "${INSTALL_ROOT}.new/agent/skill-packs/"
fi

# Atomic swap of /opt/xploreos-v03
rm -rf "${INSTALL_ROOT}.prev"
if [[ -d "${INSTALL_ROOT}" ]]; then
  mv "${INSTALL_ROOT}" "${INSTALL_ROOT}.prev"
fi
mv "${INSTALL_ROOT}.new" "${INSTALL_ROOT}"
rm -rf "${INSTALL_ROOT}.prev"
if [[ -d "${INSTALL_ROOT}/agent/skill-packs" ]]; then
  chmod -R a+rX "${INSTALL_ROOT}/agent/skill-packs" 2>/dev/null || true
fi
if [[ -d "${INSTALL_ROOT}/starter-games" ]]; then
  chmod -R a+rX "${INSTALL_ROOT}/starter-games" 2>/dev/null || true
fi

# Install world-readable branding assets for Sway swaybg zero-blink boot handoff
if [[ -d "${INSTALL_ROOT}/assets/branding" ]]; then
  if [[ -L /usr/local/share/xploreos/branding ]]; then
    rm -f /usr/local/share/xploreos/branding
  fi
  mkdir -p /usr/local/share/xploreos/branding
  cp -a "${INSTALL_ROOT}/assets/branding/." /usr/local/share/xploreos/branding/
  chmod 0755 /usr/local/share/xploreos /usr/local/share/xploreos/branding
  find /usr/local/share/xploreos/branding -type d -exec chmod 0755 {} + 2>/dev/null || true
  find /usr/local/share/xploreos/branding -type f -exec chmod 0644 {} + 2>/dev/null || true
fi

# Configure Plymouth console boot splash gracefully on Fedora Atomic live overlay (never fail on read-only /usr)
if [[ -d "${INSTALL_ROOT}/plymouth/xploreos" ]]; then
  mkdir -p /usr/local/share/plymouth/themes/xploreos
  cp -a "${INSTALL_ROOT}/plymouth/xploreos/." /usr/local/share/plymouth/themes/xploreos/
  if [[ -f /usr/local/share/plymouth/themes/xploreos/xploreos.plymouth ]]; then
    sed -i 's|/usr/share/plymouth/themes/xploreos|/usr/local/share/plymouth/themes/xploreos|g' \
      /usr/local/share/plymouth/themes/xploreos/xploreos.plymouth 2>/dev/null || true
  fi
  find /usr/local/share/plymouth/themes/xploreos -type d -exec chmod 0755 {} + 2>/dev/null || true
  find /usr/local/share/plymouth/themes/xploreos -type f -exec chmod 0644 {} + 2>/dev/null || true
  if [[ -d /usr/share/plymouth/themes && -w /usr/share/plymouth/themes ]]; then
    mkdir -p /usr/share/plymouth/themes/xploreos 2>/dev/null || true
    cp -a "${INSTALL_ROOT}/plymouth/xploreos/." /usr/share/plymouth/themes/xploreos/ 2>/dev/null || true
    find /usr/share/plymouth/themes/xploreos -type d -exec chmod 0755 {} + 2>/dev/null || true
    find /usr/share/plymouth/themes/xploreos -type f -exec chmod 0644 {} + 2>/dev/null || true
  fi
  mkdir -p /etc/plymouth
  cat > /etc/plymouth/plymouthd.conf <<'EOF'
[Daemon]
Theme=bgrt
ShowDelay=0
DeviceTimeout=8
EOF
  chmod 0644 /etc/plymouth/plymouthd.conf

  # Build non-destructive initramfs cpio overlay replacing the Fedora Plymouth watermark
  # right where the Fedora logo appears during early kernel boot (uses stock two-step.so),
  # and ensure fast/quiet 2015 MacBook Pro boot args (iommu=pt) on the active BLS entry.
  if [[ -f "${INSTALL_ROOT}/plymouth/xploreos/watermark.png" ]] && command -v cpio >/dev/null 2>&1 && [[ -d /boot/loader/entries ]]; then
    PLY_STAGE="/tmp/xploreos-plymouth-overlay-root"
    PLY_IMG="/tmp/xploreos-plymouth-overlay.img"
    rm -rf "${PLY_STAGE}" "${PLY_IMG}"
    mkdir -p \
      "${PLY_STAGE}/etc/plymouth" \
      "${PLY_STAGE}/usr/share/plymouth/themes/spinner" \
      "${PLY_STAGE}/usr/share/plymouth/themes/bgrt" \
      "${PLY_STAGE}/usr/share/pixmaps"
    cat > "${PLY_STAGE}/etc/plymouth/plymouthd.conf" <<'EOF'
[Daemon]
Theme=bgrt
ShowDelay=0
DeviceTimeout=8
EOF
    cp -f "${INSTALL_ROOT}/plymouth/xploreos/watermark.png" "${PLY_STAGE}/usr/share/plymouth/themes/spinner/watermark.png"
    cp -f "${INSTALL_ROOT}/plymouth/xploreos/watermark.png" "${PLY_STAGE}/usr/share/pixmaps/fedora-logo-small.png"
    if [[ -f "${INSTALL_ROOT}/plymouth/xploreos/system-logo-white.png" ]]; then
      cp -f "${INSTALL_ROOT}/plymouth/xploreos/system-logo-white.png" "${PLY_STAGE}/usr/share/pixmaps/system-logo-white.png"
    fi
    if [[ -f "${INSTALL_ROOT}/plymouth/xploreos/bgrt-override.plymouth" ]]; then
      cp -f "${INSTALL_ROOT}/plymouth/xploreos/bgrt-override.plymouth" "${PLY_STAGE}/usr/share/plymouth/themes/bgrt/bgrt.plymouth"
    fi
    if [[ -f "${INSTALL_ROOT}/plymouth/xploreos/spinner-override.plymouth" ]]; then
      cp -f "${INSTALL_ROOT}/plymouth/xploreos/spinner-override.plymouth" "${PLY_STAGE}/usr/share/plymouth/themes/spinner/spinner.plymouth"
    fi
    find "${PLY_STAGE}" -type d -exec chmod 0755 {} +
    find "${PLY_STAGE}" -type f -exec chmod 0644 {} +
    (cd "${PLY_STAGE}" && find . -mindepth 1 | sed 's|^\./||' | LC_ALL=C sort | cpio -o -H newc --owner=0:0 --quiet > "${PLY_IMG}")
    if [[ -s "${PLY_IMG}" ]] && cpio -it < "${PLY_IMG}" 2>/dev/null | grep -q 'usr/share/plymouth/themes/spinner/watermark.png'; then
      BOOT_WAS_RO=0
      if awk '$2 == "/boot" && $4 ~ /(^|,)ro(,|$)/ { found=1 } END { exit(found ? 0 : 1) }' /proc/mounts 2>/dev/null; then
        BOOT_WAS_RO=1
        mount -o remount,rw /boot 2>/dev/null || true
      fi
      if [[ -w /boot ]]; then
        install -m 0644 "${PLY_IMG}" /boot/xploreos-plymouth-overlay.img
        mkdir -p /var/lib/xploreos/bls-backup
        python3 - <<'PY' || true
import glob, os, re, shutil

cmdline = ""
try:
    with open("/proc/cmdline", "r", encoding="utf-8") as f:
        cmdline = f.read().strip()
except OSError:
    pass

m = re.search(r"(ostree=\S+)", cmdline)
active_ostree = m.group(1) if m else ""

entries = sorted(glob.glob("/boot/loader/entries/ostree-*.conf"))
target = None
if active_ostree:
    for p in entries:
        with open(p, "r", encoding="utf-8") as f:
            if active_ostree in f.read():
                target = p
                break
if not target and entries:
    # Highest version entry
    def entry_ver(p):
        with open(p, "r", encoding="utf-8") as f:
            txt = f.read()
        vm = re.search(r"^version\s+(\d+)", txt, re.M)
        return int(vm.group(1)) if vm else 0
    target = max(entries, key=entry_ver)

if target:
    backup = os.path.join("/var/lib/xploreos/bls-backup", os.path.basename(target) + ".orig")
    if not os.path.exists(backup):
        shutil.copy2(target, backup)
    with open(target, "r", encoding="utf-8") as f:
        lines = f.read().splitlines()

    overlay_line = "initrd /boot/xploreos-plymouth-overlay.img"
    wanted_kargs = [
        "iommu=pt",
        "rhgb",
        "quiet",
        "loglevel=3",
        "rd.systemd.show_status=auto",
        "rd.udev.log_level=3",
        "vt.global_cursor_default=0",
    ]

    new_lines = []
    has_overlay = False
    has_primary_initrd = False
    for line in lines:
        if line.strip() == overlay_line:
            has_overlay = True
            new_lines.append(line)
            continue
        if line.startswith("title Fedora Linux"):
            new_lines.append(line.replace("Fedora Linux", "XploreOS", 1))
            continue
        if line.startswith("options "):
            tokens = line.split()
            existing = set(tokens[1:])
            for arg in wanted_kargs:
                if arg not in existing:
                    tokens.append(arg)
            new_lines.append(" ".join(tokens))
            continue
        new_lines.append(line)
        if line.startswith("initrd ") and "/boot/ostree/" in line:
            has_primary_initrd = True

    if has_primary_initrd and not has_overlay:
        # Insert overlay initrd immediately after the primary ostree initrd line
        final_lines = []
        inserted = False
        for line in new_lines:
            final_lines.append(line)
            if not inserted and line.startswith("initrd ") and "/boot/ostree/" in line:
                final_lines.append(overlay_line)
                inserted = True
        new_lines = final_lines

    out_text = "\n".join(new_lines) + "\n"
    if "linux " in out_text and "options " in out_text and "/boot/ostree/" in out_text:
        tmp = target + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(out_text)
        os.chmod(tmp, 0o644)
        os.replace(tmp, target)
        print(f"[deploy] Updated active BLS entry {target} with XploreOS Plymouth overlay & fast boot kargs.")
PY
        sync
      fi
      if [[ "${BOOT_WAS_RO}" == "1" ]]; then
        mount -o remount,ro /boot 2>/dev/null || true
      fi
    fi
    rm -rf "${PLY_STAGE}" "${PLY_IMG}"
  fi
fi

# Install updated runner scripts into /usr/local/libexec/xploreos and global /usr/local/bin/gbot wrapper
mkdir -p "${RUNNERS_DIR}" /usr/local/bin
cp -a "${INSTALL_ROOT}/runners/." "${RUNNERS_DIR}/"
chmod 0755 "${RUNNERS_DIR}"/*.sh "${RUNNERS_DIR}"/*.py "${RUNNERS_DIR}"/*.mjs 2>/dev/null || true
ln -sfn "${RUNNERS_DIR}/gbot-wrapper.sh" /usr/local/bin/gbot

# Install updated OS configs (/etc/sway/config, /etc/keyd/*.conf, /etc/nftables, chromium policy)
mkdir -p /etc/sway /etc/keyd /etc/nftables /etc/chromium/policies/managed /etc/xploreos
sed \
  -e 's|/usr/libexec/xploreos/|/usr/local/libexec/xploreos/|g' \
  "${INSTALL_ROOT}/etc/sway/config" > /etc/sway/config
for keyd_conf in "${INSTALL_ROOT}"/etc/keyd/*.conf; do
  [[ -f "${keyd_conf}" ]] || continue
  cp -f "${keyd_conf}" "/etc/keyd/$(basename "${keyd_conf}")"
  chmod 0644 "/etc/keyd/$(basename "${keyd_conf}")"
done
if command -v keyd >/dev/null 2>&1; then
  keyd reload 2>/dev/null || true
fi
cp -f "${INSTALL_ROOT}/etc/nftables/xploreos-sandbox.nft" /etc/nftables/xploreos-sandbox.nft
chmod 0640 /etc/nftables/xploreos-sandbox.nft
cp -f "${INSTALL_ROOT}/etc/chromium/policies/managed/xploreos.json" /etc/chromium/policies/managed/xploreos.json
if [[ -f "${INSTALL_ROOT}/etc/pam.d/greetd-greeter" ]]; then
  mkdir -p /etc/pam.d
  cp -f "${INSTALL_ROOT}/etc/pam.d/greetd-greeter" /etc/pam.d/greetd-greeter
  chmod 0644 /etc/pam.d/greetd-greeter
fi
if [[ -f "${INSTALL_ROOT}/etc/modprobe.d/brcmfmac.conf" ]]; then
  mkdir -p /etc/modprobe.d
  cp -f "${INSTALL_ROOT}/etc/modprobe.d/brcmfmac.conf" /etc/modprobe.d/brcmfmac.conf
  chmod 0644 /etc/modprobe.d/brcmfmac.conf
fi
if [[ -f "${INSTALL_ROOT}/etc/NetworkManager/conf.d/90-xploreos-wifi-powersave.conf" ]]; then
  mkdir -p /etc/NetworkManager/conf.d
  cp -f "${INSTALL_ROOT}/etc/NetworkManager/conf.d/90-xploreos-wifi-powersave.conf" /etc/NetworkManager/conf.d/90-xploreos-wifi-powersave.conf
  chmod 0644 /etc/NetworkManager/conf.d/90-xploreos-wifi-powersave.conf
  nmcli general reload conf 2>/dev/null || true
fi
if command -v iw >/dev/null 2>&1; then
  for wdev in /sys/class/net/wl*; do
    [[ -d "${wdev}" ]] && iw dev "$(basename "${wdev}")" set power_save off 2>/dev/null || true
  done
fi
if [[ -f "${INSTALL_ROOT}/etc/modprobe.d/xploreos-audio.conf" ]]; then
  mkdir -p /etc/modprobe.d
  cp -f "${INSTALL_ROOT}/etc/modprobe.d/xploreos-audio.conf" /etc/modprobe.d/xploreos-audio.conf
  chmod 0644 /etc/modprobe.d/xploreos-audio.conf
fi
# Install USB + Bluetooth (8BitDo) gamepad udev rules, kernel module autoload & BlueZ config
if [[ -f "${INSTALL_ROOT}/etc/udev/rules.d/71-xploreos-gamepads.rules" ]]; then
  mkdir -p /etc/udev/rules.d
  cp -f "${INSTALL_ROOT}/etc/udev/rules.d/71-xploreos-gamepads.rules" /etc/udev/rules.d/71-xploreos-gamepads.rules
  chmod 0644 /etc/udev/rules.d/71-xploreos-gamepads.rules
fi
if [[ -f "${INSTALL_ROOT}/etc/modules-load.d/xploreos-gamepads.conf" ]]; then
  mkdir -p /etc/modules-load.d
  cp -f "${INSTALL_ROOT}/etc/modules-load.d/xploreos-gamepads.conf" /etc/modules-load.d/xploreos-gamepads.conf
  chmod 0644 /etc/modules-load.d/xploreos-gamepads.conf
fi
if [[ -f "${INSTALL_ROOT}/etc/modules-load.d/xploreos-thermal.conf" ]]; then
  mkdir -p /etc/modules-load.d
  cp -f "${INSTALL_ROOT}/etc/modules-load.d/xploreos-thermal.conf" /etc/modules-load.d/xploreos-thermal.conf
  chmod 0644 /etc/modules-load.d/xploreos-thermal.conf
  modprobe coretemp 2>/dev/null || true
  modprobe applesmc 2>/dev/null || true
fi
if [[ -f "${INSTALL_ROOT}/etc/mbpfan.conf" ]]; then
  cp -f "${INSTALL_ROOT}/etc/mbpfan.conf" /etc/mbpfan.conf
  chmod 0644 /etc/mbpfan.conf
fi
if [[ ! -f /etc/xploreos/thermal.json ]]; then
  printf '{"profile":"balanced"}\n' > /etc/xploreos/thermal.json
  chmod 0644 /etc/xploreos/thermal.json
fi
# Ensure root-only 0700 Grokbot Thick Client profile, backups, Google Drive sync & /root/.config symlink
mkdir -p /var/lib/xploreos/grokbot-profile /var/lib/xploreos/grokbot-profile/"Grok Bot" /var/lib/xploreos/grokbot-backups /var/lib/xploreos/gdrive-sync /run/xploreos-grokbot /root/.config
chmod 0700 /var/lib/xploreos/grokbot-profile /var/lib/xploreos/grokbot-profile/"Grok Bot" /var/lib/xploreos/grokbot-backups /var/lib/xploreos/gdrive-sync /run/xploreos-grokbot /root/.config
if [[ -d "/root/.config/Grok Bot" && ! -L "/root/.config/Grok Bot" ]]; then
  cp -an "/root/.config/Grok Bot/." /var/lib/xploreos/grokbot-profile/"Grok Bot"/ 2>/dev/null || true
  rm -rf "/root/.config/Grok Bot"
fi
ln -sfn /var/lib/xploreos/grokbot-profile/"Grok Bot" "/root/.config/Grok Bot"
chmod 0700 /root/.config /var/lib/xploreos/grokbot-profile /var/lib/xploreos/grokbot-profile/"Grok Bot" /var/lib/xploreos/grokbot-backups /var/lib/xploreos/gdrive-sync

# Provision stock native Linux x86_64 Grok Bot Thick Client into /opt/grokbot/ (idempotent, zero FUSE)
GROKBOT_DIR="/opt/grokbot"
GROKBOT_MANIFEST_URL="${XPLOREOS_GROKBOT_MANIFEST_URL:-https://api2.cursor.sh/updates/api/download/stable/linux-x64/sand}"
GROKBOT_PINNED_VERSION="${XPLOREOS_GROKBOT_PINNED_VERSION:-1.14.0}"
GROKBOT_FALLBACK_RPM_URL="${XPLOREOS_GROKBOT_FALLBACK_RPM_URL:-https://downloads.cursor.com/grokbot/stable/ca06e62d39cec89bf1a79e14035cdf8ff12a959e/linux/x64/grok-bot-1.14.0-1.x86_64.rpm}"
GROKBOT_CURRENT_VER=""
if [[ -f "${GROKBOT_DIR}/version" ]]; then
  GROKBOT_CURRENT_VER="$(head -n 1 "${GROKBOT_DIR}/version" 2>/dev/null | tr -d '\r\n' || true)"
fi
GROKBOT_TARGET_URL="${XPLOREOS_GROKBOT_PACKAGE_URL:-}"
GROKBOT_TARGET_VER="${GROKBOT_PINNED_VERSION}"
if [[ -z "${GROKBOT_TARGET_URL}" ]]; then
  GROKBOT_MANIFEST_JSON="$(curl -fsSL --connect-timeout 8 --max-time 15 "${GROKBOT_MANIFEST_URL}" 2>/dev/null || true)"
  if [[ -n "${GROKBOT_MANIFEST_JSON}" ]] && command -v python3 >/dev/null 2>&1; then
    GROKBOT_MANIFEST_URL_PARSED="$(printf '%s' "${GROKBOT_MANIFEST_JSON}" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("rpmUrl") or d.get("downloadUrl") or "")' 2>/dev/null || true)"
    GROKBOT_MANIFEST_VER_PARSED="$(printf '%s' "${GROKBOT_MANIFEST_JSON}" | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("version") or "")' 2>/dev/null || true)"
    if [[ -n "${GROKBOT_MANIFEST_URL_PARSED}" ]]; then
      GROKBOT_TARGET_URL="${GROKBOT_MANIFEST_URL_PARSED}"
    fi
    if [[ -n "${GROKBOT_MANIFEST_VER_PARSED}" ]]; then
      GROKBOT_TARGET_VER="${GROKBOT_MANIFEST_VER_PARSED}"
    fi
  fi
fi
if [[ -z "${GROKBOT_TARGET_URL}" ]]; then
  GROKBOT_TARGET_URL="${GROKBOT_FALLBACK_RPM_URL}"
fi
if [[ -x "${GROKBOT_DIR}/grok-bot" && -n "${GROKBOT_CURRENT_VER}" && "${GROKBOT_CURRENT_VER}" == "${GROKBOT_TARGET_VER}" && "${XPLOREOS_GROKBOT_FORCE_REINSTALL:-0}" != "1" ]]; then
  echo "[deploy] Native Grok Bot Thick Client v${GROKBOT_CURRENT_VER} already installed at ${GROKBOT_DIR}/grok-bot; skipping download."
elif [[ -x /usr/lib/grokbot/grok-bot && -f /usr/lib/grokbot/version && "$(head -n 1 /usr/lib/grokbot/version | tr -d '\r\n')" == "${GROKBOT_TARGET_VER}" && "${XPLOREOS_GROKBOT_FORCE_REINSTALL:-0}" != "1" ]]; then
  echo "[deploy] Stock immutable Grok Bot v${GROKBOT_TARGET_VER} present in /usr/lib/grokbot; linking ${GROKBOT_DIR}."
  if [[ ! -e "${GROKBOT_DIR}" ]]; then
    ln -sfn /usr/lib/grokbot "${GROKBOT_DIR}"
  fi
else
  echo "[deploy] Installing native Grok Bot Thick Client v${GROKBOT_TARGET_VER} -> ${GROKBOT_DIR}..."
  GB_TMP="/tmp/xploreos-grokbot-dl"
  rm -rf "${GB_TMP}" "${GROKBOT_DIR}.new"
  mkdir -p "${GB_TMP}/extract" "${GROKBOT_DIR}.new"
  GB_OK="0"
  case "${GROKBOT_TARGET_URL}" in
    *.rpm)
      if curl -fsSL --retry 2 --connect-timeout 10 --max-time 300 "${GROKBOT_TARGET_URL}" -o "${GB_TMP}/grok-bot.rpm"; then
        RPM_ARCH="$(rpm -qp --qf '%{ARCH}\n' "${GB_TMP}/grok-bot.rpm" 2>/dev/null || true)"
        RPM_VER="$(rpm -qp --qf '%{VERSION}\n' "${GB_TMP}/grok-bot.rpm" 2>/dev/null || true)"
        if [[ "${RPM_ARCH}" == "x86_64" ]] && (cd "${GB_TMP}/extract" && rpm2cpio "${GB_TMP}/grok-bot.rpm" | cpio -id --quiet); then
          if [[ -d "${GB_TMP}/extract/opt/Grok Bot" ]]; then
            cp -a "${GB_TMP}/extract/opt/Grok Bot/." "${GROKBOT_DIR}.new/"
          else
            GB_FOUND="$(find "${GB_TMP}/extract" -type f -name 'grok-bot' | head -n 1 || true)"
            if [[ -n "${GB_FOUND}" ]]; then
              cp -a "$(dirname "${GB_FOUND}")/." "${GROKBOT_DIR}.new/"
            fi
          fi
          if [[ -n "${RPM_VER}" ]]; then
            GROKBOT_TARGET_VER="${RPM_VER}"
          fi
          GB_OK="1"
        else
          echo "[deploy] WARNING: Grok Bot RPM verification/extraction failed (arch=${RPM_ARCH:-unknown})." >&2
        fi
      else
        echo "[deploy] WARNING: Unable to download Grok Bot RPM (${GROKBOT_TARGET_URL}); offline fallback active." >&2
      fi
      ;;
    *.AppImage)
      if curl -fsSL --retry 2 --connect-timeout 10 --max-time 300 "${GROKBOT_TARGET_URL}" -o "${GB_TMP}/GrokBot.AppImage"; then
        chmod 0755 "${GB_TMP}/GrokBot.AppImage"
        if (cd "${GB_TMP}/extract" && (unsquashfs -d squashfs-root "${GB_TMP}/GrokBot.AppImage" >/dev/null 2>&1 || "${GB_TMP}/GrokBot.AppImage" --appimage-extract >/dev/null 2>&1)); then
          cp -a "${GB_TMP}/extract/squashfs-root/." "${GROKBOT_DIR}.new/"
          if [[ ! -x "${GROKBOT_DIR}.new/grok-bot" && -x "${GROKBOT_DIR}.new/AppRun" ]]; then
            ln -sfn "${GROKBOT_DIR}/AppRun" "${GROKBOT_DIR}.new/grok-bot"
          fi
          GB_OK="1"
        else
          echo "[deploy] WARNING: Failed to extract Grok Bot AppImage." >&2
        fi
      else
        echo "[deploy] WARNING: Unable to download Grok Bot AppImage (${GROKBOT_TARGET_URL}); offline fallback active." >&2
      fi
      ;;
    *)
      if curl -fsSL --retry 2 --connect-timeout 10 --max-time 300 "${GROKBOT_TARGET_URL}" -o "${GROKBOT_DIR}.new/grok-bot"; then
        chmod 0755 "${GROKBOT_DIR}.new/grok-bot"
        GB_OK="1"
      else
        echo "[deploy] WARNING: Unable to download Grok Bot binary (${GROKBOT_TARGET_URL}); offline fallback active." >&2
      fi
      ;;
  esac
  if [[ "${GB_OK}" == "1" && -x "${GROKBOT_DIR}.new/grok-bot" ]]; then
    chmod 0755 "${GROKBOT_DIR}.new/grok-bot"
    printf '%s\n' "${GROKBOT_TARGET_VER}" > "${GROKBOT_DIR}.new/version"
    chmod 0644 "${GROKBOT_DIR}.new/version"
    rm -rf "${GROKBOT_DIR}.prev"
    if [[ -L "${GROKBOT_DIR}" ]]; then
      rm -f "${GROKBOT_DIR}"
    elif [[ -d "${GROKBOT_DIR}" ]]; then
      mv "${GROKBOT_DIR}" "${GROKBOT_DIR}.prev"
    fi
    mv "${GROKBOT_DIR}.new" "${GROKBOT_DIR}"
    rm -rf "${GROKBOT_DIR}.prev"
    echo "[deploy] Installed native Grok Bot Thick Client v${GROKBOT_TARGET_VER} -> ${GROKBOT_DIR}/grok-bot"
  else
    rm -rf "${GROKBOT_DIR}.new"
    mkdir -p "${GROKBOT_DIR}"
    if [[ ! -x "${GROKBOT_DIR}/grok-bot" ]]; then
      echo "[deploy] WARNING: Native Grok Bot Thick Client not installed (offline or download failed); Chromium web fallback will be used until installed." >&2
    fi
  fi
  rm -rf "${GB_TMP}"
fi
if [[ -f "${INSTALL_ROOT}/etc/bluetooth/main.conf" ]]; then
  mkdir -p /etc/bluetooth
  cp -f "${INSTALL_ROOT}/etc/bluetooth/main.conf" /etc/bluetooth/main.conf
  chmod 0644 /etc/bluetooth/main.conf
fi
# Grant kid account input-group permissions for USB/Bluetooth gamepads & hidraw (Fedora Atomic /etc/group sync)
if id kid >/dev/null 2>&1 && getent group input >/dev/null 2>&1; then
  if ! grep -q '^input:' /etc/group 2>/dev/null; then
    getent group input >> /etc/group 2>/dev/null || true
  fi
  usermod -aG input kid 2>/dev/null || true
fi
for gmod in uinput uhid joydev xpad hid_nintendo hid_playstation hid_sony btusb; do
  modprobe "${gmod}" 2>/dev/null || true
done
if command -v udevadm >/dev/null 2>&1; then
  udevadm control --reload-rules 2>/dev/null || true
  udevadm trigger --subsystem-match=input --subsystem-match=hidraw 2>/dev/null || true
fi
if command -v rfkill >/dev/null 2>&1; then
  rfkill unblock bluetooth 2>/dev/null || true
fi
if systemctl list-unit-files bluetooth.service >/dev/null 2>&1; then
  systemctl enable --now bluetooth.service 2>/dev/null || true
  systemctl restart bluetooth.service 2>/dev/null || true
fi
# Install loose rp_filter sysctl & firewalld rules for simultaneous Home Wi-Fi + Tailscale :8443 access
if [[ -f "${INSTALL_ROOT}/etc/sysctl.d/90-xploreos-net.conf" ]]; then
  mkdir -p /etc/sysctl.d
  cp -f "${INSTALL_ROOT}/etc/sysctl.d/90-xploreos-net.conf" /etc/sysctl.d/90-xploreos-net.conf
  chmod 0644 /etc/sysctl.d/90-xploreos-net.conf
  sysctl -p /etc/sysctl.d/90-xploreos-net.conf 2>/dev/null || true
fi
if command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active --quiet firewalld 2>/dev/null; then
  firewall-cmd --permanent --zone=trusted --add-interface=tailscale0 >/dev/null 2>&1 || true
  firewall-cmd --permanent --add-port=8443/tcp >/dev/null 2>&1 || true
  firewall-cmd --permanent --add-port=41641/udp >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
fi
# Prevent Avahi mDNS from advertising tailscale0 or link-local IPv6 fe80:: records that break iOS Safari with Tailscale ON
if [[ -f /etc/avahi/avahi-daemon.conf ]]; then
  sed -i -E \
    -e 's/^#?use-ipv6=.*/use-ipv6=no/' \
    -e 's/^#?deny-interfaces=.*/deny-interfaces=tailscale0/' \
    -e 's/^#?publish-aaaa-on-ipv4=.*/publish-aaaa-on-ipv4=no/' \
    /etc/avahi/avahi-daemon.conf 2>/dev/null || true
  grep -q '^deny-interfaces=' /etc/avahi/avahi-daemon.conf || sed -i '/^\[server\]/a deny-interfaces=tailscale0' /etc/avahi/avahi-daemon.conf 2>/dev/null || true
  grep -q '^publish-aaaa-on-ipv4=' /etc/avahi/avahi-daemon.conf || sed -i '/^\[publish\]/a publish-aaaa-on-ipv4=no' /etc/avahi/avahi-daemon.conf 2>/dev/null || true
  systemctl restart avahi-daemon 2>/dev/null || true
fi
# Disable CS4208 idle codec power-save live to eliminate mic wakeup DC pops on 2015 MacBook Pro
if [[ -w /sys/module/snd_hda_intel/parameters/power_save ]]; then
  echo 0 > /sys/module/snd_hda_intel/parameters/power_save 2>/dev/null || true
fi
if [[ -w /sys/module/snd_hda_intel/parameters/power_save_controller ]]; then
  echo N > /sys/module/snd_hda_intel/parameters/power_save_controller 2>/dev/null || true
fi

# Use Wayland Chromium shell serving live v0.3 shell-dist from http://127.0.0.1:4000/
# (stored in kid-readable RUNNERS_DIR so /etc/xploreos remains 0750 root-only)
cat > "${RUNNERS_DIR}/shell.env" <<'EOF'
XPLOREOS_PREFER_WEB_SHELL=1
XPLOREOS_SHELL_URL=http://127.0.0.1:4000/
EOF
chmod 0644 "${RUNNERS_DIR}/shell.env"
rm -f /etc/xploreos/shell.env

# Provision per-child profile POSIX directory
KID_UID="$(id -u kid 2>/dev/null || echo 1001)"
KID_GID="$(id -g kid 2>/dev/null || echo "${KID_UID}")"
mkdir -p \
  /var/home/kid/profiles/child-explorer/Desk/"My Stories" \
  /var/home/kid/profiles/child-explorer/Desk/"My Art" \
  /var/home/kid/profiles/child-explorer/Desk/School \
  /var/home/kid/profiles/child-explorer/Desk/Trash \
  /var/home/kid/profiles/child-explorer/saves \
  /var/home/kid/.cache/xploreos-shell-chromium \
  "${STT_DIR}" \
  "${OCR_DIR}"
chown -R "${KID_UID}:${KID_GID}" /var/home/kid/profiles /var/home/kid/.cache/xploreos-shell-chromium

# Stage local offline OCR language data (eng.traineddata.gz + uncompressed eng.traineddata) into /var/lib/xploreos/ocr
if [[ -d "${INSTALL_ROOT}/agent/assets/ocr" ]]; then
  cp -a "${INSTALL_ROOT}/agent/assets/ocr/." "${OCR_DIR}/"
  if [[ -f "${OCR_DIR}/eng.traineddata.gz" && ! -f "${OCR_DIR}/eng.traineddata" ]] && command -v gzip >/dev/null 2>&1; then
    gzip -dc "${OCR_DIR}/eng.traineddata.gz" > "${OCR_DIR}/eng.traineddata" 2>/dev/null || true
  fi
  chmod -R a+rX "${OCR_DIR}"
fi

# Provision native DuckStation Flatpak for full-speed 60fps hardware-accelerated PS1 & PlayStation Mouse games (best-effort)
if command -v flatpak >/dev/null 2>&1 && flatpak remotes --columns=name 2>/dev/null | grep -qx 'flathub'; then
  if ! flatpak info org.duckstation.DuckStation >/dev/null 2>&1; then
    echo "[deploy] Installing DuckStation Flatpak for native hardware-accelerated PS1 & mouse support..."
    flatpak install -y --noninteractive flathub org.duckstation.DuckStation || \
      echo "[deploy] WARNING: Could not install org.duckstation.DuckStation (offline?); browser fallback will be used."
  fi
fi

# Ensure native tesseract + tesseract-langpack-eng + libheif-tools are installed for local worksheet OCR & .HEIC decoding (idempotent)
if ! tesseract --list-langs >/dev/null 2>&1 || ! heif-convert --version >/dev/null 2>&1; then
  echo "[deploy] Provisioning tesseract + tesseract-langpack-eng + libheif-tools for local worksheet OCR..."
  OCR_NATIVE_OK="0"
  if command -v rpm-ostree >/dev/null 2>&1; then
    if rpm-ostree install --idempotent --allow-inactive --apply-live -y tesseract tesseract-langpack-eng libheif libheif-tools 2>/dev/null; then
      if tesseract --list-langs >/dev/null 2>&1 && heif-convert --version >/dev/null 2>&1; then
        OCR_NATIVE_OK="1"
      fi
    fi
  elif command -v dnf5 >/dev/null 2>&1; then
    if dnf5 install -y --setopt=install_weak_deps=False tesseract tesseract-langpack-eng libheif libheif-tools 2>/dev/null; then
      if tesseract --list-langs >/dev/null 2>&1 && heif-convert --version >/dev/null 2>&1; then
        OCR_NATIVE_OK="1"
      fi
    fi
  fi

  # Fallback when rpm-ostree cannot live-layer on read-only /usr (e.g., BLS overlay initrd filename quirk):
  # Download x86_64/noarch RPMs + deps via dnf5 download, unpack into /var/lib/xploreos/ocr/sysroot, and install /usr/local/bin wrappers.
  if [[ "${OCR_NATIVE_OK}" != "1" ]] && command -v dnf5 >/dev/null 2>&1 && command -v rpm2cpio >/dev/null 2>&1 && command -v cpio >/dev/null 2>&1; then
    echo "[deploy] Falling back to userspace x86_64 RPM sysroot for tesseract + libheif-tools -> ${OCR_DIR}/sysroot..."
    OCR_RPM_TMP="/tmp/xploreos-ocr-rpms"
    OCR_SYSROOT="${OCR_DIR}/sysroot"
    rm -rf "${OCR_RPM_TMP}" "${OCR_SYSROOT}"
    mkdir -p "${OCR_RPM_TMP}" "${OCR_SYSROOT}"
    if dnf5 download --arch x86_64 --arch noarch --destdir="${OCR_RPM_TMP}" --resolve tesseract.x86_64 tesseract-langpack-eng libheif.x86_64 libheif-tools.x86_64 2>/dev/null; then
      for rpm_file in "${OCR_RPM_TMP}"/*.x86_64.rpm "${OCR_RPM_TMP}"/*.noarch.rpm; do
        [[ -f "${rpm_file}" ]] || continue
        (cd "${OCR_SYSROOT}" && rpm2cpio "${rpm_file}" | cpio -id --quiet 2>/dev/null) || true
      done
      chmod -R a+rX "${OCR_SYSROOT}"
      mkdir -p "${OCR_SYSROOT}/usr/share/tesseract/tessdata/configs"
      printf 'tessedit_create_tsv 1\n' > "${OCR_SYSROOT}/usr/share/tesseract/tessdata/configs/tsv"
      chmod 0644 "${OCR_SYSROOT}/usr/share/tesseract/tessdata/configs/tsv"
      if [[ -x "${OCR_SYSROOT}/usr/bin/tesseract" && ! -x /usr/bin/tesseract ]]; then
        cat > /usr/local/bin/tesseract <<EOF
#!/usr/bin/env bash
export LD_LIBRARY_PATH="${OCR_SYSROOT}/usr/lib64:${OCR_SYSROOT}/usr/lib:/usr/lib64:/usr/lib\${LD_LIBRARY_PATH:+:\$LD_LIBRARY_PATH}"
if [[ -f "${OCR_DIR}/eng.traineddata" ]]; then
  export TESSDATA_PREFIX="${OCR_DIR}"
elif [[ -f "${OCR_SYSROOT}/usr/share/tesseract/tessdata/eng.traineddata" ]]; then
  export TESSDATA_PREFIX="${OCR_SYSROOT}/usr/share/tesseract/tessdata"
fi
exec "${OCR_SYSROOT}/usr/bin/tesseract" "\$@"
EOF
        chmod 0755 /usr/local/bin/tesseract
      fi
      if [[ -x "${OCR_SYSROOT}/usr/bin/heif-convert" && ! -x /usr/bin/heif-convert ]]; then
        cat > /usr/local/bin/heif-convert <<EOF
#!/usr/bin/env bash
export LD_LIBRARY_PATH="${OCR_SYSROOT}/usr/lib64:${OCR_SYSROOT}/usr/lib:/usr/lib64:/usr/lib\${LD_LIBRARY_PATH:+:\$LD_LIBRARY_PATH}"
exec "${OCR_SYSROOT}/usr/bin/heif-convert" "\$@"
EOF
        chmod 0755 /usr/local/bin/heif-convert
      fi
    else
      echo "[deploy] WARNING: Could not download OCR/HEIF RPMs via dnf5; local WASM OCR & heic-convert fallback will be used."
    fi
    rm -rf "${OCR_RPM_TMP}"
  fi
fi

# Verify OCR & HEIF CLI readiness (non-fatal; local WASM fallback remains active if offline)
if command -v tesseract >/dev/null 2>&1; then
  echo "[deploy] Verifying tesseract langs:"
  tesseract --list-langs 2>&1 | head -n 10 || true
else
  echo "[deploy] INFO: Native tesseract CLI not found; agent will use local offline tesseract.js WASM (${OCR_DIR})."
fi
if command -v heif-convert >/dev/null 2>&1; then
  echo "[deploy] Verifying heif-convert:"
  heif-convert --version 2>&1 | head -n 3 || true
fi

# Provision offline local STT engine (sherpa-onnx-offline static Linux x64 + Moonshine tiny-en int8) if missing
if [[ ! -x /usr/local/bin/sherpa-onnx-offline || ! -f "${STT_DIR}/tokens.txt" ]]; then
  echo "[deploy] Installing local offline STT (sherpa-onnx-offline + Moonshine tiny-en int8)..."
  STT_TMP="/tmp/xploreos-stt-dl"
  rm -rf "${STT_TMP}"
  mkdir -p "${STT_TMP}"
  if [[ ! -x /usr/local/bin/sherpa-onnx-offline ]]; then
    if curl -fsSL "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-v2.0.4-linux-x64-static-no-tts.tar.bz2" -o "${STT_TMP}/sherpa.tar.bz2"; then
      tar -xjf "${STT_TMP}/sherpa.tar.bz2" -C "${STT_TMP}"
      SHERPA_BIN="$(find "${STT_TMP}" -type f -name 'sherpa-onnx-offline' | head -n 1 || true)"
      if [[ -n "${SHERPA_BIN}" ]]; then
        install -m 0755 "${SHERPA_BIN}" /usr/local/bin/sherpa-onnx-offline
      fi
    else
      echo "[deploy] WARNING: Failed to download sherpa-onnx-offline; skipping offline STT binary."
    fi
  fi
  if [[ ! -f "${STT_DIR}/tokens.txt" ]]; then
    if curl -fsSL "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-moonshine-tiny-en-int8.tar.bz2" -o "${STT_TMP}/model.tar.bz2"; then
      tar -xjf "${STT_TMP}/model.tar.bz2" -C "${STT_TMP}"
      MODEL_DIR="$(find "${STT_TMP}" -type f -name 'tokens.txt' -exec dirname {} \; | head -n 1 || true)"
      if [[ -n "${MODEL_DIR}" ]]; then
        cp -a "${MODEL_DIR}/." "${STT_DIR}/"
      fi
    else
      echo "[deploy] WARNING: Failed to download Moonshine tiny-en int8 model; skipping."
    fi
  fi
  rm -rf "${STT_TMP}"
fi

# Install fast-boot xploreos-agent.service (no network-online.target wait!) & xploreos-firstboot.service
if [[ -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-agent.service" ]]; then
  cp -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-agent.service" /etc/systemd/system/xploreos-agent.service
  chmod 0644 /etc/systemd/system/xploreos-agent.service
fi
if [[ -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-firstboot.service" ]]; then
  sed \
    -e "s|/usr/libexec/xploreos/|${RUNNERS_DIR}/|g" \
    "${INSTALL_ROOT}/etc/systemd/system/xploreos-firstboot.service" \
    > /etc/systemd/system/xploreos-firstboot.service
  chmod 0644 /etc/systemd/system/xploreos-firstboot.service
fi

# Mask unneeded Fedora appstream metadata refresh (burns 66s CPU & 431 MB RAM on every boot)
systemctl mask fedora-atomic-desktop-appstream-cache-refresh.service 2>/dev/null || true
systemctl mask fedora-atomic-desktop-appstream-cache-refresh.timer 2>/dev/null || true

# Configure systemd drop-in for xploreos-agent to run v0.3 live overlay
mkdir -p /etc/systemd/system/xploreos-agent.service.d
cat > /etc/systemd/system/xploreos-agent.service.d/v03-live.conf <<EOF
[Service]
WorkingDirectory=${INSTALL_ROOT}/agent
Environment=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
Environment=XPLOREOS_OCR_DATA_DIR=${OCR_DIR}
Environment=XPLOREOS_SHELL_DIST_DIR=${INSTALL_ROOT}/shell-dist
Environment=XPLOREOS_PARENT_DASHBOARD_DIR=${INSTALL_ROOT}/parent-dashboard/dist
Environment=XPLOREOS_ASSETS_DIR=${INSTALL_ROOT}/assets
Environment=XPLOREOS_STARTER_GAMES_DIR=${INSTALL_ROOT}/starter-games
Environment=XPLOREOS_PROFILES_ROOT=/var/home/kid/profiles
Environment=XPLOREOS_STT_DIR=${STT_DIR}
Environment=XPLOREOS_RUNNERS_DIR=${RUNNERS_DIR}
Environment=XPLOREOS_GROKBOT_PROFILE_DIR=/var/lib/xploreos/grokbot-profile
Environment=XDG_CONFIG_HOME=/var/lib/xploreos/grokbot-profile
Environment=XPLOREOS_GROKBOT_RUNTIME_DIR=/run/xploreos-grokbot
ExecStart=
ExecStart=/usr/bin/node ${INSTALL_ROOT}/agent/dist/index.js
EOF

# Reload nftables air-gap rules
nft -f /etc/nftables/xploreos-sandbox.nft || true

# Ensure port 8443/tcp open on LAN firewalld
if command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active firewalld >/dev/null 2>&1; then
  firewall-cmd --permanent --add-port=8443/tcp >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
fi

# Install updated 2015 MacBook Pro ACPI + discrete Radeon power-off service
if [[ -f "${INSTALL_ROOT}/etc/systemd/system/mbp2015-acpi.service" ]]; then
  cp -f "${INSTALL_ROOT}/etc/systemd/system/mbp2015-acpi.service" /etc/systemd/system/mbp2015-acpi.service
  chmod 0644 /etc/systemd/system/mbp2015-acpi.service
fi

# Install Silent 2015 MacBook Pro Fan Controller (xploreos-fand.service) when mbpfan < 2.5.0 or missing
USE_XPLOREOS_FAND="1"
if command -v mbpfan >/dev/null 2>&1; then
  MBP_VER="$(mbpfan -v 2>&1 | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n 1 || true)"
  if [[ -n "${MBP_VER}" ]] && python3 -c "import sys; v=tuple(int(x) for x in sys.argv[1].split('.')); sys.exit(0 if v >= (2,5,0) else 1)" "${MBP_VER}" 2>/dev/null; then
    USE_XPLOREOS_FAND="0"
  fi
fi
if [[ -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-fand.service" ]]; then
  sed \
    -e "s|/usr/libexec/xploreos/|${RUNNERS_DIR}/|g" \
    "${INSTALL_ROOT}/etc/systemd/system/xploreos-fand.service" \
    > /etc/systemd/system/xploreos-fand.service
  chmod 0644 /etc/systemd/system/xploreos-fand.service
fi

# Install Headless Grokbot Thick Client systemd unit
if [[ -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-grokbot-app.service" ]]; then
  sed \
    -e "s|/usr/libexec/xploreos/|${RUNNERS_DIR}/|g" \
    "${INSTALL_ROOT}/etc/systemd/system/xploreos-grokbot-app.service" \
    > /etc/systemd/system/xploreos-grokbot-app.service
  chmod 0644 /etc/systemd/system/xploreos-grokbot-app.service
fi

# Install 2015 MacBook Pro false BD PROCHOT thermal-safety guard & post-sleep fan restart hook
if [[ -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-prochot-guard.service" ]]; then
  sed \
    -e "s|/usr/libexec/xploreos/|${RUNNERS_DIR}/|g" \
    "${INSTALL_ROOT}/etc/systemd/system/xploreos-prochot-guard.service" \
    > /etc/systemd/system/xploreos-prochot-guard.service
  chmod 0644 /etc/systemd/system/xploreos-prochot-guard.service
  mkdir -p /etc/systemd/system-sleep
  cat > /etc/systemd/system-sleep/xploreos-prochot-guard <<EOF
#!/bin/sh
if [ "\$1" = "post" ]; then
  /usr/bin/python3 ${RUNNERS_DIR}/xploreos-prochot-guard.py || true
  systemctl try-restart xploreos-fand.service mbpfan.service 2>/dev/null || true
fi
exit 0
EOF
  chmod 0755 /etc/systemd/system-sleep/xploreos-prochot-guard
fi

# Restart thermal, Grokbot headless session & xploreos-agent services
systemctl daemon-reload
systemctl restart mbp2015-acpi.service 2>/dev/null || true
if [[ -f /etc/systemd/system/xploreos-prochot-guard.service ]]; then
  # Migrate from old multi-user.target.wants -> early sysinit.target.wants so 3.1 GHz CPU unlocks at t=1.5s
  rm -f /etc/systemd/system/multi-user.target.wants/xploreos-prochot-guard.service
  systemctl enable --now xploreos-prochot-guard.service || true
fi
if [[ "${USE_XPLOREOS_FAND}" == "1" && -f /etc/systemd/system/xploreos-fand.service ]]; then
  systemctl disable --now mbpfan.service 2>/dev/null || true
  systemctl enable --now xploreos-fand.service || true
  systemctl restart xploreos-fand.service || true
else
  systemctl disable --now xploreos-fand.service 2>/dev/null || true
  systemctl enable --now mbpfan.service 2>/dev/null || true
  systemctl restart mbpfan.service || true
fi
if [[ -f /etc/systemd/system/xploreos-grokbot-app.service ]]; then
  systemctl enable --now xploreos-grokbot-app.service || true
  systemctl restart xploreos-grokbot-app.service || true
fi
systemctl restart xploreos-agent.service
# Ensure CUPS & driverless IPP Everywhere printing services are enabled and auto-provision any discovered LAN/USB printer
if command -v systemctl >/dev/null 2>&1; then
  systemctl enable --now avahi-daemon.service 2>/dev/null || true
  systemctl enable --now cups.socket cups.service 2>/dev/null || true
  systemctl enable --now cups-browsed.service 2>/dev/null || true
fi
if command -v lpstat >/dev/null 2>&1 && command -v lpadmin >/dev/null 2>&1 && command -v lpinfo >/dev/null 2>&1; then
  if ! lpstat -a 2>/dev/null | grep -q 'accepting requests'; then
    FIRST_URI="$(lpinfo -v 2>/dev/null | awk '$2 ~ /^(ipps|ipp|dnssd):\/\// {print $2; exit}')"
    if [[ -n "${FIRST_URI}" ]]; then
      RAW_NAME="$(printf '%s' "${FIRST_URI}" | sed -E 's|^[a-z]+://([^./?]+).*|\1|' | python3 -c 'import sys,urllib.parse,re; s=urllib.parse.unquote(sys.stdin.read().strip()); print(re.sub(r"[^A-Za-z0-9_-]+","_",s).strip("_") or "XploreOS_Printer")' 2>/dev/null || echo "XploreOS_Printer")"
      echo "[deploy] Auto-configuring driverless IPP Everywhere printer ${RAW_NAME} (${FIRST_URI})..."
      lpadmin -p "${RAW_NAME}" -E -v "${FIRST_URI}" -m everywhere 2>/dev/null || true
      lpadmin -d "${RAW_NAME}" 2>/dev/null || true
      cupsenable "${RAW_NAME}" 2>/dev/null || true
      cupsaccept "${RAW_NAME}" 2>/dev/null || true
    fi
  fi
  echo "[deploy] Configured printers:"
  lpstat -p -d 2>&1 || true
fi
for _ in $(seq 1 80); do
  if curl -fsS -m 1 http://127.0.0.1:4000/api/kid/controls >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done

# Cleanly terminate any stray kid shell supervisors/browsers before restarting greetd/Sway
pkill -u kid -f 'launch-shell\.sh|xploreos-shell|xploreos-shell-fallback|xploreos-shell-chromium' 2>/dev/null || true
systemctl restart greetd.service
sleep 4

echo "[deploy] Checking live health..."
curl -fsS -m 3 http://127.0.0.1:4000/api/kid/telemetry | head -c 300
echo ""
echo "[deploy] Checking remote-desktop status..."
"${RUNNERS_DIR}/remote-desktop.sh" status || true
echo "[deploy] Syncing Grok Bot session descriptor..."
/usr/bin/node "${RUNNERS_DIR}/grokbot-sync-session.mjs" --force --json || true
echo "[deploy] Checking gbot doctor..."
/usr/local/bin/gbot doctor --json || true
echo "[deploy] Checking gbot bots list..."
/usr/local/bin/gbot bots list --json || true
if [[ "${2:-}" == "--verify-live-worksheet" || "${XPLOREOS_VERIFY_LIVE_WORKSHEET:-0}" == "1" ]]; then
  if [[ -f "${INSTALL_ROOT}/agent/scripts/verify-live-grokbot-worksheet.mjs" ]]; then
    echo "[deploy] Running live GrokBot worksheet blueprint verification..."
    XDG_CONFIG_HOME="/var/lib/xploreos/grokbot-profile" \
      XPLOREOS_GROKBOT_PROFILE_DIR="/var/lib/xploreos/grokbot-profile" \
      /usr/bin/node "${INSTALL_ROOT}/agent/scripts/verify-live-grokbot-worksheet.mjs"
  fi
fi
echo "[deploy] Verifying UID kid WAN air-gap..."
su -s /bin/sh kid -c 'curl -fsS --connect-timeout 2 -m 3 https://1.1.1.1 >/dev/null 2>&1' && echo '[deploy] WARN: kid WAN reachable!' || echo '[deploy] OK: UID kid WAN blocked by nftables'
echo "[deploy] DONE"
