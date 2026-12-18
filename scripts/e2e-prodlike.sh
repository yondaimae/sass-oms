#!/usr/bin/env bash
# Release gate: E2E กับ stack แบบ production บนเครื่อง — image จาก Dockerfile เดียวกับ prod, 2 replica (web-1/web-2) หลัง Caddy
# round_robin (deploy/Caddyfile ไฟล์เดียวกับ prod), cron container, อีเมลทั้งหมดไป Mailpit ในเครื่อง — ต่อ Supabase ตาม .env (dev เท่านั้น)
#
#   scripts/e2e-prodlike.sh            build จาก working tree แล้วรัน (ต้องเห็นทั้ง 2 replica ผ่าน header X-Served-By)
#   scripts/e2e-prodlike.sh <git ref>  build จาก ref อื่น (เช่น develop) ใน git worktree ชั่วคราว — spec ของ working tree ยิงใส่ image นั้น
#   KEEP=1 …                           ไม่หยุด stack หลังรัน (ดูต่อที่ https://localhost, อีเมลที่ http://localhost:8025)
#
# ไม่ migrate/seed/แก้ .env — ดู docs/ops/e2e-prodlike.md
set -euo pipefail

cd "$(dirname "$0")/.."
REF=${1:-}
PROJECT=dorm-prodlike
APP_URL=https://localhost
COMPOSE=(docker compose -p "$PROJECT" -f docker-compose.yml -f docker-compose.prodlike.yml)

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ok() { printf '\033[32m  ✓ %s\033[0m\n' "$*"; }
fail() { printf '\033[31m  ✗ %s\033[0m\n' "$*" >&2; exit 1; }

say "Checking setup"
[[ -f .env ]] || fail ".env not found"
set -a; . ./.env; set +a
[[ -n ${DATABASE_URL:-} && -n ${E2E_EMAIL:-} && -n ${E2E_PASSWORD:-} ]] || fail "DATABASE_URL, E2E_EMAIL and E2E_PASSWORD must be set in .env"
docker info >/dev/null 2>&1 || fail "Docker is not running — start Docker Desktop"
! pgrep -f "playwright test" >/dev/null || fail "another Playwright run is active — wait for it to finish"
if ! "${COMPOSE[@]}" ps --status running caddy 2>/dev/null | grep -q caddy; then
    for port in 80 443 8025; do
        ! lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1 || fail "port $port is in use (make docker-local-down / stop whatever uses it)"
    done
fi
ok "Docker running, ports free, Supabase project $(sed -E 's#^https?://([^/.]+).*#\1#' <<<"${NEXT_PUBLIC_SUPABASE_URL:-?}")"

if [[ -n $REF ]]; then
    SHA=$(git rev-parse --short "$REF^{commit}") || fail "unknown git ref: $REF"
    IMAGE=dorm-web:prodlike-$SHA
    EXPECT_HEADER=0
    say "Building $IMAGE from $REF ($SHA) in a temporary worktree — a few minutes"
    WORKTREE=$(mktemp -d "${TMPDIR:-/tmp}/dorm-prodlike-XXXXXX")
    trap 'git worktree remove --force "$WORKTREE" >/dev/null 2>&1 || true' EXIT
    git worktree add --detach "$WORKTREE" "$SHA" >/dev/null
    docker build --secret id=dotenv,src="$PWD/.env" -t "$IMAGE" "$WORKTREE"
else
    IMAGE=dorm-web:prodlike
    EXPECT_HEADER=1
    say "Building $IMAGE from the working tree — a few minutes"
    docker build --secret id=dotenv,src="$PWD/.env" -t "$IMAGE" .
fi
ok "image built"

say "Starting web-1, web-2, cron, caddy and mailpit (fresh containers = empty caches)"
export IMAGE DOMAIN=localhost
"${COMPOSE[@]}" up -d --force-recreate --no-build
printf '  waiting for %s/signin ' "$APP_URL"
for _ in $(seq 1 60); do
    [[ $(curl -sk -o /dev/null -w '%{http_code}' "$APP_URL/signin") == 200 ]] && break
    printf '.'; sleep 3
done
echo
[[ $(curl -sk -o /dev/null -w '%{http_code}' "$APP_URL/signin") == 200 ]] || { "${COMPOSE[@]}" ps; fail "no answer after 3 minutes"; }
ok "running at $APP_URL"

say "Running the prod-like E2E suite against $IMAGE"
set +e
PRODLIKE_EXPECT_REPLICA_HEADER=$EXPECT_HEADER pnpm exec playwright test -c playwright.prodlike.config.ts
STATUS=$?
set -e

if [[ ${KEEP:-} == 1 ]]; then
    say "KEEP=1 — stack left running ($APP_URL, mail at http://localhost:8025); stop: docker compose -p $PROJECT down"
else
    say "Stopping the stack"
    "${COMPOSE[@]}" down
fi
[[ $STATUS == 0 ]] && ok "prod-like E2E passed ($IMAGE)" || printf '\033[31m  ✗ prod-like E2E FAILED (%s)\033[0m\n' "$IMAGE"
exit $STATUS
