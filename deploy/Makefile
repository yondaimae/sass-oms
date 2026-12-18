# คำสั่งบน VPS production — ห่อ docker compose ตาม "ขั้น 6" และ "Release ครั้งถัดไป" ใน docs/deploy/production-runbook.md
#
# วางบน VPS ข้าง docker-compose.yml (โฟลเดอร์ deploy/ ถูก copy ไปอยู่แล้ว) แล้วเรียกได้ 2 แบบ:
#   cd ~/dorm && ln -s deploy/Makefile Makefile && make help      (แนะนำ — สร้าง symlink ครั้งเดียว)
#   cd ~/dorm && make -C deploy help
#
# IMAGE/DOMAIN: ใส่ใน .env บน VPS (แนะนำ) หรือส่งตอนเรียก เช่น `make release IMAGE=ghcr.io/<owner>/<repo>:1.2.3`
# (ค่าที่ส่งตอนเรียกทับค่าใน .env) — DOMAIN = dorm.codenormal.com เสมอ
# IMAGE ต้องเป็น tag เวอร์ชัน :X.Y.Z เท่านั้น — `make check` ปฏิเสธ :latest/:sha-*/:X.Y (deploy/check-image-tag.sh)
#
# ไม่มีคำสั่ง down/ลบ volume โดยตั้งใจ — หยุดระบบทั้งหมดให้พิมพ์ docker compose เองเพื่อไม่ให้พลาดด้วย make

SELF := $(abspath $(lastword $(MAKEFILE_LIST)))
HERE := $(patsubst %/,%,$(dir $(SELF)))
# Makefile อยู่ข้าง docker-compose.yml (symlink) หรืออยู่ใน deploy/ (make -C deploy)
ROOT := $(if $(wildcard $(HERE)/docker-compose.yml),$(HERE),$(abspath $(HERE)/..))
COMPOSE := docker compose --project-directory $(ROOT) -f $(ROOT)/docker-compose.yml
# วินาทีที่รอให้ web แต่ละตัว healthy (healthcheck = GET /signin)
WAIT ?= 180

# โหมดปิดปรับปรุง — Caddy ตอบ 503 ทุก route, web/cron/DB ทำงานต่อ ดู docs/ops/maintenance-mode.md
# deploy/Caddyfile ถูก mount แบบไฟล์เดียว (bind mount ผูกกับ inode) — สลับเนื้อหาด้วย `cat > ไฟล์เดิม` เท่านั้น ห้าม mv/ลบ/แก้ด้วย editor
# ที่สร้างไฟล์ใหม่ ไม่งั้น container ยังเห็นไฟล์เก่า
MAINT_FLAG := $(ROOT)/MAINTENANCE
MAINT_MARKER := MAINTENANCE-MODE
CADDY_LIVE := $(ROOT)/deploy/Caddyfile
CADDY_SAVED := $(ROOT)/deploy/Caddyfile.live
CADDY_MAINT := $(ROOT)/deploy/Caddyfile.maintenance
# validate ไฟล์บนเครื่องด้วย caddy ใน container ที่รันอยู่ (env DOMAIN เดียวกัน) ก่อนสลับ — ไฟล์ผิด = ไม่เปลี่ยนอะไรเลย
CADDY_VALIDATE := $(COMPOSE) exec -T caddy caddy validate --adapter caddyfile --config /dev/stdin
# graceful reload (ไม่ตัด connection ที่ค้างอยู่) — reload ไม่ผ่าน = Caddy ใช้ config เดิมต่อ
CADDY_RELOAD := $(COMPOSE) exec -T caddy caddy reload --adapter caddyfile --config /etc/caddy/Caddyfile

# ส่งต่อให้ compose เฉพาะเมื่อมีค่า — export ค่าว่างจะทับ .env แล้ว compose กลับไปใช้ default (dorm-web:local ที่ pull ไม่ได้ / localhost) — `check` กันไว้
ifdef IMAGE
export IMAGE
endif
ifdef DOMAIN
export DOMAIN
endif

# ค่า IMAGE/DOMAIN ที่ compose จะใช้จริง: env ก่อน แล้วค่อย .env
RESOLVE = IMG="$${IMAGE:-$$(sed -n 's/^IMAGE=//p' $(ROOT)/.env | tail -n1 | tr -d "\"'")}"; \
          DOM="$${DOMAIN:-$$(sed -n 's/^DOMAIN=//p' $(ROOT)/.env | tail -n1 | tr -d "\"'")}"

