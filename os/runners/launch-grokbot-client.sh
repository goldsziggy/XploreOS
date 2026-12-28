#!/usr/bin/env bash
set -euo pipefail

# XploreOS Headless Grokbot Thick Client Launcher
# Runs a dedicated, root-only headless Wayland Sway compositor (/run/xploreos-grokbot, 0700)
# completely isolated from UID kid's /run/user/<kid_uid> display and /var/home/kid.
#
# Persistent Electron/Chromium profile lives in /var/lib/xploreos/grokbot-profile (0700, root-only)
# with --password-store=basic so grok-bot-cli natively decrypts Linux v10 ("peanuts") secrets
# in /var/lib/xploreos/grokbot-profile/Grok Bot/sand-secrets.json without GNOME Keyring.
#
# Modes:
#   launch-grokbot-client.sh              Headless systemd daemon mode (< 1% idle CPU)
#   launch-grokbot-client.sh --local-auth Launch directly onto caller's WAYLAND_DISPLAY (Workspace 9)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -r "${SCRIPT_DIR}/grokbot-env.sh" ]]; then
  # shellcheck disable=SC1091
  source "${SCRIPT_DIR}/grokbot-env.sh"
fi

PROFILE_DIR="${XPLOREOS_GROKBOT_PROFILE_DIR:-/var/lib/xploreos/grokbot-profile}"
RUNTIME_DIR="${XPLOREOS_GROKBOT_RUNTIME_DIR:-/run/xploreos-grokbot}"
APP_URL="${XPLOREOS_GROKBOT_APP_URL:-https://cursor.com/dashboard}"
LOCAL_AUTH_MODE="0"

if [[ "${1:-}" == "--local-auth" ]]; then
  LOCAL_AUTH_MODE="1"
fi

# Enforce strict root-only 0700 permissions on profile & Grok Bot config directory,
# and keep /root/.config/Grok Bot cleanly symlinked to ${PROFILE_DIR}/Grok Bot.
umask 077
mkdir -p "${PROFILE_DIR}" "${PROFILE_DIR}/Grok Bot" "${PROFILE_DIR}/chromium" "${RUNTIME_DIR}"
chmod 0700 "${PROFILE_DIR}" "${PROFILE_DIR}/Grok Bot" "${PROFILE_DIR}/chromium" "${RUNTIME_DIR}" 2>/dev/null || true
if declare -F ensure_grokbot_profile_symlink >/dev/null 2>&1; then
  ensure_grokbot_profile_symlink "${PROFILE_DIR}"
elif [[ "$(id -u)" == "0" ]]; then
  mkdir -p /root/.config
  chmod 0700 /root/.config 2>/dev/null || true
  if [[ -d "/root/.config/Grok Bot" && ! -L "/root/.config/Grok Bot" ]]; then
    cp -an "/root/.config/Grok Bot/." "${PROFILE_DIR}/Grok Bot/" 2>/dev/null || true
    rm -rf "/root/.config/Grok Bot"
  fi
  if [[ "$(readlink "/root/.config/Grok Bot" 2>/dev/null || true)" != "${PROFILE_DIR}/Grok Bot" ]]; then
    ln -sfn "${PROFILE_DIR}/Grok Bot" "/root/.config/Grok Bot"
  fi
  chmod 0700 /root/.config "${PROFILE_DIR}" "${PROFILE_DIR}/Grok Bot" 2>/dev/null || true
fi

CLIENT_KIND="none"
CLIENT_BIN=""
CLIENT_FLATPAK_ID=""
CLIENT_VERSION=""

read_desktop_status_version() {
  local status_file="${PROFILE_DIR}/Grok Bot/desktop-status.json"
  if [[ -s "${status_file}" ]]; then
    sed -nE 's/.*"appVersion"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' "${status_file}" 2>/dev/null | head -n 1 || true
  fi
}

status_is_ready() {
  local status_file="${1:-${PROFILE_DIR}/Grok Bot/desktop-status.json}"
  [[ -s "${status_file}" ]] && grep -Eq '"status"[[:space:]]*:[[:space:]]*"ready"' "${status_file}" 2>/dev/null
}

is_desktop_signed_in() {
  local status_file="${PROFILE_DIR}/Grok Bot/desktop-status.json"
  if [[ -s "${status_file}" ]]; then
    if grep -Eq '"signedIn"[[:space:]]*:[[:space:]]*true' "${status_file}" 2>/dev/null || status_is_ready "${status_file}"; then
      return 0
    fi
  fi
  return 1
}

