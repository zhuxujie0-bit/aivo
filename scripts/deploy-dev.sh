#!/usr/bin/env bash
#
# Server-side deploy step for the DEV instance, run BY .github/workflows/
# deploy-dev.yml over SSH. Mirrors scripts/deploy.sh but targets the dev dir,
# pm2 process, and start script — so it can NEVER disturb production.
#
# Contract: the runner has already rsync'd `.next`, `public`, `package.json`,
# and `package-lock.json` into /opt/engintel-dev/app. Runtime secrets live in
# /opt/engintel-dev/.env (DATABASE_URL=…/engintel_dev, PORT=3001) and are loaded
# by /opt/engintel-dev/start.sh — never here.
#
# Idempotent: safe to re-run. Starts the pm2 process if it isn't running yet.
set -euo pipefail

APP_DIR="/opt/engintel-dev/app"
PM2_NAME="engintel-dev"
START_SCRIPT="/opt/engintel-dev/start.sh"

cd "$APP_DIR"

echo "[deploy-dev] installing production dependencies…"
npm ci --omit=dev || npm install --omit=dev

echo "[deploy-dev] applying public API database schema…"
AIVO_ENV_FILE="/opt/engintel-dev/.env" node scripts/apply-public-media-api-migration.mjs

echo "[deploy-dev] reloading pm2 process '$PM2_NAME'…"
if pm2 describe "$PM2_NAME" > /dev/null 2>&1; then
  pm2 reload "$PM2_NAME" --update-env
else
  echo "[deploy-dev] process not found — starting it"
  pm2 start "$START_SCRIPT" --name "$PM2_NAME" --time
fi

pm2 save

echo "[deploy-dev] done. current status:"
pm2 describe "$PM2_NAME" | grep -E "status|restarts|uptime" || true
