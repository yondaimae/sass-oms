# Room Batch Create — แยกเป็น Step (สร้างห้อง → สถานะ → ราคา → สรุป) + แสดงห้องแยกบรรทัดตามชั้น

> **สถานะ:** ✅ Implemented — user approve แผนพร้อมค่า default ทั้งหมด (Step 2 รายการเดียวจัดกลุ่มตามชั้น, ป้าย "อาคาร X · ชั้น N")

## บริบท/ปัญหา

Feedback จาก user บน `RoomBatchCreateForm.tsx` (ปัจจุบัน 736 บรรทัด, 3 Card ในหน้าเดียว: สร้างห้องพัก / สถานะห้องพัก /
ราคาห้องพัก): อยากเปลี่ยนดีไซน์เป็นแบบแยก step

1. สร้างเลขห้อง
2. ตั้งสถานะห้อง (ว่าง / มีผู้เช่าแล้ว)
3. ตั้งราคา
4. สรุปและบันทึก

และในรายการห้องของ step 2, 3 ให้ขึ้นบรรทัดใหม่เมื่อจบห้องสุดท้ายของแต่ละชั้น
Navigation: ใช้ stepper แสดงชื่อ step (สร้างห้อง → ตั้งสถานะ → ตั้งราคา → สรุป) ไม่ใช่แค่ปุ่ม Next/Back เปล่าๆ

Trace จากโค้ดจริง:

- ทุก section อ่านค่าจาก `useForm` ตัวเดียว (`RoomBatchCreateForm.tsx`) และ step 2/3 ขึ้นกับรายการห้องที่ generate จาก step 1
  (`allGeneratedRooms`) — ลำดับ dependency จึงตรงกับ step ที่ user เสนอ
- chip ห้องทั้งหมดเป็น `flex flex-wrap` แถวเดียวต่อกันหมดทุกอาคาร/ชั้น (`allGeneratedRooms.map`) แม้ `GeneratedRoomName`
  (`server/rooms/domain/services/roomBatchGenerate.service.ts`) จะมี `buildingName`/`floorNumber` อยู่แล้ว — จัดกลุ่มตามชั้นได้
  โดย**ไม่ต้องแก้ backend**
- ไม่มีการตรวจก่อน submit ว่าห้องทุกห้องมีราคา — ตรวจฝั่ง server เท่านั้น (`RoomBatchUnassignedError`,
  `roomBatchCreate.orchestrator.ts`) และถ้า user แก้อาคาร/ชั้นหลังเลือกราคา/สถานะไปแล้ว ชื่อห้องเก่าจะค้างใน
  `priceTiers[].roomNumbers` / `occupiedRoomNumbers` → server reject ด้วย `RoomBatchUnknownRoomNumberError` (bug แฝงที่มีอยู่แล้ว
  วันนี้ wizard ต้องจัดการให้ดีขึ้น)
- `roomBatchCreateAction` / `RoomBatchCreateCommand` / orchestrator **ไม่ต้องแก้** — command เดิมทุกประการ

## ดีไซน์ที่ตกลง / ที่ตั้งเป็นค่า default (ต้อง user ยืนยัน)

| หัวข้อ | ตัดสินใจ | สถานะ |
|---|---|---|
| Navigation | Stepper ที่หัวฟอร์มแสดง 4 step (มีเลข+ชื่อ, สถานะ current/done/upcoming) คลิก step ที่ทำเสร็จแล้วเพื่อย้อนกลับได้, คลิกไปข้างหน้าได้เฉพาะเมื่อ step ก่อนหน้าทั้งหมดผ่าน validation — ปุ่มล่างยังมี "ย้อนกลับ" และ "ถัดไป: <ชื่อ step ถัดไป>" | user เลือกแล้ว |
| Step 2 layout | รายการเดียวจัดกลุ่มตามชั้น กดชิปเพื่อสลับ ว่าง ⇄ มีผู้เช่า (มีผู้เช่า = สีเหลือง) แทน 2 กล่องเดิม — เพื่อไม่ให้ชั้นเดียวกันถูกแยกไปอยู่ 2 กล่อง; คงปุ่ม "เลือกทั้งหมด/ล้างที่เลือก" และตัวนับ | user approve แผน |
| ป้ายชั้น | หัวแถวแต่ละชั้นมีป้ายเล็ก เช่น "อาคาร A · ชั้น 1" เพื่อให้การขึ้นบรรทัดใหม่มีความหมาย | user approve แผน |
| Step 3 | คงโครงเดิม (แต่ละเรทราคามีรายการห้องครบเป็นของตัวเอง) เปลี่ยนแค่จัดกลุ่มตามชั้น | ตั้งเป็น default |
| "เลือกทั้งชั้น" | ไม่ทำในรอบนี้ (เก็บเป็น follow-up) | ตั้งเป็น default |
| หลัง save สำเร็จ | พฤติกรรมเดิม (`onSuccess` → `router.refresh()`) ไม่เปลี่ยน | ตั้งเป็น default |

