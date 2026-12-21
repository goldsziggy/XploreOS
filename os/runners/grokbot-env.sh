#!/usr/bin/env bash
# XploreOS Canonical Grok Bot Environment (safe to source from shells, systemd runners, and /usr/local/bin/gbot)

_xploreos_prev_profile_dir="${XPLOREOS_GROKBOT_PROFILE_DIR:-}"
_xploreos_prev_runtime_dir="${XPLOREOS_GROKBOT_RUNTIME_DIR:-}"

if [[ -r /etc/xploreos/grokbot.env ]]; then
  _xploreos_allexport_was_set=0
  [[ $- == *a* ]] && _xploreos_allexport_was_set=1
  set -a
  # shellcheck disable=SC1091
  source /etc/xploreos/grokbot.env 2>/dev/null || true
  if [[ "${_xploreos_allexport_was_set}" == "0" ]]; then
    set +a
  fi
  unset _xploreos_allexport_was_set
fi

# Preserve explicit caller overrides while defaulting to canonical root-only paths
if [[ -n "${_xploreos_prev_profile_dir}" ]]; then
  export XPLOREOS_GROKBOT_PROFILE_DIR="${_xploreos_prev_profile_dir}"
else
  export XPLOREOS_GROKBOT_PROFILE_DIR="${XPLOREOS_GROKBOT_PROFILE_DIR:-/var/lib/xploreos/grokbot-profile}"
fi

if [[ -n "${_xploreos_prev_runtime_dir}" ]]; then
  export XPLOREOS_GROKBOT_RUNTIME_DIR="${_xploreos_prev_runtime_dir}"
else
  export XPLOREOS_GROKBOT_RUNTIME_DIR="${XPLOREOS_GROKBOT_RUNTIME_DIR:-/run/xploreos-grokbot}"
fi

unset _xploreos_prev_profile_dir _xploreos_prev_runtime_dir

export XDG_CONFIG_HOME="${XPLOREOS_GROKBOT_PROFILE_DIR}"
export GROK_BOT_HISTORY=0
# Never pass NODE_ENV=production to gbot — React 19 RSC prod mode masks real CLI diagnostics
unset NODE_ENV

for _xploreos_bin_dir in \
  /usr/local/bin \
  /opt/xploreos-v03/agent/node_modules/.bin \
  /usr/lib/xploreos-agent/node_modules/.bin; do
  case ":${PATH:-}:" in
    *":${_xploreos_bin_dir}:"*) ;;
    *)
      if [[ -n "${PATH:-}" ]]; then
        export PATH="${_xploreos_bin_dir}:${PATH}"
      else
        export PATH="${_xploreos_bin_dir}:/usr/bin:/bin"
      fi
      ;;
  esac
done
unset _xploreos_bin_dir

# Ensure strict root-only 0700 profile dirs and /root/.config/Grok Bot -> ${PROFILE_DIR}/Grok Bot symlink
ensure_grokbot_profile_symlink() {
  local profile_dir="${1:-${XPLOREOS_GROKBOT_PROFILE_DIR:-/var/lib/xploreos/grokbot-profile}}"
  local grokbot_dir="${profile_dir}/Grok Bot"

  mkdir -p "${profile_dir}" "${grokbot_dir}" 2>/dev/null || true
  chmod 0700 "${profile_dir}" "${grokbot_dir}" 2>/dev/null || true

  if [[ "$(id -u)" == "0" ]]; then
    local root_config="/root/.config"
    local root_link="${root_config}/Grok Bot"

    mkdir -p "${root_config}" 2>/dev/null || true
    chmod 0700 "${root_config}" 2>/dev/null || true

    if [[ -d "${root_link}" && ! -L "${root_link}" ]]; then
      cp -an "${root_link}/." "${grokbot_dir}/" 2>/dev/null || true
      rm -rf "${root_link}"
    fi

    if [[ "$(readlink "${root_link}" 2>/dev/null || true)" != "${grokbot_dir}" ]]; then
      ln -sfn "${grokbot_dir}" "${root_link}"
    fi

    chmod 0700 "${root_config}" "${profile_dir}" "${grokbot_dir}" 2>/dev/null || true
  fi
}
