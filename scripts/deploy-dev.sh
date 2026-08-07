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
ENV_PATH="/opt/engintel-dev/.env"
CLIP_INPUT_ROOT="/opt/engintel-dev/clip-inputs"
DEV_APP_PORT="3001"

configure_vps_clip_inputs() {
  test -f "$ENV_PATH" || { echo "[deploy-dev] missing $ENV_PATH"; exit 1; }
  install -d -m 700 "$CLIP_INPUT_ROOT/incomplete" "$CLIP_INPUT_ROOT/ready"
  test -w "$CLIP_INPUT_ROOT" || { echo "[deploy-dev] VPS clip input directory is not writable"; exit 1; }

  node - "$ENV_PATH" "$CLIP_INPUT_ROOT" <<'NODE'
  const fs = require('node:fs');
  const [envPath, inputRoot] = process.argv.slice(2);
  let text = fs.readFileSync(envPath, 'utf8');
  const values = {
    CLIP_LARGE_UPLOAD_ENABLED: 'true',
    CLIP_UPLOAD_STORAGE_DRIVER: 'vps',
    CLIP_VPS_UPLOAD_DIR: inputRoot,
    CLIP_MAX_UPLOAD_BYTES: String(10 * 1024 ** 3),
    CLIP_WORK_DIR_MIN_FREE_BYTES: String(30 * 1024 ** 3),
    CLIP_LARGE_JOB_CONCURRENCY: '1',
  };
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}\n`;
    const pattern = new RegExp(`^${key}=.*(?:\\r?\\n|$)`, 'm');
    text = pattern.test(text)
      ? text.replace(pattern, line)
      : `${text.endsWith('\n') ? text : `${text}\n`}${line}`;
  }
  fs.writeFileSync(envPath, text, { mode: 0o600 });
NODE

  set -a
  . "$ENV_PATH"
  set +a
  for variable in DATABASE_URL CLIP_VPS_UPLOAD_DIR; do
    test -n "${!variable:-}" || { echo "[deploy-dev] missing $variable"; exit 1; }
  done

  for path in "$CLIP_VPS_UPLOAD_DIR" "${CLIP_WORK_DIR:-/tmp}"; do
    available_bytes=$(df -Pk "$path" | awk 'NR==2 { print $4 * 1024 }')
    if [ -z "$available_bytes" ] || [ "$available_bytes" -lt 32212254720 ]; then
      echo "[deploy-dev] insufficient disk for large clip processing: $path"
      exit 1
    fi
  done

  command -v sudo >/dev/null && sudo -n true || {
    echo "[deploy-dev] sudo access is required to configure Nginx upload streaming"
    exit 1
  }
  VHOST=$(sudo nginx -T 2>&1 | awk '
    /^# configuration file / {
      path = $0
      sub(/^# configuration file /, "", path)
      sub(/:$/, "", path)
      next
    }
    /server_name[^;]*dev[.]szyqai[.]com/ {
      print path
      exit
    }
  ')
  if [ -z "$VHOST" ] || [ ! -f "$VHOST" ]; then
    echo "[deploy-dev] dev Nginx vhost not found in active nginx -T configuration"
    exit 1
  fi
  sudo install -d -m 755 /etc/nginx/snippets
  sudo tee /etc/nginx/snippets/aivo-clip-vps-upload.conf >/dev/null <<EOF
location ^~ /api/clip/uploads/part {
    client_max_body_size 96m;
    proxy_request_buffering off;
    proxy_http_version 1.1;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_pass http://127.0.0.1:$DEV_APP_PORT;
}
EOF
  if ! sudo grep -q 'aivo-clip-vps-upload.conf' "$VHOST"; then
    sudo cp -p "$VHOST" "$VHOST.aivo-clip-vps-upload.bak"
    sudo sed -i "/server_name[^;]*dev\\.szyqai\\.com[^;]*;/a\\    include /etc/nginx/snippets/aivo-clip-vps-upload.conf;" "$VHOST"
  fi
  sudo nginx -t
  sudo systemctl reload nginx 2>/dev/null || sudo nginx -s reload
}

cd "$APP_DIR"

echo "[deploy-dev] configuring private VPS clip input storage…"
configure_vps_clip_inputs

echo "[deploy-dev] installing production dependencies…"
npm ci --omit=dev || npm install --omit=dev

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
