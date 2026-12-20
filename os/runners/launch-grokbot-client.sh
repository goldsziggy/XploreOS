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

PROFILE_DIR="${XPLOREOS_GROKBOT_PROFILE_DIR:-/var/lib/xploreos/grokbot-profile}"
RUNTIME_DIR="${XPLOREOS_GROKBOT_RUNTIME_DIR:-/run/xploreos-grokbot}"
APP_URL="${XPLOREOS_GROKBOT_APP_URL:-https://cursor.com/dashboard}"
LOCAL_AUTH_MODE="0"

if [[ "${1:-}" == "--local-auth" ]]; then
  LOCAL_AUTH_MODE="1"
fi

# Enforce strict root-only 0700 permissions on profile & Grok Bot config directory
umask 077
mkdir -p "${PROFILE_DIR}" "${PROFILE_DIR}/Grok Bot" "${PROFILE_DIR}/chromium"
chmod 0700 "${PROFILE_DIR}" "${PROFILE_DIR}/Grok Bot" "${PROFILE_DIR}/chromium" 2>/dev/null || true

CLIENT_KIND="none"
CLIENT_BIN=""
CLIENT_FLATPAK_ID=""
CLIENT_VERSION=""

read_desktop_status_version() {
  local status_file="${PROFILE_DIR}/Grok Bot/desktop-status.json"
  if [[ -f "${status_file}" ]] && command -v python3 >/dev/null 2>&1; then
    python3 -c '
import json, sys
try:
    data = json.load(open(sys.argv[1], "r", encoding="utf-8"))
    ver = data.get("appVersion")
    if isinstance(ver, str) and ver.strip():
        print(ver.strip())
except Exception:
    pass
' "${status_file}" 2>/dev/null || true
  fi
}

discover_client() {
  # 1. Explicit XPLOREOS_GROKBOT_BIN override
  if [[ -n "${XPLOREOS_GROKBOT_BIN:-}" && -x "${XPLOREOS_GROKBOT_BIN}" ]]; then
    CLIENT_KIND="native"
    CLIENT_BIN="${XPLOREOS_GROKBOT_BIN}"
    return 0
  fi

  # 2. Installed native binary or AppImage in /opt/grokbot/
  for candidate in /opt/grokbot/grok-bot /opt/grokbot/GrokBot; do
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
    if [[ -n "${CLIENT_FLATPAK_ID}" ]]; then
      ver="$(flatpak info --show-version "${CLIENT_FLATPAK_ID}" 2>/dev/null | tr -d '\r\n' || true)"
    elif [[ -f /opt/grokbot/version ]]; then
      ver="$(head -n 1 /opt/grokbot/version 2>/dev/null | tr -d '\r\n' || true)"
    elif [[ -f /opt/grokbot/package.json ]] && command -v python3 >/dev/null 2>&1; then
      ver="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("version",""))' /opt/grokbot/package.json 2>/dev/null || true)"
    fi
  elif [[ "${CLIENT_KIND}" == "chromium-fallback" && -n "${CLIENT_BIN}" ]]; then
    ver="$("${CLIENT_BIN}" --version 2>/dev/null | head -n 1 | awk '{print $1, $2}' | tr -d '\r\n' || true)"
  fi

  echo "${ver}"
}

write_client_meta() {
  local meta_path="${RUNTIME_DIR}/client-meta.json"
  local tmp_path="${meta_path}.tmp"
  if command -v python3 >/dev/null 2>&1; then
    python3 -c '
import json, sys
payload = {
    "kind": sys.argv[1],
    "binPath": sys.argv[2] or None,
    "version": sys.argv[3] or None,
    "flatpakId": sys.argv[4] or None,
}
with open(sys.argv[5], "w", encoding="utf-8") as fh:
    json.dump(payload, fh, indent=2)
    fh.write("\n")
' "${CLIENT_KIND}" "${CLIENT_BIN}" "${CLIENT_VERSION}" "${CLIENT_FLATPAK_ID}" "${tmp_path}"
  else
    printf '{"kind":"%s","binPath":"%s","version":"%s"}\n' \
      "${CLIENT_KIND}" "${CLIENT_BIN}" "${CLIENT_VERSION}" > "${tmp_path}"
  fi
  chmod 0600 "${tmp_path}" 2>/dev/null || true
  mv -f "${tmp_path}" "${meta_path}"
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
        --disable-gpu
        --disable-software-rasterizer
        --disable-background-timer-throttling=false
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
        --disable-gpu
        --disable-software-rasterizer
        --disable-background-timer-throttling=false
      )
      if [[ "${is_root}" == "1" ]]; then
        CLIENT_CMD+=(--no-sandbox)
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
      --disable-background-timer-throttling=false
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
build_client_cmd

