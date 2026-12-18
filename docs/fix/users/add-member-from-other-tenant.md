# เพิ่มสมาชิกที่มีบัญชีอยู่แล้วใน tenant อื่น + แจ้งทางอีเมล

> **สถานะ:** ✅ Implemented (2026-10-09) — เหลือ review ของผู้ใช้ก่อน commit + ผู้ใช้รัน `pnpm exec tsx prisma/seed-workspace-switch-all-roles.ts` กับ DB ที่ seed แล้ว — branch `fix/users/add-member-from-other-tenant` แตกจาก `develop`
>
> ที่มา: ผู้ใช้เจอ (2026-10-09) "เพิ่มสมาชิกใหม่ด้วยอีเมลที่อยู่ในระบบแล้วไม่ได้" — ผู้ใช้เลือก (2026-10-09): **เพิ่มทันที + แจ้งทางอีเมล** (ไม่ทำคำเชิญที่ต้องกดยอมรับ)
> ต่อยอด `docs/feature/users/add-existing-member-to-workspace.md`

## บริบท/ปัญหา

- `ErrorLog` (2026-10-08 14:15, `traceId 55f44f4bcd3b`): `UserInviteUseCase.handle` → `error.users.emailAlreadyExists`
- `UserInviteOrchestrator.execute` (`server/users/applications/user-invite/userInvite.orchestrator.ts`) — อีเมลมี `Profile` อยู่แล้ว → `addExistingPerson()`:
  ```ts
  const memberships = await this.memberShipRepository.listByProfileAndTenant(profileId, tenantId);
  // ไม่เคยอยู่ใน tenant นี้ (tenant อื่น/ไม่มี membership) → error เดิม ไม่เปิดเผยอะไรเพิ่ม
  if (memberships.length === 0) throw new EmailAlreadyExistsError();
  ```
  — **ตั้งใจไว้** ตอนทำ add-existing-member: คนที่มีบัญชีแล้วเพิ่มได้เฉพาะถ้าเคยเป็นสมาชิกของ tenant นี้ — คนที่สมัครเอง (ได้ tenant trial ของตัวเอง) หรือทำงานให้หอพัก
  เจ้าอื่นในระบบ จึงเพิ่มไม่ได้เลย ต้องใช้อีเมลอื่น
- คนที่มีบัญชีแล้วถูกเพิ่ม (ทาง re-add ภายใน tenant เดิม) **ไม่มีอีเมลแจ้ง** — อีเมลเชิญที่มีอยู่ (`authAccountRepository.sendInviteEmail`) เป็นลิงก์ตั้งรหัสผ่าน
  สำหรับบัญชีใหม่เท่านั้น ใช้กับคนที่มีรหัสผ่านอยู่แล้วไม่ได้
- ไม่มีทางให้ notification รู้ชื่อหอพัก — `WorkSpacePublicService` (`server/tenant/infrastructure/services/workSpacePublic.service.ts`) ไม่มีเมธอดอ่านชื่อ
- `userInviteAction` ไม่ส่ง `actorId` เข้า command (`server/users/infrastructure/actions/userInvite.action.ts:12-15`) — ไม่รู้ว่าใครเป็นคนเพิ่ม
- users domain ยังไม่มี event bus (`server/users/di/user.container.ts`)
- **เพิ่มได้แล้วก็ยังเข้าไม่ได้:** หน้า `/workspaces` เป็นทางเดียวที่สลับหอพัก และ `WorkSpaceListOrchestrator`
  (`server/tenant/applications/workspace-list/workSpaceList.orchestrator.ts`) แสดงเฉพาะ workspace ของ **tenant ปัจจุบัน**
  (`listByTenantId(currentWorkspace.tenantId)`) — คนที่ถูกเพิ่มจาก tenant อื่น login แล้วตกไปที่ workspace ของ tenant ตัวเอง (membership เก่าสุด) และ
  **ไม่เห็นหอพักใหม่ในรายการเลย** จึงต้องแก้รายการด้วย ไม่งั้น feature นี้ใช้ไม่ได้จริง
- ส่วนที่เหลือรองรับข้าม tenant อยู่แล้ว: `workspaceSwitchAction` ตรวจแค่ membership ของ workspace เป้าหมาย และ `getAuthorizedActionContext` resolve
  `tenantId` (limit, หมดอายุ) ตาม workspace ที่ active

