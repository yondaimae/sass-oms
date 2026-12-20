# D1 · ล้างเอกสารของหอ — RESULT (ส่งให้ Crumb)

> **สถานะ: ✅ Implemented 20 ธ.ค. 2569 · ยังไม่ commit** · branch `feature/bakery-docs-cleanup` (แตกจาก `develop` `a6e0d07` — เนื้อไฟล์เท่ากับ `feature/bakery-b1` `dfd1303`, `git diff` ว่าง)
> แผน: `docs/feature/bakery/D1-docs-cleanup.md` · คนลงมือ: Claude Code · ไฟล์แผน B2 (`docs/feature/bakery/B2-products-attributes.md`) ติดมาใน branch นี้ด้วย ยังไม่ได้เริ่มงาน

## สรุป
- **ลบ 109 ไฟล์:** `docs/` 99 ไฟล์ + `Writerside/` ทั้งโฟลเดอร์ 10 ไฟล์
- **เก็บ `docs/` 132 ไฟล์** (ที่ track ไว้) + แผน D1/B2 ที่ยังไม่ commit 2 ไฟล์ + ไฟล์นี้
- เพิ่มเทสต์ `architecture/docLinks.spec.ts` (เทสต์เดียวที่เพิ่ม)
- แก้ comment 7 ไฟล์ (ลบแค่ตัวชี้ไปเอกสารที่ลบ เหตุผลในโค้ดยังอยู่ครบ)
- CLAUDE.md ไม่แตะ · ไม่มีเอกสารที่ CLAUDE.md ลิงก์ถึงถูกลบ · ไม่มีการแก้เนื้อกติกา

## จำนวนที่ลบ/เก็บ แยกตามโฟลเดอร์
| โฟลเดอร์ | ลบ | เก็บ |
|---|---:|---:|
| `docs/` (ไฟล์ที่ root) | 7 | 0 |
| `docs/backlog` | 0 | 1 |
| `docs/crumb` | 0 | 1 (+ ไฟล์นี้) |
| `docs/deploy` | 0 | 10 |
| `docs/feature/` (ไฟล์ที่ root) | 12 | 1 |
| `docs/feature/auth` | 0 | 3 |
| `docs/feature/bakery` | 0 | 3 (+ D1/B2 ที่ยังไม่ commit) |
| `docs/feature/billing` | 33 | 2 |
| `docs/feature/dashboard` | 2 | 0 |
| `docs/feature/launch` | 0 | 1 |
| `docs/feature/lib` | 0 | 1 |
| `docs/feature/logger` | 0 | 2 |
| `docs/feature/marketing` | 2 | 0 |
| `docs/feature/meter` | 2 | 1 |
| `docs/feature/ops` | 0 | 7 |
| `docs/feature/rooms` | 3 | 1 |
| `docs/feature/settings` | 0 | 5 |
| `docs/feature/tenant` | 0 | 12 |
| `docs/feature/tour` | 0 | 1 |
| `docs/feature/users` | 0 | 7 |
| `docs/feature/workSpace` | 0 | 2 |
| `docs/feature/workspaces` | 0 | 2 |
| `docs/fix/` (ไฟล์ที่ root) | 1 | 1 |
| `docs/fix/architecture` | 2 | 8 |
| `docs/fix/auth` | 0 | 2 |
| `docs/fix/billing` | 23 | 7 |
| `docs/fix/business-rules` | 0 | 1 |
| `docs/fix/cache` | 0 | 2 |
| `docs/fix/deps` | 0 | 1 |
| `docs/fix/e2e` | 2 | 4 |
| `docs/fix/logger` | 0 | 2 |
| `docs/fix/meter` | 3 | 0 |
| `docs/fix/rooms` | 1 | 0 |
| `docs/fix/security` | 0 | 12 |
| `docs/fix/storage` | 0 | 5 |
| `docs/fix/tenant` | 0 | 3 |
| `docs/fix/ui` | 0 | 1 |
| `docs/fix/users` | 0 | 3 |
| `docs/fix/workspace` | 0 | 1 |
| `docs/keen` | 3 | 7 |
| `docs/manual` | 2 | 0 |
| `docs/ops` | 0 | 4 |
| `docs/prisma` | 0 | 1 |
| `docs/refactor` | 0 | 1 |
| `docs/release` | 0 | 1 |
| `docs/risk` | 0 | 2 |
| `docs/setting` | 1 | 0 |
| `Writerside/` | 10 | 0 |
| **รวม** | **109** | **132** |

