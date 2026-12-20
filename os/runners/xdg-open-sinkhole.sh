#!/usr/bin/env bash
set -euo pipefail
RAW_URL="${1:-unknown}"
SAFE_URL="${RAW_URL//\\/\\\\}"
SAFE_URL="${SAFE_URL//\"/\\\"}"
SAFE_URL="${SAFE_URL//$'\n'/ }"
SAFE_URL="${SAFE_URL//$'\r'/ }"
curl -sS -m 2 -X POST "http://127.0.0.1:4000/api/kid/sinkhole" \
  -H "Content-Type: application/json" \
  -d "{\"url\": \"${SAFE_URL}\", \"blockedUrl\": \"${SAFE_URL}\", \"source\": \"xdg-open\"}" >/dev/null 2>&1 || true
exit 0
