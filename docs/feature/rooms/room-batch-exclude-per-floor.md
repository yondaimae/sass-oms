# Room Batch Create — ยกเว้นเลขห้องแยกตามชั้น (per-floor exclusion)

> **สถานะ:** ✅ Implemented — user approve แผนตามที่เขียน (checkbox = สลับโหมด, ไม่ทำปุ่ม "ใช้ค่านี้กับชั้นเดียวกันทุกอาคาร")

## บริบท/ปัญหา

Feedback จาก user บน `RoomBatchCreateForm.tsx`: "ยกเว้นเลขห้อง (extend/exclude) ควรตั้งค่าแยกตามชั้นได้" พร้อมข้อเสนอให้ทำ 2 จุด:

1. จุดแรก ใช้ช่อง "ยกเว้นเลขห้อง" แบบเดิม แต่เพิ่ม checkbox ใหม่ "ใช้กับทุกอาคาร"
2. จุดที่สอง ตั้งค่ายกเว้นแยก "ต่อชั้น"

Trace root cause จากโค้ดจริง:

- `RoomBatchCreateForm.tsx:99,323` เก็บ `excludedRaw` เป็น string เดียวทั้งฟอร์ม (`form.register("excludedRaw")`) และตอน submit แปลงเป็น
  `excludedLocalSeqNumbers: number[]` ก้อนเดียว (`RoomBatchCreateForm.tsx:280`)
- `roomBatchCreateSchema` (`server/rooms/applications/dto/room.dto.ts:52`) มี `excludedLocalSeqNumbers` ระดับ command
  เดียว — `roomBatchCreateFloorSchema` (`room.dto.ts:44-47`) มีแค่ `floorNumber`/`roomCount`
- `RoomBatchGenerateService.generate()` (`server/rooms/domain/services/roomBatchGenerate.service.ts:28`) สร้าง
  `new Set(command.excludedLocalSeqNumbers)` ครั้งเดียวแล้วใช้กับ**ทุกชั้นของทุกอาคาร** (`:40`) — ไม่มีช่องทางให้ชั้นใดชั้นหนึ่ง
  ยกเว้นเลขต่างจากชั้นอื่น (เช่น ชั้น 1 ไม่มีห้อง 04 แต่ชั้น 2 ยังมี)
- `RoomBatchCreateOrchestrator` (`roomBatchCreate.orchestrator.ts:47-52`) ส่ง `buildings` (รวม floors) ผ่านไปที่ service ตรงๆ
  ส่วนการเช็ค limit ใช้ `sum(floor.roomCount)` (`:26-29`) ซึ่งไม่ขึ้นกับ exclusion อยู่แล้ว เพราะ service ชดเชยเลขที่ข้ามด้วยการเดินลำดับต่อ
  (ดู `docs/feature/settings/force-setting-first-time.md` รอบ 4) — จำนวนห้องจริงต้องเท่ากับ `roomCount` เสมอ

## การตีความข้อเสนอ (ต้อง user ยืนยัน)

ข้อความ feedback ตีความได้หลายทาง แผนนี้เลือกทางที่ backward compatible ที่สุด:

- checkbox **"ใช้กับทุกอาคาร"** (default = ติ๊ก) เป็นตัวสลับโหมดของ UI:
    - **ติ๊ก** → ช่อง "ยกเว้นเลขห้อง" ช่องรวมใช้งานได้ ใช้กับทุกชั้นของทุกอาคาร (พฤติกรรมเดิมทุกประการ) ส่วนช่องต่อชั้นถูก **disable**
    - **ไม่ติ๊ก** → ช่องรวมถูก **disable** แล้วช่อง "ยกเว้นเลขห้อง" ต่อชั้นในตารางชั้นของแต่ละอาคาร (คอลัมน์ข้างๆ "จำนวนห้อง") ใช้งานได้
    - ทั้งสองช่อง **render อยู่เสมอ** ไม่ซ่อน/แสดงตามโหมด (แก้ตาม UX feedback รอบ 2: การซ่อน/แสดงทำให้ layout ขยับตอนสลับ checkbox)
