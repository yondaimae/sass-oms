# Fix: E2E suite ล้ม 5 ข้อ — workspace ทดสอบค้าง onboarding + selector ของ spec ล้าสมัย

> **สถานะ:** ✅ Implemented + merged เข้า `develop` (`8fee247`, `8177a3b`, `495d22c`) — E2E 13 passed / 0 failed / 1 skipped
> — ผลการรัน seed (Verification ขั้น 3-4) ยังไม่ได้บันทึกไว้ในเอกสารนี้ — ดู "ผลการ implement" ท้ายไฟล์
>
> ที่มา: ผลรัน `pnpm test:e2e` วันที่ 2026-09-28 — **2 passed, 5 failed, 7 skipped** (เจอระหว่างงาน rebrand ไม่เกี่ยวกับ
> การแก้ครั้งนั้น) — E2E เป็นส่วนหนึ่งของ Quality Gate ใน `CLAUDE.md` §4 ที่ตอนนี้ผ่านไม่ได้

## บริบท/ปัญหา

> **อัปเดตหลังรัน baseline 2026-09-30 (หลังอนุมัติแผน — คุยกับผู้ใช้แล้ว):** ผลรันจริงวันนี้คือ **10 passed, 3 failed,
> 1 skipped** ไม่ใช่ 2/5/7 แบบวันที่ 2026-09-28 — workspace ของบัญชี E2E ถูกตั้งค่าครบแล้วระหว่างนั้น **สาเหตุ A จึงไม่ได้
> เกิดอยู่ตอนนี้** แต่จะกลับมาทันทีที่ reset dev DB (ซึ่งเป็น DB ทิ้งได้) — ตัดสินใจกับผู้ใช้ว่า **คง seed + precondition
> check ไว้** แต่ seed ต้อง **non-destructive** (สร้างเฉพาะที่ขาด ไม่เขียนทับค่าที่ตั้งไว้แล้ว เช่น `cutoffDay`) และ **เพิ่ม
> สาเหตุ D** ที่เจอจาก baseline — failure 3 ข้อวันนี้: B ×2 (selector โปรไฟล์/ความปลอดภัย) + D ×1 (test prev > curr ของ
> meter)

### ผลรันเดิมแยกรายข้อ (14 tests)

| Spec | Test | ผล | สาเหตุ |
|---|---|---|---|
| `e2e/settings/profile.e2e-spec.ts` | shows profile info… | ❌ | **B** selector ล้าสมัย (+ **A** redirect) |
| | updates first name… | ❌ | **A** `/settings` ไม่ได้ไปหน้าโปรไฟล์ |
| | Security › shows the change password form | ❌ | **B** selector ล้าสมัย |
| | Security › wrong current password toast | ✅ | `/settings/**` ไม่ถูกบล็อก |
| `e2e/meter-record/meterRecord.e2e-spec.ts` | CutOff › warning banner… | ✅ (ผ่านแบบว่างเปล่า) | เข้า branch "ไม่มี banner" เพราะหน้าถูก redirect ไปแล้ว |
| | CutOff › filter section interactive | ❌ | **A** ถูก redirect ไป `/settings` |
| | Form Submit › save button is type=submit | ❌ | **A** ถูก redirect ไป `/settings` |
| | อีก 7 ข้อ | ⏭️ skip | **C** `test.skip()` เมื่อไม่เจอ `table`/แถว — เพราะหน้าถูก redirect |

### สาเหตุ A — workspace ของบัญชี E2E ยังตั้งค่าไม่ครบ (ข้อมูล ไม่ใช่โค้ด)

Onboarding gate มี 2 ชั้น และทำงานต่างกัน (**แก้ความเข้าใจเดิม** ที่บันทึกไว้ว่า "/settings ถูก redirect ไป wizard" —
จริงๆ `/settings/**` ไม่ถูกบล็อกเลย):

- `app/(dashboard)/(protected)/layout.tsx:22-25` — ทุก route ใน `(protected)` (รวม `/meter-record`) **redirect ไป
  `/settings`** ถ้า `isOnboardingComplete(checklist)` เป็น false
