# Database
# โหลดไฟล์ .env เข้ามาทำงานใน Makefile อัตโนมัติ (ใส่ไว้บนสุดของไฟล์)
ifneq ("$(wildcard .env)","")
  include .env
  export
endif
# include ของ make เก็บเครื่องหมาย " จาก .env ไว้ในค่าด้วย แล้ว export ส่งต่อให้ Prisma CLI ทั้งก้อน — prisma.config.ts
# อ่าน DIRECT_URL จาก env ตรงๆ จึงได้ "postgresql://…" (P1013 scheme not recognized) — ตัด " หัวท้ายออกก่อน
DIRECT_URL := $(patsubst "%",%,$(DIRECT_URL))
DATABASE_URL := $(patsubst "%",%,$(DATABASE_URL))

check-env:
	@echo "Direct URL is: $$DIRECT_URL"

seed:
	DATABASE_URL=$(DIRECT_URL)  pnpm exec prisma db seed

prisma-generate:
	pnpm exec prisma generate

migrate:
	DATABASE_URL=$(DIRECT_URL) pnpm exec prisma migrate deploy

# อ่านอย่างเดียว — แสดง host ของ DB และ migration ที่ค้าง ใช้ยืนยันว่าชี้ project ที่ถูกก่อนรัน migrate/seed (docs/deploy/production-runbook.md)
migrate-status:
	DATABASE_URL=$(DIRECT_URL) pnpm exec prisma migrate status

migrate-redeploy:
	DATABASE_URL=$(DIRECT_URL) pnpm exec prisma migrate resolve --rolled-back $(name)

migrate-create:
	DATABASE_URL=$(DIRECT_URL) pnpm exec prisma migrate dev --create-only --name $(name)

migrate-dev:
	DATABASE_URL=$(DIRECT_URL)  pnpm exec prisma migrate dev --name $(name)

migrate-reset:
	DATABASE_URL=$(DIRECT_URL)  pnpm exec prisma migrate reset

pull-db:
	DATABASE_URL=$(DIRECT_URL)  pnpm exec prisma db pull

push-db:
	DATABASE_URL=$(DIRECT_URL)  pnpm exec prisma db push

# Supabase
supabae-start:
	npx supabase start
supabase-status:
	npx supabase status
supabae-db-reset:
	npx supabase db reset
supabase-clean:
	npx supabase stop --clean



# Local Docker (production setup on Docker Desktop, Supabase from .env) — scripts/local-docker.sh
docker-local:
	@scripts/local-docker.sh all
docker-local-up:
	@scripts/local-docker.sh build && scripts/local-docker.sh up
docker-local-smoke:
	@scripts/local-docker.sh smoke
docker-local-jobs:
	@scripts/local-docker.sh jobs
docker-local-logs:
	@scripts/local-docker.sh logs
docker-local-down:
	@scripts/local-docker.sh down

# release gate — E2E กับ 2 replica หลัง Caddy (production build, อีเมลไป Mailpit) ต่อ Supabase dev ตาม .env ดู docs/ops/e2e-prodlike.md
#   make e2e-prodlike                 working tree (ต้อง pass ก่อน deploy ทุก release)
#   make e2e-prodlike REF=develop     ref อื่น (baseline) — KEEP=1 = ไม่หยุด stack หลังรัน
e2e-prodlike:
	@KEEP=$(KEEP) scripts/e2e-prodlike.sh $(REF)

# Data scripts จากเครื่อง dev กับ environment ที่เลือก — โหลดแค่ .env.<env> (ไม่ใช้ค่าจาก .env ด้านบน), dry-run เป็นค่าเริ่มต้น,
# prod + APPLY=1 ต้องมี backup ≤ 60 นาทีและพิมพ์ "prod" — ดู docs/feature/ops/data-script-runner.md + "Data scripts" ใน production-runbook.md
# เพิ่มสคริปต์ใหม่: ลง scripts/data-ops/registry.ts แล้วเพิ่ม target แบบเดียวกับด้านล่าง (registry.spec.ts ตรวจ)
DATA_OPS = pnpm exec tsx scripts/data-ops/cli.ts
DATA_OPS_APPLY = $(if $(filter 1,$(APPLY)),--apply)