- สลับโหมดไปมาไม่ล้างค่าที่พิมพ์ไว้ของอีกโหมด แต่โหมดที่ไม่ active จะ**ไม่ถูกส่ง/ไม่ถูกนำไปคำนวณ**เลย (กันค่าเก่าค้างแล้วทำให้ห้องหายเงียบๆ)
- backend รับทั้ง 2 ระดับได้พร้อมกัน (union) เพื่อให้ contract เรียบง่ายและ caller เดิมไม่พัง — การ "เลือกโหมด" เป็นเรื่องของ
  ฟอร์มล้วนๆ

**ทางเลือกที่ไม่ได้เลือก:** ให้ช่องรวม + ช่องต่อชั้นใช้ได้พร้อมกันใน UI (additive) — ตัดออกเพราะ user ต้องคิดเองว่าสองช่องรวมกันแล้วได้อะไร
และ checkbox ที่ user เสนอจะไม่มีความหมาย

## แนวทางแก้ไข

### Backend (`server/rooms`)

**`applications/dto/room.dto.ts`** — เพิ่ม field ใน floor schema (default `[]` → backward compatible):

```ts
export const roomBatchCreateFloorSchema = z.object({
    floorNumber: z.number().int().positive(),
    roomCount: z.number().int().positive(),
    // เลข local sequence ที่ต้องข้ามเฉพาะชั้นนี้ — รวม (union) กับ command.excludedLocalSeqNumbers ระดับบน
    excludedLocalSeqNumbers: z.array(z.number().int().positive()).default([]),
});
```

**`domain/services/roomBatchGenerate.service.ts`** — `RoomBatchGenerateFloor` เพิ่ม `excludedLocalSeqNumbers?: number[]`
(optional เพื่อให้ caller/spec เดิมที่ไม่ส่งยังคอมไพล์ผ่าน) แล้วสร้าง set ต่อชั้น:

```ts
const globalExcluded = command.excludedLocalSeqNumbers;
// ใน loop ชั้น:
const excluded = new Set([...globalExcluded, ...(floor.excludedLocalSeqNumbers ?? [])]);
```

ย้ายการสร้าง `Set` จากนอก loop เข้ามาในระดับชั้น (ต้นทุนต่ำ — จำนวนชั้นมี cap ผ่าน `ROOM_BATCH_LIMIT = 300`) ส่วนตรรกะเดินลำดับชดเชย
เลขที่ข้ามคงเดิม

**`applications/room-batch-create/roomBatchCreate.orchestrator.ts`** — **ไม่ต้องแก้**: ส่ง `command.buildings` ผ่านไปที่ service
อยู่แล้ว field ใหม่ไหลไปกับ floors เอง (ยืนยันด้วย wiring test ด้านล่าง) และ plan-limit เช็คด้วย `roomCount` ซึ่งยังถูกต้อง

ไม่มี `Feature`/`Permission`/`Menu` ใหม่ — เป็นการขยาย action `roomBatchCreateAction` เดิม (permission เดิมของ settings/rooms คงเดิม)

### Frontend (`app/(dashboard)/settings/rooms/components/RoomBatchCreateForm.tsx`)

- form schema: เปลี่ยน `buildings` จาก `roomBatchCreateBuildingSchema` ตรงๆ เป็น schema เฉพาะฟอร์มที่แต่ละ floor เก็บ
  `excludedRaw: string` (แนวทางเดียวกับ `baseRent` ที่เก็บเป็น string ผูก `<Input>` ตรงๆ แล้วแปลงตอน submit) และเพิ่ม field
  `applyExclusionToAllBuildings: boolean` (default `true`)
- `makeFloors` ใส่ `excludedRaw: ""`; `handleFloorCountChange` เดิมคงค่าของชั้นเดิมด้วย index อยู่แล้ว (ค่า excludedRaw ของชั้นที่มีอยู่ไม่หาย)
- เพิ่ม `updateFloorExcluded(buildingIndex, floorIndex, raw)` สร้าง array `buildings` ก้อนใหม่ทั้งก้อนเสมอ (ตาม comment ที่
  `RoomBatchCreateForm.tsx:242-245` — ไม่งั้น `previewByBuilding` ไม่ recompute)
