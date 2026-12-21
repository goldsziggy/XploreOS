#!/usr/bin/env bash
set -euo pipefail

# Ensure retro-runner owns its process group for deterministic SIGSTOP/SIGCONT freezing
if command -v setsid >/dev/null 2>&1; then
  CUR_PGID="$(ps -o pgid= -p $$ 2>/dev/null | tr -d ' ' || true)"
  if [[ -n "${CUR_PGID}" && "${CUR_PGID}" != "$$" ]]; then
    exec setsid "$0" "$@"
  fi
fi

ENGINE="$1"
SLUG="$2"
MEDIA_PATH="$3"
LAUNCH_EXE="${4:-}"
PROFILE_ID="${5:-${XPLOREOS_PROFILE_ID:-child-explorer}}"

if ! [[ "${PROFILE_ID}" =~ ^[a-zA-Z0-9_-]{1,64}$ ]]; then
  PROFILE_ID="child-explorer"
fi

SAVE_DIR="/var/home/kid/profiles/${PROFILE_ID}/saves/${SLUG}"
mkdir -p "${SAVE_DIR}"

detect_output_resolution() {
  local res=""
  if command -v swaymsg >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
    res="$(swaymsg -t get_outputs 2>/dev/null | python3 -c '
import json, sys
try:
    outputs = json.load(sys.stdin)
    active = [o for o in outputs if o.get("active")]
    chosen = next((o for o in active if o.get("focused")), active[0] if active else None)
    if chosen:
        mode = chosen.get("current_mode") or {}
        w, h = int(mode.get("width") or 0), int(mode.get("height") or 0)
        if w >= 640 and h >= 480:
            print(f"{w} {h}")
            sys.exit(0)
        rect = chosen.get("rect") or {}
        scale = float(chosen.get("scale") or 1.0)
        w = int(round((rect.get("width") or 0) * scale))
        h = int(round((rect.get("height") or 0) * scale))
        if w >= 640 and h >= 480:
            print(f"{w} {h}")
            sys.exit(0)
except Exception:
    pass
' 2>/dev/null || true)"
  fi
  if [[ "${res}" =~ ^([0-9]+)[[:space:]]+([0-9]+)$ ]]; then
    echo "${BASH_REMATCH[1]} ${BASH_REMATCH[2]}"
  else
    echo "2560 1600"
  fi
}

read -r OUT_W OUT_H <<< "$(detect_output_resolution)"
GAMESCOPE_CMD=(gamescope -W "${OUT_W}" -H "${OUT_H}" -w 640 -h 480 --scaler integer --)