- `app/(dashboard)/settings/layout.tsx:7-13` — **ไม่บล็อกหน้าไหนใน `/settings`** แค่เพิ่ม `ForcedSetupChecklist` ด้านข้าง
- `app/(dashboard)/settings/page.tsx:17-26` — `/settings` เอง redirect ไป **หน้า required หน้าแรกที่ยังไม่ครบ**
  (`/settings/information` → `payment-methods` → `common-expenses` → `utility-rates` → `billing-config` → `rooms`) และไป
  `/settings/profile` **เฉพาะตอนครบแล้ว**

Checklist (`server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.ts:28-44`) ต้องครบ
6 ข้อ: workspace ไม่ได้ชื่อ `"Default"` (`workSpaceProfileCompleteCheck.orchestrator.ts:4`), มี `PaymentMethod`,
`CommonExpense`, `UtilitySetting`, `BillingConfig`, `Room` อย่างน้อย 1 แถวที่ไม่ถูกลบ — workspace ของ `E2E_EMAIL`
ผ่านแค่ 1/6 (เห็นเป็น "ยินดีต้อนรับสู่ SuperAdmin" 1/6 ขั้นตอน)

**กับดักที่ต้องระวังตอนแก้ด้วยการ seed ตรง DB:**
1. **Cache** — checklist ห่อด้วย `unstable_cache` (tag `onboarding-checklist:<workSpaceId>`, `revalidate: 300`) และถูก
   invalidate ด้วย `updateTag()` ใน server action เท่านั้น — seed ที่เขียน DB ตรงจะ**ไม่ล้าง cache** หน้าอาจยัง redirect
   ต่ออีกสูงสุด 5 นาที
2. **Product tour** — `components/tour/shouldAutoStartTour.ts` เริ่ม tour อัตโนมัติเมื่อ `setupCompletedAt` มีค่าและ
   `tourCompletedAt` เป็น null — ถ้า seed ตั้งค่าครบแต่ไม่ปิด tour, overlay ของ tour จะบังการคลิกใน spec

### สาเหตุ B — selector ใน `profile.e2e-spec.ts` ไม่ตรงกับ UI ปัจจุบัน (ล้มแม้ข้อมูลครบ)

- `page.getByRole('heading', {name: 'Profile Information'})` (บรรทัด 13) และ `{name: 'Change Password'}` (บรรทัด 46)
  - `CardTitle` (`components/ui/card.tsx:32-40`) render เป็น `<div data-slot="card-title">` **ไม่ใช่ heading** →
    `getByRole('heading')` หาไม่เจอเสมอ
  - ข้อความเปลี่ยนเป็นไทยแล้ว: `ข้อมูลโปรไฟล์` (`settings/(account)/profile/page.tsx`), `เปลี่ยนรหัสผ่าน`
    (`settings/(account)/security/page.tsx`)
- `page.goto('/settings')` (บรรทัด 8) — ทดสอบหน้าโปรไฟล์ผ่าน redirect ของ `/settings` แทนที่จะเข้าหน้าตรงๆ ทำให้ spec
  โปรไฟล์ผูกกับสถานะ onboarding โดยไม่จำเป็น

### สาเหตุ C — meter spec skip เงียบๆ ทำให้ suite "เขียว" ได้ทั้งที่ไม่ได้ทดสอบอะไร

`meterRecord.e2e-spec.ts` มี `test.skip()` เมื่อไม่เจอ `table` หรือ `table tbody tr` 6 จุด (บรรทัด 45-49, 72-83,
137-147, 177-187, 215-225, 261-272) — ตอนหน้าถูก redirect ไป `/settings` ทั้งหมดนี้ skip แทนที่จะ fail และ test
"warning banner" ผ่านด้วย branch "ไม่มี banner" ทั้งที่ไม่ได้อยู่หน้า meter เลย

## แนวทางแก้ไข

### สาเหตุ D — test "prev > curr" ของ meter เล็ง input ผิดคู่ (bug ของ spec — ไม่มีทางผ่านมาตั้งแต่แรก)

`meterRecord.e2e-spec.ts:205-249` ถือว่า `input[placeholder="0"]` คือช่อง "เลขครั้งก่อน" แล้วกรอก 200 ลงช่องแรก และ 50 ลง
input ตัวสุดท้ายของแถว — แต่ `MeterRecordTable.tsx:118-171` ใส่ `placeholder="0"` ให้**ทั้ง 4 ช่อง** (prev/curr ของ
น้ำ/ไฟ) และช่อง prev จะเป็น text คงที่ (ไม่ใช่ input) เมื่อค่า > 0:

