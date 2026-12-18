# เพิ่มสมาชิกเดิมของ tenant เข้า workspace อื่น

> **สถานะ:** ✅ Implemented (2026-10-03) — เหลือ manual verification + review ของผู้ใช้ก่อน commit — branch `feature/users/add-existing-member` แตกจาก `develop`
> (มีการนับ seat แบบคนไม่ซ้ำจาก phase 2 ส่วนเพิ่ม A และงานแยก schema ครบแล้ว)

## บริบท/ปัญหา

ผู้ใช้พบระหว่าง manual verification ของ phase 2: owner ที่มีหลาย workspace **เพิ่มคนที่เป็นสมาชิกของอีก workspace ใน tenant
เดียวกันไม่ได้** — ขึ้น `อีเมลนี้มีอยู่แล้ว`

Trace:

1. ฟอร์มเชิญที่ `app/(dashboard)/(protected)/users/users-page-client.tsx:80-91` เรียก `userInviteAction`
2. `server/users/infrastructure/actions/userInvite.action.ts` เติม `workSpaceId`/`tenantId` แล้วเรียก `UserInviteUseCase`
3. `server/users/applications/user-invite/userInvite.orchestrator.ts:40-43` — `profileRepository.findByEmail(email)` เจอ profile →
   throw `EmailAlreadyExistsError` ทันที **โดยไม่ดูว่าคนนั้นเป็นสมาชิกของ tenant นี้อยู่แล้วหรือไม่**

นี่เป็นการออกแบบโดยตั้งใจของ `docs/feature/users/user-management.md` (Rule D + Rule L, Non-goals บรรทัด 79: "ไม่ทำ reactivate")
ซึ่งเขียนตอน 1 tenant มี 1 workspace — หลังเปิดให้ tenant มีหลาย workspace ข้อจำกัดนี้บล็อก use case ปกติ จึงเป็น **feature ใหม่** ไม่ใช่บั๊ก

ข้อสังเกตเพิ่มระหว่าง trace (แก้ไปด้วยในรอบนี้เพราะแตะไฟล์เดียวกัน):

- **PII ใน `AuditLog`** — `userInvite.usecase.ts` log `email`/`firstName`/`lastName` ลงทั้ง `after` และ `input` ทั้งตอนสำเร็จและล้มเหลว
  ขัดกติกา "ห้ามใส่ PII ใน log" ของ CLAUDE.md (phase 1)
- **unique ของ `Membership` นับแถวที่ soft-delete ด้วย** — `@@unique([profileId, workspaceId, roleId])` (`prisma/schema/users.prisma:37`)
  ถ้าเพิ่มคนที่เคยถูกลบออกจาก workspace นี้กลับเข้ามาด้วย role เดิม `membership.create` จะชน unique (P2002)

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| คนที่มี membership ที่ live อยู่ใน tenant นี้ (workspace อื่น) | **เพิ่มเข้า workspace นี้ได้** ด้วย role ที่เลือก — ไม่สร้าง auth account ใหม่, ไม่ส่งอีเมลเชิญ (มีรหัสผ่านอยู่แล้ว), ไม่ใช้ชื่อจากฟอร์ม (คงชื่อใน profile เดิม), **ไม่กิน seat เพิ่ม** (`requestedCount: 0`) |
| เป็นสมาชิก live ของ workspace นี้อยู่แล้ว | ปฏิเสธด้วย error ใหม่ `MemberAlreadyInWorkspaceError` (ชัดกว่า "อีเมลนี้มีอยู่แล้ว") |
| อดีตสมาชิกของ tenant นี้ (membership ใน tenant ถูกลบหมด) | **เพิ่มกลับได้** และกิน seat ใหม่ (`requestedCount: 1`) — กลับกติกา Rule L เดิมเฉพาะภายใน tenant เดียวกัน — **ผู้ใช้ยืนยัน (2026-10-03)** |
| อีเมลเป็นของคนที่ไม่เคยมี membership ใน tenant นี้ (tenant อื่น หรือ profile ที่ไม่มี membership เลย) | **ปฏิเสธด้วย `EmailAlreadyExistsError` เหมือนเดิม** — tenant ดึงผู้ใช้ของ tenant อื่นเข้ามาไม่ได้ และไม่เปิดเผยอะไรเพิ่มจากวันนี้ (error เดิม) |
| เคยถูกลบออกจาก workspace นี้ด้วย role เดียวกับที่เลือก | **revive แถวเดิม** (`deletedAt = null`) แทน create — เลี่ยง P2002; ถ้า role ต่างจากแถวที่ถูกลบ → create แถวใหม่ได้เพราะไม่ชน unique |
| ฟอร์ม | คงเดิม (ชื่อ/นามสกุล/อีเมล/role) — เพิ่ม `FormDescription` ใต้ช่องอีเมลบอกว่าถ้าเป็นสมาชิกหอพักอื่นของคุณอยู่แล้ว จะถูกเพิ่มทันทีโดยใช้ชื่อเดิมและไม่ส่งอีเมลเชิญ — ไม่ทำ lookup อีเมลล่วงหน้า (จะเปิดช่องให้ไล่เช็คว่าอีเมลไหนมีบัญชี) |