case "${ENGINE}" in
  scummvm)
    exec "${GAMESCOPE_CMD[@]}" scummvm --fullscreen --no-console --savepath="${SAVE_DIR}" --path="${MEDIA_PATH}" "${SLUG}"
    ;;
  dosbox-x-win95)
    CONF="${SAVE_DIR}/dosbox-x.conf"
    cp /var/lib/xploreos/templates/win95-jumpstart.conf "${CONF}"
    echo "imgmount D \"${MEDIA_PATH}\" -t iso -fs iso" >> "${CONF}"
    exec "${GAMESCOPE_CMD[@]}" dosbox-x -conf "${CONF}" -fullscreen -nopromptfolder
    ;;
  wine98)
    OVERLAY_WORK="/tmp/xploreos-wine-work-${PROFILE_ID}-${SLUG}"
    MERGED_PREFIX="/tmp/xploreos-wine-merged-${PROFILE_ID}-${SLUG}"
    mkdir -p "${OVERLAY_WORK}" "${MERGED_PREFIX}"
    fuse-overlayfs -o "lowerdir=/var/lib/xploreos/templates/wine98-prefix,upperdir=${SAVE_DIR},workdir=${OVERLAY_WORK}" "${MERGED_PREFIX}"
    trap 'fusermount3 -u "${MERGED_PREFIX}" >/dev/null 2>&1 || true' EXIT
    WINEPREFIX="${MERGED_PREFIX}" "${GAMESCOPE_CMD[@]}" wine "${LAUNCH_EXE}"
    ;;
  psx)
    if ! command -v flatpak >/dev/null 2>&1 || ! flatpak info org.duckstation.DuckStation >/dev/null 2>&1; then
      echo "DuckStation Flatpak (org.duckstation.DuckStation) is not installed." >&2
      exit 127
    fi

    APP_DIR="$(dirname "${MEDIA_PATH}")"
    KID_HOME="${HOME:-/var/home/kid}"
    DS_CFG_DIR="${KID_HOME}/.var/app/org.duckstation.DuckStation/config/duckstation"
    DS_BIOS_DIR="${DS_CFG_DIR}/bios"
    mkdir -p "${DS_CFG_DIR}" "${DS_BIOS_DIR}" "${SAVE_DIR}/memcards" "${SAVE_DIR}/savestates"

    # Extract cached PS1 BIOS files (scph5500/5501/5502.bin) from bundle bios.zip if present
    if [[ -f "${APP_DIR}/bios.zip" && ! -f "${DS_BIOS_DIR}/scph5501.bin" ]]; then
      if command -v unzip >/dev/null 2>&1; then
        unzip -qo "${APP_DIR}/bios.zip" -d "${DS_BIOS_DIR}" 2>/dev/null || true
      elif command -v python3 >/dev/null 2>&1; then
        python3 -m zipfile -e "${APP_DIR}/bios.zip" "${DS_BIOS_DIR}" 2>/dev/null || true
      fi
    fi

    # Isolate per-child, per-game PS1 Memory Cards and Save States inside SAVE_DIR
    if [[ -d "${DS_CFG_DIR}/memcards" && ! -L "${DS_CFG_DIR}/memcards" ]]; then
      cp -an "${DS_CFG_DIR}/memcards/." "${SAVE_DIR}/memcards/" 2>/dev/null || true
      rm -rf "${DS_CFG_DIR}/memcards"
    fi
    ln -sfn "${SAVE_DIR}/memcards" "${DS_CFG_DIR}/memcards"

    if [[ -d "${DS_CFG_DIR}/savestates" && ! -L "${DS_CFG_DIR}/savestates" ]]; then
      cp -an "${DS_CFG_DIR}/savestates/." "${SAVE_DIR}/savestates/" 2>/dev/null || true
      rm -rf "${DS_CFG_DIR}/savestates"
    fi
    ln -sfn "${SAVE_DIR}/savestates" "${DS_CFG_DIR}/savestates"

    # Configure DuckStation for locked 60fps OpenGL 2x HD + x86_64 Recompiler + PlayStationMouse or AnalogController
    INPUT_MODE="${LAUNCH_EXE:-gamepad}"
    cat > "${DS_CFG_DIR}/settings.ini" <<EOF
[Main]
SettingsVersion = 3
ConfirmPowerOff = false
CreateSaveStateBackups = false
DoubleClickTogglesFullscreen = false
EmulationSpeed = 1
HideCursorInFullscreen = true
HideMainWindowWhenRunning = true
InhibitScreensaver = false
PauseOnFocusLoss = false
RenderToSeparateWindow = false
SaveStateOnExit = false
StartFullscreen = false
StartPaused = false

[AutoUpdater]
CheckAtStartup = false

[BIOS]
PatchFastBoot = true
SearchDirectory = ${DS_BIOS_DIR}

[Console]
Region = Auto

[CPU]
ExecutionMode = Recompiler
FastmemMode = MMap
RecompilerBlockLinking = true

[GPU]
Renderer = OpenGL
ResolutionScale = 2
UseThread = true
DitheringMode = TrueColor
DeinterlacingMode = Progressive

[Display]
VSync = true
ShowFPS = false
ShowSpeed = false
ShowOSDMessages = true
ShowStatusIndicators = false

[Audio]
Backend = Cubeb
BufferMS = 50
OutputLatencyMS = 20

[MemoryCards]
Card1Type = PerGameTitle
Card2Type = None

[InputSources]
SDL = true
RawInput = false

[ControllerPorts]
MultitapMode = Disabled
PointerXInvert = false
PointerXScale = 8
PointerYInvert = false
PointerYScale = 8
EOF

    if [[ "${INPUT_MODE}" == "mouse" ]]; then
      cat >> "${DS_CFG_DIR}/settings.ini" <<'EOF'