- snapshot ของ baseline: แถว A101 มี prev น้ำ = `1` (text) → ช่อง `placeholder="0"` ตัวแรกคือ **น้ำปัจจุบัน** (ได้ 200) และ
  ตัวสุดท้ายคือ **ไฟปัจจุบัน** (ได้ 50) — ทั้งคู่ ≥ prev 1 → validation ผ่านถูกต้อง → **บันทึกค่าจริงลง workspace ทดสอบ**
  แทนที่จะเห็น toast
- ตอน workspace ว่าง (prev เป็น input ทั้งหมด) ก็ผิดเหมือนกัน: 200 ลงน้ำครั้งก่อน, 50 ลงไฟปัจจุบัน → คนละ utility
  (`page.tsx:217` เช็ค `currReading < prevReading` ต่อ command ของ utility เดียวกัน) → ไม่มีทาง trigger

### 1. Seed script แบบ idempotent สำหรับ workspace ทดสอบ — `prisma/seed-e2e-workspace.ts` (ใหม่)

ตาม pattern `prisma/seed-*.ts` (ใช้ `prisma` จาก `@/server/share/libs/prisma`, `findFirst`+`create`/`upsert` ทุกจุด,
log ทุกขั้น) — **Claude เตรียมไฟล์ ผู้ใช้เป็นคนรัน** (`pnpm exec tsx prisma/seed-e2e-workspace.ts`) ตามกติกา DB-mutating
step ของโปรเจกต์

```ts
// หา workspace ของ E2E_EMAIL ด้วยกติกาเดียวกับ fallback ของ AuthorizeOrchestrator (membership เก่าสุดที่ไม่ถูกลบ ใน
// workspace ที่ไม่ถูกลบ) — ไม่แตะ workspace/บัญชีอื่นเด็ดขาด
const profile = await prisma.profile.findUnique({where: {email: process.env.E2E_EMAIL}});
const membership = await prisma.membership.findFirst({
    where: {profileId: profile.id, deletedAt: null, workspace: {deletedAt: null}},
    orderBy: {createdAt: 'asc'},
});
```

| ขั้น | เงื่อนไข | สิ่งที่สร้าง/แก้ |
|---|---|---|
| workspace profile | `name === 'Default'` | `name: 'E2E Dorm'` |
| setup/tour | `setupCompletedAt`/`tourCompletedAt` เป็น null | ตั้งเป็น `now()` (กัน tour overlay บัง spec) |
| payment method | ไม่มีแถวที่ไม่ถูกลบ | `PROMPTPAY_QR`, `label: 'E2E PromptPay'`, `promptPayId` ตัวอย่าง |
| common expense | ไม่มี | `name: 'E2E ค่าส่วนกลาง'`, `amount: 100`, `method: FIXED` |
| utility setting | ไม่มี `ELECTRIC`/`WATER` ที่ active | สร้างที่ขาด (`unitPrice` 8 / 20) |
| billing config | ไม่มีแถวที่ไม่ถูกลบ | สร้างด้วย **`cutoffDay: 1`** (บันทึกมิเตอร์ได้ทุกวัน) — ถ้ามีอยู่แล้ว**ไม่แก้** (non-destructive ตามที่ตกลงกับผู้ใช้) |
| rooms | มีน้อยกว่า 3 ห้อง | สร้าง `E2E-101`..`E2E-103` เท่าที่ขาด (`baseRent: 3000`, `roomTypeId: 0`) |

- ปฏิเสธ (throw พร้อมข้อความ) ถ้าไม่มี `E2E_EMAIL`, ไม่เจอ profile/membership, หรือบัญชีเป็น platform admin
  (`(protected)` จะ redirect ไป `/admin` — seed ไม่ช่วย)
- ท้ายสคริปต์พิมพ์เตือนเรื่อง cache: หลังรันต้อง restart `pnpm dev` หรือรอ 5 นาที (หรือลบ `.next/cache`) ก่อนรัน E2E

