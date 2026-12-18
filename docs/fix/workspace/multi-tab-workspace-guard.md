# กันบันทึกข้อมูลผิด workspace เมื่อเปิดหลาย tab คนละ workspace

> **สถานะ:** ✅ Implemented (2026-10-09) — เหลือ review ของผู้ใช้ก่อน commit — branch `fix/workspace/multi-tab-switch-guard` แตกจาก `develop`
>
> ที่มา: ผู้ใช้เจอ (2026-10-09) — tab 1 อยู่ workspace 1, เปิด tab 2 สลับไป workspace 2, กลับมา tab 1 กดบันทึก → ข้อมูลไม่ได้ลง workspace ที่ tab 1 แสดง
> — ผู้ใช้เลือก (2026-10-09): **ตรวจจับแล้วบังคับ reload** (ไม่ทำ workspace ต่อ tab ผ่าน URL ซึ่งต้อง refactor route + action ทั้งหมด)

## บริบท/ปัญหา

- workspace ที่ active เก็บใน cookie `active_workspace_id` ตัวเดียวต่อ browser (`server/share/libs/activeWorkspaceCookie.ts`) — **ทุก tab ใช้ร่วมกัน**
  — ตั้งโดย `workspaceSwitchAction` (`server/auth/infrastructure/actions/workspaceSwitch.action.ts:26-32`, httpOnly)
- **ทุก server action อ่าน workspace จาก cookie ตอนที่ request เข้ามา** — `getAuthorizedActionContext()` (`server/share/libs/actionContext.ts:17`)
  ไม่ใช่ workspace ที่หน้าใน tab นั้นแสดงอยู่
- ลำดับที่เกิด: tab 1 render workspace 1 (แสดงค้างไว้) → tab 2 สลับไป workspace 2 (cookie เปลี่ยน) → tab 1 กดบันทึก → server อ่าน cookie = workspace 2 →
  **ข้อมูลลง workspace 2 ทั้งที่หน้าจอบอกว่า workspace 1**
- ผลกระทบ: การแก้แถวที่มีอยู่ (อ้าง id ห้อง/บิล) มักถูกปฏิเสธเพราะ id ไม่อยู่ใน workspace 2 แต่ **การสร้างใหม่ (ห้อง, ค่าส่วนกลาง, ตั้งค่า ฯลฯ) ลงผิด workspace
  เงียบๆ** — ข้อมูลผิดที่ ไม่ใช่แค่ UX
- หน้า dashboard ไม่รู้ id ของ workspace ที่ตัวเอง render — `app/(dashboard)/layout.tsx:59-70` สร้าง `workSpace` จาก `workSpaceProfileReadAction()`
  ซึ่ง `IResponseWorkSpaceProfile` (`server/tenant/applications/dto/workSpace.dto.ts:29`) ตั้งใจไม่ส่ง `id`
- client อ่าน cookie ไม่ได้ (httpOnly) — ต้องถาม server หรือให้ tab ที่สลับบอก tab อื่น

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| แนวทาง | tab ที่แสดง workspace ไม่ตรงกับที่ active อยู่จริง → **แสดง dialog ปิดไม่ได้** "สลับไป workspace อื่นจาก tab อื่นแล้ว" + ปุ่ม **โหลดหน้าใหม่** (`window.location.reload()`) — บันทึกต่อไม่ได้จนกว่าจะ reload |
| รู้ได้อย่างไร (ทางที่ 1 — ทันที) | `BroadcastChannel('codenormal-active-workspace')` — หลังสลับสำเร็จ tab ที่สลับส่ง `{workspaceId}` ให้ tab อื่นใน browser เดียวกัน (cookie ก็แชร์เฉพาะใน browser เดียวกันพอดี) |
| รู้ได้อย่างไร (ทางที่ 2 — สำรอง) | เมื่อ tab กลับมาเห็น (`visibilitychange` → visible) หรือได้ focus ถามค่าปัจจุบันจาก server ด้วย action ใหม่ `activeWorkspaceIdAction()` — ครอบกรณีที่ message หาย (tab ถูก browser หยุดชั่วคราว, สลับผ่านทางอื่น เช่น ถูกลบออกจาก workspace แล้ว server fallback) |
| id ของ workspace ที่ render | เพิ่ม `id` ใน `IResponseWorkSpaceProfile` (ไม่ใช่ความลับ — อยู่ใน cookie และรายการ workspace อยู่แล้ว) แล้ว layout ส่งให้ guard |
| วาง guard ที่ไหน | `app/(dashboard)/layout.tsx` ทั้ง `DashboardShell` และ `OnboardingShell` (ไม่ใส่ใน `DashboardProfileProvider` เพราะ spec หลายไฟล์ใช้ provider แต่ไม่ต้องการ side effect นี้) |
| ข้อจำกัดที่ยอมรับ | ไม่มีการตรวจฝั่ง server ในทุก action (ต้องแก้ action ~100 ตัว) — ช่องแคบที่เหลือ: กดบันทึกภายในเสี้ยววินาทีหลังกลับมาที่ tab ก่อนผลตรวจทางที่ 2 กลับมา และ message ทางที่ 1 หาย — ยอมรับได้ ถ้าอนาคตต้องปิดสนิทให้ทำ workspace ต่อ tab ผ่าน URL |