discover_client() {
  # 1. Explicit XPLOREOS_GROKBOT_BIN override
  if [[ -n "${XPLOREOS_GROKBOT_BIN:-}" && -x "${XPLOREOS_GROKBOT_BIN}" ]]; then
    CLIENT_KIND="native"
    CLIENT_BIN="${XPLOREOS_GROKBOT_BIN}"
    return 0
  fi

  # 2. Installed native binary or AppImage in /opt/grokbot/ or immutable /usr/lib/grokbot/
  for candidate in /opt/grokbot/grok-bot /opt/grokbot/GrokBot /opt/grokbot/AppRun /usr/lib/grokbot/grok-bot; do
    if [[ -x "${candidate}" ]]; then
      CLIENT_KIND="native"
      CLIENT_BIN="${candidate}"
      return 0
    fi
  done

  shopt -s nullglob
  local appimages=(/opt/grokbot/*.AppImage)
  shopt -u nullglob
  if (( ${#appimages[@]} > 0 )) && [[ -x "${appimages[0]}" ]]; then
    CLIENT_KIND="native"
    CLIENT_BIN="${appimages[0]}"
    return 0
  fi

  # 3. System binary /usr/bin/grok-bot or Flatpak
  if [[ -x /usr/bin/grok-bot ]]; then
    CLIENT_KIND="native"
    CLIENT_BIN="/usr/bin/grok-bot"
    return 0
  fi

  if command -v flatpak >/dev/null 2>&1; then
    for fp_id in com.cursor.GrokBot ai.x.GrokBot; do
      if flatpak info "${fp_id}" >/dev/null 2>&1; then
        CLIENT_KIND="native"
        CLIENT_BIN="$(command -v flatpak)"
        CLIENT_FLATPAK_ID="${fp_id}"
        return 0
      fi
    done
  fi

  # 4. Low-CPU Wayland Chromium thick-client fallback
  local chromium_bin=""
  chromium_bin="$(command -v chromium-browser || command -v chromium || command -v google-chrome || true)"
  if [[ -n "${chromium_bin}" ]]; then
    CLIENT_KIND="chromium-fallback"
    CLIENT_BIN="${chromium_bin}"
    return 0
  fi

  return 1
}

detect_client_version() {
  local ver=""
  ver="$(read_desktop_status_version)"
  if [[ -n "${ver}" ]]; then
    echo "${ver}"
    return 0
  fi

  if [[ "${CLIENT_KIND}" == "native" ]]; then
    local bin_dir=""
    if [[ -n "${CLIENT_BIN}" ]]; then
      bin_dir="$(dirname "$(readlink -f "${CLIENT_BIN}" 2>/dev/null || echo "${CLIENT_BIN}")")"
    fi
    if [[ -n "${CLIENT_FLATPAK_ID}" ]]; then
      ver="$(flatpak info --show-version "${CLIENT_FLATPAK_ID}" 2>/dev/null | tr -d '\r\n' || true)"
    elif [[ -n "${bin_dir}" && -f "${bin_dir}/version" ]]; then
      ver="$(head -n 1 "${bin_dir}/version" 2>/dev/null | tr -d '\r\n' || true)"
    elif [[ -f /opt/grokbot/version ]]; then
      ver="$(head -n 1 /opt/grokbot/version 2>/dev/null | tr -d '\r\n' || true)"
    elif [[ -f /usr/lib/grokbot/version ]]; then
      ver="$(head -n 1 /usr/lib/grokbot/version 2>/dev/null | tr -d '\r\n' || true)"
    elif [[ -n "${bin_dir}" && -f "${bin_dir}/package.json" ]]; then
      ver="$(sed -nE 's/.*"version"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' "${bin_dir}/package.json" 2>/dev/null | head -n 1 || true)"
    elif [[ -f /opt/grokbot/package.json ]]; then
      ver="$(sed -nE 's/.*"version"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/p' /opt/grokbot/package.json 2>/dev/null | head -n 1 || true)"
    fi
  elif [[ "${CLIENT_KIND}" == "chromium-fallback" && -n "${CLIENT_BIN}" ]]; then
    ver="$("${CLIENT_BIN}" --version 2>/dev/null | head -n 1 | awk '{print $1, $2}' | tr -d '\r\n' || true)"
  fi

  echo "${ver}"
}

write_client_meta() {
  local meta_path="${RUNTIME_DIR}/client-meta.json"
  local tmp_path="${meta_path}.tmp"
  local bin_json="null"
  local ver_json="null"
  local fp_json="null"
  [[ -n "${CLIENT_BIN}" ]] && bin_json="\"${CLIENT_BIN}\""
  [[ -n "${CLIENT_VERSION}" ]] && ver_json="\"${CLIENT_VERSION}\""
  [[ -n "${CLIENT_FLATPAK_ID}" ]] && fp_json="\"${CLIENT_FLATPAK_ID}\""
  printf '{\n  "kind": "%s",\n  "binPath": %s,\n  "version": %s,\n  "flatpakId": %s\n}\n' \
    "${CLIENT_KIND}" "${bin_json}" "${ver_json}" "${fp_json}" > "${tmp_path}"
  chmod 0600 "${tmp_path}" 2>/dev/null || true
  mv -f "${tmp_path}" "${meta_path}"
}

# Create a strictly root-only (0700) xdg-open + MIME scheme wrapper inside RUNTIME_DIR so
# native Grok Bot OAuth sign-in can open an isolated Chromium login window and receive
# grokbot:// or sand:// deep-link callbacks without ever modifying UID kid's /usr/bin/xdg-open sinkhole.
setup_root_xdg_open_wrapper() {
  local bin_dir="${RUNTIME_DIR}/bin"
  local xdg_data_dir="${RUNTIME_DIR}/xdg-data"
  local apps_dir="${xdg_data_dir}/applications"
  local chromium_bin=""
  chromium_bin="$(command -v chromium-browser || command -v chromium || command -v google-chrome || true)"

  mkdir -p "${bin_dir}" "${apps_dir}"
  chmod 0700 "${bin_dir}" "${xdg_data_dir}" "${apps_dir}" 2>/dev/null || true

  cat > "${bin_dir}/xdg-open" <<EOF
#!/usr/bin/env bash
set -euo pipefail
TARGET_URL="\${1:-}"
[[ -n "\${TARGET_URL}" ]] || exit 0
case "\${TARGET_URL}" in
  grokbot://*|sand://*|cursor://*)
    if [[ -n "${CLIENT_BIN}" && -x "${CLIENT_BIN}" && "${CLIENT_KIND}" == "native" ]]; then
      exec "${CLIENT_BIN}" --no-sandbox --password-store=basic --ozone-platform=wayland --enable-features=UseOzonePlatform "\${TARGET_URL}" >/dev/null 2>&1 &
    fi
    exit 0
    ;;
  http://*|https://*)
    if [[ -n "${chromium_bin}" && -x "${chromium_bin}" ]]; then
      exec "${chromium_bin}" \\
        --no-sandbox \\
        --ozone-platform=wayland \\
        --disable-gpu \\
        --disable-software-rasterizer \\
        --password-store=basic \\
        --user-data-dir="${PROFILE_DIR}/oauth-browser" \\
        --window-size=1280,800 \\
        --disable-extensions \\
        --disable-sync \\
        --no-first-run \\
        --class=xploreos-grokbot-auth \\
        "\${TARGET_URL}" >/dev/null 2>&1 &
    fi
    exit 0
    ;;
esac
exit 0
EOF
  chmod 0700 "${bin_dir}/xdg-open"

  cat > "${apps_dir}/grok-bot.desktop" <<EOF
[Desktop Entry]
Name=Grok Bot
Exec=${bin_dir}/xdg-open %U
Type=Application
NoDisplay=true
MimeType=x-scheme-handler/grokbot;x-scheme-handler/sand;x-scheme-handler/cursor;
EOF
  cat > "${apps_dir}/mimeapps.list" <<'EOF'
[Default Applications]
x-scheme-handler/grokbot=grok-bot.desktop
x-scheme-handler/sand=grok-bot.desktop
x-scheme-handler/cursor=grok-bot.desktop
EOF
  chmod 0600 "${apps_dir}/grok-bot.desktop" "${apps_dir}/mimeapps.list"
}

build_client_cmd() {
  CLIENT_CMD=()
  local is_root="0"
  if [[ "$(id -u)" == "0" ]]; then
    is_root="1"
  fi

  if [[ "${CLIENT_KIND}" == "native" ]]; then
    if [[ -n "${CLIENT_FLATPAK_ID}" ]]; then
      CLIENT_CMD=(
        flatpak run
        --env=XDG_CONFIG_HOME="${PROFILE_DIR}"
        "${CLIENT_FLATPAK_ID}"
        --password-store=basic
        --ozone-platform=wayland
        --enable-features=UseOzonePlatform
        --disable-gpu
        --disable-software-rasterizer
      )
    else
      CLIENT_CMD=("${CLIENT_BIN}")
      if [[ "${CLIENT_BIN}" == *.AppImage ]]; then
        if [[ ! -e /dev/fuse ]] || ! command -v fusermount >/dev/null 2>&1; then
          CLIENT_CMD+=(--appimage-extract-and-run)
        fi
      fi
      CLIENT_CMD+=(
        --password-store=basic
        --ozone-platform=wayland
        --enable-features=UseOzonePlatform
        --disable-gpu
        --disable-software-rasterizer
      )
      if [[ "${is_root}" == "1" ]]; then
        CLIENT_CMD+=(--no-sandbox)
      fi
      if [[ "${LOCAL_AUTH_MODE}" == "1" ]]; then
        CLIENT_CMD+=(--class=xploreos-grokbot-auth)
      fi
    fi
  elif [[ "${CLIENT_KIND}" == "chromium-fallback" ]]; then
    CLIENT_CMD=("${CLIENT_BIN}")
    if [[ "${is_root}" == "1" ]]; then
      CLIENT_CMD+=(--no-sandbox)
    fi
    CLIENT_CMD+=(
      --ozone-platform=wayland
      --disable-gpu
      --disable-software-rasterizer
      --password-store=basic
      --user-data-dir="${PROFILE_DIR}/chromium"
      --window-size=1280,800
      --disable-extensions
      --disable-sync
      --disable-background-networking
      --no-first-run
      --class=xploreos-grokbot-auth
      --app="${APP_URL}"
    )
  fi
}

if ! discover_client; then
  echo "[xploreos-grokbot] ERROR: Neither native Grokbot Thick Client nor chromium-browser is installed." >&2
  exit 1
fi

CLIENT_VERSION="$(detect_client_version)"
setup_root_xdg_open_wrapper
build_client_cmd

# Direct local display auth launch (used by Option B: On-Device Parent Mode Workspace 9)
if [[ "${LOCAL_AUTH_MODE}" == "1" ]]; then
  # Wait briefly if the headless daemon is releasing Electron's single-instance profile lock
  if [[ "${CLIENT_KIND}" == "native" && -f "${RUNTIME_DIR}/client.pid" ]]; then
    for _ in $(seq 1 20); do
      BG_PID="$(cat "${RUNTIME_DIR}/client.pid" 2>/dev/null || true)"
      if [[ -z "${BG_PID}" ]] || ! kill -0 "${BG_PID}" 2>/dev/null; then
        break
      fi
      sleep 0.1
    done
  fi
  export XDG_CONFIG_HOME="${PROFILE_DIR}"
  export PATH="${RUNTIME_DIR}/bin:${PATH}"
  export XDG_DATA_DIRS="${RUNTIME_DIR}/xdg-data:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
  export ELECTRON_OZONE_PLATFORM_HINT=wayland
  export GDK_BACKEND=wayland
  # Mask kid-only Chromium URLBlocklist policy ONLY inside this privileged child's
  # private mount namespace so sign-in/SSO pages load cleanly without touching host policy.
  if [[ "$(id -u)" == "0" && -d /etc/chromium/policies/managed ]] && command -v unshare >/dev/null 2>&1; then
    EMPTY_POL_DIR="${RUNTIME_DIR}/empty-chromium-policies"
    mkdir -p "${EMPTY_POL_DIR}"
    chmod 0700 "${EMPTY_POL_DIR}" 2>/dev/null || true
    exec unshare -m -- sh -c 'mount --make-rprivate / && mount --bind "$1" /etc/chromium/policies/managed && shift && exec "$@"' _ "${EMPTY_POL_DIR}" "${CLIENT_CMD[@]}"
  fi
  exec "${CLIENT_CMD[@]}"
fi

# Clean stale sockets/PIDs from any prior unclean stop
rm -f "${RUNTIME_DIR}"/wayland-* "${RUNTIME_DIR}"/sway-ipc.*.sock \
      "${RUNTIME_DIR}/sway.pid" "${RUNTIME_DIR}/client.pid" "${RUNTIME_DIR}/supervisor.pid"
echo "$$" > "${RUNTIME_DIR}/supervisor.pid"
chmod 0600 "${RUNTIME_DIR}/supervisor.pid" 2>/dev/null || true

write_client_meta

SWAY_CONF="${RUNTIME_DIR}/sway.conf"
cat > "${SWAY_CONF}" <<'EOF'
# XploreOS Headless Grokbot Compositor (zero bar, zero idle polling, damage-only pixman)
xwayland disable
output HEADLESS-1 resolution 1280x800
default_border none
default_floating_border none
focus_follows_mouse no
for_window [app_id=".*"] floating disable, fullscreen enable
EOF
chmod 0600 "${SWAY_CONF}" 2>/dev/null || true

SWAY_PID=""
CLIENT_PID=""
WAKE_SIGNALED="0"

cleanup() {
  local rc=$?
  if [[ -n "${CLIENT_PID}" ]] && kill -0 "${CLIENT_PID}" 2>/dev/null; then
    kill -TERM "${CLIENT_PID}" 2>/dev/null || true
    wait "${CLIENT_PID}" 2>/dev/null || true
  fi
  if [[ -n "${SWAY_PID}" ]] && kill -0 "${SWAY_PID}" 2>/dev/null; then
    kill -TERM "${SWAY_PID}" 2>/dev/null || true
    wait "${SWAY_PID}" 2>/dev/null || true
  fi
  rm -f "${RUNTIME_DIR}/sway.pid" "${RUNTIME_DIR}/client.pid" "${RUNTIME_DIR}/supervisor.pid"
  exit "${rc}"
}

on_usr1() {
  WAKE_SIGNALED="1"
}

trap cleanup EXIT INT TERM
trap on_usr1 USR1

echo "[xploreos-grokbot] Starting headless Sway compositor in ${RUNTIME_DIR} (client=${CLIENT_KIND}, bin=${CLIENT_BIN}, version=${CLIENT_VERSION:-unknown})"

WLR_BACKENDS=headless \
WLR_LIBINPUT_NO_DEVICES=1 \
WLR_RENDERER=pixman \
XDG_SESSION_TYPE=wayland \
XDG_RUNTIME_DIR="${RUNTIME_DIR}" \
  sway -c "${SWAY_CONF}" &
SWAY_PID=$!
echo "${SWAY_PID}" > "${RUNTIME_DIR}/sway.pid"
chmod 0600 "${RUNTIME_DIR}/sway.pid" 2>/dev/null || true

# Wait for headless Sway Wayland & IPC sockets (up to 10s)
WAYLAND_SOCK=""
SWAY_IPC_SOCK=""
for _ in $(seq 1 50); do
  if ! kill -0 "${SWAY_PID}" 2>/dev/null; then
    echo "[xploreos-grokbot] ERROR: Headless Sway exited prematurely." >&2
    exit 1
  fi
  WAYLAND_SOCK="$(ls -t "${RUNTIME_DIR}"/wayland-* 2>/dev/null | grep -v '\.lock$' | head -n 1 || true)"
  SWAY_IPC_SOCK="$(ls -t "${RUNTIME_DIR}"/sway-ipc.*.sock 2>/dev/null | head -n 1 || true)"
  if [[ -n "${WAYLAND_SOCK}" && -n "${SWAY_IPC_SOCK}" ]]; then
    break
  fi
  sleep 0.2
done

if [[ -z "${WAYLAND_SOCK}" || -z "${SWAY_IPC_SOCK}" ]]; then
  echo "[xploreos-grokbot] ERROR: Timed out waiting for headless Sway sockets in ${RUNTIME_DIR}." >&2
  exit 1
fi

HEADLESS_DISPLAY="$(basename "${WAYLAND_SOCK}")"
echo "[xploreos-grokbot] Headless Sway ready: WAYLAND_DISPLAY=${HEADLESS_DISPLAY} SWAYSOCK=${SWAY_IPC_SOCK}"

start_client_process() {
  if [[ -n "${CLIENT_PID}" ]] && kill -0 "${CLIENT_PID}" 2>/dev/null; then
    return 0
  fi
  echo "[xploreos-grokbot] Launching ${CLIENT_KIND} client inside headless Sway..."
  PATH="${RUNTIME_DIR}/bin:${PATH}" \
  XDG_DATA_DIRS="${RUNTIME_DIR}/xdg-data:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}" \
  XDG_CONFIG_HOME="${PROFILE_DIR}" \
  XDG_RUNTIME_DIR="${RUNTIME_DIR}" \
  WAYLAND_DISPLAY="${HEADLESS_DISPLAY}" \
  SWAYSOCK="${SWAY_IPC_SOCK}" \
  ELECTRON_OZONE_PLATFORM_HINT=wayland \
  GDK_BACKEND=wayland \
    "${CLIENT_CMD[@]}" &
  CLIENT_PID=$!
  echo "${CLIENT_PID}" > "${RUNTIME_DIR}/client.pid"
  chmod 0600 "${RUNTIME_DIR}/client.pid" 2>/dev/null || true
}

stop_client_process() {
  if [[ -n "${CLIENT_PID}" ]] && kill -0 "${CLIENT_PID}" 2>/dev/null; then
    echo "[xploreos-grokbot] Stopping headless ${CLIENT_KIND} client..."
    kill -TERM "${CLIENT_PID}" 2>/dev/null || true
    for _ in $(seq 1 20); do
      if ! kill -0 "${CLIENT_PID}" 2>/dev/null; then
        break
      fi
      sleep 0.15
    done
    if kill -0 "${CLIENT_PID}" 2>/dev/null; then
      kill -KILL "${CLIENT_PID}" 2>/dev/null || true
    fi
    wait "${CLIENT_PID}" 2>/dev/null || true
  fi
  CLIENT_PID=""
  rm -f "${RUNTIME_DIR}/client.pid"
}

AUTH_MARKER="${RUNTIME_DIR}/auth-active"
LOCAL_AUTH_MARKER="${RUNTIME_DIR}/local-auth-active"
AUTH_VNC_PORT="${XPLOREOS_GROKBOT_AUTH_VNC_PORT:-5910}"
INTERACTIVE_GRACE_SEC=180
INTERACTIVE_START_TS=0
BACKGROUND_REFRESH_MAX_SEC="${XPLOREOS_GROKBOT_REFRESH_MAX_SEC:-90}"
BACKGROUND_REFRESH_START_TS=0
HEADLESS_HIDDEN="0"

if [[ "${XPLOREOS_GROKBOT_INTERACTIVE:-0}" == "1" ]]; then
  INTERACTIVE_START_TS="$(date +%s)"
fi

is_wayvnc_auth_active() {
  if [[ -f "${AUTH_MARKER}" || -f "${LOCAL_AUTH_MARKER}" ]]; then
    return 0
  fi
  local port_hex
  port_hex="$(printf '%04X' "${AUTH_VNC_PORT}" 2>/dev/null || echo "1716")"
  if grep -qi ":${port_hex} " /proc/net/tcp /proc/net/tcp6 2>/dev/null; then
    return 0
  fi
  if command -v ss >/dev/null 2>&1 && ss -Htan "( sport = :${AUTH_VNC_PORT} or dport = :${AUTH_VNC_PORT} )" 2>/dev/null | grep -q .; then
    return 0
  fi
  if pgrep -f "wayvnc.*${AUTH_VNC_PORT}" >/dev/null 2>&1; then
    return 0
  fi
  return 1
}

in_interactive_grace_window() {
  if is_wayvnc_auth_active; then
    BACKGROUND_REFRESH_START_TS=0
    if (( INTERACTIVE_START_TS == 0 )); then
      INTERACTIVE_START_TS="$(date +%s)"
    fi
    return 0
  fi
  if (( INTERACTIVE_START_TS > 0 )); then
    local now_ts
    now_ts="$(date +%s)"
    if (( now_ts - INTERACTIVE_START_TS < INTERACTIVE_GRACE_SEC )); then
      return 0
    fi
  fi
  return 1
}

sync_and_verify_credentials() {
  local secrets_file="${PROFILE_DIR}/Grok Bot/sand-secrets.json"
  local descriptor_file="${PROFILE_DIR}/Grok Bot/gateway-descriptor.json"
  if [[ ! -s "${secrets_file}" ]] || ! grep -q 'cursor-access-token' "${secrets_file}" 2>/dev/null; then
    return 1
  fi

  local node_bin="/usr/bin/node"
  [[ -x "${node_bin}" ]] || node_bin="$(command -v node || true)"
  local sync_script=""
  for candidate in \
    "${SCRIPT_DIR}/grokbot-sync-session.mjs" \
    /usr/local/libexec/xploreos/grokbot-sync-session.mjs \
    /usr/libexec/xploreos/grokbot-sync-session.mjs; do
    if [[ -r "${candidate}" ]]; then
      sync_script="${candidate}"
      break
    fi
  done

  if [[ -n "${node_bin}" && -n "${sync_script}" ]]; then
    if ! "${node_bin}" "${sync_script}" --verify-live --profile-dir "${PROFILE_DIR}" >/dev/null 2>&1; then
      return 1
    fi
  fi

  if [[ -s "${descriptor_file}" ]] \
    && grep -q '"version":[[:space:]]*3' "${descriptor_file}" 2>/dev/null \
    && [[ "$(grep -c '"encrypted"' "${descriptor_file}" 2>/dev/null || echo 0)" == "1" ]]; then
    return 0
  fi
  return 1
}

maybe_exit_on_demand() {
  if [[ "${XPLOREOS_GROKBOT_KEEPALIVE:-0}" == "1" ]]; then
    return 1
  fi
  if in_interactive_grace_window; then
    return 1
  fi
  if sync_and_verify_credentials; then
    echo "[grokbot-client] Credentials synced and verified live; exiting headless Electron to conserve ~1.1 GB RAM (on-demand mode)."
    exit 0
  fi
  if [[ -n "${CLIENT_PID}" || -s "${PROFILE_DIR}/Grok Bot/sand-secrets.json" ]]; then
    local now_ts
    now_ts="$(date +%s)"
    if (( BACKGROUND_REFRESH_START_TS == 0 )); then
      BACKGROUND_REFRESH_START_TS="${now_ts}"
      echo "[grokbot-client] Live auth check failed; keeping headless Electron active up to ${BACKGROUND_REFRESH_MAX_SEC}s for DPoP token refresh."
    elif (( now_ts - BACKGROUND_REFRESH_START_TS >= BACKGROUND_REFRESH_MAX_SEC )); then
      echo "[grokbot-client] Background refresh window (${BACKGROUND_REFRESH_MAX_SEC}s) elapsed without live auth; exiting headless Electron so parent can sign in."
      exit 0
    fi
  fi
  return 1
}

sway_ipc() {
  XDG_RUNTIME_DIR="${RUNTIME_DIR}" SWAYSOCK="${SWAY_IPC_SOCK}" swaymsg "$@" >/dev/null 2>&1 || true
}

show_headless_display() {
  if [[ "${HEADLESS_HIDDEN}" == "1" ]]; then
    sway_ipc 'output HEADLESS-1 power on'
    sway_ipc '[app_id="grok-bot"] scratchpad show, floating disable, fullscreen enable'
    HEADLESS_HIDDEN="0"
  fi
}

hide_headless_display() {
  if [[ "${HEADLESS_HIDDEN}" == "0" ]]; then
    sway_ipc '[app_id="grok-bot"] move scratchpad'
    sway_ipc 'output HEADLESS-1 power off'
    HEADLESS_HIDDEN="1"
  fi
}

# Brief settle check so startAuth('remote_stream') has time to write auth-active / bind WayVNC 5901;
# if credentials are already synced & healthy and no interactive auth is active, exit 0 before spawning Electron!
sleep 2
maybe_exit_on_demand || true

# Native Grokbot Thick Client lifecycle in headless Sway:
# - On-demand mode (default): runs while interactive WayVNC / Workspace 9 auth is active (with 3m grace window)
#   or while bootstrapping initial credentials, then exits 0 cleanly once credentials are synced to save ~1.1 GB RAM.
# - Keepalive mode (XPLOREOS_GROKBOT_KEEPALIVE=1): stays running continuously, parking output power off when idle.
# - Pauses cleanly whenever Workspace 9 --local-auth holds Electron's single-instance lock.
if [[ "${CLIENT_KIND}" == "native" && ! -f "${LOCAL_AUTH_MARKER}" ]]; then
  if [[ -f "${AUTH_MARKER}" ]] || is_desktop_signed_in; then
    start_client_process
    if [[ ! -f "${AUTH_MARKER}" ]]; then
      for _ in $(seq 1 16); do
        [[ -f "${AUTH_MARKER}" || -f "${LOCAL_AUTH_MARKER}" ]] && break
        if XDG_RUNTIME_DIR="${RUNTIME_DIR}" SWAYSOCK="${SWAY_IPC_SOCK}" swaymsg -t get_tree 2>/dev/null | grep -q '"app_id": "grok-bot"'; then
          sleep 1
          break
        fi
        sleep 0.5
      done
      if [[ "${XPLOREOS_GROKBOT_KEEPALIVE:-0}" == "1" && ! -f "${AUTH_MARKER}" && ! -f "${LOCAL_AUTH_MARKER}" ]]; then
        hide_headless_display
      fi
    fi
  elif [[ ! -f "${PROFILE_DIR}/Grok Bot/desktop-status.json" ]]; then
    start_client_process
    for _ in $(seq 1 20); do
      [[ -f "${AUTH_MARKER}" || -f "${LOCAL_AUTH_MARKER}" ]] && break
      if [[ -f "${PROFILE_DIR}/Grok Bot/desktop-status.json" ]]; then
        sleep 1
        break
      fi
      sleep 0.5
    done
    if [[ ! -f "${AUTH_MARKER}" && ! -f "${LOCAL_AUTH_MARKER}" ]] && ! is_desktop_signed_in; then
      stop_client_process
    fi
  fi
fi

while kill -0 "${SWAY_PID}" 2>/dev/null; do
  if [[ "${CLIENT_KIND}" == "native" ]]; then
    if [[ -f "${LOCAL_AUTH_MARKER}" ]]; then
      if [[ -n "${CLIENT_PID}" ]] && kill -0 "${CLIENT_PID}" 2>/dev/null; then
        stop_client_process
      fi
      HEADLESS_HIDDEN="0"
    elif [[ -f "${AUTH_MARKER}" ]]; then
      if [[ -z "${CLIENT_PID}" ]] || ! kill -0 "${CLIENT_PID}" 2>/dev/null; then
        HEADLESS_HIDDEN="0"
        sway_ipc 'output HEADLESS-1 power on'
        start_client_process
      else
        show_headless_display
      fi
    elif is_desktop_signed_in; then
      if [[ -z "${CLIENT_PID}" ]]; then
        HEADLESS_HIDDEN="0"
        sway_ipc 'output HEADLESS-1 power on'
        start_client_process
      elif ! kill -0 "${CLIENT_PID}" 2>/dev/null; then
        wait "${CLIENT_PID}" 2>/dev/null || true
        CLIENT_PID=""
        rm -f "${RUNTIME_DIR}/client.pid"
        HEADLESS_HIDDEN="0"
        sway_ipc 'output HEADLESS-1 power on'
        echo "[xploreos-grokbot] Native client exited; restarting in 3s..."
        sleep 3
        if kill -0 "${SWAY_PID}" 2>/dev/null && [[ ! -f "${LOCAL_AUTH_MARKER}" ]]; then
          start_client_process
        fi
      fi
      if [[ "${XPLOREOS_GROKBOT_KEEPALIVE:-0}" == "1" ]]; then
        hide_headless_display
      fi
    else
      # Not signed in yet and no auth stream active -> keep standby at <0.1% idle CPU
      if [[ -n "${CLIENT_PID}" ]] && kill -0 "${CLIENT_PID}" 2>/dev/null; then
        stop_client_process
      fi
      HEADLESS_HIDDEN="0"
    fi
  else
    # chromium-fallback mode: launch on-demand while auth-active marker is present
    if [[ -f "${AUTH_MARKER}" ]]; then
      if [[ -z "${CLIENT_PID}" ]] || ! kill -0 "${CLIENT_PID}" 2>/dev/null; then
        start_client_process
      fi
    else
      if [[ -n "${CLIENT_PID}" ]] && kill -0 "${CLIENT_PID}" 2>/dev/null; then
        stop_client_process
      fi
    fi
  fi

  # Refresh version metadata only if desktop-status.json is newer than client-meta.json (zero forks when idle)
  STATUS_FILE="${PROFILE_DIR}/Grok Bot/desktop-status.json"
  if [[ -f "${STATUS_FILE}" && "${STATUS_FILE}" -nt "${RUNTIME_DIR}/client-meta.json" ]]; then
    NEW_VER="$(read_desktop_status_version)"
    if [[ -n "${NEW_VER}" && "${NEW_VER}" != "${CLIENT_VERSION}" ]]; then
      CLIENT_VERSION="${NEW_VER}"
      write_client_meta
    fi
  fi

  maybe_exit_on_demand || true

  WAKE_SIGNALED="0"
  sleep 15 &
  SLEEP_PID=$!
  wait "${SLEEP_PID}" 2>/dev/null || true
  if [[ "${WAKE_SIGNALED}" == "1" ]]; then
    kill "${SLEEP_PID}" 2>/dev/null || true
    wait "${SLEEP_PID}" 2>/dev/null || true
  fi
done

echo "[xploreos-grokbot] Headless Sway compositor stopped." >&2
exit 1