## ที่ลบ (ตามกติกา)
- **ธุรกิจหอล้วน:** business rules ของ Dorm (2 ไฟล์ที่ root) · ภาพรวมฟีเจอร์/เมนูของหอ · ห้อง · มิเตอร์ · บิล/ใบแจ้งหนี้/รอบบิล · ค่าน้ำไฟ · ค่าส่วนกลาง ·
  ส่วนลด/ค่าพิเศษ · setup wizard ของหอ · แดชบอร์ดหอ · หน้าการตลาดของ Dorm · คู่มือหอ (`docs/manual/`) · ย้าย sub-domain ของหอใน `server/settings`
  (`docs/setting/`) · `docs/keen/bill-formula-demo.md`, `K9-2-RESULT.md` (กล่องติดต่อบนใบแจ้งหนี้), `K9-3-RESULT.md` (แจ้งเตือนในหน้าบิล) ·
  `docs/fix/e2e/b7-billing-e2e.md`, `meter-fill-both-utilities.md` · `docs/fix/architecture/phase4-meter-boundary.md`, `phase5b-billing-room-boundary.md` ·
  `docs/fix/rooms/room-limit-tenant-wide.md`
- **prompt ทิ้งแล้ว:** `docs/claude-cli-command-*.md` (ชี้ไปแผนหอที่ลบ)
- **`Writerside/`** ทั้งโฟลเดอร์ (คู่มือหอ)

## ที่เก็บแม้เป็นเอกสารหอ (เหตุผล)
- `docs/feature/billing|rooms|meter/dynamic-menu-and-permission.md` — CLAUDE.md "Dynamic Menu" ลิงก์ไฟล์ของ billing ตรงๆ และอ้างโฟลเดอร์
  `docs/feature/rooms/`, `meter/`, `billing/` เป็นประวัติของกติกา (ถ้าลบหมด ตัวอ้างโฟลเดอร์ใน CLAUDE.md จะชี้โฟลเดอร์ที่ไม่มีอยู่ และแก้เนื้อกติกาไม่ได้)
- `docs/fix/billing/batch-invoice-persist-writes.md`, `invoice-item-revise-batch-writes.md`, `missing-add-meter-record-edit-invoice.md` — CLAUDE.md ลิงก์เป็นตัวอย่างกติกา
- `docs/fix/billing/billing-report-and-setup-ux.md` — ปนกัน: โค้ด onboarding ของ platform (4 ไฟล์) อ้างส่วน "setup UX" อยู่
- `docs/fix/architecture/phase2-tenant-context-rooms-users.md` (CLAUDE.md) · `phase5a-billing-workspace-boundary.md` (`architecture/billingWorkspaceSource*.ts`)
- `docs/keen/k9-onboarding-skip-payment-plan.md` — `PaymentMethodEmptyState.spec.tsx` อ้าง
- `docs/feature/settings/messageImage_1787875293015.jpg` — รูปที่ `force-setting-first-time.md` (เก็บไว้) ใช้

## รายการ "ไม่แน่ใจ" (เก็บไว้ ให้เจ้าของตัดสิน)
เอกสาร platform ที่ไม่มีไฟล์นอก `docs/` อ้างถึงแล้ว แต่ยังอธิบายโค้ด/เหตุผลที่ยังอยู่ หรือเป็นประวัติ ops/security:

| ไฟล์ | ทำไมไม่แน่ใจ |
|---|---|
| `docs/feature/implement-storage-service.md` | แผนเริ่มต้นของ storage — โค้ดยังอยู่ แต่ `docs/fix/storage/*` ใหม่กว่า |
| `docs/feature/lib/implement-domain-event.md` | ที่มาของ Domain Events (กติกายังใช้) — เนื้อมีท่อน "ส่วนลด" ที่ copy มาผิด |
| `docs/feature/settings/payment-method.md` | แผนช่องทางชำระ — feature ยังอยู่ (ซ่อนจากร้าน) |
| `docs/feature/tenant/plan-subscription-trial.md` | แผนราคา/ทดลองใช้ — มีส่วน room limit ของหอปนอยู่ |
| `docs/feature/tour/product-tour.md` | tour ยังอยู่ในโค้ด แต่ร้านยังไม่ใช้ |
| `docs/feature/users/navbar-profile.md` · `profile.md` | แผนเก่าของ profile — โค้ดยังอยู่ |
| `docs/feature/workSpace/cache-workspace-profile-read.md` | cache ที่ถอดไปแล้ว (incident 2026-11-19) — เก็บเป็นเหตุผล? |
| `docs/feature/workSpace/profile.md` | แผนเก่าของข้อมูลร้าน (workspace profile) |
| `docs/feature/billing/cache-onboarding-checklist.md` | ต้นเหตุของ incident cache — เป็นประวัติของกติกา cache |
| `docs/fix/security/tenant-and-cross-domain-leak-audit.md` | ผล audit ของ platform |
| `docs/fix/tenant/plan-purchase-security-review.md` | security review ของการซื้อแผน |
| `docs/keen/K13-RESULT.md` · `K16-RESULT.md` · `K17-RESULT.md` · `K20-RESULT.md` · `K9-1-RESULT.md` · `k9-onboarding-skip-payment-brief.md` | RESULT ของงาน platform — แผนหลักยังเก็บอยู่ (brief K9 เป็นเหตุผลฝั่งหอ แต่ใช้กับ onboarding) |
| `docs/deploy/backup-setup-checklist.md` · `infrastructure-architecture.md` · `launch-checklist.md` | ops ของ Dorm prod — ใช้ต่อเมื่อขึ้นเว็บ? |
| `docs/deploy/release-v0.7.0.md` · `release-v0.9.0.md` · `release-v0.10.0.md` · `release-v0.11.0.md` | runbook ใช้ครั้งเดียวของ Dorm — แต่ `production-runbook.md` และ `docs/feature/ops/*` (เก็บไว้) ลิงก์ถึง |
| `docs/ops/refund.md` | คืนเงินค่าแผน (ทำมือ) — ใช้เมื่อขายเป็น SaaS |
| `docs/prisma/refactor-split-schema.md` · `docs/refactor/architecture-modular-monolitch.md` | ประวัติสถาปัตยกรรม |
| `docs/release/production-readiness-2026-10-03.md` | ผลตรวจก่อนขึ้น prod ของ Dorm |
| `docs/risk/iso27001-asvs-gap-assessment.md` · `docs/risk/security.md` | security ของ platform — `security.md` เคยถูกอ้างจาก `Writerside/` เท่านั้น |