**Non-destructive ทุกขั้น:** seed สร้างเฉพาะสิ่งที่ขาด ไม่ update แถวที่มีอยู่แล้ว (ยกเว้นชื่อ workspace ที่ยังเป็น
placeholder `"Default"` และ `setupCompletedAt`/`tourCompletedAt` ที่ยังเป็น null ซึ่งไม่ใช่ค่าที่ผู้ใช้ตั้งเอง)

### 2. Precondition check ใน `e2e/global-setup.ts` — fail เร็วพร้อมคำแนะนำ

หลัง login สำเร็จ (ก่อน `storageState`):

```ts
await page.goto('http://localhost:3000/meter-record');
await page.waitForLoadState('networkidle');
const {pathname} = new URL(page.url());
if (pathname.startsWith('/settings')) {
    throw new Error('E2E workspace ยังตั้งค่าไม่ครบ (onboarding checklist) — รัน `pnpm exec tsx prisma/seed-e2e-workspace.ts` '
        + 'แล้ว restart `pnpm dev` (checklist cache 5 นาที) ก่อนรัน E2E อีกครั้ง');
}
if (pathname.startsWith('/admin')) {
    throw new Error('E2E_EMAIL เป็น platform admin — ใช้บัญชี owner ของหอพักแทน');
}
```

ผล: precondition ที่ขาดกลายเป็น error เดียวที่บอกวิธีแก้ แทน fail 5 + skip 7 ที่ต้องไล่เองว่าเกิดจากอะไร

### 3. แก้ selector ใน `e2e/settings/profile.e2e-spec.ts`

- `beforeEach` → `page.goto('/settings/profile')` (ทดสอบหน้าโปรไฟล์ตรงๆ ไม่ผ่าน redirect)
- heading → `page.locator('[data-slot="card-title"]', {hasText: 'ข้อมูลโปรไฟล์'})` และ
  `{hasText: 'เปลี่ยนรหัสผ่าน'}` — ใช้ `data-slot` แทน `getByText` เพราะ `เปลี่ยนรหัสผ่าน` ซ้ำกับข้อความปุ่ม submit
  (strict mode violation)
- **ไม่เปลี่ยน `CardTitle` เป็น heading** ใน `components/ui/card.tsx` — กระทบทุกหน้าที่ใช้ Card (semantics/a11y ควรเป็น
  งานแยก)

### 4. `e2e/meter-record/meterRecord.e2e-spec.ts` — ขาด precondition ต้อง fail ไม่ใช่ skip

- เปลี่ยน `test.skip()` ที่เงื่อนไข "ไม่เจอ `table`" / "ไม่มีแถว" (6 จุด) เป็น `await expect(page.locator('table'))
  .toBeVisible()` / `expect(rowCount).toBeGreaterThan(0)` — seed รับประกันห้อง ≥ 3 แล้ว ถ้าไม่เจอแปลว่า precondition พัง
- **คงไว้:** branch ที่ขึ้นกับข้อมูลซึ่งเปลี่ยนตามการรันครั้งก่อน (banner ตาม cutoff, "มี reading อยู่แล้ว", prev reading
  เป็น text เมื่อ > 0) — เพราะ test `bulk save` บันทึกค่าจริงทุกรอบ สถานะนี้จึงไม่คงที่ระหว่างรัน

### 5. แก้ test "prev > curr" (สาเหตุ D) ให้เล็งคู่ของ utility เดียวกัน

เลือกช่องตามคอลัมน์ของแถวแรก (`td` index 1 = น้ำครั้งก่อน, 2 = น้ำปัจจุบัน ตาม header ของตารางตอน filter = ทั้งหมด):

```ts
const cells = rows.first().locator('td');
const prevCell = cells.nth(1);
const currInput = cells.nth(2).locator('input');
const prevInput = prevCell.locator('input');
if (await prevInput.count() > 0) {
    await prevInput.fill('200');            // prev แก้ได้ (ค่าเดิม 0) → ตั้งให้สูงกว่า curr
    await currInput.fill('50');
} else {
    const prev = Number((await prevCell.textContent() ?? '').replace(/[^\d.]/g, ''));
    await currInput.fill(String(prev - 1)); // prev เป็น text (> 0) → curr ต่ำกว่า prev 1
}
```

