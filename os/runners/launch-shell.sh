#!/usr/bin/env bash
set -euo pipefail

# Wait briefly for xploreos-agent loopback daemon before opening the desktop shell
for _ in $(seq 1 20); do
  if curl -fsS -m 1 http://127.0.0.1:4000/api/kid/controls >/dev/null 2>&1; then
    break
  fi
  sleep 0.4
done

export WEBKIT_DISABLE_DMABUF_RENDERER=1

if [[ -x /usr/local/bin/xploreos-shell ]]; then
  if /usr/local/bin/xploreos-shell >>/tmp/xploreos-shell.log 2>&1; then
    exit 0
  fi
  echo "[xploreos] Native xploreos-shell exited non-zero; falling back to Chromium kiosk shell" >>/tmp/xploreos-shell.log
fi

exec /usr/local/libexec/xploreos/xploreos-shell-fallback.sh >>/tmp/xploreos-shell.log 2>&1