## แนวทางแก้ไข

### Backend

ไม่มี — ไม่แตะ `server/rooms/**` (DTO, service, orchestrator, action คงเดิมทั้งหมด)

### Frontend — แยกไฟล์ใน `app/(dashboard)/settings/rooms/components/`

```
RoomBatchCreateForm.tsx      # container: useForm ตัวเดียว, currentStep, prune/validation gate, submit (แค่ step 4)
RoomBatchStepper.tsx         # หัว stepper 4 step
RoomBatchRoomsStep.tsx       # step 1: อาคาร/ชั้น/รูปแบบ/ยกเว้นเลขห้อง (ย้ายของเดิมมาทั้งก้อน)
RoomBatchStatusStep.tsx      # step 2
RoomBatchPriceStep.tsx       # step 3
RoomBatchSummaryStep.tsx     # step 4: สรุป + ปุ่มบันทึก
roomBatchForm.shared.ts      # schema, types, resolveExclusions, groupRoomsByFloor, pruneSelections, ค่าสีอาคาร
```

**Pure functions ใน `roomBatchForm.shared.ts`** (unit test ได้โดยไม่ต้อง render):

```ts
// จัดกลุ่มห้องตามอาคาร+ชั้น คงลำดับที่ generate
export const groupRoomsByFloor = (rooms: GeneratedRoomName[]) =>
    Array<{ buildingName: string; floorNumber: number; rooms: GeneratedRoomName[] }>;

// ตัดชื่อห้องที่ไม่มีอยู่ในรายการที่ generate ตอนนี้ออกจาก priceTiers และ occupiedRoomNumbers
export const pruneSelections = (values, generatedNames: Set<string>) => values';

// ห้องที่ยังไม่มีราคา / ถูกจับ >1 เรท (ใช้ gate step 3 → 4)
export const findUnpricedRooms = (priceTiers, generatedNames) => string[];
```

**State/Flow ใน container:**

- `currentStep: 1 | 2 | 3 | 4` เป็น `useState` ใน container — ทุก step ใช้ `useForm` ตัวเดียว (ค่าคงอยู่ข้าม step เพราะ RHF
  ไม่ unregister field ตอน unmount)
- `useEffect` keyed ด้วยรายชื่อห้องที่ generate (join เป็น string) เรียก `pruneSelections` แล้ว `setValue` ทันทีที่ชื่อห้องเปลี่ยน
  (แก้ bug แฝง "ชื่อห้องเก่าค้างในราคา/สถานะ" และทำให้ห้องใหม่ที่เพิ่มมาเห็นเป็น "ยังไม่มีราคา")
- Gate การไป step ถัดไป (ปุ่ม "ถัดไป" disabled + ข้อความบอกเหตุผล; stepper คลิกข้ามไม่ได้):
    - step 1 → 2: ต้องมีห้องที่ generate ได้ ≥ 1 ห้อง และ `generate()` ไม่ throw (ชื่อไม่ชน) + ชื่ออาคารไม่ว่าง
    - step 2 → 3: ผ่านเสมอ (default ว่างทั้งหมด)
    - step 3 → 4: ทุกเรทมี `baseRent > 0` และห้องทุกห้องอยู่ในเรทเดียวพอดี (`findUnpricedRooms` ว่าง) — แสดง "เหลือ N ห้องที่ยังไม่ได้เลือกราคา"
- Submit: `<form onSubmit>` render ปุ่ม `type="submit"` เฉพาะ step 4 และ handler ตรวจ `currentStep === 4` ซ้ำอีกชั้น (กัน Enter
  ใน input ของ step 1–3 ส่งฟอร์มก่อนเวลา) — สร้าง `RoomBatchCreateCommand` ผ่าน `resolveExclusions` เหมือนเดิมทุกประการ
- เปลี่ยน step แล้ว scroll ขึ้นบนสุดของฟอร์ม

**Step 2/3 — จัดกลุ่มตามชั้น:** render `groupRoomsByFloor(allGeneratedRooms)` เป็นแถวต่อชั้น (`flex flex-wrap` ภายในแถว) มีป้าย
"อาคาร X · ชั้น N" นำหน้า; จุดสีอาคารบนชิปคงเดิม; `aria-label`/ชื่อปุ่มของชิปคงเดิม (test เดิมหาชิปด้วยชื่อห้องอยู่)

