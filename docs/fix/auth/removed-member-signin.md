# ผู้ใช้ที่ถูกลบออกจากหอพักแล้ว login เจอ "Authorize failed error.auth.memberShipNotFound"

> **สถานะ:** ✅ Implemented (2026-11-03) + addendum ออกจากระบบจาก `/no-workspace` (2026-11-03) — เหลือ manual verification + review ของผู้ใช้ก่อน commit

## บริบท/ปัญหา

ขั้นตอนที่เจอ: owner เพิ่มผู้ใช้ใหม่เข้า workspace → ผู้ใช้ login ได้ → owner ลบผู้ใช้ออก → ผู้ใช้ login อีกครั้ง → เจอหน้า
"เกิดข้อผิดพลาดในการโหลดข้อมูล" และ log `Authorize failed error.auth.memberShipNotFound`

Trace จากโค้ด:

1. **ลบผู้ใช้ = soft-delete membership อย่างเดียว** — `UserRemoveOrchestrator`
   (`server/users/applications/user-remove/userRemove.orchestrator.ts:34`) เรียก `memberShipRepository.softDelete()` — บัญชี
   Supabase Auth และ `Profile` ยังอยู่ (ตั้งใจ: คนเดียวกันอาจเป็นสมาชิก workspace อื่น หรือถูกเชิญกลับ — `UserInviteOrchestrator.addExistingPerson`
   `restore()` แถวเดิม `server/users/applications/user-invite/userInvite.orchestrator.ts:83-88`)
2. **Sign-in ตรวจแค่อีเมล/รหัสผ่าน** — `SignInEmailOrchestrator.execute`
   (`server/auth/applications/signin-email/signInEmail.orchestrator.ts:26`) เรียก `signInByEmail` เท่านั้น ไม่ดู membership → สำเร็จ
   → หน้า signin `router.push("/")` (`app/signin/page.tsx:47`)
3. **Layout ของ dashboard authorize แล้วพัง** — `app/(dashboard)/layout.tsx` เรียก action 6 ตัวพร้อมกัน ทุกตัวผ่าน
   `getAuthorizedActionContext` (`server/share/libs/actionContext.ts:16`) → `AuthorizeOrchestrator.execute` —
   `findFirst(profile.id)` กรอง `deletedAt: null` (`server/users/infrastructure/memberShip.prisma.repository.ts:35-41`) จึงได้
   `null` → `throw new MemberShipNotFound()` (`server/auth/applications/authorize/authorize.orchestrator.ts:41-43`)
4. `AuthorizeUseCase.handle` `logError(... 'Authorize failed' ...)` (`authorize.usecase.ts:17`) — **6 แถวต่อการเปิดหน้า 1 ครั้ง**
5. Layout เห็น `isResponseError(profileRes)` → แสดงหน้า error ทั่วไป + ปุ่ม "ลองใหม่" ที่ลิงก์ไป `/` (`app/(dashboard)/layout.tsx:31-51`)
   → **วนกลับหน้าเดิม ไม่มีทาง sign out** ผู้ใช้ติดอยู่จนกว่า session หมดอายุ/ล้าง cookie เอง

**Root cause:** "login อยู่แต่ไม่เหลือ workspace" เป็นสถานะทางธุรกิจที่คาดไว้ (business rule A9 — `docs/business-rules.md:30`) แต่ไม่มีที่ไหนรองรับ —
sign-in ปล่อยผ่าน และ layout ถือเป็นข้อมูลพัง

**เรื่อง log (ตรวจแล้ว ไม่ต้องแก้):** `buildErrorMeta` (`server/logger/errorMeta.ts:16`) ตั้ง `isExpected = true` ให้ทุก `DomainError` อยู่แล้ว
— `MemberShipNotFound` extends `DomainError` (`server/auth/domain/errors/auth.error.ts:111`) จึงถูกนับเป็น "error ที่คาดไว้แล้ว" ในอีเมลสรุป
ไม่ใช่ "ที่ระบบไม่ได้จัดการ" — งานนี้แค่ล็อกพฤติกรรมนี้ไว้ด้วย guard test (Rule C) และจำนวนแถวจะลดลงเองเพราะผู้ใช้ไม่เข้า dashboard อีก