## แนวทางแก้ไข

### Backend — users

**repository** (`memberShip.repository.ts` + `memberShip.prisma.repository.ts`) — method ใหม่ 2 ตัว:

```ts
// membership ทั้งหมด (รวมที่ soft-delete) ของคนนี้ใน tenant นี้ — จำนวนแถว ≤ จำนวน workspace ของ tenant จึงอ่านทั้งหมดได้
// orchestrator ใช้ตัดสิน: live ใน workspace นี้ / live ใน tenant / เคยอยู่ / ไม่เคยอยู่
listByProfileAndTenant(profileId: string, tenantId: string): Promise<{
    id: string; workspaceId: string; roleId: string; deletedAt: Date | null
}[]>;

// คืนสมาชิกภาพที่ถูก soft-delete (กรณี workspace + role เดิม) — update where {id, deletedAt: {not: null}}
restore(membershipId: string): Promise<void>;
```

**orchestrator** (`userInvite.orchestrator.ts`) — แยกทางตาม profile ที่เจอ:

```ts
const existingProfile = await this.profileRepository.findByEmail(command.email);
if (existingProfile) {
    return this.addExistingPerson(existingProfile.id, workSpaceId, tenantId, command.roleId);
}
// ...flow เชิญคนใหม่เดิมทุกอย่าง (นับ seat → createAccount → profile → membership → invite email)

private async addExistingPerson(profileId, workSpaceId, tenantId, roleId) {
    const memberships = await this.memberShipRepository.listByProfileAndTenant(profileId, tenantId);
    if (memberships.length === 0) throw new EmailAlreadyExistsError();          // คนนอก tenant
    if (memberships.some(m => m.workspaceId === workSpaceId && !m.deletedAt)) {
        throw new MemberAlreadyInWorkspaceError();
    }
    const holdsSeat = memberships.some(m => !m.deletedAt);                      // นับอยู่แล้วใน distinct count
    await this.checkLimit(workSpaceId, tenantId, holdsSeat ? 0 : 1);
    const removed = memberships.find(m => m.workspaceId === workSpaceId && m.roleId === roleId && m.deletedAt);
    if (removed) await this.memberShipRepository.restore(removed.id);
    else await this.profileRepository.assignToMemberShip(profileId, workSpaceId, roleId, tenantId);
    return {id: profileId, existing: true};
}
```

- ย้ายการเช็ค limit เป็น private `assertSeatAvailable(workSpaceId, tenantId, requestedCount)` ใช้ร่วมทั้ง 2 ทาง — **ปรับระหว่าง implement:**
  `findByEmail` ต้องมาก่อนการเช็ค limit (ร่างแรกให้คนใหม่เช็ค limit ก่อนเหมือนเดิม) เพราะคนที่ถือ seat อยู่แล้วต้องขอ `requestedCount: 0` ซึ่งรู้ได้
  หลังหาตัวเท่านั้น — tenant ที่เต็ม limit จึงยังเพิ่มสมาชิกเดิมเข้า workspace อื่นได้ ผลข้างเคียงเดียว: tenant ที่เต็มแล้วกรอกอีเมลของคนนอก
  tenant จะได้ "อีเมลนี้มีอยู่แล้ว" แทน "จำนวนผู้ใช้เต็ม"
- ผลลัพธ์เป็น `{id, existing: boolean}` (คนใหม่ `existing: false`) ให้ audit log แยกได้ว่าเป็นการเพิ่มคนเดิม
- `TenantUserLimitCheckOrchestrator` รับ `requestedCount: 0` ได้อยู่แล้ว — ตรวจ `TenantLimitEvaluationService.evaluate`
  (`server/tenant/domain/services/tenantLimitEvaluation.service.ts`) แล้ว: เช็คสถานะหมดอายุ**ก่อน**จำนวน จึงคืน `TENANT_EXPIRED` แม้
  `requestedCount: 0`, และ `current + 0 > limit` เป็นเท็จเมื่อเต็มพอดี → อนุญาต — ไม่ต้องแก้ tenant แค่เพิ่ม test คุมพฤติกรรมนี้ (Rule F/G)