# รอให้ container ของ service $(1) healthy — ไม่ผ่านภายใน WAIT วินาที = แสดง log แล้วล้ม (ไม่ไปต่อ replica ถัดไป)
define wait_healthy
	@id=$$($(COMPOSE) ps -q $(1)); s=none; \
	for i in $$(seq 1 $$(( $(WAIT) / 3 ))); do \
	  s=$$(docker inspect -f '{{.State.Health.Status}}' $$id 2>/dev/null || echo missing); \
	  if [ "$$s" = healthy ]; then echo "==> $(1): healthy"; exit 0; fi; \
	  sleep 3; \
	done; \
	echo "error: $(1) not healthy after $(WAIT)s (status=$$s)" >&2; \
	$(COMPOSE) logs --tail 50 $(1); exit 1
endef

.DEFAULT_GOAL := help
.PHONY: help check check-base pull up release cron-restart ps version logs logs-cron job smoke prune maintenance-on maintenance-off maintenance-status

help: ## แสดงคำสั่งทั้งหมด
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | sed -E 's/^[^:]*Makefile://' | awk -F':.*## ' '{printf "  make %-14s %s\n", $$1, $$2}'

check: check-base ## ตรวจ .env + IMAGE + DOMAIN + สถานะปิดปรับปรุง ก่อนทำอะไร (อ่านอย่างเดียว)
	@# ปิดปรับปรุงอยู่ = deploy/Caddyfile ต้องเป็น config ปิดปรับปรุง — ถูกทับ (เช่น copy โฟลเดอร์ deploy/ ใหม่) แล้ว Caddy reload/restart
	@# เมื่อไรแอปจะเปิดเองเงียบๆ จึงหยุดทุกคำสั่ง (release/up/…) จนกว่าจะแก้ — maintenance-on/off ใช้ check-base จึงแก้ได้เสมอ
	@if [ -f $(MAINT_FLAG) ] && ! grep -q '$(MAINT_MARKER)' $(CADDY_LIVE); then \
	  echo "error: MAINTENANCE is on but deploy/Caddyfile is NOT the maintenance config (overwritten?) — a Caddy reload/restart would reopen the app. Run 'make maintenance-on' again (or 'make maintenance-off' to reopen on purpose)" >&2; exit 1; fi
	@if [ ! -f $(MAINT_FLAG) ] && grep -q '$(MAINT_MARKER)' $(CADDY_LIVE); then \
	  echo "error: deploy/Caddyfile is the maintenance config but the MAINTENANCE flag is missing — run 'make maintenance-off' to reopen, or 'make maintenance-on' to stay closed" >&2; exit 1; fi
	@if [ -f $(MAINT_FLAG) ]; then echo "==> MAINTENANCE: ON — the app answers 503 to everyone (deploys are fine; reopen with 'make maintenance-off')"; fi

check-base: ## (ภายใน) ตรวจ .env + IMAGE + DOMAIN + ไฟล์ที่ mount
	@test -f $(ROOT)/.env || { echo "error: $(ROOT)/.env not found" >&2; exit 1; }
	@# ไฟล์ที่ compose mount — ถ้ายังไม่มีตอน up, Docker สร้างเป็นโฟลเดอร์ว่าง (เจ้าของ root) แล้ว caddy/cron start ไม่ได้
	@for f in deploy/Caddyfile deploy/cron/crontab deploy/cron/entrypoint.sh deploy/cron/run-job.sh deploy/check-image-tag.sh; do \
	  if [ -d "$(ROOT)/$$f" ]; then echo "error: $(ROOT)/$$f is a directory (Docker created it because the file was missing) — remove it with 'sudo rmdir', then copy the real file from the repo" >&2; exit 1; fi; \
	  if [ ! -f "$(ROOT)/$$f" ]; then echo "error: $(ROOT)/$$f missing — copy the deploy/ folder from the repo: scp -r deploy deploy@<vps>:$(ROOT)/" >&2; exit 1; fi; \
	done; echo "==> deploy/Caddyfile + deploy/cron/ present"
	@$(RESOLVE); \
	if [ -z "$$IMG" ]; then echo "error: IMAGE not set (.env or make ... IMAGE=ghcr.io/<owner>/<repo>:<X.Y.Z>)" >&2; exit 1; fi; \
	if [ -z "$$DOM" ] || [ "$$DOM" = localhost ]; then echo "error: DOMAIN not set — must be dorm.codenormal.com (otherwise Caddy serves localhost without HTTPS)" >&2; exit 1; fi; \
	bash $(ROOT)/deploy/check-image-tag.sh "$$IMG" || exit 1; \
	echo "==> IMAGE=$$IMG"; echo "==> DOMAIN=$$DOM"
	@$(COMPOSE) config -q && echo "==> docker-compose.yml + .env OK"

