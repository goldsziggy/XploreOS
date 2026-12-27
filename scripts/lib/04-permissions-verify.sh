# Configure CUPS/IPP printing, restart greetd/Sway, and verify live appliance health & air-gap.
# Sourced by scripts/install-live-mac.sh.

configure_printers_and_restart_greeter() {
  # Ensure CUPS socket activation & Avahi mDNS are enabled (cupsd wakes on demand for printing)
  if command -v systemctl >/dev/null 2>&1; then
    systemctl enable --now avahi-daemon.service 2>/dev/null || true
    systemctl disable cups.service cups-browsed.service 2>/dev/null || true
    systemctl stop cups-browsed.service 2>/dev/null || true
    systemctl enable --now cups.socket 2>/dev/null || true
  fi
  if command -v lpstat >/dev/null 2>&1 && command -v lpadmin >/dev/null 2>&1 && command -v lpinfo >/dev/null 2>&1; then
    if ! lpstat -a 2>/dev/null | grep -q 'accepting requests'; then
      local FIRST_URI RAW_NAME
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

  local _i
  for _i in $(seq 1 80); do
    if curl -fsS -m 1 http://127.0.0.1:4000/api/kid/controls >/dev/null 2>&1; then
      break
    fi
    sleep 0.25
  done

  # Cleanly terminate any stray kid shell supervisors/browsers before restarting greetd/Sway
  pkill -u kid -f 'launch-shell\.sh|xploreos-shell|xploreos-shell-fallback|xploreos-shell-chromium' 2>/dev/null || true
  systemctl restart greetd.service
  sleep 4
}

verify_live_deployment() {
  local EXTRA_FLAG="${1:-}"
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
  if [[ "${EXTRA_FLAG}" == "--verify-live-worksheet" || "${XPLOREOS_VERIFY_LIVE_WORKSHEET:-0}" == "1" ]]; then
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
}
