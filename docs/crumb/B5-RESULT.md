# B5 · แท็บ "ทำ" — RESULT (ส่งให้ Crumb)

> branch `feature/bakery-b5` (แตกจาก `feature/bakery-b4` `c4b3f01`) · ยังไม่ commit (เจ้าของสั่ง commit เอง) · แผน: `docs/feature/bakery/B5-production-tab.md` (✅ Implemented)
> Claude Code ไม่ได้รันคำสั่งที่แตะ DB ใดๆ · **ไม่มี migration** (ใช้ตารางของ B4) · phase seed/test:int/test:e2e เป็นงานของเจ้าของ (ท้ายไฟล์)

## สรุปสั้น
- เมนูใหม่ **"ทำ"** (`/production`) ระดับบนสุด ถัดจาก "กรอกออเดอร์" — เจ้าของสั่ง "ทำเป็นสรุปรวมของวันนั้นๆ จะแยกเป็นอีกเมนูก็ได้"
- เลือกวันส่ง (ค่าเริ่มต้น = วันนี้ตามเวลาไทย · ‹ วันก่อน · วันถัดไป › · ช่องเลือกวันที่ · ลิงก์ `?date=` แชร์ได้)
- การ์ดต่อแป้ง: ยอดรวมของแป้ง + ไส้ทีละแถว (เช่น แป้งกะทิ รวม 65 ลูก — ดาร์กช็อก 45 · เผือก 20) · ท้ายหน้า "รวมทั้งวัน x ลูก · y ออเดอร์"
- **แถบแดงเลยกำหนด** (ดูวันนี้): ออเดอร์ค้างที่วันส่งผ่านไปแล้ว — จำนวนใบ + ยอดแป้ง/ไส้แยกอีกชุด
- **หลักห้ามหลุด:** อ่านจาก `OrderItem`/`Order` ชุดเดียวกับหน้า `/` สดทุก request (ไม่ cache) — แก้วันส่ง/จำนวน/ยกเลิก แล้วยอดเปลี่ยนทันที · นับเฉพาะออเดอร์ค้าง
- feature `production_management` ทุกแผน · **`view_production` ตัวเดียว** (หน้าอ่านอย่างเดียว) · OWNER ได้ · OPERATOR ไม่ได้

## ช่องว่างเล็กที่แก้ภายในเจตนาแผน
(ไม่ได้ใช้ architect agent — แผนเขียนจากโค้ด B4 ที่เพิ่งทำเสร็จในงานเดียวกัน · รายละเอียดท้ายแผน "ปรับตามโค้ดจริง" ข้อ 1–4)
1. repository เหลือ 2 method รับ `{on}` / `{before}` (แทน 3 method ในดราฟต์)
2. `prisma/seedCatalog.spec.ts` Rule B เดิมบังคับทุก feature ของร้านมี 4 สิทธิ์ → ยกเว้นเฉพาะ `production_management` (view อย่างเดียวตามแผนที่ approve) · feature อื่นยังตรวจครบ 4
3. ชื่อแสดงใช้ชื่อ ณ ตอนสั่งใน `OrderItem` (ไม่เรียก catalog) · id เดียวกันหลายชื่อ → ชื่อของออเดอร์ล่าสุด
4. หลัง review: `?date=` ยาวเกิน → ใช้วันนี้ · ช่องเลือกวันที่ไปหน้าใหม่เฉพาะวันที่ครบ · e2e ตรวจข้อความยอดเต็ม

## สิ่งที่เปลี่ยน
**Backend `server/order`** (domain เดิม — อ่านตารางของตัวเอง ไม่ข้าม domain)
- `domain/services/productionSummary.service.ts` — pure: รวมตาม id · ชื่อล่าสุด · กลุ่มต่อแป้ง · ยอดต่อแป้ง/ทั้งวัน · เรียงชื่อไทย (ไม่มีไส้ขึ้นก่อน)
- `domain/repositories/orderProduction.repository.ts` · `infrastructure/prisma/orderProduction.prisma.repository.ts` — `groupBy` บน `OrderItem`
  (by คู่แป้ง/ไส้ + ชื่อ · `_sum.ballCount` · `_max.createdAt`) where `workSpaceId` + `order.is {workSpaceId, PENDING, dueOn}` · `order.count`