## การตัดสินใจ

| คำถาม | เสนอ |
|---|---|
| คนที่มีบัญชีใน tenant อื่น | **เพิ่มทันที** เข้า workspace นี้ด้วย role ที่เลือก — ใช้ชื่อ/รหัสผ่านเดิมของเขา, ไม่สร้างบัญชีใหม่, ไม่ส่งลิงก์ตั้งรหัสผ่าน |
| seat | คนใหม่ของ tenant นี้ = กิน 1 seat (ตรวจ limit ก่อนเพิ่มเหมือนคนใหม่) — คนที่ถือ seat ใน tenant นี้อยู่แล้วยัง 0 seat เหมือนเดิม |
| แจ้งใคร/เมื่อไหร่ | **อีเมลถึงคนที่ถูกเพิ่ม ทุกครั้งที่เพิ่มคนที่มีบัญชีอยู่แล้ว** (ทั้งคนจาก tenant อื่นและคนที่ re-add ภายใน tenant เดิม — ตอนนี้ทั้งคู่ไม่ได้อีเมลอะไรเลย) — คนใหม่ยังได้อีเมลตั้งรหัสผ่านเหมือนเดิม ไม่ได้อีเมลซ้ำ |
| เนื้อหาอีเมล | "{ชื่อผู้เพิ่ม} เพิ่มคุณเป็น {บทบาท} ของหอพัก {ชื่อหอพัก}" + "เข้าสู่ระบบแล้วเลือกหอพักนี้ที่หน้าพื้นที่ทำงาน" + ลิงก์ `/workspaces` |
| ส่งอย่างไร | domain event `MemberAddedToWorkspaceEvent` (users) → handler ใน `server/notification` (pattern เดียวกับ plan purchase/B5) — อีเมลส่งไม่สำเร็จไม่ทำให้การเพิ่มล้ม |
| ข้อมูลที่ notification ต้องใช้ | ผู้รับ + ชื่อผู้เพิ่ม: `ProfilePublicService.findRecipientByProfileId` (มีแล้ว) — ชื่อหอพัก: method ใหม่ `WorkSpacePublicService.findNameById` (use case อ่านใหม่ใน tenant) |
| ข้อความในฟอร์มเชิญ | เปลี่ยนเป็น "ถ้าอีเมลนี้มีบัญชีในระบบอยู่แล้ว จะถูกเพิ่มเข้าหอพักนี้ทันทีโดยใช้ชื่อเดิม และได้รับอีเมลแจ้ง" |
| ข้อที่ยอมรับ | เจ้าของเพิ่มบัญชีใครก็ได้ที่รู้อีเมลโดยไม่ต้องให้อีกฝ่ายยอมรับ (ผู้ใช้เลือกแล้ว) — ผลคือคนนั้น**ได้สิทธิ์เข้าดูหอพักของเจ้าของ** ไม่ใช่กลับกัน; อีเมลแจ้งทำให้เขารู้ตัว |
| รายการหอพัก (`/workspaces`) | **"หอพักของฉัน"** = ทุก workspace ที่ผู้ใช้มี membership live **ทุก tenant** (เดิม: ทุก workspace ของ tenant ปัจจุบัน) — แยก 2 กลุ่ม: tenant ปัจจุบัน (สร้าง/แก้/ลบตามสิทธิ์เหมือนเดิม) และ **"หอพักอื่นที่คุณเป็นสมาชิก"** (tenant อื่น — สลับได้อย่างเดียว) — owner เป็นสมาชิกทุกหอที่สร้างอยู่แล้ว (`WorkSpaceCreateOrchestrator` → `assignOwner`) จึงเห็นเหมือนเดิม |
| **(เปลี่ยนระหว่าง implement 2026-10-09)** ใครเปิด `/workspaces` ได้ | เดิม `view_workspace` มีแค่ `OWNER` (`prisma/seed.ts:389`) และหน้า `/workspaces` (ทางเดียวที่สลับหอพัก) redirect คนไม่มีสิทธิ์ไป `/access-denied` + เมนูซ่อน → OPERATOR/USER **สลับหอพักไม่ได้เลย** (มีอยู่แล้วภายใน tenant เดียว) และคนที่ถูกเพิ่มข้าม tenant เป็น OPERATOR/USER จะ**สลับเข้าได้แต่สลับกลับหอของตัวเองไม่ได้** (cookie อายุ 1 ปี) — ผู้ใช้เลือก (2026-10-09): **ทุกคนสลับได้** → ให้ `view_workspace` กับ `OPERATOR` และ `USER` ด้วย (ความหมาย = "ดูหอพักของฉันและสลับได้") — `add/change/delete_workspace` ยังเป็นของ OWNER — DB ที่ seed แล้วใช้ `prisma/seed-workspace-switch-all-roles.ts` (ผู้ใช้รัน) |
| `canCreateMore` | นับ workspace ของ tenant ปัจจุบันด้วย `countByTenantId` (รายการไม่เท่ากับ workspace ของ tenant แล้ว) |
| platform admin | ไม่แยกกรณี — ถ้าเพิ่มอีเมลของ platform admin, membership เกิดแต่ login แล้วยังไป `/admin` ตามเดิม (ไม่มีผลเสีย) |