validation ฝั่ง client (`page.tsx:217-225`) หยุดก่อนเรียก `meterRecordCreateAction` → test นี้**ไม่เขียน DB** อีกต่อไป

test "prev reading inputs are editable… when prevReading is 0" (บรรทัด 43-65) ใช้ selector เดียวกัน
(`td input[placeholder="0"]`) จึงหยิบช่อง "ปัจจุบัน" มาตรวจแทนช่อง "ครั้งก่อน" (ผ่านแบบไม่ได้ทดสอบอะไร) — แก้พร้อมกันเป็น
`td:nth-child(2) input, td:nth-child(4) input` (คอลัมน์น้ำ/ไฟครั้งก่อน)

### นอกขอบเขต

- **ข้อมูลสะสมจาก E2E** — `bulk save` เขียน meter reading ทุกรอบ (T5 ทำให้เป็นแถว correction ใหม่ต่อกัน) ทำให้ test
  "save button disabled when no reading" skip ถาวรหลังรันครั้งแรก — การ reset ข้อมูลต่อรอบ/workspace แยกต่อรัน เป็นงาน
  test isolation แยกต่างหาก
- **Seed อัตโนมัติใน global-setup** — จะให้ E2E เขียน DB เองทุกรอบได้ แต่ขัดกติกาว่า DB-mutating step ผู้ใช้รันเอง จึงใช้
  precondition check + สคริปต์ที่ผู้ใช้รันแทน
- **App-wide EXPIRED gate** — ถ้า tenant ของบัญชี E2E หมดอายุ mutation ที่ผูก feature (เช่นบันทึกมิเตอร์) จะถูกบล็อก —
  `bulk save` รับได้ทั้ง success และ domain error toast อยู่แล้ว จึงไม่แก้ในแผนนี้

## Tests

งานนี้แก้ตัว test/infra ไม่ใช่ business logic ของแอป — "red/green" คือการรัน E2E suite จริงก่อน/หลังแก้

### Business rule tests (สิ่งที่ E2E suite ต้องคุ้มครองได้จริง)

- **Rule A — suite ต้องไม่ผ่านแบบว่างเปล่า:** ถ้า workspace ทดสอบยังไม่ผ่าน onboarding, `pnpm test:e2e` ต้องหยุดที่
  global-setup ด้วยข้อความที่บอกให้รัน seed — ไม่ใช่ fail/skip กระจายทั่ว suite
  (ตรวจ: รันก่อน seed → เห็น error ของ precondition)
- **Rule B — หน้าโปรไฟล์/ความปลอดภัยทดสอบได้โดยไม่ขึ้นกับ onboarding:** 4 test ใน `profile.e2e-spec.ts` ผ่าน
- **Rule C — หน้า meter record ถูกทดสอบจริง:** ไม่มี test ใดใน `meterRecord.e2e-spec.ts` skip เพราะไม่เจอตาราง/ห้อง
  และ precondition ที่หายไปทำให้ fail
- **Rule D — seed ปลอดภัยที่จะรันซ้ำและไม่ทับค่าที่ตั้งไว้:** รัน `seed-e2e-workspace.ts` ครั้งที่ 2 ต้องไม่สร้างแถวใหม่
  (log ทุกขั้นเป็น "exists"/"unchanged"), ไม่แก้ค่าของแถวที่มีอยู่ (เช่น `cutoffDay`) และไม่แตะ workspace อื่น
- **Rule E — test "prev > curr" ทดสอบ validation จริง:** ต้องเห็น toast
  `เลขปัจจุบันต้องมากกว่าหรือเท่ากับเลขครั้งก่อน` ทั้งกรณี prev แก้ได้และ prev เป็น text และต้องไม่มีการบันทึกข้อมูล

### Wiring/plumbing tests

- `global-setup.ts` ยังบันทึก `e2e/.auth/user.json` ตามเดิมเมื่อ precondition ผ่าน
- `pnpm lint` / `tsc --noEmit` ครอบไฟล์ `e2e/**` และ `prisma/seed-e2e-workspace.ts` (tsconfig include `**/*.ts`)
- `pnpm test` (vitest) ไม่กระทบ — ไม่มีโค้ดแอปเปลี่ยน

## Verification

