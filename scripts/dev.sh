#!/usr/bin/env bash
# Runs the web app and the video worker together, with settings from .env.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$(pwd)

if [ ! -f .env ]; then
  echo "No .env file. Copy .env.example to .env and fill it in first." >&2
  exit 1
fi
set -a; source .env; set +a
# Both processes must see the same storage folder.
export STORAGE_LOCAL_DIR="$(cd "$ROOT" && mkdir -p "${STORAGE_LOCAL_DIR:-./.data/storage}" && cd "${STORAGE_LOCAL_DIR:-./.data/storage}" && pwd)"

(cd web && npx drizzle-kit migrate)

(cd worker && .venv/bin/savieclip-worker) &
WORKER=$!
trap 'kill $WORKER 2>/dev/null || true' EXIT
cd web && npm run dev