## แนวทางแก้ไข

### users domain

1. `userManagement.dto.ts` — `userInviteSchema.actorProfileId: z.string().optional()` (แบบเดียวกับ role change/remove) — action เติมจาก context
2. `userInvite.action.ts` — `{..., actorId}` จาก `getAuthorizedActionContext` → `actorProfileId`
3. `UserInviteOrchestrator.addExistingPerson` — ตัด `if (memberships.length === 0) throw new EmailAlreadyExistsError()` — `holdsSeat` เป็น false อยู่แล้ว
   (กิน 1 seat) และไม่มี `removedSameRole` → `assignToMemberShip` — หลังเพิ่มสำเร็จ (ทั้ง restore และ assign) publish
   `MemberAddedToWorkspaceEvent(profileId, workSpaceId, roleId, addedByProfileId)` — orchestrator รับ `IEventBus` ทาง constructor
4. `server/users/domain/events/memberAddedToWorkspace.event.ts` (ใหม่)
5. `server/users/di/user.container.ts` — `createEventBus()` + subscribe handler จาก `memberNotificationHandlers()`
6. `EmailAlreadyExistsError` — ไม่มีที่ใช้แล้ว: ลบ class + message key (ถ้าไม่มีที่อื่นอ้าง)

### tenant domain

7. use case อ่าน `workspace-find-name` (`WorkSpaceFindNameOrchestrator`/`UseCase` — `logReadSuccess`, เพิ่มใน `architecture/readUseCaseLogging.spec.ts`)
   + `WorkSpacePublicService.findNameById(workSpaceId): Promise<string | null>` (implements contract ใหม่ของ notification)

8a. **รายการหอพักของฉัน (ทุก tenant):** contract ใหม่ใน tenant `domain/contracts/memberWorkspaces.repository.ts`
   (`listLiveWorkspaceIdsByProfile(profileId): Promise<string[]>`) — implement โดย users: use case อ่าน `membership-list-workspace-ids`
   (`Membership` live ของ profile นั้นทุก tenant) + `ProfilePublicService` (หรือ `MembershipAccessPublicService`) method ใหม่
   — `WorkSpaceListOrchestrator` รับ `actorProfileId` (action เติมจาก context) → id จาก membership live ทุก tenant (รวม workspace ปัจจุบันเสมอ) →
   `IWorkSpaceRepository.findManyByIds` (ใหม่, batch, ตัดที่ถูกลบ) → `IResponseWorkSpaceListItem.otherTenant: boolean` — tenant ปัจจุบันขึ้นก่อน
   — `canCreateMore` = `countByTenantId(tenant ปัจจุบัน)` ผ่าน limit check เดิม
8b. **สิทธิ์:** `prisma/seed.ts` — `RolePermission` `view_workspace` ให้ `OPERATOR`, `USER` + `prisma/seed-workspace-switch-all-roles.ts` (idempotent)

### notification domain

8. contract `server/notification/domain/contracts/workSpaceName.repository.ts`
9. handler `server/notification/applications/member-added/memberAdded.handler.ts` — ผู้รับ/ผู้เพิ่ม/ชื่อหอพัก → อีเมล — ไม่มีผู้รับ → ข้าม — error → `logError` ไม่ throw
10. `notificationHandlers.container.ts` — factory `memberNotificationHandlers()`

