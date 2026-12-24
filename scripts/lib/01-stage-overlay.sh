# Stage XploreOS v0.3 live overlay bundle and provision native Grok Bot Thick Client.
# Sourced by scripts/install-live-mac.sh.

stage_overlay_bundle() {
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

  # Apply any staged sideload app zip updates (/tmp/xploreos-app-updates/<slug>.zip)
  if [[ -d /tmp/xploreos-app-updates ]]; then
    for app_zip in /tmp/xploreos-app-updates/*.zip; do
      [[ -f "${app_zip}" ]] || continue
      local app_slug
      app_slug="$(basename "${app_zip}" .zip)"
      if [[ "${app_slug}" =~ ^[a-z0-9-]+$ ]]; then
        echo "[deploy] Updating sideloaded app '${app_slug}' -> /var/lib/xploreos/apps/${app_slug}"
        rm -rf "/var/lib/xploreos/apps/${app_slug}.new" "/var/lib/xploreos/apps/${app_slug}.prev"
        mkdir -p "/var/lib/xploreos/apps/${app_slug}.new"
        python3 -m zipfile -e "${app_zip}" "/var/lib/xploreos/apps/${app_slug}.new"
        chmod -R a+rX "/var/lib/xploreos/apps/${app_slug}.new"
        if [[ -d "/var/lib/xploreos/apps/${app_slug}" ]]; then
          mv "/var/lib/xploreos/apps/${app_slug}" "/var/lib/xploreos/apps/${app_slug}.prev"
        fi
        mv "/var/lib/xploreos/apps/${app_slug}.new" "/var/lib/xploreos/apps/${app_slug}"
        rm -rf "/var/lib/xploreos/apps/${app_slug}.prev" "${app_zip}"
      fi
    done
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
}

provision_grokbot_thick_client() {
  # Provision stock native Linux x86_64 Grok Bot Thick Client into /opt/grokbot/ (idempotent, zero FUSE)
  local GROKBOT_DIR="/opt/grokbot"
  local GROKBOT_MANIFEST_URL="${XPLOREOS_GROKBOT_MANIFEST_URL:-https://api2.cursor.sh/updates/api/download/stable/linux-x64/sand}"
  local GROKBOT_PINNED_VERSION="${XPLOREOS_GROKBOT_PINNED_VERSION:-1.14.0}"
  local GROKBOT_FALLBACK_RPM_URL="${XPLOREOS_GROKBOT_FALLBACK_RPM_URL:-https://downloads.cursor.com/grokbot/stable/ca06e62d39cec89bf1a79e14035cdf8ff12a959e/linux/x64/grok-bot-1.14.0-1.x86_64.rpm}"
  local GROKBOT_CURRENT_VER=""
  if [[ -f "${GROKBOT_DIR}/version" ]]; then
    GROKBOT_CURRENT_VER="$(head -n 1 "${GROKBOT_DIR}/version" 2>/dev/null | tr -d '\r\n' || true)"
  fi
  local GROKBOT_TARGET_URL="${XPLOREOS_GROKBOT_PACKAGE_URL:-}"
  local GROKBOT_TARGET_VER="${GROKBOT_PINNED_VERSION}"
  if [[ -z "${GROKBOT_TARGET_URL}" ]]; then
    local GROKBOT_MANIFEST_JSON
    GROKBOT_MANIFEST_JSON="$(curl -fsSL --connect-timeout 8 --max-time 15 "${GROKBOT_MANIFEST_URL}" 2>/dev/null || true)"
    if [[ -n "${GROKBOT_MANIFEST_JSON}" ]] && command -v python3 >/dev/null 2>&1; then
      local GROKBOT_MANIFEST_URL_PARSED GROKBOT_MANIFEST_VER_PARSED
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
    local GB_TMP="/tmp/xploreos-grokbot-dl"
    rm -rf "${GB_TMP}" "${GROKBOT_DIR}.new"
    mkdir -p "${GB_TMP}/extract" "${GROKBOT_DIR}.new"
    local GB_OK="0"
    case "${GROKBOT_TARGET_URL}" in
      *.rpm)
        if curl -fsSL --retry 2 --connect-timeout 10 --max-time 300 "${GROKBOT_TARGET_URL}" -o "${GB_TMP}/grok-bot.rpm"; then
          local RPM_ARCH RPM_VER
          RPM_ARCH="$(rpm -qp --qf '%{ARCH}\n' "${GB_TMP}/grok-bot.rpm" 2>/dev/null || true)"
          RPM_VER="$(rpm -qp --qf '%{VERSION}\n' "${GB_TMP}/grok-bot.rpm" 2>/dev/null || true)"
          if [[ "${RPM_ARCH}" == "x86_64" ]] && (cd "${GB_TMP}/extract" && rpm2cpio "${GB_TMP}/grok-bot.rpm" | cpio -id --quiet); then
            if [[ -d "${GB_TMP}/extract/opt/Grok Bot" ]]; then
              cp -a "${GB_TMP}/extract/opt/Grok Bot/." "${GROKBOT_DIR}.new/"
            else
              local GB_FOUND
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
}
