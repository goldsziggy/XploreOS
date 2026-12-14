#!/usr/bin/env bash
set -euo pipefail
SRC_DIR="${1:-./Assets}"
DEST_DIR="./packages/xploreos-shell/public/assets"
mkdir -p "${DEST_DIR}"
cp -v "${SRC_DIR}"/* "${DEST_DIR}/"
echo "Synced XploreOS UI assets into ${DEST_DIR}"
