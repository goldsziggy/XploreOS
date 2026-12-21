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

if [[ "$(id -u)" == "0" && -n "${NODE_BIN}" ]]; then
  SYNC_SCRIPT=""
  for candidate in \
    /usr/local/libexec/xploreos/grokbot-sync-session.mjs \
    /usr/libexec/xploreos/grokbot-sync-session.mjs; do
    if [[ -r "${candidate}" ]]; then
      SYNC_SCRIPT="${candidate}"
      break
    fi
  done
  if [[ -n "${SYNC_SCRIPT}" ]]; then
    "${NODE_BIN}" "${SYNC_SCRIPT}" --quick >/dev/null 2>&1 || true
  fi
fi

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
  exec "${NODE_BIN}" "${GBOT_MJS}" "$@"
fi

for candidate in \
  /opt/xploreos-v03/agent/node_modules/.bin/gbot \
  /usr/lib/xploreos-agent/node_modules/.bin/gbot; do
  if [[ -x "${candidate}" ]]; then
    exec "${candidate}" "$@"
  fi
done

echo "[gbot] ERROR: grok-bot-cli (gbot.mjs) is not installed on this device." >&2
exit 127