## แนวทางแก้ไข

### Backend — auth

1. **Error ใหม่** `server/auth/domain/errors/auth.error.ts`:
   ```ts
   // บัญชีถูกต้องแต่ไม่เหลือ membership ที่ใช้งานได้ (ถูกลบออกจากทุกหอพัก) — สถานการณ์ที่คาดไว้
   export class NoWorkspaceMembershipError extends DomainError {
       readonly code = 'error.auth.noWorkspaceMembership';
       constructor() { super('error.auth.noWorkspaceMembership', 403); }
   }
   ```
   แยกจาก `MemberShipNotFound` เพราะข้อความต่างกัน ("ไม่ได้เป็นสมาชิกของหอพัก**นี้**" ใช้กับ workspace switch/authorize ต่อไปตามเดิม)
   + message key `messages/key/error/auth.ts` และ `messages/locales/th/error/auth.ts`:
   `noWorkspaceMembership: 'บัญชีนี้ไม่ได้เป็นสมาชิกของหอพักใดแล้ว กรุณาติดต่อเจ้าของหอพัก'`
2. **`SignInEmailOrchestrator`** รับ `Pick<IMemberShipRepository, 'findFirst'>` (contract เดิมของ auth
   `server/auth/domain/contracts/memberShip.repository.ts` — แบบเดียวกับ `VerifyEmailOrchestrator`) ผ่าน constructor:
   ```ts
   const user = await this.authRepository.signInByEmail(command.email, command.password);
   if (!user) { /* record attempt + UnauthorizedError เหมือนเดิม */ }

   // รหัสผ่านถูก → ล้าง counter เหมือนเดิม (ไม่ใช่การเดารหัส ไม่นับเป็น attempt ล้มเหลว)
   await this.authAttemptRepository.clear(scope, key).catch(() => undefined);

   // Profile.id = auth user id — ไม่เหลือ membership ที่ใช้งานได้ → ถอน session ที่เพิ่งได้ ไม่ให้เข้า dashboard
   const membership = await this.memberShipRepository.findFirst(user.id);
   if (!membership) {
       await this.authRepository.signOut().catch(() => false); // best-effort — ถ้าพัง layout ยังมีทางออกข้อ 4
       throw new NoWorkspaceMembershipError();
   }
   ```
3. **`server/auth/di/auth.container.ts`** — inject `membershipAccessPublicService()` (Public Service ที่มีอยู่แล้ว ใช้กับ verify-email/authorize)
   เข้า `SignInEmailOrchestrator` — ไม่มี UseCase/Public Service ใหม่ฝั่ง users (`findFirst` มี UseCase แล้ว)
   - `signInEmailAction` ยังไม่ผ่าน `getAuthorizedActionContext` (ยังไม่ login) — `getAuditContext()` คืนแค่ `traceId` จาก `withTrace` ซึ่งพอสำหรับ
     debug log ของ read

### Frontend

4. **หน้า `/no-workspace`** — `app/no-workspace/page.tsx` (Server Component, อยู่นอก `app/(dashboard)/` แบบเดียวกับ `/access-denied` —
   ไม่มี Sidebar/TopBar และไม่เรียก action ที่ต้อง authorize) แสดง:
   - หัวข้อ "บัญชีนี้ไม่ได้เป็นสมาชิกของหอพักใดแล้ว" + "กรุณาติดต่อเจ้าของหอพักเพื่อขอเข้าใช้งานอีกครั้ง"
   - ปุ่ม **ออกจากระบบ** — `app/no-workspace/sign-out-button.tsx` (`"use client"`) เรียก `signOutAction()` แล้ว `router.push("/signin")`
     (pattern เดียวกับ `handleSignOut` ใน `app/workspaces/workspaces-portal.tsx`)
   - proxy (`proxy.ts`) auth-gate route นี้อยู่แล้ว (default-deny) — ไม่ต้องแก้
