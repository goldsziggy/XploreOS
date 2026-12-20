#!/usr/bin/env bash
set -euo pipefail

# XploreOS First-Boot & Upgrade-Safe Runtime Provisioning
# Initializes /var/lib/xploreos, seeds bundled starter games, and prepares /var/home/kid/Desk.

STATE_ROOT="/var/lib/xploreos"
STARTER_SRC="/usr/share/xploreos/starter-games"
KID_HOME="/var/home/kid"

mkdir -p \
  "${STATE_ROOT}/backups" \
  "${STATE_ROOT}/apps" \
  "${STATE_ROOT}/templates" \
  "${STATE_ROOT}/mail-media" \
  "${STATE_ROOT}/grokbot-media" \
  /etc/xploreos

chmod 0755 "${STATE_ROOT}" "${STATE_ROOT}/apps" "${STATE_ROOT}/templates" "${STATE_ROOT}/mail-media" "${STATE_ROOT}/grokbot-media"
chmod 0750 "${STATE_ROOT}/backups" /etc/xploreos

# Seed bundled starter games without overwriting parent-modified app directories
if [[ -d "${STARTER_SRC}" ]]; then
  for game_dir in "${STARTER_SRC}"/*; do
    [[ -d "${game_dir}" ]] || continue
    slug="$(basename "${game_dir}")"
    target_dir="${STATE_ROOT}/apps/${slug}"
    if [[ ! -f "${target_dir}/manifest.json" ]]; then
      mkdir -p "${target_dir}"
      cp -a "${game_dir}/." "${target_dir}/"
    fi
  done
fi

# Ensure a baseline DOSBox-X template exists for retro-runner.sh
WIN95_CONF="${STATE_ROOT}/templates/win95-jumpstart.conf"
if [[ ! -f "${WIN95_CONF}" ]]; then
  cat > "${WIN95_CONF}" <<'EOF'
[sdl]
fullscreen=true
output=opengl

[dosbox]
memsize=64

[cpu]
cputype=pentium_mmx
cycles=max

[autoexec]
# Mounted ISO path is appended dynamically by /usr/local/libexec/xploreos/retro-runner.sh
EOF
  chmod 0644 "${WIN95_CONF}"
fi

# Ensure unprivileged 'kid' account exists (Fedora Atomic keeps video/input/render in /usr/lib/group,
# so only attach groups present in /etc/group; logind uaccess grants DRM/input access automatically).
if ! id -u kid >/dev/null 2>&1; then
  EXTRA_GROUPS=""
  for grp in video input render; do
    if grep -q "^${grp}:" /etc/group 2>/dev/null; then
      EXTRA_GROUPS="${EXTRA_GROUPS:+${EXTRA_GROUPS},}${grp}"
    fi
  done
  if [[ -n "${EXTRA_GROUPS}" ]]; then
    useradd -m -d "${KID_HOME}" -s /bin/bash -G "${EXTRA_GROUPS}" -c "XploreOS Explorer" kid || true
  else
    useradd -m -d "${KID_HOME}" -s /bin/bash -c "XploreOS Explorer" kid || true
  fi
  passwd -l kid >/dev/null 2>&1 || true
fi

# Provision chrooted Xplore Finder directories for kid
if id -u kid >/dev/null 2>&1; then
  mkdir -p \
    "${KID_HOME}/Desk/My Stories" \
    "${KID_HOME}/Desk/My Art" \
    "${KID_HOME}/Desk/School" \
    "${KID_HOME}/Desk/Trash" \
    "${KID_HOME}/.local/share/xploreos-saves" \
    "${KID_HOME}/.cache"
  chown -R kid:kid "${KID_HOME}"
fi

# Ensure graphical.target stays default so greetd auto-starts XploreOS on boot
if [[ "$(systemctl get-default 2>/dev/null || true)" != "graphical.target" ]]; then
  systemctl set-default graphical.target || true
fi

# Ensure SELinux contexts are intact on auth databases and runtime directories
if command -v restorecon >/dev/null 2>&1; then
  restorecon -RF /etc/shadow /etc/passwd /etc/group /etc/gshadow "${KID_HOME}" "${STATE_ROOT}" || true
fi

touch "${STATE_ROOT}/.firstboot-provisioned"
