# Configure Plymouth boot overlay, Sway/keyd/nftables/hardware OS configs, and networking.
# Sourced by scripts/install-live-mac.sh.

install_plymouth_overlay() {
  # Configure Plymouth console boot splash gracefully on Fedora Atomic live overlay (never fail on read-only /usr)
  if [[ ! -d "${INSTALL_ROOT}/plymouth/xploreos" ]]; then
    return 0
  fi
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
  # and ensure fast/quiet boot args (iommu=pt) on the active BLS entry.
  if [[ -f "${INSTALL_ROOT}/plymouth/xploreos/watermark.png" ]] && command -v cpio >/dev/null 2>&1 && [[ -d /boot/loader/entries ]]; then
    local PLY_STAGE="/tmp/xploreos-plymouth-overlay-root"
    local PLY_IMG="/tmp/xploreos-plymouth-overlay.img"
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
      local BOOT_WAS_RO=0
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
}

install_sway_and_os_configs() {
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
  local keyd_conf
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
    local wdev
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
}

install_bluetooth_and_network_configs() {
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
  local gmod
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
  # Install loose rp_filter & VM tuning sysctls for simultaneous Home Wi-Fi + Tailscale :8443 access and low swap pressure
  if [[ -f "${INSTALL_ROOT}/etc/sysctl.d/90-xploreos-net.conf" ]]; then
    mkdir -p /etc/sysctl.d
    cp -f "${INSTALL_ROOT}/etc/sysctl.d/90-xploreos-net.conf" /etc/sysctl.d/90-xploreos-net.conf
    chmod 0644 /etc/sysctl.d/90-xploreos-net.conf
    sysctl -p /etc/sysctl.d/90-xploreos-net.conf 2>/dev/null || true
  fi
  if [[ -f "${INSTALL_ROOT}/etc/sysctl.d/90-xploreos-vm.conf" ]]; then
    mkdir -p /etc/sysctl.d
    cp -f "${INSTALL_ROOT}/etc/sysctl.d/90-xploreos-vm.conf" /etc/sysctl.d/90-xploreos-vm.conf
    chmod 0644 /etc/sysctl.d/90-xploreos-vm.conf
    sysctl -p /etc/sysctl.d/90-xploreos-vm.conf 2>/dev/null || true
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
  # Disable Intel HDA idle codec power-save live to eliminate mic wakeup DC pops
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
}
