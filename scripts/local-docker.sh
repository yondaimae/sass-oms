#!/usr/bin/env bash
# รันระบบแบบ production บน Docker Desktop ในเครื่อง — caddy (HTTPS https://localhost), web-1, web-2, cron + network ที่ compose สร้างให้
# ต่อ Supabase (Database, Auth, Storage) ตาม .env — ไม่ reset/ล้าง DB ไม่แก้ .env
#
#   scripts/local-docker.sh all                        ทุกขั้นตามลำดับ (check → migrate → seed → buckets → build → up → smoke)
#   scripts/local-docker.sh <step>                     ทีละขั้น: check | migrate | seed | buckets | build | up | smoke | jobs
#   scripts/local-docker.sh admin <email> <password>   สร้าง platform admin (ยืนยันอีเมลแล้ว)
#   scripts/local-docker.sh status | logs [service] | down
#
# หรือผ่าน make: make docker-local, make docker-local-up, make docker-local-down … (ดู Makefile)
set -euo pipefail

cd "$(dirname "$0")/.."
APP_URL=https://localhost
JOBS=(tenant-expiry-reminder log-retention auth-retention error-digest)
REQUIRED_VARS=(DATABASE_URL DIRECT_URL NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_SERVICE_ROLE_KEY
    NEXT_PUBLIC_BASE_URL EMAIL_PORT EMAIL_ORG EMAIL_USER EMAIL_PASSWORD PROFILE_PII_ENCRYPTION_KEY CRON_SECRET)

