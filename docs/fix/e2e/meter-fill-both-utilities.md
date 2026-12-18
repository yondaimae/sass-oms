# Fix: E2E ของ meter ล้ม 4 ข้อเมื่อขึ้นรอบบิลใหม่ — spec กรอกไม่ครบทั้งน้ำและไฟ

> **สถานะ:** ✅ Implemented (2026-10-01, branch `fix/e2e/meter-fill-both-utilities`) — ยังไม่ commit, รอ code review
> — ดู "ผลการ implement" ท้ายไฟล์
>
> ที่มา: ผลรัน `pnpm test:e2e` วันที่ 2026-10-01 — **10 passed, 4 failed** ทั้งบน `develop` และบน branch ของ C2
> (`docs/fix/architecture/auth-cross-domain-public-services.md` หัวข้อ "ผลการ implement" — ยืนยันด้วยการรันเทียบบน
> `develop` ที่ไม่มีการแก้ของ C2) — เมื่อวาน (2026-09-30, รอบกันยายน) ผ่าน 13/0/1

## บริบท/ปัญหา

### Failure ทั้ง 4 ข้อ (`e2e/meter-record/meterRecord.e2e-spec.ts`)

| บรรทัด | Test | ผล |
|---|---|---|
| 118 | save button becomes enabled after a current reading is entered | `toBeEnabled()` → disabled |
| 152 | progress counter is visible and reflects filled room count | ยังเป็น `กรอกครบ 0 จาก 124 ห้อง รอบบิล 10/2026` หลังกรอก |
| 184 | shows error toast when current reading is less than previous reading | `toBeEnabled()` → disabled (ไม่ถึง validation) |
| 227 | bulk save: submits all filled rooms in one action… | `toBeEnabled()` → disabled |

### Root cause — spec กรอกแค่ utility เดียว แต่หน้าเว็บนับแถวว่า "กรอกครบ" เมื่อมีทั้งสอง

- `app/(dashboard)/(protected)/meter-record/page.tsx:191-193` — แถวนับเป็น "กรอกครบ" เมื่อ
  `(!showWater || currentWater !== "") && (!showElectric || currentElectric !== "")` → ตอน filter "ทั้งหมด" (ค่าเริ่มต้น)
  ต้องมี**ทั้ง**น้ำปัจจุบันและไฟปัจจุบัน
- `page.tsx:289` — ปุ่มบันทึกเปิดเมื่อ `canAdd && !isSaving && filledCount > 0 && isRecordAllowed`
- `page.tsx:144-145` — ช่อง "ปัจจุบัน" ถูกเติมค่าจาก reading ของรอบที่เลือกที่มีอยู่แล้ว
- spec 3 ข้อ (บรรทัด 118, 152, 227) กรอกแค่ `rows.first().locator('input').last()` = **ไฟปัจจุบัน** ส่วน test บรรทัด
  184 กรอกแค่คู่ **น้ำ** (ครั้งก่อน/ปัจจุบัน)

**ทำไมเพิ่งล้มวันนี้:** รอบกันยายนแถวแรกมีค่าน้ำปัจจุบันจากการรันครั้งก่อนอยู่แล้ว (เติมจาก `page.tsx:144`) การกรอกไฟอย่างเดียว
จึงทำให้แถวครบ — วันที่ 2026-10-01 หน้าเปิดรอบตุลาคมซึ่งยังไม่มี reading เลย แถวจึงไม่ครบ → `filledCount` = 0 → ปุ่มปิด
(cutoffDay ของ workspace ทดสอบ = 1 จึงไม่ใช่เรื่อง cutoff — ตรวจจาก DB แล้ว)

**ไม่ใช่ bug ของแอป:** กติกา "แถวครบ = มีทั้งสอง utility ตาม filter" เป็นพฤติกรรมของหน้าที่ตั้งใจไว้ (progress card นับห้องที่
จดครบ) — spec ต้องทำตาม ไม่ใช่แก้หน้า

## แนวทางแก้ไข (แก้ spec อย่างเดียว)

### 1. Helper กรอกช่อง "ปัจจุบัน" ทั้งสอง utility ของแถว

เลือกตามคอลัมน์ของตาราง (filter "ทั้งหมด"): `td` ลำดับ 1 ห้อง, 2 น้ำครั้งก่อน, 3 น้ำปัจจุบัน, 4 ไฟครั้งก่อน, 5 ไฟปัจจุบัน
(1-based ตาม `:nth-child`) — แบบเดียวกับที่ spec ใช้เลือกช่อง "ครั้งก่อน" อยู่แล้ว

```ts
// แถวนับว่า "กรอกครบ" เมื่อมีทั้งน้ำและไฟปัจจุบัน (page.tsx:191-193) — กรอกทั้งสองเสมอ ไม่ขึ้นกับว่ารอบนี้มีค่าเดิมหรือไม่
async function fillCurrentReadings(row: Locator, water: string, electric: string) {
    await row.locator('td:nth-child(3) input').fill(water);
    await row.locator('td:nth-child(5) input').fill(electric);
}
```

### 2. แก้ 4 test