# ตัวแปรที่ส่งตอนเรียก make ต่อ target — ตัวที่ไม่อยู่ในรายการ (เช่นพิมพ์ FIEL=) = error ไม่ใช่ถูกเมินเงียบๆ (scripts/backup/makeVars.spec.ts)
# ค่าใน .env ที่ include ด้านบนมี origin "file" จึงไม่โดน; cmdvar = ค่าที่ส่งตอนเรียกเท่านั้น (ไม่หยิบตัวแปรชื่อเดียวกันจาก shell/.env)
cmdline_vars = $(foreach v,$(.VARIABLES),$(if $(filter command line,$(origin $(v))),$(v)))
check_vars = $(if $(filter-out $(2),$(cmdline_vars)),$(error unknown variable(s) for make $(1): $(filter-out $(2),$(cmdline_vars)) — allowed: $(or $(2),none)))
cmdvar = $(if $(filter command line,$(origin $(1))),$($(1)))
# `export` ด้านบน (ตอนมี .env) ขยายทุกตัวแปรเป็น env ของ recipe — check_vars ที่ไม่มี argument = $(error) ทุกครั้ง จึงห้าม export
unexport cmdline_vars check_vars cmdvar
# seam ของ pnpm test:backup ห้ามหลุดมาจาก shell ตอนใช้จริง
NO_TEST_SEAMS = env -u RESTORE_TEST_AFTER_RESTORE_SQL -u RESTORE_TEST_PORT -u RESTORE_TEST_ENV_DIR -u RESTORE_TEST_BACKUPS_DIR \
  -u RESTORE_TEST_PII_ENV_DIR -u RESTORE_TEST_WORK_COPY

# backup DB ของ environment ที่เลือก (ถาม env → ยืนยัน → รัน) — ดู docs/ops/backup-restore.md
#   make backup                                    ถาม (default prod)
#   make backup ENV=prod YES=1 [VERSION=v<x.y.z>]  ไม่ถาม (VERSION ใช้เมื่ออ่านเวอร์ชันจาก VPS ไม่ได้)
backup:
	$(call check_vars,backup,ENV YES VERSION)
	@$(DATA_OPS) backup --env "$(call cmdvar,ENV)" --yes "$(call cmdvar,YES)" --version "$(call cmdvar,VERSION)"

backfill-pii:
	@$(DATA_OPS) run backfill-pii --env "$(ENV)" $(DATA_OPS_APPLY)

seed-paid-plans:
	@$(DATA_OPS) run seed-paid-plans --env "$(ENV)" $(DATA_OPS_APPLY)

# B1 — ร้านเดียวไม่มีวันหมดอายุ (tenant → ACTIVE ถึง 2099 แผน Reference) — หยุดถ้ามี tenant มากกว่า 1
# ดู docs/feature/bakery/B1-skeleton-login-shop-settings.md ข้อ A
activate-bakery-shop:
	@$(DATA_OPS) run activate-bakery-shop --env "$(ENV)" $(DATA_OPS_APPLY)

# B2 — เพิ่มชุดเมนู/สิทธิ์ "สินค้าและตัวเลือก" ให้ฐานที่ seed แล้ว (idempotent) — docs/feature/bakery/B2-products-attributes.md มติข้อ 6
seed-bakery-b2-products-menu:
	@$(DATA_OPS) run seed-bakery-b2-products-menu --env "$(ENV)" $(DATA_OPS_APPLY)

# B3 — เพิ่มชุดเมนู/สิทธิ์ "แพ็ก" + "สูตร" ให้ฐานที่ seed แล้ว (idempotent) — docs/feature/bakery/B3-pack-types-presets.md
seed-bakery-b3-packs-presets-menu:
	@$(DATA_OPS) run seed-bakery-b3-packs-presets-menu --env "$(ENV)" $(DATA_OPS_APPLY)