## comment ที่แก้ (เฉพาะบรรทัด comment)
| ไฟล์ | เอกสารที่ลบ | ทำอะไร |
|---|---|---|
| `components/dashboard/dashboard-shell.tsx` | `feature/billing/print-invoice-by-room.md` | ตัด "(ดู …)" ท้ายประโยค |
| `server/billing/domain/errors/billing.error.ts` | `fix/billing/draft-bill-delete-and-recreate.md`, `rate-change-flow.md` (2 ที่), `draft-removals-and-charge-month.md`, `confirm-payment-full-amount.md`, `fix/architecture/phase5b-billing-room-boundary.md` | ลบบรรทัด "ดู …" 4 บรรทัด + ตัดตัวอ้างท้ายประโยค 2 บรรทัด |
| `server/share/libs/money.ts` | `fix/billing/floor-invoice-total.md`, `unit-price-four-decimals.md` | ลบบรรทัด "ดู …" + ตัดตัวอ้างท้ายประโยค |
| `server/share/libs/money.spec.ts` | เหมือนข้างบน | ตัดตัวอ้างท้ายประโยค + ลบบรรทัด "ดู …" |
| `server/billing/domain/services/thaiQrPayload.service.ts` | `fix/billing/invoice-image-print-polish.md` | ลบบรรทัด "ดู …" |
| `server/billing/domain/services/thaiQrPayload.service.spec.ts` | เหมือนข้างบน | ตัดตัวอ้างท้ายประโยค |
| `prisma/e2eWorkspace.constants.ts` | `fix/e2e/b7-billing-e2e.md` | ตัด "ดู …" ท้ายประโยค (เหตุผลเรื่อง `.dockerignore` ยังอยู่) |

ไม่ได้แก้: `components/dashboard/sidebar.tsx` / `sidebar.spec.tsx` (ชี้เอกสาร dynamic menu ที่เก็บไว้) · บรรทัด `Writerside` ใน `.dockerignore` (ไม่ใช่ comment —
ค้างไว้ไม่มีผล ลบได้ในชิ้นถัดไปถ้าต้องการ)

## เทสต์ใหม่ `architecture/docLinks.spec.ts`
- อ่าน `git ls-files` (ไม่รวม `docs/` และตัวเอง) หา `docs/**/*.md` ทุกตัวที่อ้าง แล้วต้องมีไฟล์อยู่จริง — fail บอก `ไฟล์ → path ที่หาย`
- ไฟล์ที่ลบใน working tree แต่ยังไม่ commit ถูกข้าม
- ตรวจแล้วว่า fail จริง: คืน `money.ts` เดิมชั่วคราว → fail บอก 2 path ที่หาย
- ไม่ตรวจลิงก์**ภายใน** `docs/` (ตามขอบเขตแผน) — ตอนนี้เอกสารที่เก็บไว้มีลิงก์ชี้เอกสารที่ลบ 44 จุด (มากสุด `docs/backlog/backlog.md` 16 จุด)
  เป็นประวัติ ไม่ได้แก้

## Quality gates (20 ธ.ค. 2569)
- `pnpm lint` ✅ (0 error/warning)
- `pnpm exec tsc --noEmit` ✅
- `pnpm test` ✅ 406 files / 2419 tests (รวม `docLinks.spec.ts` 3 tests)
- `pnpm build` ✅ (คืน `next-env.d.ts` แล้ว)
- `test:int` / `test:e2e` ไม่รัน — งานนี้ไม่แตะการคำนวณออเดอร์ (ตามกติกาช่วงใช้ภายใน)
- ไม่ commit — ไฟล์ที่ลบยังไม่ stage (`git add -A` ตอน commit)