5. **`app/(dashboard)/layout.tsx`** — ก่อนแสดงหน้า error ทั่วไป: ถ้า `profileRes`/`workSpaceRes` เป็น error ที่
   `code === 'error.auth.memberShipNotFound'` → `redirect("/no-workspace")` — ครอบกรณีที่ถูกลบออก**ระหว่าง**ที่ login อยู่ (sign-in check ข้อ 2
   ไม่ทันจับ) และกรณี `signOut()` ในข้อ 2 ล้มเหลว — error อื่นยังแสดงหน้า error เดิม
6. **`app/signin/page.tsx`** — ไม่ต้องแก้: `useFormAction` toast `t(response.message)` ของ `NoWorkspaceMembershipError` ให้อยู่แล้ว

### ไม่ทำในงานนี้

- หน้า `/workspaces` ของผู้ใช้ที่ไม่เหลือ workspace: `permissionListAction` error → `redirect("/access-denied")` — ไปถึงได้เฉพาะพิมพ์ URL เอง
  ไม่วนลูป ยอมรับไว้
- ปุ่ม "สร้างหอพักของตัวเอง" บนหน้า `/no-workspace` → **AL-18** ใน `docs/backlog/backlog.md`

## Tests

### Business rule tests

`server/auth/applications/signin-email/signInEmail.orchestrator.spec.ts`:

- **Rule A — คนที่ไม่เหลือหอพักใดเลยเข้าระบบไม่ได้**
  - `it('rejects sign-in for a user with no remaining workspace membership')` — `findFirst` คืน `null` → reject `NoWorkspaceMembershipError`
  - `it('revokes the new session when the user has no workspace left')` — เรียก `authRepository.signOut()`
  - `it('does not count a no-workspace rejection as a failed password attempt')` — `authAttemptRepository.record` ไม่ถูกเรียก (รหัสผ่านถูก
    ไม่ควรทำให้โดน rate limit)
- **Rule B — ถูกลบจากหอหนึ่งแต่ยังอยู่อีกหอ เข้าระบบได้ตามปกติ**
  - `it('signs in a user who was removed from one workspace but still belongs to another')` — `findFirst` คืน membership → resolve,
    ไม่เรียก `signOut()`
- **Rule D — ถูกลบแล้วถูกเชิญกลับ เข้าระบบได้ตามปกติ**
  - orchestrator: `it('signs in a removed user again once an owner has invited them back')` — `findFirst` คืน membership ที่ restore แล้ว → resolve
  - `server/users/infrastructure/memberShip.prisma.repository.int-spec.ts` (DB dev, rollback):
    `it('Rule D: finds a membership again after it is removed and restored')` — สร้าง membership → `softDelete` → `findFirst` = `null` →
    `restore` → `findFirst` คืน workspace เดิม (ล็อกว่า re-invite ผ่าน `restore()` ทำให้ guard ของ sign-in มองเห็นจริง)

`server/logger/errorMeta.spec.ts`:

- **Rule C — "ไม่เหลือหอพัก" เป็น error ที่คาดไว้ ไม่ใช่ bug** (guard — คาดว่าผ่านตั้งแต่แรก)
  - `it('classifies a missing membership as expected')` — `buildErrorMeta(new MemberShipNotFound())` → `isExpected: true`
  - `it('classifies a sign-in without any workspace as expected')` — `buildErrorMeta(new NoWorkspaceMembershipError())` → `isExpected: true`

### Wiring/plumbing tests