pull: check ## ดึง image ของ IMAGE
	$(COMPOSE) pull web-1 web-2 cron caddy

up: pull ## ขึ้นระบบครั้งแรก/ทั้งชุด (web-1, web-2, cron, caddy) แล้วรอ healthy
	$(COMPOSE) up -d
	$(call wait_healthy,web-1)
	$(call wait_healthy,web-2)
	@$(COMPOSE) ps

release: check ## release ใหม่: เปลี่ยนทีละ replica (web-1 → healthy → web-2) ไม่ล่มพร้อมกัน
	$(COMPOSE) pull web-1 web-2
	$(COMPOSE) up -d --no-deps web-1
	$(call wait_healthy,web-1)
	$(COMPOSE) up -d --no-deps web-2
	$(call wait_healthy,web-2)
	@$(COMPOSE) ps
	@echo "==> done — run 'make smoke', and 'make cron-restart' only if deploy/cron/ or CRON_SECRET changed"

cron-restart: check ## สร้าง container cron ใหม่ (เมื่อ deploy/cron/ หรือ CRON_SECRET เปลี่ยน)
	$(COMPOSE) up -d --no-deps --force-recreate cron
	@sleep 2; $(COMPOSE) logs --tail 5 cron

ps: ## สถานะ container (web ต้อง healthy, cron/caddy ต้อง running)
	@$(COMPOSE) ps

version: ## เวอร์ชันที่แต่ละ service รันอยู่จริง (label version + revision จาก CI — image ที่ไม่ได้ build จาก CI แสดง -)
	@printf '%-7s %-10s %-41s %-52s %s\n' SERVICE VERSION REVISION IMAGE STATUS
	@for svc in web-1 web-2 cron caddy; do \
	  id=$$($(COMPOSE) ps -q $$svc 2>/dev/null); \
	  if [ -z "$$id" ]; then printf '%-7s %s\n' $$svc 'not running'; continue; fi; \
	  docker inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}|{{index .Config.Labels "org.opencontainers.image.revision"}}|{{.Config.Image}}|{{.State.Status}}{{if .State.Health}} ({{.State.Health.Status}}){{end}}' $$id \
	    | awk -F'|' -v s=$$svc '{printf "%-7s %-10s %-41s %-52s %s\n", s, ($$1==""?"-":$$1), ($$2==""?"-":$$2), $$3, $$4}'; \
	done

logs: ## log ล่าสุดทุก service — เลือกตัวเดียวได้ เช่น make logs S=web-1
	$(COMPOSE) logs --tail 200 $(S)

logs-cron: ## log ของ cron (ต้องเห็น "cron: started" และ job ได้ ok)
	$(COMPOSE) logs --tail 100 cron

job: ## ยิง job ด้วยมือ (มีผลจริงกับ DB) เช่น make job JOB=tenant-expiry-reminder | log-retention | auth-retention
	@test -n "$(JOB)" || { echo "usage: make job JOB=<name> (see deploy/cron/crontab)" >&2; exit 1; }
	$(COMPOSE) exec cron /etc/cron-jobs/run-job.sh $(JOB)

smoke: ## เช็คจากภายนอก: /signin = 200 (ปิดปรับปรุง = 503) และ /api/cron/* = 404 (Caddy ปิดไว้)
	@$(RESOLVE); \
	want=200; [ -f $(MAINT_FLAG) ] && want=503; \
	code=$$(curl -s -o /dev/null -w '%{http_code}' "https://$$DOM/signin"); \
	echo "https://$$DOM/signin -> $$code (expect $$want)"; \
	cron=$$(curl -s -o /dev/null -w '%{http_code}' "https://$$DOM/api/cron/tenant-expiry-reminder"); \
	echo "https://$$DOM/api/cron/tenant-expiry-reminder -> $$cron (expect 404)"; \
	[ "$$code" = "$$want" ] && [ "$$cron" = 404 ] || { echo "error: smoke test failed" >&2; exit 1; }

