# Fix: ฟอร์ม `/settings/information` ไม่มีคำอธิบาย (description) — ข้อมูลหอพักไม่ครบในหน้าเดียว

> **สถานะ:** ✅ Implemented (2026-10-01, branch `fix/tenant/workspace-description-in-settings`) — ยังไม่ commit, รอ
> code review + manual — ดู "ผลการ implement" ท้ายไฟล์
>
> ที่มา: ผู้ใช้พบระหว่าง manual verification ของ phase 0 (`docs/fix/architecture/merge-workspaces-into-tenant.md`) —
> `/workspaces` มี name + description แต่ `/settings/information` มี name, โลโก้, ที่อยู่, เบอร์ แต่**ไม่มี description**
> ผู้ใช้ต้องการให้หน้าตั้งค่ามี**ครบทุก field** — ไม่ใช่ regression ของ phase 0 (phase 0 แก้แค่ path ของ import ในไฟล์เหล่านี้)

## บริบท/ปัญหา

### ที่มาของการแยก field (ดีไซน์เดิม)

`docs/feature/workspaces/workspace-management.md` ข้อ 2-3 กำหนดให้ `/workspaces` แก้ได้แค่ name/description และ
logo/address/mobile/phone แก้ผ่าน `/settings/information` — ผลคือ description ไม่มีที่แสดงในหน้าตั้งค่าเลย ผู้ใช้ต้องไปหน้า
`/workspaces` เพื่อแก้คำอธิบายของหอพักที่กำลังใช้อยู่

### description หลุดหาย 6 จุดระหว่าง DB → ฟอร์ม (ทั้งที่ฝั่งอ่านโหลดมาแล้ว)

| # | จุด | สถานะ |
|---|---|---|
| 1 | `WorkSpaceProfileReadOrchestrator` (`server/tenant/applications/workspace-profile-read/workSpaceProfileRead.orchestrator.ts:27`) | คืน `workSpace.toJSON()` — **มี description อยู่แล้วตอน runtime** |
| 2 | `IResponseWorkSpaceProfile` (`server/tenant/applications/dto/workSpace.dto.ts:26-36`) | **ไม่มี** `description` ใน type |
| 3 | `app/(dashboard)/layout.tsx:59-68` + `DashboardWorkSpace` (`components/dashboard/dashboard-profile-context.tsx:16-25`) | map field ทีละตัว — **ตัด description ทิ้ง** |
| 4 | `app/(dashboard)/settings/information/page.tsx` | สร้าง `defaultValues` ไม่มี description |
| 5 | `WorkSpaceProfileUpdateSchema` (`workSpace.dto.ts:4-16`) + `components/workspace/profileForm.tsx` | ไม่มี field description |
| 6 | `WorkSpaceProfileUpdateOrchestrator` → `WorkSpaceEntity.updateProfile()` (`workSpace.entity.ts:138`) | ไม่ตั้งค่า description |

**ปัจจุบันไม่มีข้อมูลหาย:** `updateProfile()` ไม่แตะ description การบันทึกฟอร์มตั้งค่าจึงไม่ลบคำอธิบายเดิม

### ช่องโหว่ที่เกี่ยวข้อง — แก้ที่ `/workspaces` แล้วหน้าตั้งค่า/dashboard ยังเห็นค่าเก่า

`workspace-profile-read` ถูก cache ด้วย `unstable_cache` (tag `workspace-profile:<workSpaceId>`, `revalidate: 300`):
- `workSpaceProfileUpdate.action.ts:16-17` — `revalidatePath("/settings/information")` + `updateTag(...)` ✅
- `workspaceUpdate.action.ts:16` (ฟอร์มของ `/workspaces`) — `revalidatePath("/workspaces")` **อย่างเดียว ไม่ `updateTag`** ❌

ผลวันนี้: เปลี่ยนชื่อที่ `/workspaces` แล้ว sidebar/top bar/หน้าตั้งค่ายังเห็นชื่อเก่านานสูงสุด 5 นาที — เมื่อ description แก้ได้ทั้ง
สองหน้า ปัญหานี้จะเห็นชัดขึ้น

## แนวทางแก้ไข

### Backend — tenant (workspace)

1. **`IResponseWorkSpaceProfile`** — เพิ่ม `description?: string | null`
2. **`WorkSpaceProfileUpdateSchema`** — เพิ่ม `description: z.string().optional().nullable()`
3. **`WorkSpaceEntity.updateProfile()`** — รับ `description` ด้วย ตามแบบ field อื่น (`this.props.description =
   props.description ?? null`) — เป็นฟอร์ม "ข้อมูลหอพักทั้งหมด" ส่งครบทุก field เสมอ (semantics แบบเดียวกับ address/phone)
4. **`WorkSpaceProfileUpdateOrchestrator`** — ส่ง `description: command.description` เข้า `updateProfile()`
5. **`workspaceUpdate.action.ts`** — เพิ่ม `updateTag(\`workspace-profile:${command.id}\`)` (workspace ที่ถูกแก้ ซึ่งอาจไม่ใช่
   workspace ที่ active อยู่) + `revalidatePath("/settings/information")`