[Pad1]
Type = PlayStationMouse
Left = Pointer-0/LeftButton
Right = Pointer-0/RightButton
Pointer = Pointer-0

[Pad2]
Type = None
EOF
    else
      cat >> "${DS_CFG_DIR}/settings.ini" <<'EOF'

[Pad1]
Type = AnalogController
Up = Keyboard/UpArrow
Up = SDL-0/DPadUp
Down = Keyboard/DownArrow
Down = SDL-0/DPadDown
Left = Keyboard/LeftArrow
Left = SDL-0/DPadLeft
Right = Keyboard/RightArrow
Right = SDL-0/DPadRight
Cross = Keyboard/K
Cross = Keyboard/Z
Cross = SDL-0/A
Circle = Keyboard/L
Circle = Keyboard/X
Circle = SDL-0/B
Square = Keyboard/J
Square = Keyboard/A
Square = SDL-0/X
Triangle = Keyboard/I
Triangle = Keyboard/S
Triangle = SDL-0/Y
Start = Keyboard/Return
Start = SDL-0/Start
Select = Keyboard/Backspace
Select = SDL-0/Back
L1 = Keyboard/Q
L1 = SDL-0/LeftShoulder
R1 = Keyboard/E
R1 = SDL-0/RightShoulder
L2 = Keyboard/1
L2 = SDL-0/+LeftTrigger
R2 = Keyboard/3
R2 = SDL-0/+RightTrigger
L3 = Keyboard/2
L3 = SDL-0/LeftStick
R3 = Keyboard/4
R3 = SDL-0/RightStick
LUp = Keyboard/W
LUp = SDL-0/-LeftY
LDown = Keyboard/S
LDown = SDL-0/+LeftY
LLeft = Keyboard/A
LLeft = SDL-0/-LeftX
LRight = Keyboard/D
LRight = SDL-0/+LeftX
RUp = SDL-0/-RightY
RDown = SDL-0/+RightY
RLeft = SDL-0/-RightX
RRight = SDL-0/+RightX
LargeMotor = SDL-0/LargeMotor
SmallMotor = SDL-0/SmallMotor

[Pad2]
Type = None
EOF
    fi

    cat >> "${DS_CFG_DIR}/settings.ini" <<'EOF'

[Hotkeys]
OpenPauseMenu = Keyboard/Escape
SaveSelectedSaveState = Keyboard/F2
LoadSelectedSaveState = Keyboard/F1
FastForward = Keyboard/Tab

[UI]
SetupWizardIncomplete = false
ShowStatusBar = false
EOF

    # Prefer XWayland (xcb) so Qt supports relative pointer capture/warp for PlayStationMouse on Sway
    XDISP="${DISPLAY:-}"
    if [[ -z "${XDISP}" ]]; then
      MY_UID="$(id -u)"
      for sock in /tmp/.X11-unix/X*; do
        [[ -S "${sock}" ]] || continue
        SOCK_UID="$(stat -c '%u' "${sock}" 2>/dev/null || echo "")"
        if [[ "${SOCK_UID}" == "${MY_UID}" ]]; then
          XDISP=":${sock##*X}"
          break
        fi
      done
    fi

    if [[ -n "${XDISP}" ]]; then
      export DISPLAY="${XDISP}"
      exec flatpak run \
        --unshare=network \
        --socket=x11 \
        --nosocket=wayland \
        --socket=pulseaudio \
        --device=dri \
        --env=QT_QPA_PLATFORM=xcb \
        --env=DISPLAY="${XDISP}" \
        --filesystem="${APP_DIR}:ro" \
        --filesystem="${SAVE_DIR}:rw" \
        org.duckstation.DuckStation \
        -batch -nogui -fastboot \
        -- "${MEDIA_PATH}"
    fi

    exec flatpak run \
      --unshare=network \
      --socket=wayland \
      --socket=pulseaudio \
      --device=dri \
      --env=QT_QPA_PLATFORM=wayland \
      --filesystem="${APP_DIR}:ro" \
      --filesystem="${SAVE_DIR}:rw" \
      org.duckstation.DuckStation \
      -batch -nogui -fastboot \
      -- "${MEDIA_PATH}"
    ;;
  *)
    echo "Unsupported retro engine: ${ENGINE}" >&2
    exit 1
    ;;
esac
