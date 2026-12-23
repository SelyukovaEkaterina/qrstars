#!/bin/bash
# Zero-downtime deploy: blue-green app swap (nginx keeps serving old slot until new is healthy).
#
# Образ собирается ЛОКАЛЬНО из закоммиченной ветки (по умолчанию main), а не на VPS: на сервере
# 7 ГБ на несколько проектов, next build съедал память и уводил прод в swap (2026-11-28).
#   1. git archive $DEPLOY_REF → временная папка (незакоммиченные файлы в образ не попадают);
#   2. docker buildx --platform linux/amd64 (Mac — arm64, VPS — x86_64) → локальный registry
#      127.0.0.1:5001 (контейнер qrstars-registry, создаётся сам);
#   3. VPS делает docker pull через обратный ssh-туннель — едут только изменившиеся слои;
#   4. rsync конфигов/скриптов из той же выгрузки и blue-green переключение, как раньше.
# Env: DEPLOY_HOST, DEPLOY_REF (default main), DEPLOY_ALLOW_UNPUSHED=1 — разрешить ref,
# которого нет в origin/main.
set -euo pipefail

HOST="${DEPLOY_HOST:-root@138.16.170.220}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REF="${DEPLOY_REF:-main}"
REGISTRY_PORT=5001
REGISTRY="127.0.0.1:${REGISTRY_PORT}"

cd "$ROOT"
git fetch -q origin main
SHA="$(git rev-parse --short=12 "${REF}^{commit}")"
if [[ "${DEPLOY_ALLOW_UNPUSHED:-}" != "1" ]] && ! git merge-base --is-ancestor "$SHA" origin/main; then
  echo "ERROR: $REF ($SHA) нет в origin/main — сначала push, или DEPLOY_ALLOW_UNPUSHED=1" >&2
  exit 1
fi
if [[ "$REF" == "main" && "$(git rev-parse main)" != "$(git rev-parse origin/main)" ]]; then
  echo "WARN: локальный main ($SHA) отличается от origin/main ($(git rev-parse --short=12 origin/main))" >&2
fi
echo "==> Deploying $REF @ $SHA: $(git log -1 --format=%s "$SHA")"

SRC="$(mktemp -d -t qrstars-deploy)"
trap 'rm -rf "$SRC"' EXIT
git archive "$SHA" | tar -x -C "$SRC"

# Локальный registry: только loopback, переживает перезапуск Docker Desktop.
if ! docker ps --format '{{.Names}}' | grep -qx qrstars-registry; then
  docker rm -f qrstars-registry >/dev/null 2>&1 || true
  docker run -d --restart unless-stopped --name qrstars-registry \
    -p "127.0.0.1:${REGISTRY_PORT}:5000" -v qrstars-registry:/var/lib/registry registry:2 >/dev/null
fi

IMAGE="${REGISTRY}/qrstars-app:${SHA}"
echo "==> Building $IMAGE (linux/amd64)..."
docker buildx build --platform linux/amd64 \
  --build-arg NEXT_PUBLIC_BASE_URL=https://app.qrstars.ru \
  --build-arg NEXT_PUBLIC_VK_CLIENT_ID=54734947 \
  --build-arg NEXT_PUBLIC_VK_REDIRECT_URI=https://app.qrstars.ru/auth/vk/callback \
  --label "ru.qrstars.commit=${SHA}" \
  -t "$IMAGE" --push "$SRC"

echo "==> Pulling image on VPS through ssh tunnel..."
ssh -o ExitOnForwardFailure=yes -R "${REGISTRY_PORT}:127.0.0.1:${REGISTRY_PORT}" "$HOST" \
  "docker pull -q '$IMAGE' && docker tag '$IMAGE' 'qrstars-app:${SHA}' && docker rmi '$IMAGE' >/dev/null"

rsync -az --delete \
  --exclude node_modules \
  --exclude .next \
  --exclude .env \
  --exclude '/data/*.mmdb' \
  --exclude deploy/.active_app \
  --exclude deploy/nginx/qrstars-upstream.conf \
  --exclude /landing \
  --exclude /mobile \
  --exclude /videos \
  --exclude 'shorts-*' \
  "$SRC/" "$HOST:/opt/qrstars/"

ssh "$HOST" APP_SHA="$SHA" bash -s <<'REMOTE'
set -euo pipefail
cd /opt/qrstars/deploy
ln -sf ../.env .env
set -a && . ../.env && set +a

ACTIVE_FILE=".active_app"
NGINX_UPSTREAM="/etc/nginx/conf.d/qrstars-upstream.conf"

# Source of truth: nginx upstream (survives rsync). File is fallback only.
ACTIVE_PORT="$(grep -oE '127\.0\.0\.1:[0-9]+' "$NGINX_UPSTREAM" 2>/dev/null | head -1 | cut -d: -f2 || true)"
if [[ "$ACTIVE_PORT" == "3001" ]]; then
  ACTIVE=green