- `applications/production-summary-read/` — orchestrator (วันที่ผิด → วันนี้ · เลยกำหนดเฉพาะวันนี้) · use case read (`logReadSuccess` · ไม่ log ผลสรุป)
- `applications/dto/order.dto.ts` — `ProductionSummarySchema` · `infrastructure/actions/productionSummary.action.ts` (`view_production`) · `di/order.container.ts`

**เมนู/สิทธิ์/seed** — `prisma/planCatalog.ts` · `prisma/seedCatalog.ts` (`PRODUCTION_MENU` number 0.5 · icon `chef-hat`) · `components/dashboard/menuIcons.ts`
· phase seed `prisma/bakeryB5ProductionMenuSeed.ts` + `prisma/seed-bakery-b5-production-menu.ts` · `scripts/data-ops/registry.ts` · `Makefile`

**Frontend** — `app/(dashboard)/(protected)/production/page.tsx` (SSR · ไม่มี `view_production` → `settingsHomeFor`) · `production-page-client.tsx`
· `components/production/production-summary.tsx` · ข้อความ `messages/**/content/productionPage.ts` · `architecture/shopWording.spec.ts`

### Tests
- **red ก่อน:** 9 ไฟล์ spec fail ก่อนเขียนโค้ด (ยืนยันแล้ว) · หลัง review +1 ข้อ (red ก่อน)
- Business rule (unit): A รวมคู่เดียวกัน/ไม่มีไส้แยกแถว · B ชื่อล่าสุด · C ยอดต่อแป้ง/ทั้งวัน · D เรียง · E เลยกำหนดเฉพาะวันนี้ · F วันที่ผิด → วันนี้ · G เมนู/สิทธิ์ + phase seed · H read ไม่ลง AuditLog/ไม่ log ผลสรุป
- int (`orderProduction.prisma.repository.int-spec.ts` — rollback ทุกข้อ · **ยังไม่รัน**): รวมหลายออเดอร์ · ไม่นับยกเลิก/เสร็จ/วันอื่น/ร้านอื่น · เลยกำหนด · **แก้ออเดอร์แล้วยอดเปลี่ยนตาม**
- e2e (`e2e/production/production.e2e-spec.ts` · **ยังไม่รัน**): 2 ออเดอร์วันเดียวกัน → ยอดถูก → แก้จำนวน → ย้ายวันส่ง → ยกเลิก · ออเดอร์เมื่อวาน → แถบแดง

## Gate
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ✅ 0 error 0 warning |
| `pnpm exec tsc --noEmit` | ✅ |
| `pnpm test` | ✅ 486 ไฟล์ · 2847 test |
| `pnpm build` | ✅ (มี `/production`) · คืน `next-env.d.ts` แล้ว |
| `pnpm exec prisma validate` | ✅ (ไม่มี schema เปลี่ยน) |
| `pnpm test:int` · `pnpm test:e2e` | **ไม่รัน** — รอ migrate ของ B4 + phase seed (งานเจ้าของ) |

## Review (code-reviewer agent — ไม่มี Critical/High)
| # | เรื่อง | ผล |
|---|---|---|
| M1 | `?date=` ยาวเกิน 20 ตัว → การ์ด "โหลดยอดไม่สำเร็จ" แทนที่จะใช้วันนี้ | ✅ แก้ + test |
| L2 | ช่องเลือกวันที่เด้งกลับวันนี้ระหว่างพิมพ์ปี | ✅ แก้ — ไปหน้าใหม่เฉพาะวันที่ครบ |
| L3 | e2e ตรวจตัวเลขแบบ substring (`'5'` ตรงกับ `15`) | ✅ แก้ — ตรวจข้อความเต็ม |
| L4 | แผนอ้าง planner ผิด · banner ยังดราฟต์ | ✅ แก้ |
| L5 | ยอดลูกกับจำนวนออเดอร์อ่านคนละ query (แก้พร้อมกันอาจไม่ตรงชั่วครู่) | ยอมรับ — หน้าอ่านสดทุกครั้ง |

