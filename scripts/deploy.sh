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
ENV_PATH="$(dirname "$APP_DIR")/.env"
CLIP_INPUT_ROOT="$(dirname "$APP_DIR")/clip-inputs"

configure_vps_clip_inputs() {
  test -f "$ENV_PATH" || { echo "[deploy] missing $ENV_PATH"; exit 1; }
  install -d -m 700 "$CLIP_INPUT_ROOT/incomplete" "$CLIP_INPUT_ROOT/ready"
  test -w "$CLIP_INPUT_ROOT" || { echo "[deploy] VPS clip input directory is not writable"; exit 1; }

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
    test -n "${!variable:-}" || { echo "[deploy] missing $variable"; exit 1; }
  done

  for path in "$CLIP_VPS_UPLOAD_DIR" "${CLIP_WORK_DIR:-/tmp}"; do
    available_bytes=$(df -Pk "$path" | awk 'NR==2 { print $4 * 1024 }')
    if [ -z "$available_bytes" ] || [ "$available_bytes" -lt 32212254720 ]; then
      echo "[deploy] insufficient disk for large clip processing: $path"
      exit 1
    fi
  done

  command -v sudo >/dev/null && sudo -n true || {
    echo "[deploy] sudo access is required to configure Nginx upload streaming"
    exit 1
  }
  app_port="${PORT:-3000}"
  vhost=$(sudo nginx -T 2>&1 | awk '
    /^# configuration file / {
      path = $0
      sub(/^# configuration file /, "", path)
      sub(/:$/, "", path)
      next
    }
    /server_name[^;]*aivo[.]szyqai[.]com/ && $0 !~ /dev[.]szyqai[.]com/ {
      print path
      exit
    }
  ')
  if [ -z "$vhost" ] || [ ! -f "$vhost" ]; then
    echo "[deploy] production Nginx vhost not found"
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
    proxy_pass http://127.0.0.1:$app_port;
}
EOF
  if ! sudo grep -q 'aivo-clip-vps-upload.conf' "$vhost"; then
    sudo cp -p "$vhost" "$vhost.aivo-clip-vps-upload.bak"
    sudo sed -i "/server_name[^;]*aivo\\.szyqai\\.com[^;]*;/a\\    include /etc/nginx/snippets/aivo-clip-vps-upload.conf;" "$vhost"
  fi
  sudo nginx -t
  sudo systemctl reload nginx 2>/dev/null || sudo nginx -s reload
}

configure_public_oss_output_storage() {
  test -f "$ENV_PATH" || { echo "[deploy] missing $ENV_PATH"; exit 1; }

  node - "$ENV_PATH" <<'NODE'
  const fs = require('node:fs');
  const envPath = process.argv[2];
  const keys = [
    'ALIYUN_OSS_BUCKET',
    'ALIYUN_OSS_REGION',
    'ALIYUN_OSS_ACCESS_KEY_ID',
    'ALIYUN_OSS_ACCESS_KEY_SECRET',
    'ALIYUN_OSS_PUBLIC_BASE_URL',
  ];
  const incoming = {};
  for (const key of keys) {
    const value = (process.env[key] || '').trim();
    if (value) incoming[key] = value;
  }
  const required = [
    'ALIYUN_OSS_BUCKET',
    'ALIYUN_OSS_REGION',
    'ALIYUN_OSS_ACCESS_KEY_ID',
    'ALIYUN_OSS_ACCESS_KEY_SECRET',
  ];
  const anyConfigured = required.some((key) => incoming[key]);
  if (!anyConfigured) process.exit(0);
  const missing = required.filter((key) => !incoming[key]);
  if (missing.length) {
    console.error(`[deploy] missing public OSS env: ${missing.join(', ')}`);
    process.exit(1);
  }

  const normalizedRegion = incoming.ALIYUN_OSS_REGION.startsWith('oss-')
    ? incoming.ALIYUN_OSS_REGION
    : `oss-${incoming.ALIYUN_OSS_REGION}`;
  incoming.ALIYUN_OSS_REGION = normalizedRegion;
  incoming.ALIYUN_OSS_PUBLIC_BASE_URL ||= `https://${incoming.ALIYUN_OSS_BUCKET}.${normalizedRegion}.aliyuncs.com`;

  let text = fs.readFileSync(envPath, 'utf8');
  function shellQuote(value) {
    return "'" + String(value).replace(/'/g, "'\\''") + "'";
  }
  for (const [key, value] of Object.entries(incoming)) {
    const line = `${key}=${shellQuote(value)}\n`;
    const pattern = new RegExp(`^${key}=.*(?:\\r?\\n|$)`, 'm');
    text = pattern.test(text)
      ? text.replace(pattern, line)
      : `${text.endsWith('\n') ? text : `${text}\n`}${line}`;
  }
  fs.writeFileSync(envPath, text);
  fs.chmodSync(envPath, 0o600);
NODE
}

cd "$APP_DIR"

echo "[deploy] configuring public OSS output storage…"
configure_public_oss_output_storage

echo "[deploy] configuring private VPS clip input storage…"
configure_vps_clip_inputs

echo "[deploy] installing production dependencies…"
# Prefer a clean, lockfile-exact install; fall back to install if ci can't run.
npm ci --omit=dev || npm install --omit=dev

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