elif [[ "$ACTIVE_PORT" == "3000" ]]; then
  ACTIVE=blue
else
  ACTIVE="$(cat "$ACTIVE_FILE" 2>/dev/null || echo blue)"
fi
echo "==> Detected active slot: $ACTIVE (nginx port ${ACTIVE_PORT:-unknown})"
if [[ "$ACTIVE" == "blue" ]]; then
  TARGET=green
  TARGET_PORT=3001
  OLD=blue
else
  TARGET=blue
  TARGET_PORT=3000
  OLD=green
fi

echo "==> Active: $ACTIVE → deploying $TARGET (port $TARGET_PORT)"

# Образ уже на сервере (см. начало скрипта). current — то, что запускает compose; старый слот
# продолжает работать на своём образе, пока его не остановят.
docker image inspect "qrstars-app:${APP_SHA}" >/dev/null
docker tag "qrstars-app:${APP_SHA}" qrstars-app:current

echo "==> Starting app_${TARGET} (old app_${OLD} still serving traffic)..."
mkdir -p /var/lib/qrstars/minio && chown 1001:1001 /var/lib/qrstars/minio
docker compose -f docker-compose.prod.yml up -d db valkey pgbouncer minio
docker compose -f docker-compose.prod.yml up -d --no-deps --force-recreate "app_${TARGET}"

echo "==> Waiting for health on 127.0.0.1:${TARGET_PORT}..."
ready=0
for i in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:${TARGET_PORT}/api/auth/csrf" >/dev/null 2>&1; then
    ready=1
    echo "    healthy after ${i} attempt(s)"
    break
  fi
  sleep 2
done

if [[ "$ready" -ne 1 ]]; then
  echo "ERROR: app_${TARGET} did not become healthy — rolling back (nginx unchanged)" >&2
  docker compose -f docker-compose.prod.yml stop "app_${TARGET}" || true
  exit 1
fi

UPSTREAM="/opt/qrstars/deploy/nginx/qrstars-upstream.conf"
cat > "$UPSTREAM" <<EOF
upstream qrstars_app {
    server 127.0.0.1:${TARGET_PORT};
    keepalive 32;
}
EOF

install -m 644 "$UPSTREAM" /etc/nginx/conf.d/qrstars-upstream.conf
CONF_SRC="/opt/qrstars/deploy/nginx/app.qrstars.ru.conf"
CONF_DST="/etc/nginx/sites-available/app.qrstars.ru.conf"
install -m 644 "$CONF_SRC" "$CONF_DST"
ln -sf "$CONF_DST" /etc/nginx/sites-enabled/app.qrstars.ru.conf
WILDCARD_CERT="/etc/letsencrypt/live/qrstars.ru-wildcard/fullchain.pem"
WILDCARD_SRC="/opt/qrstars/deploy/nginx/wildcard.qrstars.ru.conf"
WILDCARD_DST="/etc/nginx/sites-available/wildcard.qrstars.ru.conf"
if [[ -f "$WILDCARD_CERT" && -f "$WILDCARD_SRC" ]]; then
  install -m 644 "$WILDCARD_SRC" "$WILDCARD_DST"
  ln -sf "$WILDCARD_DST" /etc/nginx/sites-enabled/wildcard.qrstars.ru.conf
else
  rm -f /etc/nginx/sites-enabled/wildcard.qrstars.ru.conf
fi
nginx -t
systemctl reload nginx

echo "==> Traffic switched to port ${TARGET_PORT}, stopping app_${OLD}..."
docker compose -f docker-compose.prod.yml stop "app_${OLD}" 2>/dev/null || true

echo "$TARGET" > "$ACTIVE_FILE"
docker rm -f deploy-app-1 2>/dev/null || true

echo "==> Legacy feedback launch (idempotent)..."
if bash /opt/qrstars/deploy/feedback-launch.sh; then
  echo "    feedback launch ok"
else
  echo "WARN: feedback launch failed — retry: bash /opt/qrstars/deploy/feedback-launch.sh" >&2
fi

# Храним 3 последние сборки для отката (docker tag qrstars-app:<commit> qrstars-app:current),
# старые образы (в т.ч. deploy-app_* времён сборки на сервере) удаляем.
docker image ls qrstars-app --format '{{.CreatedAt}}\t{{.Tag}}' | grep -v -P '\tcurrent$' | sort -r \
  | tail -n +4 | cut -f2 | xargs -r -I{} docker rmi "qrstars-app:{}" >/dev/null 2>&1 || true
docker rmi deploy-app_blue:latest deploy-app_green:latest >/dev/null 2>&1 || true

echo "Deploy complete. Active slot: $TARGET (port $TARGET_PORT), image qrstars-app:${APP_SHA}"
REMOTE

echo "Deploy complete."