- ฟังก์ชันกลาง `resolveExclusions(values)` ใช้ร่วมกันทั้ง **preview** และ **submit** เพื่อไม่ให้ preview กับผลจริงต่างกัน:
    - ติ๊ก → `{global: parse(excludedRaw), perFloor: []}`
    - ไม่ติ๊ก → `{global: [], perFloor: parse(floor.excludedRaw) ต่อชั้น}`
- UI: ใต้ช่อง "รูปแบบ" เพิ่ม checkbox "ใช้กับทุกอาคาร" ข้างช่อง "ยกเว้นเลขห้อง" (ช่องรวม `disabled` เมื่อไม่ติ๊ก); ตารางชั้นใน accordion
  เพิ่มคอลัมน์ "ยกเว้นเลขห้อง" (render เสมอ, ช่องต่อชั้น `disabled` เมื่อติ๊ก) พร้อม `aria-label={\`ยกเว้นเลขห้อง ชั้นที่ ${floorNumber}\`}`
- ข้อความ UI ตามเดิมเป็น hardcode ภาษาไทยในไฟล์นี้ (สอดคล้องกับ label อื่นในฟอร์ม) ไม่เพิ่ม `MessageKeyMap`
- ไม่แตะ pattern SSR/fetch — ฟอร์มนี้ไม่มี fetch

## Tests

### Business rule tests (ออกแบบก่อน)

`server/rooms/domain/services/roomBatchGenerate.service.spec.ts`

- **Rule A — ยกเว้นเฉพาะชั้น ไม่รั่วไปชั้นอื่น:** `it('excludes a local sequence number only on the floor that asks for it, leaving other floors of the same building untouched')`
  (ชั้น 1 exclude 4 → ไม่มี `A104`; ชั้น 2 ยังมี `A204`)
- **Rule B — ไม่รั่วข้ามอาคาร:** `it('does not apply a floor-level exclusion to the same floor number in another building')`
- **Rule C — จำนวนห้องต้องตรง roomCount เสมอ:** `it('still yields exactly roomCount rooms on a floor with a floor-level exclusion, by continuing the sequence past the skipped number')`
- **Rule D — global + floor รวมกันแบบ union:** `it('combines the global exclusion and the floor-level exclusion on the same floor')`
- **Rule E — backward compatible:** `it('behaves exactly as before when no floor declares an exclusion')` (spec เดิมทั้งหมดต้องยังเขียวโดยไม่แก้)
- **Rule F — guard ชื่อซ้ำยังทำงาน:** `it('still throws RoomBatchNameExistError when a floor-level exclusion causes a name collision')`
  (ปิด toggle อาคาร+ชั้น แล้วชั้นต่างกันสร้างชื่อชนกัน)

`server/rooms/applications/dto/room.dto.spec.ts` (ไฟล์ใหม่ถ้ายังไม่มี)

- **Rule G — DTO:** `it('defaults a floor excludedLocalSeqNumbers to [] when omitted')` และ
  `it('rejects a non-positive or non-integer floor-level excluded number')`

`RoomBatchCreateForm.spec.tsx` (component)

- **Rule H — โหมดติ๊ก ใช้เฉพาะช่องรวม:** `it('submits only the global exclusion when "ใช้กับทุกอาคาร" is checked, ignoring any per-floor text typed earlier')`
- **Rule I — โหมดไม่ติ๊ก ใช้เฉพาะต่อชั้น:** `it('submits only per-floor exclusions when "ใช้กับทุกอาคาร" is unchecked, ignoring the global text')`
- **Rule J — preview ตรงกับ submit:** `it('shows the preview example numbers skipping the floor-level excluded number')`

### Wiring/plumbing tests

- `roomBatchCreate.orchestrator.spec.ts`: `it('passes floor-level excludedLocalSeqNumbers through to the generate service and still counts totalRequested from roomCount')`
  (ยืนยันว่า plan-limit ยังเช็คจาก `roomCount` ไม่ใช่จำนวนห้องที่ถูกข้าม)
