#!/usr/bin/env bash
set -euo pipefail
RAW_URL="${1:-unknown}"
SAFE_URL="${RAW_URL//\\/\\\\}"
SAFE_URL="${SAFE_URL//\"/\\\"}"
SAFE_URL="${SAFE_URL//$'\n'/ }"
curl -sS -X POST "http://127.0.0.1:4000/api/kid/sinkhole" \
  -H "Content-Type: application/json" \
  -d "{\"blockedUrl\": \"${SAFE_URL}\"}" >/dev/null 2>&1 || true
exit 0