- `server/auth/domain/errors/auth.error.spec.ts` — `NoWorkspaceMembershipError` มี `code`/`statusCode` (403) ถูก และ key อยู่ใน `MessageKeyMap`
- `signInEmail.orchestrator.spec.ts` — ส่ง `user.id` ที่ได้จาก `signInByEmail` เข้า `findFirst`; ข้อเดิมทั้งหมด (rate limit Rule F/G/H) ยังผ่าน
  หลังเพิ่ม dependency
- `app/(dashboard)/layout.spec.tsx` — `profileReadAction` คืน error `error.auth.memberShipNotFound` → `redirect("/no-workspace")`; error อื่น
  ยังแสดงหน้า error เดิม (ไม่ redirect)
- `app/no-workspace/sign-out-button.spec.tsx` — กดปุ่ม → เรียก `signOutAction` แล้ว `router.push("/signin")`

## Verification

1. `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build` — ไม่มี migration/schema
2. Manual (dev):
   - owner เพิ่มผู้ใช้ใหม่ → ผู้ใช้ตั้งรหัสผ่านและ login ได้
   - owner ลบผู้ใช้ → ผู้ใช้ login → toast "บัญชีนี้ไม่ได้เป็นสมาชิกของหอพักใดแล้ว…" อยู่หน้า signin, ไม่มี session ค้าง (เปิด `/` แล้วเด้งไป `/signin`)
   - ลบผู้ใช้ขณะที่เขา login อยู่อีก browser → refresh → ไป `/no-workspace` → กดออกจากระบบ → `/signin`
   - owner เชิญผู้ใช้คนเดิมกลับ → login ได้ เข้า dashboard ปกติ (Rule D)
   - ผู้ใช้ที่อยู่ 2 หอ ถูกลบจาก 1 หอ → login ได้ เข้าหอที่เหลือ (Rule B)
3. ErrorLog: ไม่มี `Authorize failed` ×6 จากผู้ใช้ที่ถูกลบตอน login อีก

## ผลการ implement

ทำตามแผน — ต่างจากแผน/รายละเอียดเพิ่ม:

- error key ของ `MessageKeyMap` อยู่แบบ flat (`MessageKeyMap.error.noWorkspaceMembership`, `MessageKeyMap.error.memberShipNotFound`) ไม่ได้ซ้อนใต้ `auth`
  — layout เทียบ `res.code` กับ `MessageKeyMap.error.memberShipNotFound`
- เพิ่ม Rule A ข้อ `it('Rule A: still rejects when revoking the session fails')` — `signOut()` throw ก็ยังได้ `NoWorkspaceMembershipError`
- wiring เพิ่ม: `it('does not look up memberships when the password is wrong')`
- หน้า `/no-workspace`: `app/no-workspace/page.tsx` + `app/no-workspace/sign-out-button.tsx` (+ spec)

**TDD:** red ก่อนแก้ — Rule A (4 ข้อ), Rule C ข้อ `NoWorkspaceMembershipError`, wiring ของ error/message key, layout redirect 2 ข้อ, ปุ่มออกจากระบบ —
**ผ่านตั้งแต่แรก (guard):** Rule B, Rule D (orchestrator + int-spec), Rule C ข้อ `MemberShipNotFound`, layout "error อื่นยังแสดงหน้า error เดิม"

**Quality gates (2026-11-03):** `pnpm lint` ✅, `pnpm exec tsc --noEmit` ✅, `pnpm test` ✅ (3237), `pnpm test:int` ✅ (127), `pnpm build` ✅ —
E2E ไม่ได้รัน (ไม่มี E2E ของ flow ลบ/เชิญสมาชิก — ใช้ manual verification ข้อ 2)

## Addendum (2026-11-03): ออกจากระบบจากหน้า `/no-workspace` ไม่ได้

**อาการ:** ผู้ใช้ที่ถูกลบอยู่หน้า `/no-workspace` กด "ออกจากระบบ" แล้ววนกลับมาหน้าเดิม

**Root cause:**