- `RoomBatchCreateForm.spec.tsx`: default state (ติ๊ก, ไม่มีค่า) submit ได้ `excludedLocalSeqNumbers: []` และ floors ทุกชั้นมี
  `excludedLocalSeqNumbers: []`; checkbox ไม่ติ๊กแล้วมีช่องต่อชั้นโผล่ตามจำนวนชั้น; เพิ่มจำนวนชั้นแล้วค่าของชั้นเดิมไม่หาย

### ลำดับ TDD

เขียน service spec (A–F) + DTO spec (G) → confirm red → แก้ DTO/service → green → เขียน orchestrator wiring test →
เขียน component spec (H–J) → confirm red → แก้ฟอร์ม → green

## Verification

- `pnpm lint`
- `pnpm build` (หรือ `tsc --noEmit`)
- `pnpm test` (ต้องผ่านทุก suite รวม spec เดิมของ service/orchestrator/form ที่ไม่ได้แก้)
- Manual: เปิด `/settings/rooms` → ติ๊ก "ใช้กับทุกอาคาร" ตั้ง 13 แล้วดู preview ทุกชั้นข้าม 13 → เอาติ๊กออก ตั้งชั้น 1 = 4, ชั้น 2 = ว่าง
  → preview ชั้น 1 ไม่มีเลข 04, ชั้น 2 ยังมี 04, จำนวนห้องต่อชั้นยังเท่าที่กรอก → สร้างห้องแล้วตรวจรายชื่อในหน้า `/rooms`

## ผลการ Implement

ทำตามแผนทุกข้อ ไม่มีการเปลี่ยนดีไซน์ระหว่างทาง รายละเอียดที่ควรรู้:

- ไฟล์ที่แก้: `room.dto.ts`, `roomBatchGenerate.service.ts`, `RoomBatchCreateForm.tsx` (+ spec ของแต่ละส่วน,
  `room.dto.spec.ts` เป็นไฟล์ใหม่) — orchestrator ไม่ต้องแก้ตามแผน ยืนยันด้วย Rule K (wiring test)
- `RoomBatchCreateCommand` (z.infer output) ทำให้ `floors[].excludedLocalSeqNumbers` เป็น field บังคับใน type จึงเพิ่ม
  `excludedLocalSeqNumbers: []` ให้ fixture ใน `roomBatchCreate.orchestrator.spec.ts` / `roomBatchCreate.usecase.spec.ts`
  (runtime ไม่กระทบ เพราะ action parse ผ่าน schema ที่ default `[]` ให้เสมอ)
- ฟอร์ม: `resolveExclusions()` เป็น pure function ระดับ module ใช้ร่วมกันทั้ง preview และ submit
- **แก้ไขดีไซน์ UX รอบ 2:** เดิมซ่อนช่องรวม/คอลัมน์ต่อชั้นตามโหมด → layout ขยับ; เปลี่ยนเป็น render ทั้งสองไว้เสมอ
  แล้ว `disabled` โหมดที่ไม่ active (ค่าที่พิมพ์ค้างยังมองเห็นแต่ไม่ถูกส่ง) และตัดข้อความ hint ที่โผล่ตามโหมดออก
- Test ที่เพิ่ม: service Rule A–F, DTO Rule G, orchestrator Rule K, component Rule H–J + 3 เคส wiring
  (default state, จำนวนช่องต่อชั้น, ค่าเดิมไม่หายเมื่อเพิ่มชั้น)

**หมายเหตุ test flakiness ที่มีอยู่แล้ว:** เมื่อรัน `pnpm test` ทั้ง repo พร้อมกัน jsdom test ที่หนักบางตัว (รวมถึงของ
`RoomBatchCreateForm.spec.tsx`, `top-bar.spec.tsx`, `EditInvoiceDialog.spec.tsx`) timeout 5s เป็นครั้งคราว —
ตรวจแล้วว่าเกิดบน baseline ก่อนแก้ด้วย (7 ตัว fail) และผ่านครบเมื่อรัน `app/(dashboard)/settings/rooms` + `server/rooms`
แยก (124/124) — ไม่ได้แก้ในงานนี้