**errors** (`user.error.ts`) — `MemberAlreadyInWorkspaceError` (`error.users.alreadyInWorkspace`, 400) + key ใน `messages/key/error/user.ts`
และข้อความไทยใน `messages/locales/th/error/user.ts` (`ผู้ใช้นี้เป็นสมาชิกของหอพักนี้อยู่แล้ว`)

**use case** (`userInvite.usecase.ts`) — log แค่ `{roleId, workSpaceId, existing}` + `entityId` (profile id) — ตัด `email`/`firstName`/`lastName`
ออกจาก `after`/`input` ทั้งทางสำเร็จและล้มเหลว (`replay.input` ของ `logError` ก็ตัดเช่นกัน)

### Frontend

- `users-page-client.tsx` — `FormDescription` ใต้ช่องอีเมล — ไม่เปลี่ยน flow/การ refresh (action ยัง `revalidatePath("/users")`)

### เอกสาร

- `docs/feature/users/user-management.md` — Non-goals บรรทัด 79 และ Rule L: หมายเหตุว่าถูกแทนที่ภายใน tenant เดียวกันโดย doc นี้

### นอกขอบเขต

- คนเดียวอยู่หลาย **tenant** (เช่น คนที่ signup เป็นเจ้าของ tenant ตัวเองแล้วถูกชวนเข้า tenant อื่น) — ยังปฏิเสธเหมือนเดิม เป็นเรื่องของ
  โมเดลบัญชี ไม่ใช่ invite
- แจ้งเตือน/อีเมลบอกคนที่ถูกเพิ่มเข้า workspace ใหม่ — ไม่ทำรอบนี้ (manual verification ตรวจว่าเขาสลับเข้า workspace ใหม่ได้)

## Tests

### Business rule tests

`server/users/applications/user-invite/userInvite.orchestrator.spec.ts` (mock repository):

- **Rule A — เพิ่มสมาชิกของ tenant เข้า workspace อื่นได้ โดยไม่สร้างบัญชี/ไม่ส่งอีเมล**
  - `it('adds a member of another workspace in the tenant without creating an account or sending an invite')`
    — มี membership live ใน `ws-2` → `assignToMemberShip(profileId, 'ws-1', roleId, 'tenant-1')`, `createAccount`/`profileRepository.create`/
    `sendInviteEmail` ไม่ถูกเรียก, คืน `{id, existing: true}`
  - `it('keeps the existing profile name and ignores the names in the form')` — `profileRepository.create`/`update` ไม่ถูกเรียก
- **Rule B — คนที่ถือ seat อยู่แล้วไม่กิน seat เพิ่ม** — `it('asks the limit check for zero new seats when the person already holds one')`
  → `checkCanCreateUser` ได้ `requestedCount: 0`
- **Rule C — เป็นสมาชิก live ของ workspace นี้อยู่แล้ว** — `it('rejects a person who is already a live member of this workspace')`
  → `MemberAlreadyInWorkspaceError`, ไม่มี write ใดๆ
- **Rule D — อดีตสมาชิกของ tenant เพิ่มกลับได้และกิน seat ใหม่**
  - `it('re-adds a former member of the tenant and charges a new seat')` → `requestedCount: 1`
  - `it('restores the removed membership when re-added to the same workspace with the same role')` → `restore(id)`, ไม่ `assignToMemberShip`
  - `it('creates a new membership when re-added with a different role than the removed one')`
- **Rule E — คนนอก tenant ยังถูกปฏิเสธ** — `it('still rejects an email whose owner has never been a member of this tenant')`
  → `EmailAlreadyExistsError`, ไม่เช็ค limit, ไม่มี write
- **Rule F — แผนหมดอายุเพิ่มใครไม่ได้ แม้ไม่กิน seat** — `it('rejects adding an existing member when the plan has expired')`
  → limit check คืน `TENANT_EXPIRED` → `UserPlanExpiredError` + ใน `tenantLimitEvaluation.service.spec.ts`:
  `it('reports TENANT_EXPIRED even when zero seats are requested')`
- **Rule G — เต็ม limit แล้วยังเพิ่มคนที่ถือ seat อยู่แล้วได้** — `tenantLimitEvaluation.service.spec.ts`:
  `it('allows zero requested seats when the tenant is exactly at its limit')`
