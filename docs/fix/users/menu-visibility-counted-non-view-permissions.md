# Fix: Menu ยังโผล่ทั้งที่ลบ permission `view_*` ออกแล้ว (นับ permission อื่นในฟีเจอร์เดียวกันผิด)

> สถานะ: ✅ Implemented (2026-09-11) — ผ่าน `pnpm lint`/`pnpm build`/`pnpm test` ครบ (1053 tests)

## บริบท/ปัญหา (root cause ที่ trace แล้ว)

User พบว่า: ลบ (soft-delete) `RolePermission` แถว `view_room` ของ role หนึ่งออก → เมนู "ห้องพัก" **ยังโผล่อยู่**
ในสิ่งใน sidebar ทั้งที่ควรหายไป (เทียบกับ `view_dashboard` ที่ลบแล้วเมนู Dashboard หายถูกต้อง)

Trace จาก `server/users/infrastructure/prisma/permission.prisma.repository.ts:11-24`
(`findFeatureKeysByRoleId`, เรียกจาก `MenuListOrchestrator` ผ่าน `RolePermissionFindFeatureKeysOrchestrator` —
ดู `docs/feature/tenant/dynamic-menu-by-feature.md`) — query เดิม:

```ts
where: {
    roleId,
    deletedAt: null,
    permission: {featureKey: {not: null}, deletedAt: null}, // ← ไม่ได้กรองว่าต้องเป็น permission "view"
},
```

คืน featureKey ถ้า role มี **permission ใดๆ ก็ได้** (ที่ยังไม่ถูกลบ) ภายใต้ featureKey นั้น ไม่ใช่เฉพาะ
permission ที่แปลว่า "มองเห็นได้" — บังเอิญใช้ได้ถูกกับ `dashboard_management` เพราะมี permission เดียว
(`view_dashboard`) ผูกอยู่ ลบตัวเดียวก็เท่ากับลบ featureKey ออกจากผลลัพธ์ไปด้วย

แต่ `room_management` มี **4 permission** ผูกกับ featureKey เดียวกัน (`view_room`/`add_room`/`change_room`/
`delete_room`, ทั้งหมด grant ให้ role เดียวกันพร้อมกันตอน seed — ดู
`docs/feature/rooms/dynamic-menu-and-permission.md`) — ลบแค่ `view_room` แต่ `add_room`/`change_room`/
`delete_room` ยังไม่ถูกลบ query จึงยังคืน `'room_management'` อยู่ดี เพราะนับ permission อื่นที่เหลือมาด้วย

## แนวทางแก้ไข

`server/users/infrastructure/prisma/permission.prisma.repository.ts` — เพิ่มเงื่อนไข
`key: {startsWith: 'view_'}` เข้า `permission` filter ของ `findFeatureKeysByRoleId` เท่านั้น (ไม่แตะ
`findKeysByRoleId` ที่ใช้สำหรับ permission-aware UI button gating — ตัวนั้นต้องการ permission key ดิบทุกตัว
ไม่ใช่แค่ view) — ใช้ naming convention `view_*` ที่มีอยู่แล้วทุก permission ในระบบ (`view_user`,
`view_dashboard`, `view_room`) แทนการเพิ่ม column ใหม่ในสคีมา (ไม่มีความจำเป็นเพราะ convention สม่ำเสมออยู่แล้ว)

อัปเดต comment บน `IPermissionRepository.findFeatureKeysByRoleId` (`server/users/domain/repositories/permission.repository.ts`)
ให้ระบุ semantics ที่ถูกต้องชัดเจน กัน bug แบบเดียวกันเกิดซ้ำตอนเพิ่ม domain ถัดไป (Meter/Billing/Settings/Staff
ที่จะมีหลาย permission ต่อ featureKey เหมือนกัน)

## Tests

**`server/users/infrastructure/prisma/permission.prisma.repository.spec.ts`**:

- Rule H (ใหม่): `it('queries only view_* permissions when resolving feature keys for menu visibility ...')`
  — ยืนยันว่า query ส่ง `key: {startsWith: 'view_'}}` เข้าไปจริง (regression guard ตรงจุดที่ bug เกิด)
- Rule G เดิม (ทั้ง 2 ข้อ) ยังผ่านเหมือนเดิม — ไม่กระทบ business rule เดิม (dedupe, กรอง null featureKey)

## Verification

1. `pnpm lint` ✅
2. `pnpm build` ✅
3. `pnpm test` ✅ (1053/1053)
4. Manual: ลบ `RolePermission` แถว `view_room` ของ role ออก (คง `add_room`/`change_room`/`delete_room` ไว้) →
   เมนู "ห้องพัก" ต้องหายไปจาก sidebar ของ role นั้น แม้ role จะยังเรียก `roomBatchCreateAction`/
   `roomUpdateAction`/`roomDeleteAction` ได้ตรงๆ อยู่ (permission เหล่านั้นยังไม่ถูกลบ — คนละเรื่องกับ
   menu visibility)