# B4 — เพิ่มชุดเมนู/สิทธิ์ "กรอกออเดอร์" (เมนูระดับบนสุด "/") ให้ฐานที่ seed แล้ว (idempotent) — docs/feature/bakery/B4-order-entry.md
seed-bakery-b4-orders-menu:
	@$(DATA_OPS) run seed-bakery-b4-orders-menu --env "$(ENV)" $(DATA_OPS_APPLY)

# B5 — เพิ่มชุดเมนู/สิทธิ์ "ทำ" (เมนูระดับบนสุด "/production") ให้ฐานที่ seed แล้ว (idempotent) — docs/feature/bakery/B5-production-tab.md
seed-bakery-b5-production-menu:
	@$(DATA_OPS) run seed-bakery-b5-production-menu --env "$(ENV)" $(DATA_OPS_APPLY)

# B6 — เพิ่มชุดเมนู/สิทธิ์ "แพ็ก" (เมนูระดับบนสุด "/packing") ให้ฐานที่ seed แล้ว (idempotent) — docs/feature/bakery/B6-packing-tab.md
seed-bakery-b6-packing-menu:
	@$(DATA_OPS) run seed-bakery-b6-packing-menu --env "$(ENV)" $(DATA_OPS_APPLY)

# ตั้งข้อมูลทดสอบให้บัญชี E2E (E2E_EMAIL ใน .env) ก่อน pnpm test:e2e — idempotent รันซ้ำได้ ไม่แก้ของที่มีแล้ว:
#   ร้านหลัก "E2E Shop" · แป้ง/แพ็ก/สูตร "E2E …" · ช่องทางชำระ · ร้านทดสอบ "E2E Second Shop" / "E2E Replicas"
# ⚠️ ใช้กับบัญชี E2E ที่แยกจากเจ้าของร้านเท่านั้น (มันเพิ่ม workspace/ข้อมูลทดสอบลงใน tenant ของบัญชีนั้น) — ดู docs/crumb/B4-RESULT.md ข้อ 5
seed-e2e:
	@pnpm seed:e2e

# ทดลอง restore backup ที่เข้ารหัสเข้า Postgres ทิ้งได้ในเครื่อง แล้วตรวจจำนวนแถว/checksum/migration/ตารางหลัก — ดู docs/ops/backup-restore.md
#   make restore-test                                                          ถามทีละข้อ
#   make restore-test FILE=<dir|.tar.age> KEY_FILE=<key> PII=0|1 KEEP=0|1 YES=1 [VERSION=v<x.y.z>] [SHOW_PII=0|1]   ไม่ถาม
restore-test:
	$(call check_vars,restore-test,FILE KEY_FILE PII KEEP YES VERSION SHOW_PII)
	@$(NO_TEST_SEAMS) FILE="$(call cmdvar,FILE)" KEY_FILE="$(call cmdvar,KEY_FILE)" PII="$(call cmdvar,PII)" KEEP="$(call cmdvar,KEEP)" \
	  YES="$(call cmdvar,YES)" VERSION="$(call cmdvar,VERSION)" SHOW_PII="$(call cmdvar,SHOW_PII)" scripts/backup/restore-test.sh

# ลบ DB ที่ restore-test เก็บไว้ดู (KEEP=1) + ของที่ค้างจากรอบที่ถูก kill — ไม่มีอะไรค้างก็รันได้
remove-restore-test:
	$(call check_vars,remove-restore-test,)
	@scripts/backup/remove-restore-test.sh

.PHONY: backup restore-test remove-restore-test backfill-pii seed-paid-plans activate-bakery-shop seed-bakery-b2-products-menu seed-bakery-b3-packs-presets-menu seed-bakery-b4-orders-menu seed-bakery-b5-production-menu seed-bakery-b6-packing-menu seed-e2e
