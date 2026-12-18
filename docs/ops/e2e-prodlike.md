# Prod-like E2E (release gate) — `make e2e-prodlike`

> แผน/เหตุผลเต็ม: `docs/feature/ops/prodlike-e2e-release-gate.md` — ที่มา: incident 2026-11-19 (cache แยกต่อ replica บน prod)

## ทำอะไร

รัน E2E กับ stack ที่หน้าตาเหมือน production บนเครื่องตัวเอง:

- image จาก `Dockerfile` เดียวกับ prod (`next build` → `node server.js`, `NODE_ENV=production`)
- 2 replica (`web-1`/`web-2`) หลัง Caddy `lb_policy round_robin` — `docker-compose.yml` + `deploy/Caddyfile` **ไฟล์เดียวกับ prod**
- container `cron` เหมือน prod
- override เดียว `docker-compose.prodlike.yml`: เปิด header `X-Served-By` (ให้ spec ยืนยันว่า reload ถึงทั้ง 2 replica) + ส่งอีเมลทั้งหมดไป **Mailpit** ในเครื่อง
  (ไม่มีอีเมลจริงออก) — `architecture/prodlikeParity.spec.ts` กันไม่ให้ override แตะอย่างอื่น และกันไม่ให้ไฟล์ production เปิด header นี้
- ต่อ Supabase ตาม `.env` (**dev เท่านั้น** — ห้ามชี้ prod)

## สรุป parity

| | Production | Prod-like local |
|---|---|---|
| replica / LB | 2 + Caddy round_robin | เหมือนกัน (ไฟล์เดียวกัน) |
| build / runtime | `Dockerfile`, `node:22-alpine` ตอน CI build | `Dockerfile` เดียวกัน build บนเครื่อง (patch ของ node อาจต่าง) |
| cache ของ Next | แยกต่อ container | เหมือนกัน |
| DB / Storage / Auth | Supabase production | Supabase dev |
| อีเมลของแอป/cron | SMTP จริง | Mailpit (http://localhost:8025) |
| ด้านหน้า | Cloudflare + Let's Encrypt | ไม่มี CF, cert ภายในของ Caddy (`https://localhost`) |

ตารางเต็มอยู่ในแผน

## ก่อนรัน (ครั้งแรก / เมื่อมี migration ใหม่)

1. เปิด Docker Desktop — port 80, 443, 8025 ต้องว่าง (หยุด `make docker-local` ก่อน)
2. DB dev migrate ล่าสุด (`make migrate`)
3. สร้าง workspace "E2E Replicas" ครั้งเดียว: `pnpm exec tsx prisma/seed-e2e-workspace.ts` (idempotent)
4. `.env` มี `E2E_EMAIL`/`E2E_PASSWORD` และ `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD` (platform admin — ไม่มี = spec ซื้อแผน skip)

script ไม่ migrate/seed/แก้ `.env` เอง

## คำสั่ง

```bash
make e2e-prodlike                  # build จาก working tree แล้วรัน — ต้องผ่านก่อน release ทุกครั้ง
make e2e-prodlike REF=develop      # baseline: build image จาก ref อื่น (git worktree ชั่วคราว) ยิงด้วย spec ของ working tree
make e2e-prodlike KEEP=1           # ไม่หยุด stack หลังรัน — เปิด https://localhost, อีเมลที่ http://localhost:8025
docker compose -p dorm-prodlike down   # หยุด stack ที่ KEEP ไว้
```

build ใช้เวลาหลายนาที — stack ใช้ compose project แยก `dorm-prodlike`

## อ่านผล

- exit code = ผลของ Playwright; spec อยู่ใน `e2e/prodlike/` (R1 onboarding, R2 ข้อมูลหอพัก, R3 วันตัดรอบ), `e2e/plan-purchase/` (ซื้อแผน + แนบสลิป +
  แอดมินอนุมัติ — launch blocker) + `e2e/auth/signOutBack.e2e-spec.ts` (R4, รันหลังสุด)
- spec ซื้อแผนอัปโหลดสลิป 2 ครั้ง (limit จริงของบัญชี 10 ครั้ง/ชม.) แล้วคืนโควตาเองตอนจบ — ถ้าโควตาไม่พอจะหยุดตั้งแต่ต้นพร้อมเวลาที่รันได้
  (`e2e/support/slipUploadCleanup.ts`, ดู `docs/fix/billing/plan-purchase-slip-upload.md`)
- ทุก spec อุ่น cache ทั้ง 2 replica → เปลี่ยนค่าผ่าน UI → reload 10 ครั้ง ตรวจทุกครั้ง และต้องเห็นทั้ง `web-1`/`web-2` (เมื่อรันจาก working tree)
- ล้มที่ "saw only one replica" = round_robin ไม่กระจาย (ไม่ใช่บั๊กของแอป) — รันใหม่
- trace ของข้อที่ล้มอยู่ใน `test-results/` (`pnpm exec playwright show-trace …`)

## ข้อจำกัด

- DB คนละ project กับ prod, ไม่มี Cloudflare, `NEXT_PUBLIC_BASE_URL` ฝังตอน build จาก `.env` dev
- อีเมลของ Supabase Auth (สมัคร/ลืมรหัสผ่าน) ไม่ผ่าน Mailpit — spec ใน profile นี้จึงไม่เรียก flow เหล่านั้น
- cron ทำงานตามเวลาจริงกับ DB dev ระหว่างที่ stack เปิด (อีเมลไป Mailpit)
- R3 แยกค่าเก่า/ใหม่บนหน้าจอได้เฉพาะวันที่ 25–31 ของเดือน (วันอื่นตรวจผ่าน props ที่ server ส่งมา)