**ไม่เปลี่ยน:** `WorkSpaceUpdateOrchestrator` (`/workspaces`) ยังเรียก `updateName`/`updateDescription` แยก ห้ามเรียก
`updateProfile` (Rule I เดิม — กันล้าง logo/address/phone) — ฟอร์ม `/workspaces` คงไว้แค่ name + description (สร้าง/เปลี่ยนชื่อ
อย่างเร็ว)

### Frontend

6. **`DashboardWorkSpace`** + **`app/(dashboard)/layout.tsx`** — เพิ่ม `description`
7. **`app/(dashboard)/settings/information/page.tsx`** — ใส่ `description: workSpace.description ?? ""` ใน `defaultValues`
8. **`components/workspace/profileForm.tsx`** — เพิ่ม field `description` (Textarea) ระหว่างชื่อกับที่อยู่ + label จาก
   `MessageKeyMap` (เพิ่ม key ถ้ายังไม่มี) + `defaultValues` ภายในของฟอร์ม

## Tests

### Business rule tests

**Rule A — บันทึกฟอร์มข้อมูลหอพักต้องบันทึก description ด้วย**
- `workSpaceProfileUpdate.orchestrator.spec.ts` — `it('Rule A: saves the description together with the rest of the
  workspace info')` → entity ที่ส่งเข้า `repository.update` มี description ตามที่ส่งมา

**Rule B — ล้าง description ได้จากหน้าตั้งค่า**
- `it('Rule B: clears the description when the form sends it empty')` — ส่ง `description: null` → entity เป็น `null`
  (ตรงกับ address/phone)

**Rule C — แก้จาก `/workspaces` ต้องไม่ทำให้ field อื่นหาย (Rule I เดิม) และหน้าตั้งค่าเห็นค่าใหม่ทันที**
- `workSpaceUpdate.orchestrator.spec.ts` (เดิม) — ยังผ่าน (ไม่เรียก `updateProfile`)
- `server/tenant/infrastructure/actions/workspaceUpdate.action.spec.ts` (ใหม่) — `it('Rule C: invalidates the cached
  profile of the workspace it edited')` → `updateTag` ถูกเรียกด้วย `workspace-profile:<command.id>`

**Rule D — หน้าตั้งค่าแสดง description ปัจจุบัน**
- `WorkSpaceProfileForm.spec.tsx` (ใหม่, jsdom) — `it('Rule D: shows the current description in the information form')`
- `app/(dashboard)/layout.spec.tsx` (เดิม) — เพิ่ม `it('passes the workspace description into the dashboard profile')`

### Wiring/plumbing tests

- `workSpaceProfileRead.orchestrator.spec.ts` — response มี description
- `tsc --noEmit` — `IResponseWorkSpaceProfile`/`DashboardWorkSpace`/schema ตรงกันทั้งเส้น

## Verification

- `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:e2e`
- Manual: (1) `/settings/information` เห็น description เดิม แก้แล้วบันทึก → reload ยังอยู่ (2) ลบให้ว่างแล้วบันทึก → ว่าง
  (3) แก้ชื่อ/description ที่ `/workspaces` → เปิด `/settings/information` และดู sidebar ทันที เห็นค่าใหม่ (ไม่ต้องรอ 5 นาที)
  (4) แก้ที่ `/workspaces` แล้วโลโก้/ที่อยู่/เบอร์ยังอยู่ครบ

## ผลการ implement

ทำครบ 8 ข้อตามแผน — ต่างจากแผน 1 จุด:

- **label ของ field เขียนตรงในฟอร์ม** (`คำอธิบาย (ไม่บังคับ)`) ไม่ใช่ `MessageKeyMap` — `profileForm.tsx` เขียน label ภาษาไทยตรงทุก
  field อยู่แล้ว จึงทำตามรูปแบบของไฟล์ และใช้ข้อความเดียวกับฟอร์ม `/workspaces` (`manageForm.tsx`) ให้สองหน้าเรียกเหมือนกัน

**ตรวจเพิ่ม (กันลบ description เงียบๆ):** `updateProfile()` ตอนนี้เขียน `description ?? null` — ตรวจแล้วมีผู้เรียกเดียว
(`WorkSpaceProfileUpdateOrchestrator`) และ action นี้มีผู้เรียกฝั่ง frontend เดียว (`profileForm.tsx`) ซึ่งส่ง `...command` ครบทุก
field เสมอ จึงไม่มีทางที่ description ถูกล้างเพราะไม่ได้ส่งมา

**TDD:** spec ใหม่ 5 ข้อ fail ก่อนแก้ (Rule A, B, C, D + layout ส่ง description) → ผ่านหลังแก้ — test "response มี description" ของ
`workSpaceProfileRead.orchestrator.spec.ts` (wiring) ผ่านตั้งแต่ก่อนแก้ตามคาด (runtime คืน `toJSON()` ที่มี description อยู่แล้ว
— เป็น guard)

**ผล:** `pnpm lint` 0 error (34 warning เท่ากับ `develop`), `tsc --noEmit` ผ่าน, `pnpm test` 349 files / 1918+1 tests ผ่าน,
`pnpm test:e2e` 13 passed / 0 failed / 1 skipped (skip เดิมที่ขึ้นกับข้อมูล)

**ยังเหลือ:** manual 4 ข้อในหัวข้อ Verification