# Direct local display auth launch (used by Option B: On-Mac Parent Mode Workspace 9)
if [[ "${LOCAL_AUTH_MODE}" == "1" ]]; then
  export XDG_CONFIG_HOME="${PROFILE_DIR}"
  export ELECTRON_OZONE_PLATFORM_HINT=wayland
  export GDK_BACKEND=wayland
  # Mask kid-only Chromium URLBlocklist policy ONLY inside this privileged child's
  # private mount namespace so sign-in/SSO pages load cleanly without touching host policy.
  if [[ "${CLIENT_KIND}" == "chromium-fallback" && "$(id -u)" == "0" && -d /etc/chromium/policies/managed ]] && command -v unshare >/dev/null 2>&1; then
    EMPTY_POL_DIR="${RUNTIME_DIR}/empty-chromium-policies"
    mkdir -p "${EMPTY_POL_DIR}"
    chmod 0700 "${EMPTY_POL_DIR}" 2>/dev/null || true
    exec unshare -m -- sh -c 'mount --make-rprivate / && mount --bind "$1" /etc/chromium/policies/managed && shift && exec "$@"' _ "${EMPTY_POL_DIR}" "${CLIENT_CMD[@]}"
  fi
  exec "${CLIENT_CMD[@]}"
fi

# Dedicated headless Sway runtime directory (0700 root-only, isolated from UID kid)
mkdir -p "${RUNTIME_DIR}"
chmod 0700 "${RUNTIME_DIR}" 2>/dev/null || true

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
for_window [app_id=".*"] fullscreen enable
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

echo "[xploreos-grokbot] Starting headless Sway compositor in ${RUNTIME_DIR} (client=${CLIENT_KIND}, bin=${CLIENT_BIN})"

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
    echo "[xploreos-grokbot] Stopping standby ${CLIENT_KIND} window to maintain <1% idle CPU..."
    kill -TERM "${CLIENT_PID}" 2>/dev/null || true
    for _ in $(seq 1 15); do
      if ! kill -0 "${CLIENT_PID}" 2>/dev/null; then
        break
      fi
      sleep 0.2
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

# Native Grokbot Thick Client stays running continuously in headless Sway so its gateway
# session and token refresh stay warm; Chromium fallback opens on-demand whenever
# /run/xploreos-grokbot/auth-active exists so idle CPU stays ~0.0-0.2%!
if [[ "${CLIENT_KIND}" == "native" ]]; then
  start_client_process
fi

while kill -0 "${SWAY_PID}" 2>/dev/null; do
  if [[ "${CLIENT_KIND}" == "native" ]]; then
    if [[ -n "${CLIENT_PID}" ]] && ! kill -0 "${CLIENT_PID}" 2>/dev/null; then
      wait "${CLIENT_PID}" 2>/dev/null || true
      CLIENT_PID=""
      rm -f "${RUNTIME_DIR}/client.pid"
      echo "[xploreos-grokbot] Native client exited; restarting in 3s..."
      sleep 3
      if kill -0 "${SWAY_PID}" 2>/dev/null; then
        start_client_process
      fi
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

  WAKE_SIGNALED="0"
  sleep 60 &
  SLEEP_PID=$!
  wait "${SLEEP_PID}" 2>/dev/null || true
  if [[ "${WAKE_SIGNALED}" == "1" ]]; then
    kill "${SLEEP_PID}" 2>/dev/null || true
    wait "${SLEEP_PID}" 2>/dev/null || true
  fi
done

echo "[xploreos-grokbot] Headless Sway compositor stopped." >&2
exit 1