| Test | เดิม | ใหม่ |
|---|---|---|
| save button becomes enabled… (118) | `firstRowInputs.last().fill('100')` | `fillCurrentReadings(firstRow, '999999', '999999')` |
| progress counter… (152) | `firstRowInputs.last().fill('100')` | `fillCurrentReadings(firstRow, '999999', '999999')` |
| bulk save… (227) | `firstRowInputs.last().fill('999999')` | `fillCurrentReadings(firstRow, '999999', '999999')` |
| prev > curr (184) | กรอกแค่คู่น้ำ | คงการตั้งน้ำให้ curr < prev เดิม **และ**กรอกไฟปัจจุบันให้ถูกต้อง (`'999999'`) ให้แถวครบ — validation ฝั่ง client (`page.tsx:217-225`) เจอคู่น้ำที่ผิดแล้วหยุดก่อนเรียก action จึงยังไม่เขียน DB |

- ใช้ `999999` เพราะต้อง ≥ เลขครั้งก่อนเสมอ (กัน validation error ใน test ที่คาดว่าบันทึกได้) — `bulk save` เขียนค่านี้จริง
  ทำให้รอบถัดไปมีครั้งก่อน = 999999 และยัง ≥ ได้ด้วยค่าเท่ากัน (`currReading < prevReading` เท่านั้นที่ผิด)
- branch เดิมที่ขึ้นกับข้อมูล (ปุ่มเปิดอยู่แล้วเพราะมีค่าเดิม / counter > 0 อยู่แล้ว) คงไว้ตามเดิม

### นอกขอบเขต

- **ปุ่มบันทึกปิดแม้กรอก utility เดียวได้ command ที่ถูกต้อง** — `buildMeterRecordCommands`
  (`meterRecord.types.ts:98-140`) สร้าง command แยกต่อ utility แต่ปุ่มเปิดตาม `filledCount` ที่ต้องครบทั้งสอง — เป็นการ
  ตัดสินใจของหน้า (บังคับจดครบทีละห้อง) ไม่ใช่ bug ที่ spec นี้ต้องแก้
- **ข้อมูลสะสมจาก `bulk save`** (เหมือน `docs/fix/e2e/onboarding-checklist-blocker.md` หัวข้อนอกขอบเขต)

## Tests

งานนี้แก้ตัว test — "red/green" คือการรัน E2E จริงก่อน/หลังแก้

### Business rule tests (สิ่งที่ E2E ต้องคุ้มครองได้จริง)

- **Rule A — flow บันทึกมิเตอร์ทดสอบได้ไม่ว่ารอบปัจจุบันจะว่างหรือมีค่าเดิม:** 4 test ข้างบนผ่านบนรอบที่ยังไม่มี reading
  (ตุลาคม 2026 ตอนนี้) และต้องไม่พึ่งค่าที่การรันครั้งก่อนเหลือไว้
- **Rule B — test prev > curr ทดสอบ validation จริงและไม่เขียน DB:** เห็น toast
  `เลขปัจจุบันต้องมากกว่าหรือเท่ากับเลขครั้งก่อน` โดยแถวครบทั้งสอง utility

### Wiring/plumbing tests

- `pnpm lint` / `tsc --noEmit` ครอบ `e2e/**` (helper มี type `Locator`)
- `pnpm test` (vitest) ไม่กระทบ — ไม่มีโค้ดแอปเปลี่ยน

## Verification

1. **Red (baseline):** `pnpm test:e2e` → ✅ รันแล้ว 2026-10-01: 10 passed / 4 failed (ตารางด้านบน)
2. **Green:** `pnpm test:e2e` หลังแก้ → 0 failed
3. **ซ้ำ:** รัน `pnpm test:e2e` อีกรอบทันที (รอบตุลาคมตอนนี้มีค่าจาก `bulk save` แล้ว) → ยัง 0 failed (Rule A ทั้งสองสถานะ)
4. `pnpm lint`, `tsc --noEmit`, `pnpm test` ผ่าน

> ขั้น 2-3 เขียนข้อมูล meter reading ลง workspace ทดสอบบน dev Supabase (จาก test `bulk save`)

## ผลการ implement

ทำตามแผนทุกข้อ ไม่มีดีไซน์เปลี่ยน — `e2e/meter-record/meterRecord.e2e-spec.ts` อย่างเดียว: เพิ่ม helper
`fillCurrentReadings(row, water, electric)` ใช้ใน 3 test และให้ test prev > curr กรอกไฟปัจจุบันเพิ่ม

**Red → Green:**
- ก่อนแก้ (2026-10-01): 10 passed / **4 failed**
- หลังแก้ รอบที่ 1 (รอบตุลาคมยังว่าง): **14 passed / 0 failed / 0 skipped** — test "save button is disabled when no reading
  value is entered" ได้รันจริงด้วยเพราะรอบยังไม่มี reading
- หลังแก้ รอบที่ 2 (มี reading จาก `bulk save` รอบแรกแล้ว): **13 passed / 0 failed / 1 skipped** — skip คือ test เดิมข้อ
  นั้น (branch ที่ขึ้นกับข้อมูลตามหัวข้อนอกขอบเขต) → Rule A ผ่านทั้งสองสถานะของรอบ

**อื่นๆ:** `pnpm lint` 0 error (34 warning เท่ากับ `develop`), `tsc --noEmit` ผ่าน, `pnpm test` 347 files / 1913 tests ผ่าน
