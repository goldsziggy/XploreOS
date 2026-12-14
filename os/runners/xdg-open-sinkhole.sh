#!/usr/bin/env bash
curl -sS -X POST "http://127.0.0.1:4000/api/kid/sinkhole" -H "Content-Type: application/json" -d "{\"blockedUrl\": \"${1:-unknown}\"}" >/dev/null 2>&1 || true
exit 0