- หมายเหตุ TDD: test ของ service ใน Rule F/G เป็น guard ของพฤติกรรมที่มีอยู่แล้ว จะ **green ตั้งแต่แรก** (ไม่มีโค้ด tenant ต้องแก้) —
  ส่วน Rule F ฝั่ง orchestrator จะ red จนกว่าจะมีทางเพิ่มคนเดิม
- **Rule H — ไม่มี PII ใน AuditLog** — `userInvite.usecase.spec.ts`: `it('logs no email or name on success or failure')`

### Wiring/plumbing tests

- `memberShip.prisma.repository.spec.ts` — `listByProfileAndTenant` query `{where: {profileId, tenantId}}` (ไม่กรอง `deletedAt`) และ map
  field ครบ, `restore` update `{where: {id, deletedAt: {not: null}}, data: {deletedAt: null}}`
- `memberShip.prisma.repository.int-spec.ts` (DB จริง, transaction ที่ rollback) —
  `it('restores a removed membership without hitting the unique constraint')` และ
  `it('lists memberships of the person in this tenant only, including removed ones')`
- flow คนใหม่เดิม: test เดิมทั้งหมดใน `userInvite.orchestrator.spec.ts` ต้องผ่านโดยไม่แก้ assertion (ยกเว้นผลลัพธ์ที่เพิ่ม `existing: false`)

## Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:int` — ไม่มี schema/migration เปลี่ยน
2. Manual (owner ที่มี 2 workspace, A และ B):
   - เชิญอีเมลของสมาชิก A จาก B → สำเร็จ, ไม่มีอีเมลเชิญ, ชื่อเป็นชื่อเดิม, จำนวน seat ไม่เพิ่ม, สมาชิก login แล้วสลับไป B ได้
   - เชิญซ้ำใน B → `ผู้ใช้นี้เป็นสมาชิกของหอพักนี้อยู่แล้ว`
   - ลบคนนั้นออกจาก B แล้วเชิญกลับด้วย role เดิม → สำเร็จ (revive)
   - เชิญอีเมลของคนใน tenant อื่น → `อีเมลนี้มีอยู่แล้ว`
   - `AuditLog` ของ `UserInvite` ไม่มีอีเมล/ชื่อ

## ผลการ implement

ทำครบตามแผน (ปรับ 1 จุด — ลำดับ `findByEmail` ก่อนเช็ค limit ดูหัวข้อ orchestrator ด้านบน):
- users: `MemberAlreadyInWorkspaceError` (`error.users.alreadyInWorkspace` + ข้อความไทย), `listByProfileAndTenant`/`restore` (interface + Prisma —
  `restore` ใช้ `updateMany` + `deletedAt: {not: null}` ไม่ทำอะไรถ้าแถวยัง live), `UserInviteOrchestrator` แยกทาง `addExistingPerson()` +
  `assertSeatAvailable()` คืน `{id, existing}`, `UserInviteUseCase` log แค่ `{roleId, workSpaceId}` + `existing` (ไม่มีอีเมล/ชื่อทั้ง AuditLog
  และ `replay` ของ error log)
- frontend: `FormDescription` ใต้ช่องอีเมลในฟอร์มเชิญ (`users-page-client.tsx`)
- `docs/feature/users/user-management.md` — Non-goal "ไม่ทำ reactivate" และ Rule L หมายเหตุว่าถูกแทนที่ภายใน tenant เดียวกัน
- ไม่มี schema/migration เปลี่ยน

**TDD:** red ก่อนแก้ — orchestrator 9 (Rule A-E + `existing: false`; Rule F ผ่านอยู่แล้วเพราะลำดับเดิมเช็ค limit ก่อน — ยังคุมหลังสลับลำดับ),
repository unit 2 + integration 2 (DB จริงใน transaction ที่ rollback: revive ไม่ชน unique, list เฉพาะ tenant นี้รวมแถวที่ลบ), Rule H 1 → green —
Rule F/G ของ `TenantLimitEvaluationService` เขียวตั้งแต่แรกตามที่แผนระบุ (guard ของพฤติกรรมเดิม)

**ผล:** `tsc --noEmit` 0 error, `pnpm test` 378 files / 2132 tests, `pnpm lint` 0 error (34 warning เท่าเดิม), `pnpm test:int` 39/39,
`pnpm test:e2e` 13 passed, 1 skipped

**ยังเหลือ:** Verification ขั้น 2 (manual) — ผู้ใช้