**Step 4 — Summary (อ่านอย่างเดียว):** จำนวนห้องรวม, จำนวนห้องต่ออาคาร/ชั้น, รูปแบบชื่อและเลขที่ยกเว้น (ตามโหมดที่ active), จำนวนห้อง
ว่าง/มีผู้เช่า, ตารางเรทราคา (เรท × จำนวนห้อง), ปุ่ม "แก้ไข" ต่อ section กระโดดกลับไป step นั้น, ปุ่ม "สร้างห้องพัก" (มี loading
state เดิม: `isLoading` → disable ทั้ง fieldset)

**ที่ไม่เปลี่ยน:** ข้อความ UI hardcode ภาษาไทยเหมือนเดิม, `useFormAction`/`onSuccess`, `page.tsx`, permission (`view_setting`/
`add_room`), ไม่มี Feature/Menu/Permission ใหม่ (เป็นการปรับ UI ของหน้าเดิม)

## Tests

### Business rule tests (ออกแบบก่อน)

`roomBatchForm.shared.spec.ts` (pure)

- **Rule A — จัดกลุ่มตามชั้น:** `it('groups generated rooms by building and floor, keeping generation order')`
- **Rule B — ตัดค่าค้าง:** `it('prunes price-tier and occupied room names that are no longer generated')` และ
  `it('keeps names that are still generated untouched')`
- **Rule C — ห้องที่ยังไม่มีราคา:** `it('reports rooms that are in no price tier')` และ `it('reports rooms claimed by more than one tier')`

`RoomBatchCreateForm.spec.tsx` (component, ใช้ helper `goToStep(n)`)

- **Rule D — gate step 1:** `it('does not advance from step 1 when the generated names collide')`
- **Rule E — gate step 3:** `it('blocks moving to the summary until every room has exactly one price and every rate is positive')` และ
  `it('shows how many rooms still have no price')`
- **Rule F — ห้องใหม่หลังย้อนกลับ:** `it('treats rooms added after going back to step 1 as unpriced again')`
- **Rule G — ค่าค้างไม่ถูกส่ง:** `it('does not submit room names removed in step 1 after they were assigned a price or status')`
- **Rule H — submit เฉพาะสรุป:** `it('does not call the create action when Enter is pressed inside steps 1-3')` และ
  `it('submits the same command shape as before from the summary step')`
- **Rule I — ขึ้นบรรทัดใหม่ต่อชั้น:** `it('renders each floor of each building as its own row in the status and price steps')`
- **Rule J — สรุปตรงกับที่กรอก:** `it('shows total rooms, occupied/vacant counts and each price tier in the summary')` และ
  `it('jumps back to the matching step from a summary edit link')`
- **Rule K — stepper:** `it('lets the user click back to a completed step but not jump ahead past an invalid step')`

### Wiring/plumbing tests

- happy path 4 step (สร้างห้อง → ตั้งสถานะ → ตั้งราคา → สรุป → บันทึก) ได้ command เท่ากับ test เดิม
  (`excludedLocalSeqNumbers`, `buildings[].floors[].excludedLocalSeqNumbers`, `priceTiers`, `occupiedRoomNumbers`)
- test เดิมของฟอร์ม (exclusion mode, chip toggle, สีอาคาร ฯลฯ) ย้ายไปเรียก `goToStep` ก่อน — ไม่เปลี่ยนสิ่งที่ยืนยัน
- แต่ละ step component มี spec เล็กๆ ของตัวเอง (render ตาม props/callback) ตามที่แยกไฟล์

### ลำดับ TDD

`roomBatchForm.shared.spec.ts` (red) → `roomBatchForm.shared.ts` (green) → ย้ายโค้ดเดิมเข้า step components โดยให้ spec เดิมที่ปรับด้วย
`goToStep` ยังเขียว (refactor ก่อนเพิ่มพฤติกรรม) → เขียน spec Rule D–K (red) → เพิ่ม stepper/gate/summary (green)

## Verification

- `pnpm lint`
- `pnpm build` (หรือ `tsc --noEmit`)
- `pnpm test` (สังเกต: jsdom test หนักบางตัว timeout 5s เมื่อรันทั้ง repo พร้อมกัน ไม่เกี่ยวกับงานนี้ — รัน
  `app/(dashboard)/settings/rooms` แยกเพื่อยืนยัน)
- Manual (`/settings/rooms`): ไล่ 4 step ด้วยเคสทุกห้องราคาเดียว/ว่าง → สรุป → บันทึก; ย้อนกลับ step 1 เพิ่มชั้นแล้วดูว่า step 3
  บล็อกด้วย "เหลือ N ห้อง"; ลดชั้นแล้วห้องที่หายไม่ค้างในราคา; ทดสอบหลายอาคาร/หลายชั้นดูการขึ้นบรรทัดใหม่ต่อชั้นทั้ง desktop และ
  mobile; กด Enter ใน step 1 ต้องไม่บันทึก