1. `signOutAction` เริ่มด้วย `getAuthorizedActionContext(traceId)` (`server/auth/infrastructure/actions/signOut.action.ts:13` เดิม) → authorize
   throw `MemberShipNotFound` → action คืน error ก่อนถึง Supabase `signOut()` — session ยังอยู่
2. `SignOutButton` ไม่เช็คผลลัพธ์ → `router.push("/signin")`
3. proxy เห็น session ที่ `/signin` → redirect `/` (`server/share/libs/supabase/proxy.ts:44-51`) → layout → `/no-workspace` วนไม่จบ

แผนเดิมพลาดเพราะทางออกเดียวของหน้านี้ขึ้นกับ check ที่ผู้ใช้ไม่ผ่าน และ spec ของปุ่ม mock `signOutAction` ไว้ จึงจับไม่ได้

**แนวทางแก้ไข:**

- `signOutAction` — ต้องการแค่ session: ใช้ `getRequestMeta` + `cookies` + `getSupabaseServer` แบบ `signInEmailAction` (ไม่มีอะไรบังคับให้ทุก action
  ใช้ `getAuthorizedActionContext` — action ก่อนมี membership ของ auth ทำแบบนี้อยู่แล้ว) — แก้ปุ่มออกจากระบบอีก 3 จุด (top bar, onboarding,
  `/workspaces`) ไปด้วยเพราะเรียก action เดียวกัน
- `SignOutOrchestrator.execute()` คืน `string | null` — อ่าน id จาก `authRepository.getUser()` **ก่อน** `signOut()` ให้ audit log; อ่านไม่ได้ก็ยังออกจากระบบ
- `SignOutUseCase` — `actorId = audit?.actorId ?? id ที่ orchestrator คืน` (platform admin ยังส่ง actorId มาเองผ่าน `platformAdminSignOutAction`)
- `SignOutButton` — ผลเป็น error → toast แล้วอยู่หน้าเดิม (ไม่ push `/signin` ที่จะโดนเด้งกลับ)

**Tests:**

- **Rule E — ผู้ใช้ที่ login อยู่แต่ไม่เหลือหอพักออกจากระบบได้**
  - `signOut.action.spec.ts` (ใหม่): `it('Rule E: signs out a signed-in user who has no workspace left (no membership check)')` — ไม่เรียก
    `getAuthorizedActionContext`, ส่ง Supabase client ของ request ให้ `authContainer`
  - `signOut.orchestrator.spec.ts`: `it('Rule E: signs out with only a session — still signs out when the account id cannot be read')`
- Wiring: orchestrator คืน id และอ่าน id ก่อนถอน session; action ล้าง active workspace cookie หลังออกสำเร็จ (และไม่ล้างเมื่อพัง);
  `signOut.usecase.spec.ts` (ใหม่) ใช้ id จาก orchestrator เป็น `actorId` ของ audit เมื่อ action ไม่ส่งมา และคง `actorId` ของ platform admin;
  `sign-out-button.spec.tsx`: error → toast ไม่ navigate

**TDD:** red ก่อนแก้ — Rule E ทั้ง 2 ข้อ, cookie, orchestrator คืน id/ลำดับ, usecase audit id, ปุ่ม error — **ผ่านตั้งแต่แรก (guard):** action คืน error เมื่อพัง,
usecase คง actorId ของ platform admin, usecase re-throw

**Quality gates (2026-11-03):** `pnpm lint` ✅, `pnpm exec tsc --noEmit` ✅, `pnpm test` ✅ (3246), `pnpm build` ✅ — ไม่แตะ repository จึงไม่รัน `pnpm test:int` ซ้ำ

**Manual verification เพิ่ม:** ผู้ใช้ที่ถูกลบ → `/no-workspace` → กดออกจากระบบ → ไป `/signin` และอยู่ที่นั่น (เปิด `/` แล้วเด้งไป `/signin`); ปุ่มออกจากระบบ
ของ top bar ยังใช้ได้ตามปกติ