## แนวทางแก้ไข

### Backend

1. `server/tenant/applications/dto/workSpace.dto.ts` — `IResponseWorkSpaceProfile.id` + orchestrator/reader ที่สร้าง response ใส่ `id`
2. `server/auth/infrastructure/actions/activeWorkspaceId.action.ts` (ใหม่) — `getAuthorizedActionContext(traceId)` (ไม่ต้อง permission — แค่สมาชิกที่ login)
   → คืน `{workSpaceId}` — ไม่มี business logic (resolve cookie + fallback เดียวกับทุก action อยู่แล้ว) จึงไม่มี use case

### Frontend

3. `components/dashboard/workspace-tab-guard.tsx` (ใหม่, client) — props `workSpaceId` (ที่ render):
   - ฟัง `BroadcastChannel` → ถ้า `workspaceId` ใน message ≠ ที่ render → stale
   - `visibilitychange`/`focus` → `activeWorkspaceIdAction()` (กันยิงซ้อน — ระหว่างรอไม่ยิงซ้ำ) → ≠ → stale; error → ไม่ทำอะไร (fail-open ไม่ล็อกผู้ใช้เพราะ network สะดุด)
   - stale → `Dialog` ปิดไม่ได้ (ไม่มีปุ่มปิด, กด Esc/คลิกนอกไม่ปิด) + ปุ่ม "โหลดหน้าใหม่"
4. `components/dashboard/activeWorkspaceChannel.ts` (ใหม่) — ชื่อ channel + `announceActiveWorkspace(id)` (ไม่มี `BroadcastChannel` ในเบราว์เซอร์เก่า → ไม่ทำอะไร)
5. `app/workspaces/workspaces-portal.tsx` — หลัง `workspaceSwitchAction` สำเร็จ → `announceActiveWorkspace(workspaceId)` ก่อน `router.push("/")`
6. `app/(dashboard)/layout.tsx` — ส่ง `workSpace.id` ให้ `<WorkspaceTabGuard/>` ทั้ง 2 shell
7. ข้อความไทยใน `messages/` (หัวข้อ dialog, คำอธิบาย, ปุ่ม)

## Tests

### Business rule tests

`workspace-tab-guard.spec.tsx` (jsdom):

- **Rule A — tab ที่ค้างอยู่บันทึกต่อไม่ได้หลังอีก tab สลับ workspace** — `it('blocks the page as soon as another tab switches to a different workspace')`
- **Rule B — รู้ได้แม้ไม่ได้รับ message** — `it('blocks when the tab becomes visible and the server says another workspace is active')`
- **Rule C — workspace เดิมไม่ถูกบล็อก** — `it('does not block when the active workspace is still the one shown')`,
  `it('does not block when the check fails (network error)')`
- **Rule D — ทางออกเดียวคือโหลดใหม่** — `it('offers only a reload, which reloads the page')`, `it('cannot be dismissed with Escape or a click outside')`
- **Rule E — ไม่ยิงตรวจซ้อน** — `it('does not start a second check while one is in flight')`

`workspaces-portal.spec.tsx`:

- **Rule F — การสลับประกาศให้ tab อื่นรู้** — `it('announces the new workspace to other tabs after a successful switch')`,
  `it('does not announce when the switch fails')`

### Wiring/plumbing tests

- `activeWorkspaceId.action.spec.ts` — คืน `workSpaceId` จาก `getAuthorizedActionContext` และ error ผ่าน `mapErrorToResponse`
- response ของ workspace profile มี `id`
- layout ส่ง id ให้ guard (ตรวจผ่าน spec ของ guard + ตรวจด้วยมือ)

## Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm build`, `pnpm test:e2e` — ไม่มี migration
2. Manual: login → tab 1 อยู่ workspace A → tab 2 ไป `/workspaces` สลับเป็น B → กลับ tab 1 ต้องเห็น dialog ทันที กดโหลดใหม่แล้วเห็น B; ทดลองอีกแบบ: ปิด
   BroadcastChannel ด้วย DevTools ไม่ได้ จึงทดสอบทางสำรองด้วยการสลับใน tab 2 แล้วรอ tab 1 ถูกพักนานๆ ก่อนกลับมา

## ผลการ implement

ทำตามแผน — เพิ่มเติม/ต่างจากแผน:

- `id` มีใน response อยู่แล้วตอน runtime (orchestrator คืน `toJSON()` ทั้งก้อน) ขาดแค่ใน type — เพิ่ม `id: string` ใน `IResponseWorkSpaceProfile` และ
  orchestrator คืน `{...props, id: props.id ?? workSpaceId}` ให้ตรง type
- ข้อความ dialog เขียนไทยตรงใน component (แบบเดียวกับหน้าอื่นในแอป) ไม่ได้เพิ่ม key ใน `messages/` — ใช้คำว่า "หอพัก" แทน workspace ตามที่หน้าจออื่นใช้
- `activeWorkspaceChannel.ts` แยก `subscribeActiveWorkspace`/`announceActiveWorkspace` — guard ใช้ subscribe, หน้า `/workspaces` ใช้ announce
- **E2E เพิ่ม (ไม่อยู่ในแผน):** `e2e/workspace/multiTabGuard.e2e-spec.ts` — 2 tab จริงใน browser เดียวกัน ใช้ workspace "E2E Billing" เป็นหอพักที่ 2
  (แทนการทดสอบมือในข้อ Verification)
- `app/(dashboard)/layout.spec.tsx` mock guard (guard จริงเรียก server action ที่ import `server-only`) + wiring test ทั้ง 2 shell

ไฟล์: `server/tenant/applications/dto/workSpace.dto.ts`, `workSpaceProfileRead.orchestrator.ts`, `server/auth/infrastructure/actions/activeWorkspaceId.action.ts`,
`components/dashboard/{activeWorkspaceChannel.ts,workspace-tab-guard.tsx}`, `app/workspaces/workspaces-portal.tsx`, `app/(dashboard)/layout.tsx` + spec

**TDD:** red ก่อนแก้ — `id` ใน response (type), action, guard (Rule A–E), channel, portal (Rule F) — **ไม่ได้รัน red ก่อน:** wiring ของ layout (ใส่พร้อม mock
ตอนแก้ spec ที่ import พัง) และ E2E multi-tab (เขียนหลัง implement)

**ผล:** `tsc --noEmit` 0 error, `pnpm lint` 0 error (ไม่นับ `.claude/worktrees/` ที่ค้างอยู่ — ESLint สแกน worktree แล้ว parse error เพราะมี tsconfig 2 ชุด),
`pnpm test` 426 files / 2352 tests, `pnpm build` ผ่าน, `pnpm test:e2e` 21 passed / 1 skipped (รวม multi-tab)

## แก้ตามหลัง (2026-10-09) — หน้า `/workspaces` ไม่มี guard

> ทำบน branch `fix/users/add-member-from-other-tenant` ตามที่ผู้ใช้สั่ง

- **ปัญหา:** ผู้ใช้เจอว่า tab ที่ค้างอยู่หน้า `/workspaces` ไม่ขึ้น dialog — guard ถูกวางแค่ `app/(dashboard)/layout.tsx` แต่ `app/workspaces/` เป็น
  route เต็มจอนอก dashboard layout (แผนเดิมตกหล่น) — tab นั้นยังแสดง "กำลังใช้งาน" ผิดหอ และปุ่มสร้างพื้นที่ทำงานทำงานกับ workspace ใน cookie
  (หลัง `docs/fix/users/add-member-from-other-tenant.md` อาจเป็นหอของ tenant อื่น)
- **แก้:** `WorkspacesPortal` render `<WorkspaceTabGuard workSpaceId={switchingId ?? id ของหอที่แสดงว่า active}/>` — ระหว่างที่ tab นี้สลับเองใช้ id
  ปลายทาง เพราะ `BroadcastChannel` ส่ง message ถึง channel อื่นใน tab เดียวกันด้วย (`announce`/`subscribe` เปิดคนละ object) ไม่งั้น tab ที่สลับจะบล็อกตัวเอง
- **Tests:** `workspaces-portal.spec.tsx` — Rule G (guard ผูกกับหอที่แสดงว่า active / ระหว่างสลับเองตามหอปลายทาง / ไม่มีหอ active ไม่ render) —
  2 ข้อแรก red ก่อนแก้, ข้อ 3 ผ่านตั้งแต่แรก (guard); E2E ข้อใหม่ใน `e2e/workspace/multiTabGuard.e2e-spec.ts` (tab ค้างที่ `/workspaces` ถูกบล็อก,
  tab ที่สลับไม่ถูกบล็อก) — เขียนหลังแก้ แต่ยืนยันแล้วว่า fail เมื่อถอด guard ออก
- **ผล:** `tsc` 0 error, `pnpm lint` 0 error, `pnpm test` 433 files / 2389 tests, `pnpm build` ผ่าน, `pnpm test:e2e` 22 passed / 1 skipped
