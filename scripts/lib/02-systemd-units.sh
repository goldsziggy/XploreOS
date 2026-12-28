# Provision offline OCR/STT/Flatpak assets and install/restart XploreOS systemd units.
# Sourced by scripts/install-live-mac.sh.

provision_offline_media_and_ocr() {
  # Provision per-child profile POSIX directory
  local KID_UID KID_GID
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
    local OCR_NATIVE_OK="0"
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
      local OCR_RPM_TMP="/tmp/xploreos-ocr-rpms"
      local OCR_SYSROOT="${OCR_DIR}/sysroot"
      rm -rf "${OCR_RPM_TMP}" "${OCR_SYSROOT}"
      mkdir -p "${OCR_RPM_TMP}" "${OCR_SYSROOT}"
      if dnf5 download --arch x86_64 --arch noarch --destdir="${OCR_RPM_TMP}" --resolve tesseract.x86_64 tesseract-langpack-eng libheif.x86_64 libheif-tools.x86_64 2>/dev/null; then
        local rpm_file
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
    local STT_TMP="/tmp/xploreos-stt-dl"
    rm -rf "${STT_TMP}"
    mkdir -p "${STT_TMP}"
    if [[ ! -x /usr/local/bin/sherpa-onnx-offline ]]; then
      if curl -fsSL "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-v2.0.4-linux-x64-static-no-tts.tar.bz2" -o "${STT_TMP}/sherpa.tar.bz2"; then
        tar -xjf "${STT_TMP}/sherpa.tar.bz2" -C "${STT_TMP}"
        local SHERPA_BIN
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
        local MODEL_DIR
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
}

install_and_restart_systemd_units() {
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

  # Mask unneeded Fedora appstream metadata refresh & cellular ModemManager on Wi-Fi-only kid appliance
  systemctl mask fedora-atomic-desktop-appstream-cache-refresh.service 2>/dev/null || true
  systemctl mask fedora-atomic-desktop-appstream-cache-refresh.timer 2>/dev/null || true
  systemctl mask --now ModemManager.service 2>/dev/null || true

  # Keep CUPS socket-activated on demand instead of holding idle daemons at boot
  if systemctl list-unit-files cups.socket >/dev/null 2>&1; then
    systemctl disable cups.service cups-browsed.service 2>/dev/null || true
    systemctl stop cups-browsed.service 2>/dev/null || true
    systemctl enable --now cups.socket 2>/dev/null || true
  fi

  # Configure systemd drop-in for xploreos-agent to run v0.3 live overlay
  mkdir -p /etc/systemd/system/xploreos-agent.service.d
  cat > /etc/systemd/system/xploreos-agent.service.d/v03-live.conf <<EOF
[Service]
WorkingDirectory=${INSTALL_ROOT}/agent
Environment=MALLOC_ARENA_MAX=2
Environment=NODE_OPTIONS=--max-old-space-size=384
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

  # Install updated ACPI + discrete GPU power-off service
  if [[ -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-acpi.service" ]]; then
    cp -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-acpi.service" /etc/systemd/system/xploreos-acpi.service
    chmod 0644 /etc/systemd/system/xploreos-acpi.service
  fi

  # Install Silent Hardware Fan Controller (xploreos-fand.service) when mbpfan < 2.5.0 or missing
  local USE_XPLOREOS_FAND="1"
  if command -v mbpfan >/dev/null 2>&1; then
    local MBP_VER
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

  # Install false BD PROCHOT thermal-safety boot guard & post-resume recovery service
  if [[ -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-prochot-guard.service" ]]; then
    sed \
      -e "s|/usr/libexec/xploreos/|${RUNNERS_DIR}/|g" \
      "${INSTALL_ROOT}/etc/systemd/system/xploreos-prochot-guard.service" \
      > /etc/systemd/system/xploreos-prochot-guard.service
    chmod 0644 /etc/systemd/system/xploreos-prochot-guard.service
  fi
  if [[ -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-prochot-resume.service" ]]; then
    sed \
      -e "s|/usr/libexec/xploreos/|${RUNNERS_DIR}/|g" \
      "${INSTALL_ROOT}/etc/systemd/system/xploreos-prochot-resume.service" \
      > /etc/systemd/system/xploreos-prochot-resume.service
    chmod 0644 /etc/systemd/system/xploreos-prochot-resume.service
  fi
  if [[ -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-wifi-suspend.service" ]]; then
    cp -f "${INSTALL_ROOT}/etc/systemd/system/xploreos-wifi-suspend.service" /etc/systemd/system/xploreos-wifi-suspend.service
    chmod 0644 /etc/systemd/system/xploreos-wifi-suspend.service
  fi
  # Remove legacy ignored /etc/systemd/system-sleep hook (systemd-sleep only reads /usr/lib/systemd/system-sleep)
  rm -f /etc/systemd/system-sleep/xploreos-prochot-guard

  # Restart thermal, Grokbot headless session & xploreos-agent services
  systemctl daemon-reload
  systemctl restart xploreos-acpi.service 2>/dev/null || true
  if [[ -f /etc/systemd/system/xploreos-prochot-guard.service ]]; then
    # Migrate from old multi-user.target.wants -> early sysinit.target.wants so 3.1 GHz CPU unlocks at t=1.5s
    rm -f /etc/systemd/system/multi-user.target.wants/xploreos-prochot-guard.service
    systemctl enable --now xploreos-prochot-guard.service || true
  fi
  if [[ -f /etc/systemd/system/xploreos-prochot-resume.service ]]; then
    systemctl enable xploreos-prochot-resume.service || true
  fi
  if [[ -f /etc/systemd/system/xploreos-wifi-suspend.service ]]; then
    systemctl enable xploreos-wifi-suspend.service || true
  fi
  if [[ "${USE_XPLOREOS_FAND}" == "1" && -f /etc/systemd/system/xploreos-fand.service ]]; then
    systemctl disable --now mbpfan.service 2>/dev/null || true
    systemctl enable --now xploreos-fand.service || true
    systemctl restart xploreos-fand.service || true
  else
    systemctl disable --now xploreos-fand.service 2>/dev/null || true
    systemctl enable --now mbpfan.service || true
    systemctl restart mbpfan.service || true
  fi
  if [[ -f /etc/systemd/system/xploreos-grokbot-app.service ]]; then
    if [[ -s "/var/lib/xploreos/grokbot-profile/Grok Bot/sand-secrets.json" ]]; then
      if /usr/bin/node "${RUNNERS_DIR}/grokbot-sync-session.mjs" --verify-live >/dev/null 2>&1; then
        systemctl disable --now xploreos-grokbot-app.service 2>/dev/null || true
        systemctl reset-failed xploreos-grokbot-app.service 2>/dev/null || true
      else
        # Token expired or gateway rejected auth: start on-demand headless Electron so it can run DPoP refresh
        systemctl reset-failed xploreos-grokbot-app.service 2>/dev/null || true
        systemctl restart xploreos-grokbot-app.service 2>/dev/null || true
      fi
    else
      systemctl start xploreos-grokbot-app.service 2>/dev/null || true
    fi
  fi
  systemctl restart xploreos-agent.service
}