## งานของเจ้าของ (ตามลำดับ)
> ทำงานของ B4 ให้ครบก่อน (`docs/crumb/B4-RESULT.md` ข้อ 1–3: migrate · generate · phase seed B4)

1. Phase seed B5 (**ก่อนเปิดแอป** — ไม่งั้นไม่มีเมนู "ทำ" และเปิด `/production` ถูกพาไปหน้าตั้งค่า):
   - `make seed-bakery-b5-production-menu ENV=dev` (dry-run — คาดว่า: feature `production_management` · PlanFeature ทุกแผน · `view_production` · RolePermission OWNER/SUPER_ADMIN · เมนู `/production`)
   - `make seed-bakery-b5-production-menu ENV=dev APPLY=1`
   - `pnpm exec tsx prisma/seed-bakery-b5-production-menu.ts --dry-run --expect-none` → exit 0 = ครบ
2. ตรวจด้วยมือ (`pnpm dev`):
   - sidebar: กรอกออเดอร์ → **ทำ** → ตั้งค่าร้าน → เจ้าหน้าที่
   - กรอกออเดอร์ 2–3 ใบวันส่งเดียวกัน (มีคู่แป้ง/ไส้ซ้ำกัน) → "ทำ" ของวันนั้น ยอดรวมต่อไส้/ต่อแป้ง/ทั้งวันถูก
   - แก้จำนวน/วันส่งที่หน้า `/` → กลับมา "ทำ" ยอดเปลี่ยน/ย้ายวัน · ยกเลิก → ยอดลด
   - ออเดอร์วันส่งเมื่อวานที่ยังค้าง → "ทำ" วันนี้มีแถบแดง · ดูวันอื่นไม่มี
   - ‹ วันก่อน / วันถัดไป › / ช่องเลือกวันที่ / `?date=xyz` → วันนี้ · ดูบนมือถือ
   - (ถ้ามีบัญชี OPERATOR) ไม่เห็นเมนู "ทำ" · เปิด `/production` → ถูกพาไปหน้าตั้งค่า/โปรไฟล์
3. `pnpm test:int` (รวมของ B4 — rollback ทุกข้อ)
4. warm `pnpm dev` → `pnpm test:e2e` (หรือ `pnpm test:e2e e2e/order e2e/production`) — ต้องตั้งบัญชี E2E ตาม B4-RESULT ข้อ 5 ก่อน
5. Review แล้วสั่ง commit

---

## ส่งต่อ B6 (แท็บ "แพ็ก" + กดเสร็จแล้ว)
- "เสร็จแล้ว": `PENDING → DONE` + `doneAt` ด้วย `updateMany` ที่ WHERE `{id, workSpaceId, status: 'PENDING'}` (แบบ `cancelPending`) → หายจากทั้ง "ทำ" และ "แพ็ก" อัตโนมัติ (ทั้งคู่นับเฉพาะ `PENDING`)
- แท็บ "แพ็ก": ทีละออเดอร์ — `OrderPack` (`packTypeName` · `packBallCount` · `quantity`) + `OrderItem` ของออเดอร์ · เรียงวันส่ง (index `(workSpaceId, status, dueOn)`)
- เลยกำหนด: ใช้ `todayInShopTimeZone()` เทียบ `dueOn` แบบเดียวกับ `ProductionSummaryReadOrchestrator`
- สิทธิ์: feature ใหม่ (เช่น `packing_management` — `view_packing` + `change_packing` สำหรับกดเสร็จ) ทำครบชุด "Dynamic Menu" 1–8 · e2e: "กดเสร็จแล้ว → หายจากทั้งสองแท็บ" (ต่อจาก `e2e/production`)

## Backlog
- สรุปหลายวัน / พิมพ์ / ก๊อปข้อความสรุป · แตกยอดเป็นวัตถุดิบ — นอกขอบเขต
- release gate R1 (prodlike) ยังพัก (ค้างจาก B2–B4)
