#!/usr/bin/env bash
#
# Server-side deploy step, run BY the GitHub Actions workflow over SSH.
# (See .github/workflows/deploy.yml — it streams this file to `bash -s` on the
# ECS after rsync'ing the freshly built bundle.)
#
# Contract: the runner has already rsync'd `.next`, `public`, `package.json`,
# and `package-lock.json` into $ECS_APP_DIR. This script installs production
# dependencies on the server (so native modules match the server arch) and
# reloads the pm2 process with zero-downtime. Runtime secrets stay in
# /opt/engintel/.env and are loaded by /opt/engintel/start.sh — never here.
#
# Idempotent: safe to re-run. Starts the pm2 process if it isn't running yet.
set -euo pipefail

APP_DIR="${ECS_APP_DIR:-/opt/engintel/app}"
PM2_NAME="engintel"
START_SCRIPT="/opt/engintel/start.sh"

cd "$APP_DIR"

echo "[deploy] installing production dependencies…"
# Prefer a clean, lockfile-exact install; fall back to install if ci can't run.
npm ci --omit=dev || npm install --omit=dev

echo "[deploy] applying public API database schema…"
AIVO_ENV_FILE="/opt/engintel/.env" node scripts/apply-public-media-api-migration.mjs

echo "[deploy] reloading pm2 process '$PM2_NAME'…"
if pm2 describe "$PM2_NAME" > /dev/null 2>&1; then
  # reload = zero-downtime restart; --update-env re-reads the process env
  pm2 reload "$PM2_NAME" --update-env
else
  echo "[deploy] process not found — starting it"
  pm2 start "$START_SCRIPT" --name "$PM2_NAME" --time
fi

pm2 save

echo "[deploy] done. current status:"
pm2 describe "$PM2_NAME" | grep -E "status|restarts|uptime" || true
