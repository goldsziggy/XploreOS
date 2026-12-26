#!/usr/bin/env bash
set -euo pipefail

# Global XploreOS Grok Bot CLI wrapper (/usr/local/bin/gbot & /usr/bin/gbot)
# Guarantees canonical XDG_CONFIG_HOME=/var/lib/xploreos/grokbot-profile, unsets NODE_ENV,
# keeps gateway-descriptor.json synced & v3-compatible for gbot@0.12.5, and execs gbot.mjs.

if [[ -r /usr/local/libexec/xploreos/grokbot-env.sh ]]; then
  # shellcheck disable=SC1091
  source /usr/local/libexec/xploreos/grokbot-env.sh
elif [[ -r /usr/libexec/xploreos/grokbot-env.sh ]]; then
  # shellcheck disable=SC1091
  source /usr/libexec/xploreos/grokbot-env.sh
else
  export XPLOREOS_GROKBOT_PROFILE_DIR="${XPLOREOS_GROKBOT_PROFILE_DIR:-/var/lib/xploreos/grokbot-profile}"
  export XPLOREOS_GROKBOT_RUNTIME_DIR="${XPLOREOS_GROKBOT_RUNTIME_DIR:-/run/xploreos-grokbot}"
  export XDG_CONFIG_HOME="${XPLOREOS_GROKBOT_PROFILE_DIR}"
  export GROK_BOT_HISTORY=0
  unset NODE_ENV
fi

NODE_BIN="/usr/bin/node"
if [[ ! -x "${NODE_BIN}" ]]; then
  NODE_BIN="$(command -v node || true)"
fi

IS_ROOT="0"
if [[ "$(id -u)" == "0" ]]; then
  IS_ROOT="1"
fi

IS_VERSION_CALL="0"
if [[ "${1:-}" == "--version" ]]; then
  IS_VERSION_CALL="1"
fi

FORCE_SYNC="0"
FORWARD_ARGS=()
for arg in "$@"; do
  if [[ "${arg}" == "--force-sync" ]]; then
    FORCE_SYNC="1"
  else
    FORWARD_ARGS+=("${arg}")
  fi
done

PROFILE_ROOT="${XPLOREOS_GROKBOT_PROFILE_DIR:-/var/lib/xploreos/grokbot-profile}"
DESC_JSON="${PROFILE_ROOT}/Grok Bot/gateway-descriptor.json"
SECRETS_JSON="${PROFILE_ROOT}/Grok Bot/sand-secrets.json"

SYNC_SCRIPT=""
if [[ "${IS_ROOT}" == "1" && -n "${NODE_BIN}" ]]; then
  for candidate in \
    /usr/local/libexec/xploreos/grokbot-sync-session.mjs \
    /usr/libexec/xploreos/grokbot-sync-session.mjs; do
    if [[ -r "${candidate}" ]]; then
      SYNC_SCRIPT="${candidate}"
      break
    fi
  done
fi

if [[ "${IS_ROOT}" == "1" && -n "${NODE_BIN}" && -n "${SYNC_SCRIPT}" && "${IS_VERSION_CALL}" == "0" ]]; then
  SKIP_SYNC="0"
  if [[ "${FORCE_SYNC}" == "0" && -s "${DESC_JSON}" && ( ! -e "${SECRETS_JSON}" || "${DESC_JSON}" -nt "${SECRETS_JSON}" ) ]]; then
    if grep -q '"version":[[:space:]]*3' "${DESC_JSON}" 2>/dev/null \
      && { find "${DESC_JSON}" -mmin -20 -print -quit 2>/dev/null | grep -q .; }; then
      SKIP_SYNC="1"
    fi
  fi

  if [[ "${SKIP_SYNC}" == "0" ]]; then
    if [[ "${FORCE_SYNC}" == "1" ]]; then
      "${NODE_BIN}" "${SYNC_SCRIPT}" --force >/dev/null 2>&1 || true
    else
      # Run without --quick when >20m old, stale vs sand-secrets.json, or v4 so
      # probeDescriptorRoute checks pod reachability and wakes sleeping pods via EnsureSandBox.
      "${NODE_BIN}" "${SYNC_SCRIPT}" >/dev/null 2>&1 || true
    fi
  fi
fi

run_gbot_with_wake_retry() {
  if [[ "${IS_ROOT}" == "1" && -n "${NODE_BIN}" && -n "${SYNC_SCRIPT}" && "${IS_VERSION_CALL}" == "0" ]]; then
    set +e
    "$@"
    local rc=$?
    set -e
    if (( rc != 0 )) && [[ -f "${SECRETS_JSON}" ]]; then
      "${NODE_BIN}" "${SYNC_SCRIPT}" --force >/dev/null 2>&1 || true
      exec "$@"
    fi
    exit "${rc}"
  fi
  exec "$@"
}

GBOT_MJS=""
for candidate in \
  /opt/xploreos-v03/agent/node_modules/grok-bot-cli/dist/bin/gbot.mjs \
  /usr/lib/xploreos-agent/node_modules/grok-bot-cli/dist/bin/gbot.mjs; do
  if [[ -r "${candidate}" ]]; then
    GBOT_MJS="${candidate}"
    break
  fi
done

if [[ -n "${GBOT_MJS}" ]]; then
  if [[ -z "${NODE_BIN}" ]]; then
    echo "[gbot] ERROR: node runtime not found." >&2
    exit 127
  fi
  run_gbot_with_wake_retry "${NODE_BIN}" "${GBOT_MJS}" ${FORWARD_ARGS[@]+"${FORWARD_ARGS[@]}"}
fi

for candidate in \
  /opt/xploreos-v03/agent/node_modules/.bin/gbot \
  /usr/lib/xploreos-agent/node_modules/.bin/gbot; do
  if [[ -x "${candidate}" ]]; then
    run_gbot_with_wake_retry "${candidate}" ${FORWARD_ARGS[@]+"${FORWARD_ARGS[@]}"}
  fi
done

echo "[gbot] ERROR: grok-bot-cli (gbot.mjs) is not installed on this device." >&2
exit 127
