#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -d "node_modules" ]; then
  echo "Installing OblivionOS dependencies (first run)..."
  npm install
fi

if [ ! -d "dist" ]; then
  echo "Building lightweight production frontend..."
  npm run build
fi

if [ "${1:-}" = "--24-7" ]; then
  echo "Starting OblivionOS in 24/7 background watchdog mode..."
  nohup node scripts/watchdog.mjs > data/OblivionOS.log 2>&1 &
  echo "OblivionOS is running in the background! Open http://localhost:3000"
  echo "Logs: data/OblivionOS.log"
else
  echo "Starting OblivionOS on http://localhost:3000 ..."
  node scripts/watchdog.mjs
fi