prune: ## ลบ image ที่ไม่ได้ใช้แล้ว (disk 25 GB — ทำหลังทุก release) — image ของ container ที่รันอยู่ไม่ถูกลบ
	docker image prune -a -f
	@df -h / | tail -1

maintenance-on: check-base ## ปิดปรับปรุง: ทุก route ได้ 503 (web/cron/DB ทำงานต่อ) — BYPASS_IP=<ip ของเรา> = เราเข้าแอปได้เพื่อ smoke test
	@test -f $(CADDY_MAINT) || { echo "error: $(CADDY_MAINT) missing — copy it from the repo first" >&2; exit 1; }
	@grep -q '$(MAINT_MARKER)' $(CADDY_MAINT) || { echo "error: $(CADDY_MAINT) has no $(MAINT_MARKER) marker" >&2; exit 1; }
	@ip='$(BYPASS_IP)'; case "$$ip" in *[!0-9a-fA-F:./]*) echo "error: BYPASS_IP must be an IP or CIDR" >&2; exit 1;; esac; \
	tmp=$$(mktemp); trap 'rm -f $$tmp' EXIT; \
	sed "s|client_ip 192\.0\.2\.1|client_ip $${ip:-192.0.2.1}|" $(CADDY_MAINT) > $$tmp; \
	out=$$($(CADDY_VALIDATE) < $$tmp 2>&1) || { echo "$$out" >&2; echo "error: maintenance config is invalid — nothing changed" >&2; exit 1; }; \
	if ! grep -q '$(MAINT_MARKER)' $(CADDY_LIVE); then cp -p $(CADDY_LIVE) $(CADDY_SAVED); echo "==> saved live config to deploy/Caddyfile.live"; fi; \
	cat $$tmp > $(CADDY_LIVE); touch $(MAINT_FLAG); \
	echo "==> deploy/Caddyfile = maintenance config (bypass IP: $${ip:-none})"
	$(CADDY_RELOAD)
	@$(MAKE) --no-print-directory -f $(SELF) maintenance-status

maintenance-off: check-base ## เปิดแอปกลับ: คืน deploy/Caddyfile เดิม (จาก deploy/Caddyfile.live) แล้ว reload
	@test -f $(MAINT_FLAG) || { echo "error: not in maintenance (no MAINTENANCE flag)" >&2; exit 1; }
	@test -f $(CADDY_SAVED) || { echo "error: $(CADDY_SAVED) missing — copy deploy/Caddyfile from the repo to deploy/Caddyfile.live first" >&2; exit 1; }
	@! grep -q '$(MAINT_MARKER)' $(CADDY_SAVED) || { echo "error: $(CADDY_SAVED) is a maintenance config — restore the real one from the repo" >&2; exit 1; }
	@out=$$($(CADDY_VALIDATE) < $(CADDY_SAVED) 2>&1) || { echo "$$out" >&2; echo "error: saved live config is invalid — nothing changed" >&2; exit 1; }
	@cat $(CADDY_SAVED) > $(CADDY_LIVE)
	$(CADDY_RELOAD)
	@rm -f $(MAINT_FLAG); echo "==> MAINTENANCE: OFF"
	@$(MAKE) --no-print-directory -f $(SELF) maintenance-status

maintenance-status: ## สถานะปิดปรับปรุง: flag, ไฟล์บนดิสก์, config ที่ Caddy รันอยู่จริง และผลจากภายนอก
	@if [ -f $(MAINT_FLAG) ]; then echo "flag            : ON  ($(MAINT_FLAG))"; else echo "flag            : off"; fi
	@if grep -q '$(MAINT_MARKER)' $(CADDY_LIVE); then echo "deploy/Caddyfile: maintenance"; else echo "deploy/Caddyfile: live"; fi
	@n=$$($(COMPOSE) exec -T caddy wget -q -O - http://127.0.0.1:2019/config/ 2>/dev/null | grep -c 'Retry-After' || true); \
	if [ "$$n" -gt 0 ]; then echo "caddy running   : maintenance"; else echo "caddy running   : live"; fi
	@$(RESOLVE); \
	curl -s -o /dev/null -D - "https://$$DOM/signin" | grep -i -E '^HTTP/|^retry-after' | tr -d '\r' | sed 's/^/from outside    : /'