1. **Red (ก่อนแก้ สำหรับ baseline):** `pnpm test:e2e` → ✅ รันแล้ว 2026-09-30: 10 passed / 3 failed (B ×2, D ×1) / 1 skipped
2. หลังแก้ spec + global-setup แต่**ก่อน** seed: `pnpm test:e2e` → หยุดที่ global-setup ด้วยข้อความ precondition (Rule A)
3. **ผู้ใช้รัน:** `pnpm exec tsx prisma/seed-e2e-workspace.ts` → restart `pnpm dev` (หรือรอ 5 นาที)
4. **ผู้ใช้รันซ้ำ:** `pnpm exec tsx prisma/seed-e2e-workspace.ts` → ทุกขั้น "exists"/"unchanged" (Rule D)
5. **Green:** `pnpm test:e2e` → 0 failed; skip ที่เหลือต้องเป็น branch ที่ขึ้นกับข้อมูลจากรอบก่อนเท่านั้น (Rule B, C)
6. `pnpm lint`, `tsc --noEmit`, `pnpm test` ผ่าน

> ขั้น 1, 2, 5 เขียนข้อมูลลง workspace ของบัญชี E2E บน dev Supabase (แก้ชื่อในโปรไฟล์แล้วคืนค่า, บันทึก meter reading)
> — Claude รันได้เมื่อผู้ใช้อนุญาต ขั้น 3-4 ผู้ใช้รันเอง

## ผลการ implement

- **ดีไซน์เปลี่ยน 1 ครั้งหลัง baseline (คุยกับผู้ใช้แล้ว):** seed เป็น non-destructive + เพิ่มสาเหตุ D — ดูกล่องอัปเดตใต้
  "บริบท/ปัญหา"
- **เพิ่มจากแผน:** test "prev reading inputs are editable…" ใช้ selector ผิดแบบเดียวกับสาเหตุ D (หยิบช่อง "ปัจจุบัน") —
  แก้เป็น `td:nth-child(2|4) input` ในงานเดียวกัน
- **ไฟล์:** `e2e/global-setup.ts` (precondition `assertWorkspaceReady()`), `e2e/settings/profile.e2e-spec.ts`
  (route + selector), `e2e/meter-record/meterRecord.e2e-spec.ts` (skip → expect 11 จุด, test prev > curr, selector ช่อง
  ครั้งก่อน), `prisma/seed-e2e-workspace.ts` (ใหม่)

**Red → Green:**
- ก่อนแก้: 10 passed / **3 failed** / 1 skipped (B ×2, D ×1)
- หลังแก้: **13 passed / 0 failed** / 1 skipped — global-setup log `✓ E2E workspace is past onboarding`
- skip ที่เหลือ 1 ข้อคือ "save button is disabled when no reading value is entered" — skip เพราะมี reading จากรอบก่อน
  อยู่แล้ว (branch ที่ขึ้นกับข้อมูล ตามหัวข้อ "นอกขอบเขต")
- test prev > curr เห็น toast จาก validation ฝั่ง client และไม่ถึง `meterRecordCreateAction` (ไม่เขียน DB แล้ว)

**ยังไม่ได้ทดสอบจริง:** Rule A (precondition ทำงานตอน workspace ยังไม่ผ่าน onboarding) — workspace ทดสอบตั้งค่าครบแล้ว
จึงเห็นแต่ทางที่ผ่าน การทดสอบทางที่ fail ต้องใช้ workspace ที่ยังไม่ครบ (เช่นหลัง reset dev DB) — ตรวจตอนนั้นได้เลย

**อื่นๆ:** `pnpm lint` 0 error (34 warning เท่ากับ `develop`), `tsc --noEmit` ผ่าน, `pnpm test` 318 files / 1828 tests ผ่าน

**ยังเหลือ (ผู้ใช้รัน):** Verification ขั้น 3-4 — `pnpm exec tsx prisma/seed-e2e-workspace.ts` 2 รอบ (workspace ปัจจุบันตั้งค่า
ครบแล้ว จึงคาดว่าทุกขั้นเป็น "exists"/"unchanged" ตั้งแต่รอบแรก ยกเว้น `setupCompletedAt`/`tourCompletedAt` ถ้ายังเป็น null)