usage() {
    cat <<'EOF_USAGE'
Run the production setup on Docker Desktop: caddy (https://localhost), web-1, web-2, cron + their network.
Connects to the Supabase project in .env (database, auth, storage). Never resets the database or edits .env.

  scripts/local-docker.sh all                        every step in order (check, migrate, seed, buckets, build, up, smoke)
  scripts/local-docker.sh <step>                     one step: check | migrate | seed | buckets | build | up | smoke | jobs
  scripts/local-docker.sh admin <email> <password>   create a confirmed platform admin
  scripts/local-docker.sh status | logs [service] | down

  make: docker-local, docker-local-up, docker-local-smoke, docker-local-jobs, docker-local-logs, docker-local-down
EOF_USAGE
}

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ok() { printf '\033[32m  ✓ %s\033[0m\n' "$*"; }
warn() { printf '\033[33m  ! %s\033[0m\n' "$*"; }
fail() { printf '\033[31m  ✗ %s\033[0m\n' "$*" >&2; exit 1; }

load_env() {
    [[ -f .env ]] || fail ".env not found"
    set -a
    . ./.env
    set +a
    # image แยกชื่อจาก dev/production — DOMAIN=localhost ให้ Caddy ออก cert ภายในเครื่องให้ https://localhost
    export IMAGE=dorm-web:local DOMAIN=localhost
}

compose() { docker compose "$@"; }

# Prisma CLI ต้องใช้ session pooler (DIRECT_URL :5432) — transaction pooler ทำ migrate พัง
prisma_cli() { DATABASE_URL=$DIRECT_URL pnpm exec prisma "$@"; }

project_host() { sed -E 's#^https?://([^/]+).*#\1#' <<<"$1"; }

check() {
    say "Checking setup"
    load_env
    for name in "${REQUIRED_VARS[@]}"; do
        [[ -n ${!name:-} ]] || fail "$name is empty in .env"
    done
    ok ".env complete — Supabase project $(project_host "$NEXT_PUBLIC_SUPABASE_URL")"
    docker info >/dev/null 2>&1 || fail "Docker is not running — start Docker Desktop"
    ok "Docker is running"
    if ! compose ps --status running caddy 2>/dev/null | grep -q caddy; then
        for port in 80 443; do
            ! lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1 || fail "port $port is already in use on this Mac — stop whatever is using it"
        done
    fi
    ok "ports 80/443 available"
}

migrate() {
    load_env
    say "Applying pending migrations (prisma migrate deploy)"
    prisma_cli migrate deploy
}

seed() {
    load_env
    say "Seed (plans, features, permissions, roles, menus)"
    local seeded
    seeded=$(DATABASE_URL=$DIRECT_URL pnpm exec tsx scripts/local-docker/is-seeded.ts 2>/dev/null | tail -n1)
    if [[ $seeded == yes ]]; then
        ok "database already seeded — skipped (prisma/seed.ts only runs on an empty database)"
        return
    fi
    prisma_cli db seed
    ok "seeded"
}

buckets() {
    load_env
    say "Making sure the private storage buckets exist in Supabase Storage"
    pnpm exec tsx scripts/local-docker/create-storage-buckets.ts
}

admin() {
    load_env
    [[ $# -eq 2 ]] || fail "usage: scripts/local-docker.sh admin <email> <password>"
    say "Creating platform admin $1"
    DATABASE_URL=$DIRECT_URL pnpm exec tsx scripts/local-docker/create-platform-admin.ts "$1" "$2"
}

build() {
    load_env
    say "Building the production image ($IMAGE) — a few minutes"
    compose build
    ok "image built"
}

up() {
    load_env
    say "Starting caddy, web-1, web-2 and cron"
    compose up -d
    printf '  waiting for %s/signin ' "$APP_URL"
    for _ in $(seq 1 60); do
        if [[ $(curl -sk -o /dev/null -w '%{http_code}' "$APP_URL/signin") == 200 ]]; then
            echo; ok "running at $APP_URL"
            return
        fi
        printf '.'; sleep 3
    done
    echo; compose ps; fail "no answer after 3 minutes — scripts/local-docker.sh logs web-1"
}

smoke() {
    load_env
    say "Smoke test"
    local code headers
    code=$(curl -sk -o /dev/null -w '%{http_code}' "$APP_URL/signin")
    [[ $code == 200 ]] && ok "GET /signin → 200" || fail "GET /signin → $code"
    code=$(curl -s -o /dev/null -w '%{http_code}' http://localhost/signin)
    [[ $code =~ ^30[1278]$ ]] && ok "http:// redirects to https:// ($code)" || fail "http://localhost/signin → $code (expected a redirect)"
    code=$(curl -sk -o /dev/null -w '%{http_code}' "$APP_URL/api/cron/error-digest")
    [[ $code == 404 ]] && ok "/api/cron/* closed to the outside (404)" || fail "/api/cron/error-digest from outside → $code (expected 404)"
    headers=$(curl -skI "$APP_URL/signin")
    if grep -qi '^strict-transport-security' <<<"$headers" && grep -qi '^x-frame-options: *DENY' <<<"$headers"; then
        ok "security headers present"
    else
        fail "security headers missing"
    fi
    code=$(curl -sk -o /dev/null -w '%{http_code}' "$APP_URL/verify-email/not-a-real-token")
    [[ $code == 200 ]] && ok "/verify-email/<token> is public (200)" || fail "/verify-email → $code"
    for service in caddy web-1 web-2 cron; do
        compose ps --status running "$service" | grep -q "$service" && ok "$service running" || fail "$service is not running"
    done
}

jobs() {
    load_env
    say "Running every scheduled job once inside the cron container"
    warn "real effects on the database in .env: reminder emails may be sent, old log rows are deleted"
    for job in "${JOBS[@]}"; do
        compose exec -T cron /etc/cron-jobs/run-job.sh "$job" && ok "$job" || fail "$job failed — scripts/local-docker.sh logs web-1"
    done
}

all() {
    check
    migrate
    seed
    buckets
    build
    up
    smoke
    say "Done — open $APP_URL (accept the local certificate warning once)"
    echo "  optional: scripts/local-docker.sh admin <email> <password>   then sign in → /admin"
    echo "  optional: scripts/local-docker.sh jobs                        run the 4 cron jobs once"
    echo "  stop:     scripts/local-docker.sh down"
}

case "${1:-}" in
    all|check|migrate|seed|buckets|build|up|smoke|jobs) "$1" ;;
    admin) admin "${@:2}" ;;
    status) load_env; compose ps ;;
    logs) load_env; compose logs -f --tail=100 "${@:2}" ;;
    down) load_env; say "Stopping containers and removing the network"; compose down ;;
    *) usage; exit 1 ;;
esac