### frontend

11. `users-page-client.tsx` — ข้อความใต้ช่องอีเมล (ตาราง)
12. `app/workspaces/workspaces-portal.tsx` — กลุ่ม "หอพักอื่นที่คุณเป็นสมาชิก" (`otherTenant`) แสดงชื่อ + ปุ่มสลับ ไม่มีปุ่มแก้/ลบ

## Tests

### Business rule tests

`userInvite.orchestrator.spec.ts`:

- **Rule A — คนที่มีบัญชีใน tenant อื่นเพิ่มได้** — `it('adds a person whose account belongs to another tenant, with the chosen role')`
- **Rule B — กิน seat และเคารพ limit** — `it('counts a person from another tenant as a new seat')`, `it('refuses when the plan has no seat left, and adds nothing')`
- **Rule C — ไม่แตะบัญชีของเขา** — `it('does not create an account or send a set-password invite to someone who already has one')`
- **Rule D — แจ้งเฉพาะคนที่มีบัญชีอยู่แล้ว** — `it('announces the addition of an existing person (other tenant or re-added)')`,
  `it('does not announce a brand-new account (it gets the set-password invite instead)')`, `it('does not announce when nothing was added')`
- **Rule E — กันซ้ำเหมือนเดิม** — `it('still refuses a person who is already a live member of this workspace')`

`workSpaceList.orchestrator.spec.ts`:

- **Rule H — เข้าหอพักที่ถูกเพิ่มได้จริง** — `it('lists dorms in other tenants where the person is a member, marked so they can only be switched to')`,
  `it('does not list a dorm in another tenant after the membership is removed or the dorm is deleted')`,
  `it('keeps the workspace limit counting only the current tenant')`
- **Rule I — ไม่เห็นหอพักที่ตัวเองไม่ได้เป็นสมาชิก** — `it('lists only dorms the person is a member of, even within the current tenant')`
- **Rule J — สลับกลับได้เสมอ** — `seed.ts`: `OPERATOR` และ `USER` มี `view_workspace` (ตรวจด้วยมือ/สคริปต์ — ไม่มี test ของ seed)

`workspaces-portal.spec.tsx`:

- **Rule H (UI)** — `it('shows other-tenant dorms in their own group with a switch button and no manage buttons')`

`memberAdded.handler.spec.ts`:

- **Rule F — อีเมลบอกว่าใครเพิ่ม เป็นอะไร ที่หอพักไหน** — `it('tells the person who added them, as which role, to which dorm, with a link to the workspaces page')`
- **Rule G — อีเมลล้มไม่ทำให้การเพิ่มล้ม** — `it('does not throw when sending fails')`, `it('skips when the person no longer exists')`

### Wiring/plumbing tests

- action ส่ง `actorProfileId` จาก context (ไม่รับจาก client)
- `WorkSpaceFindNameUseCase` log แบบ read + อยู่ใน `readUseCaseLogging.spec.ts`; `WorkSpacePublicService.findNameById` ผ่าน use case พร้อม audit context
- container ผูก handler กับ event ถูกตัว
- `pnpm lint` (ddd-boundaries) + `architecture/*.spec.ts`

## Verification

1. ไม่มี migration — แต่ DB ที่ seed แล้วต้องรัน `pnpm exec tsx prisma/seed-workspace-switch-all-roles.ts` (ผู้ใช้รัน) ไม่งั้น OPERATOR/USER ยังเปิด `/workspaces` ไม่ได้
2. `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build`, `pnpm test:e2e`
3. Manual: บัญชี A (สมัครเอง มี tenant ของตัวเอง) — เจ้าของหอพัก B เชิญอีเมลของ A → เพิ่มสำเร็จ, A ได้อีเมล "ถูกเพิ่มเข้าหอพัก B" → A login → `/workspaces`
   เห็นหอของตัวเอง + กลุ่ม "หอพักอื่นที่คุณเป็นสมาชิก" มีหอ B → สลับเข้า B ได้ ทำงานตามบทบาทที่ได้ (limit/หมดอายุตาม tenant ของ B) → สลับกลับได้

## ผลการ implement

ทำตามแผน — เพิ่มเติม/ต่างจากแผน:

