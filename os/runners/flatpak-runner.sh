#!/usr/bin/env bash
set -euo pipefail
FLATPAK_ID="$1"
shift
exec flatpak run --unshare=network "${FLATPAK_ID}" "$@"