## ผลการ Implement

ทำตามแผน มีจุดที่ต่างจากแผนเล็กน้อยดังนี้:

- **ปุ่มบันทึกอยู่ใน footer ของ container** (ปุ่ม `type="submit"` แสดงเฉพาะ step 4) ไม่ได้อยู่ในตัว `RoomBatchSummaryStep` —
  footer เดียวกันถือปุ่ม "ย้อนกลับ" / "ถัดไป: <ชื่อ step>" / "สร้างห้องพัก" ทำให้ตำแหน่งปุ่มคงที่ทุก step
- **เพิ่ม `RoomBatchFloorRows.tsx`** — component ร่วมแสดงห้องแยกแถวต่อชั้น (`role="group"` + ป้ายชื่ออาคาร/ชั้น) ใช้ทั้ง step สถานะและราคา
- **Gate คำนวณใหม่ทุก render ไม่ใช้ `useMemo`** — ราคา (`baseRent`) ผูกกับ `<Input>` ผ่าน `form.register` ซึ่งแก้ค่าใน form state
  แบบ in-place ทำให้ array `priceTiers` อ้างอิงเดิม memo จึงค้างค่าเก่า (พบตอนเขียน test Rule E) ต้นทุนการคำนวณต่ำ
- **แก้ bug แฝงเดิม:** ช่อง "ชื่ออาคาร" เคยผูกด้วย `form.register` ทำให้เปลี่ยนชื่ออาคารแล้วตัวอย่างเลขห้อง/รายการห้องไม่อัปเดต
  (ปัญหา reference เดียวกัน) — เปลี่ยนเป็น controlled input ที่ `setValue` array ใหม่ (`updateBuildingName`) พร้อม test
  `updates the preview example numbers when a building name is renamed`
- **แก้ bug หลัง user ทดสอบจริง (คลิก "ถัดไป: สรุป" แล้วบันทึกทันที ข้าม step สรุป):** ปุ่ม "ถัดไป" (`type="button"`) กับปุ่มบันทึก
  (`type="submit"`) เป็น `<Button>` ตำแหน่งเดียวกันใน conditional เดียว React จึง reuse DOM node เดิมแล้วแค่เปลี่ยน `type`
  เป็น `submit` — ในเบราว์เซอร์จริง React flush state (microtask) ก่อน default action ของคลิก ปุ่มที่เพิ่งกลายเป็น submit
  เลยส่งฟอร์มจากคลิกเดิม (jsdom เลียนลำดับนี้ไม่ได้ test เดิมจึงไม่เจอ) แก้โดยใส่ `key` แยก (`next-step` / `submit-create`)
  ให้ React ถอดปุ่มเก่าแล้วสร้างปุ่มบันทึกใหม่ พร้อม test Rule L ที่ตรวจ invariant: ปุ่มที่ถูกคลิกต้องหลุดจาก DOM และปุ่มบันทึก
  ต้องเป็นคนละ node — **ควรลองคลิกจริงในเบราว์เซอร์ยืนยันอีกรอบ**
- Gate step 1 ใช้ `generate()` ทุกอาคารพร้อมกัน (เหมือน backend) จึงจับชื่อห้องชนกัน **ข้ามอาคาร** ได้ก่อน submit
  (preview ต่ออาคารจับได้แค่ในอาคารเดียว)
- ไม่เปลี่ยน backend, ไม่เพิ่ม Feature/Permission/Menu

**ไฟล์ใหม่ใน `app/(dashboard)/settings/rooms/components/`:** `roomBatchForm.shared.ts` (+`.spec.ts`), `RoomBatchStepper.tsx`,
`RoomBatchRoomsStep.tsx`, `RoomBatchStatusStep.tsx`, `RoomBatchPriceStep.tsx`, `RoomBatchSummaryStep.tsx`,
`RoomBatchFloorRows.tsx` — `RoomBatchCreateForm.tsx` เหลือเป็น container (state, gate, prune, submit)

**Tests ที่เขียน:** `roomBatchForm.shared.spec.ts` (Rule A–C + resolveExclusions, 11 เคส) และ `RoomBatchCreateForm.spec.tsx` ปรับใหม่
ทั้งไฟล์ (Rule D–K + test เดิมย้ายไปเดินผ่าน step ด้วย helper) — `app/(dashboard)/settings/rooms` + `server/rooms` ผ่าน 152/152

**Verification ที่รันแล้ว:** `eslint` (settings/rooms, server/rooms) ผ่าน, `tsc --noEmit` ไม่มี error ในไฟล์ที่แก้, `pnpm build` ผ่าน
ยังไม่ได้ทำ manual verification ในเบราว์เซอร์ตามหัวข้อด้านบน