- **ดีไซน์เปลี่ยนระหว่างทาง (คุยกับผู้ใช้แล้ว):** ข้อ 8a/8b + Rule H/I/J — เจอระหว่าง implement ว่ารายการ `/workspaces` เดิมเป็นทุก workspace ของ tenant
  ปัจจุบันเท่านั้น และ `view_workspace` มีแค่ OWNER → คนที่ถูกเพิ่มข้าม tenant เข้าหอพักที่ถูกเพิ่มไม่ได้/สลับกลับไม่ได้ — ผู้ใช้เลือก "ทุกคนสลับได้"
- **ผลข้างเคียงของ Rule I:** รายการเปลี่ยนจาก "ทุก workspace ของ tenant" เป็น "workspace ที่ตัวเองเป็นสมาชิก" — OWNER เป็นสมาชิกทุกหอที่สร้าง
  (`WorkSpaceCreateOrchestrator` assign membership) จึงเห็นเหมือนเดิม; `canCreateMore` นับ workspace ของ tenant ปัจจุบันด้วย `countByTenantId` แทนความยาวรายการ
- method ของ users ที่ tenant เรียกอยู่บน `MembershipAccessPublicService.listLiveWorkspaceIdsByProfile` (ไม่ใช่ `ProfilePublicService`) — เป็นข้อมูล membership
- การสลับ (`WorkspaceSwitchOrchestrator`) ตรวจแค่ membership ไม่ผูก tenant อยู่แล้ว — ไม่ต้องแก้
- portal: แยกการ์ดเป็น `renderCard(workspace, manageable)` ใช้ร่วม 2 กลุ่ม — ปุ่มแก้/ลบแสดงเฉพาะกลุ่มของ tenant ปัจจุบัน; grid หลักไม่ `flex-1`
  เมื่อมีกลุ่มที่ 2 (ไม่งั้นการ์ดถูกยืดสูง)
- **DB test เพิ่ม:** `server/tenant/infrastructure/prisma/workSpace.prisma.repository.int-spec.ts` (`findManyByIds` ข้าม tenant + ตัดที่ถูกลบ) และ
  `listLiveWorkspaceIdsByProfile` ใน `memberShip.prisma.repository.int-spec.ts`
- **wiring เพิ่ม:** `workspaceList.action.spec.ts` (ส่ง `actorProfileId` จาก context, ยังต้อง `view_workspace`), `user.container.spec.ts` (ผูก handler กับ event)
- ลบ `EmailAlreadyExistsError` + key `error.users.emailAlreadyExists` (th/key) — ไม่มีที่อ้างแล้ว (`SignUpEmailAlreadyExistsError` ของ auth เป็นคนละตัว ไม่แตะ)
- Rule J ไม่มี test (seed) — `prisma/seed.ts` + `prisma/seed-workspace-switch-all-roles.ts` (upsert, คืน `deletedAt: null`)

**TDD:** red ก่อนแก้ — Rule A–E (invite), F–G (handler), H–I (list orchestrator), H (portal), usecase ส่ง query ทั้งก้อน, action ทั้ง 2 ตัว,
`listLiveWorkspaceIdsByProfile` DB test — **ไม่ได้รัน red ก่อน:** spec ของ use case ที่ `pnpm gen:usecase` สร้างพร้อม implementation (find-name,
list-workspace-ids), `user.container.spec.ts` (เขียนพร้อม wiring), DB test ของ `findManyByIds` (เขียนหลัง implement), mock `findManyByIds` ใน spec อื่น
(แก้ตาม tsc), test "ไม่มีกลุ่มหอพักอื่น" ของ portal (ผ่านตั้งแต่แรก — เป็น guard ไม่ใช่ red)

**ผล:** `tsc --noEmit` 0 error, `pnpm lint` 0 error (ไฟล์ที่แก้ 0 warning; ไม่นับ `.claude/worktrees/`), `pnpm test` 433 files / 2386 tests,
`pnpm test:int` 58/58 (รอบแรก 1 ข้อ timeout 5 วินาทีกับ dev DB ระยะไกล — `memberShip` Rule I เดิม ไม่ใช่ assertion — รอบสองผ่านหมด),
`pnpm build` ผ่าน, `pnpm test:e2e` 21 passed / 1 skipped
