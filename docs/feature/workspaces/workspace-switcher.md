# Feature: Workspace Switcher (สลับ Workspace ที่ใช้งานอยู่)

> **สถานะ:** ✅ **Implemented** — โค้ดทุก layer ตามแผนนี้ถูก implement แล้วด้วย TDD (spec ก่อน confirm red
> แล้วค่อยเขียน implementation ให้ผ่านทีละไฟล์) `pnpm lint` (0 errors, warning เท่าเดิมกับ baseline),
> `pnpm test` (1175 tests ผ่านทั้งหมด รวม regression ของ `AuthorizeOrchestrator.spec.ts` เดิมที่ผ่านต่อโดยไม่
> ต้องแก้ expectation เดิมเลย), `tsc --noEmit` (ไม่มี type error ใหม่ — ที่เหลือเป็น baseline เดิม) และ
> `pnpm build` (ผ่าน, `/workspaces` ยังขึ้นเป็น route เดิม) ผ่านหมด — **ยังไม่ได้ทดสอบผ่าน browser จริงแบบ
> login สลับ workspace 2 อันขึ้นไป** (ไม่มี browser tool ในสภาพแวดล้อมนี้) ทำตาม Verification ข้อ 3 เอง
> ก่อนถือว่าเสร็จสมบูรณ์ ไม่มี migration/seed ต้องรัน (cookie ล้วนๆ ไม่แตะ schema)

## บริบท/ปัญหา

Follow-up ที่ `docs/feature/workspaces/workspace-management.md` เลื่อนไว้ตั้งแต่ต้น — ตอนนั้นสร้าง/ลบ workspace
ได้แล้ว แต่ "เข้าใช้งาน" ของ workspace ที่ไม่ active ถูก disable ไว้พร้อม tooltip "เร็วๆ นี้" เพราะไม่มีกลไก
สลับจริง

Trace โค้ดจริงพบจุดเดียวที่ต้องแก้เพื่อให้สลับได้จริง:

- `AuthorizeOrchestrator.execute()` (`server/auth/applications/authorize/authorize.orchestrator.ts:14-27`)
  resolve workspace ที่ใช้งานอยู่ด้วย `memberShipRepository.findFirst(profile.id)` เท่านั้น — ไม่มีพารามิเตอร์
  ให้เลือก workspace เจาะจงเลย ทุก request (ผ่าน `getAuthorizedActionContext()`) จึงติดอยู่กับ "membership แรก
  ที่เจอ" ตลอดไป
- ไม่มี concept "active workspace" ที่ persist ข้าม request เลยในระบบ (ไม่มี cookie, ไม่มี column ใน DB, ไม่มี
  session claim ใดๆ)
- `IMemberShipRepository` (auth's contract, `server/auth/domain/contracts/memberShip.repository.ts`) มีแค่
  `findFirst(profileId)` (ไม่ระบุ workspace), `findByWorkSpaceName` (resolve ด้วยชื่อ, ไม่มีใครเรียกใช้จริงตอน
  sign-in — dead code ที่ตั้งใจเตรียมไว้แต่ยังไม่ได้ต่อ), `hasPermission` — ไม่มี method หา membership ของ
  profile + workspace ที่ระบุเจาะจง
- `MemberShipPrismaRepository` (`server/users/infrastructure/memberShip.prisma.repository.ts`) import ตรงๆ ใน
  `server/auth/di/authorize.container.ts` อยู่แล้ว (อยู่ใน `LEGACY_CROSS_DOMAIN_INFRA_IMPORTS` ตาม
  `eslint-rules/ddd-boundaries.mjs:18-22` — ไม่ต้องเพิ่ม entry ใหม่ เพิ่มโค้ดในไฟล์เดิมได้เลย)
- `server/auth/infrastructure/actions/signOut.action.ts` ไม่มี concept cookie อื่นนอกจาก supabase session
  cookie (จัดการโดย `getSupabaseServer`/`updateSession` เอง)

## ขอบเขต (ตัดสินใจเอง ตามบริบทที่ user ให้มาตลอดการสนทนานี้ — ไม่ over-engineer)

1. **เก็บ active workspace เป็น HttpOnly cookie** (`active_workspace_id`) ไม่ใช่ column ใน DB — ไม่ต้องแก้
   schema/migration เลย, ตรงกับ pattern ที่ auth cookie ของ Supabase ใช้อยู่แล้ว
2. **Fallback เสมอ** — ถ้าไม่มี cookie, cookie ชี้ไป workspace ที่ user ไม่ได้เป็นสมาชิกแล้ว (ถูกลบออก) หรือ
   workspace ที่ cookie ชี้ไปถูก soft-delete ไปแล้ว → กลับไปใช้ `findFirst(profileId)` เหมือนพฤติกรรมเดิมทุก
   ประการ (ไม่มีทาง "ล็อกตัวเองออก" จาก cookie เพี้ยน/ค้าง)
3. **จุดเข้าใช้งานเดียว = หน้า `/workspaces` เดิม** — ปุ่ม "เข้าใช้งาน" ที่เคย disable บนการ์ดที่ไม่ active
   กลายเป็นปุ่มจริง ไม่เพิ่ม dropdown switcher ใน TopBar/Sidebar รอบนี้ (ยังไม่มีใครขอ, เพิ่มทีหลังได้ง่ายเพราะ
   server action พร้อมอยู่แล้ว)
4. **สลับสำเร็จ = `router.push('/')`** — [แก้หลังเจอบั๊กจริง] แผนแรกใช้ hard navigation
   (`window.location.assign('/')`) เพราะกลัว Router Cache เก่า แต่พบ `TypeError: Error in input stream` เพราะ
   server action ที่ `cookies().set` ทำให้ Next ส่ง RSC payload ที่ refresh แล้วตามมาใน response stream เดียวกัน
   การ hard navigation ทันทีหลัง `await` จึง abort stream นั้นกลางคัน ส่วนข้อกังวลเรื่อง Router Cache ไม่เป็นจริง:
   Next invalidate Router Cache ให้เองอัตโนมัติเมื่อ server action เรียก `cookies().set/delete`
5. **ไม่มี alert ยืนยันก่อนสลับ** — ต่างจาก "สร้าง workspace" ที่มี alert เพราะกินโควตาแผนจริง การสลับไม่ได้ทำลาย/
   สร้างอะไรใหม่ (เหมือน Slack/Notion ที่คลิกแล้วเข้าเลย ไม่มี confirm)
6. **ไม่แตะ business rule "ห้ามลบ workspace ที่ active อยู่"** (`WorkSpaceDeleteOrchestrator`) — ยังคงไว้เหมือน
   เดิมทุกประการ (คนละเรื่องกับ switcher แต่ตอนนี้ "ทางออก" ของข้อจำกัดนั้นมีจริงแล้ว: สลับไป workspace อื่นก่อน
   แล้วค่อยลบตัวเก่าได้)
7. **Sign out ต้องล้าง cookie นี้ด้วย** — กัน "workspace ล่าสุด" รั่วข้าม account บนเครื่องที่ใช้ร่วมกัน (เช่น
   คนละคน login ทับกันบนเบราว์เซอร์เดียว) แม้ fallback logic ข้อ 2 จะกันไม่ให้เกิดช่องโหว่จริงอยู่แล้วก็ตาม
   (defense in depth, ไม่ใช่ fix ของช่องโหว่ที่มีจริง)

## แนวทางแก้ไข

### 1. Cookie constant ใหม่ (`server/share/libs/`)

```ts
// server/share/libs/activeWorkspaceCookie.ts
export const ACTIVE_WORKSPACE_COOKIE_NAME = 'active_workspace_id';
```

### 2. `auth` Domain — ขยาย contract + orchestrator ให้รับ workspace ที่เลือกได้

**2.1** `server/auth/domain/contracts/memberShip.repository.ts` เพิ่ม:

```ts
findByProfileAndWorkspace(profileId: string, workspaceId: string): Promise<{ workspaceId: string; roleId: string } | null>;
```

**2.2** `MemberShipPrismaRepository` (`server/users/infrastructure/memberShip.prisma.repository.ts`) implement
เพิ่ม (ไม่ต้องเพิ่มเข้า `IMemberShipRepository` ของ users domain เอง — ตรงกับ pattern เดิมที่ `findFirst`/
`hasPermission`/`findByWorkSpaceName` ก็เป็น method ที่ auth contract ประกาศเองแยกจาก users' internal
interface อยู่แล้ว, TypeScript อนุญาตให้ class มี public method เกินกว่า interface ที่ declare ได้ตามปกติ):

```ts
async findByProfileAndWorkspace(profileId: string, workspaceId: string): Promise<{
    workspaceId: string; roleId: string
} | null> {
    const data = await this.client.membership.findFirst({
        where: {profileId, workspaceId, deletedAt: null, workspace: {deletedAt: null}},
    });
    return data ? {workspaceId: data.workspaceId, roleId: data.roleId} : null;
}
```

`workspace: {deletedAt: null}` สำคัญ — กัน workspace ที่ถูก soft-delete ไปแล้วให้สลับเข้าไปไม่ได้ (ตรงกับ Rule
K เดิมของ user-management ที่กรอง `deletedAt` ให้ครบทุกจุดอ่าน)

**2.3** `AuthorizeOrchestrator.execute(requiredPermission?, activeWorkspaceId?)` — เพิ่มพารามิเตอร์ที่ 2:

```ts
const memberShip = activeWorkspaceId
    ? await this.memberShipRepository.findByProfileAndWorkspace(profile.id, activeWorkspaceId)
    : null;
const resolvedMemberShip = memberShip ?? await this.memberShipRepository.findFirst(profile.id);
if (!resolvedMemberShip) throw new MemberShipNotFound();
```

(ส่วนเช็ค `requiredPermission` ด้านล่างใช้ `resolvedMemberShip.roleId` แทน `memberShip.roleId` เดิม)

**2.4** `AuthorizeUseCase.handle(traceId?, requiredPermission?, activeWorkspaceId?)` — ส่งพารามิเตอร์ที่ 3 ต่อ
ให้ orchestrator เฉยๆ

**2.5** `authorizedHelper(supabaseServer, traceId?, requiredPermission?, activeWorkspaceId?)`
(`server/auth/di/authorize.container.ts`) — รับพารามิเตอร์ที่ 4 เพิ่ม ส่งต่อให้ `authorizedUseCase.handle`

### 3. `getAuthorizedActionContext` อ่าน cookie แล้วส่งต่อ

`server/share/libs/actionContext.ts`:

```ts
export async function getAuthorizedActionContext(traceId: string, requiredPermission?: string) {
    const {ip, userAgent} = await getRequestMeta();
    const cookieStore = await cookies();
    const supabaseServer = await getSupabaseServer(cookieStore);
    const activeWorkspaceId = cookieStore.get(ACTIVE_WORKSPACE_COOKIE_NAME)?.value;
    const {id: actorId, workSpaceId, roleId} = await authorizedHelper(supabaseServer, traceId, requiredPermission, activeWorkspaceId);
    setAuditContext({ip, userAgent, actorId, workSpaceId});
    return {ip, userAgent, workSpaceId, actorId, roleId, supabaseServer};
}
```

**ทุก action ที่มีอยู่แล้วในระบบไม่ต้องแก้โค้ดแม้แต่บรรทัดเดียว** — เพราะ `getAuthorizedActionContext()` ยัง
คืน shape เดิมทุกอย่าง (นี่คือเหตุผลที่ออกแบบให้อ่าน cookie ที่จุดนี้จุดเดียว ไม่ใช่ทุก action เอง)

### 4. Use-case สลับ workspace จริง (`auth` domain — เกี่ยวกับ session/identity โดยตรง ไม่ใช่ CRUD ของ workspace)

**4.1** DTO ใหม่ `server/auth/applications/dto/workspaceSwitch.dto.ts`:

```ts
export const WorkspaceSwitchSchema = z.object({
    workspaceId: z.string().min(1, MessageKeyMap.validate.required),
});
export type WorkspaceSwitchCommand = z.infer<typeof WorkspaceSwitchSchema>;
```

**4.2** `server/auth/applications/workspace-switch/workspaceSwitch.orchestrator.ts` — สั้นๆ (ไม่มี business
rule ซับซ้อน แค่ยืนยันว่าเป็นสมาชิกจริงของ workspace เป้าหมาย):

```ts
export class WorkspaceSwitchOrchestrator {
    constructor(private readonly memberShipRepository: IMemberShipRepository) {}
    async execute(command: {profileId: string; workspaceId: string}): Promise<{workspaceId: string}> {
        const membership = await this.memberShipRepository.findByProfileAndWorkspace(command.profileId, command.workspaceId);
        if (!membership) throw new MemberShipNotFound(); // ไม่ใช่สมาชิก หรือ workspace ถูกลบไปแล้ว
        return {workspaceId: membership.workspaceId};
    }
}
```

**4.3** `.usecase.ts` มาตรฐาน (audit log, `domain: ErrorDomain.AUTH`, `action: 'WorkspaceSwitch'`)

**4.4** `server/auth/di/authorize.container.ts` เพิ่ม export `workspaceSwitchContainer()` ใหม่ (ไฟล์เดิมอยู่ใน
legacy allowlist อยู่แล้ว — reuse `MemberShipPrismaRepository`/`prisma` ที่ import ไว้แล้วในไฟล์นี้ ไม่ใช่
import ใหม่)

**4.5** `server/auth/infrastructure/actions/workspaceSwitch.action.ts` (ใหม่):

```ts
'use server'
export const workspaceSwitchAction = async (command: WorkspaceSwitchCommand) => {
    return withTrace(
        async (traceId): Promise<void | ResponseError> => {
            const {ip, userAgent, actorId} = await getAuthorizedActionContext(traceId); // ไม่ต้องมี requiredPermission — เป็นสมาชิกก็สลับได้ ไม่ผูก feature permission ไหน
            const newCommand = await WorkspaceSwitchSchema.parseAsync(command);
            const {workspaceSwitchUseCase} = workspaceSwitchContainer();
            const result = await workspaceSwitchUseCase.handle({profileId: actorId, workspaceId: newCommand.workspaceId}, traceId, {ip, userAgent});
            const cookieStore = await cookies();
            cookieStore.set(ACTIVE_WORKSPACE_COOKIE_NAME, result.workspaceId, {
                httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/',
                maxAge: 60 * 60 * 24 * 365,
            });
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
```

**4.6** `signOutAction` (`server/auth/infrastructure/actions/signOut.action.ts`) — เพิ่ม
`cookieStore.delete(ACTIVE_WORKSPACE_COOKIE_NAME)` หลัง sign out สำเร็จ (ขอบเขตข้อ 7)

### 5. Frontend — เปิดใช้ปุ่ม "เข้าใช้งาน" จริงใน `/workspaces`

`app/workspaces/workspaces-portal.tsx` — เอา `Tooltip`/disabled ของการ์ดที่ไม่ active ออก แทนด้วยปุ่มจริง:

```tsx
const handleSwitch = async (workspaceId: string) => {
    setSwitchingId(workspaceId)
    try {
        const response = await workspaceSwitchAction({workspaceId})
        if (isResponseError(response)) {
            toast.error(response.message)
            setSwitchingId(null)
            return
        }
        router.push("/") // ห้าม window.location.assign — abort response stream ของ server action (ขอบเขตข้อ 4)
    } catch {
        toast.error(t(MessageKeyMap.error.common))
        setSwitchingId(null)
    }
}
```

ปุ่มการ์ดที่ไม่ active: `disabled={switchingId !== null}`, label "สลับไปที่นี่" (spinner ระหว่าง `switchingId
=== workspace.id`)

## Tests

### Business rule tests (ออกแบบก่อน)

- **Rule A** — `AuthorizeOrchestrator` resolve ด้วย `activeWorkspaceId` ที่ส่งมาก่อนเสมอเมื่อ membership
  ของ profile+workspace นั้นมีอยู่จริง (ไม่เรียก `findFirst` เลย)
  → `it('resolves using the active workspace cookie when a valid membership exists for it')`
- **Rule B** — เมื่อ `activeWorkspaceId` ถูกส่งมาแต่หา membership ไม่เจอ (ไม่ใช่สมาชิก/workspace ถูกลบ) ต้อง
  fallback ไปที่ `findFirst` เหมือนพฤติกรรมเดิม ไม่ throw ทันที
  → `it('falls back to findFirst when the active workspace cookie points to a membership that no longer exists')`
- **Rule C** (regression) — เมื่อไม่ส่ง `activeWorkspaceId` มาเลย (`undefined`) พฤติกรรมต้องเหมือนเดิมทุก
  ประการ ไม่เรียก `findByProfileAndWorkspace` เลย
  → `it('skips findByProfileAndWorkspace entirely when no active workspace id is given (unchanged behavior)')`
- **Rule D** — `WorkspaceSwitchOrchestrator` ปฏิเสธการสลับไป workspace ที่ profile ไม่ได้เป็นสมาชิก ด้วย
  `MemberShipNotFound`
  → `it('rejects switching to a workspace the profile is not a member of')`
- **Rule E** — `WorkspaceSwitchOrchestrator` ปฏิเสธการสลับไป workspace ที่ถูก soft-delete ไปแล้ว แม้ profile
  จะเคยเป็นสมาชิกอยู่ก็ตาม (ผ่านการกรอง `workspace.deletedAt: null` ใน repository)
  → เทียบเท่ากับ Rule D ที่ระดับ orchestrator (repository คืน `null` เหมือนกัน) — ทดสอบที่ระดับ
  `MemberShipPrismaRepository` เป็น integration test แยกถ้ามี DB ทดสอบ (ไม่บังคับรอบนี้ตาม pragmatic testing)
- **Rule F** — สลับสำเร็จคืน `{workspaceId}` ตรงกับที่ขอ
  → `it('returns the target workspaceId on a successful switch')`

### Wiring/plumbing tests

- `AuthorizeUseCase.handle` forward `activeWorkspaceId` (พารามิเตอร์ที่ 3) ไปให้ orchestrator ตรงๆ
- `getAuthorizedActionContext` อ่าน cookie ชื่อ `active_workspace_id` แล้วส่งเป็น `activeWorkspaceId` เข้า
  `authorizedHelper` (ตรวจผ่าน integration-level manual verification เพราะ mock `next/headers` ตรงๆ ซับซ้อน
  เกินความคุ้มค่าในกรอบ pragmatic testing — ดู Verification ข้อ 3)
- `WorkspaceSwitchUseCase` audit log สำเร็จ/ล้มเหลวถูกต้อง (mirror pattern เดิมของ usecase อื่นทุกตัว)
- `server/auth/di/authorize.container.ts` inject `MemberShipPrismaRepository` ตัวเดิมที่มีอยู่แล้วในไฟล์
  (ไม่ import ใหม่ข้ามโดเมน) — ตรวจผ่าน `pnpm lint` (`ddd-boundaries/no-cross-domain-import`, ไฟล์นี้อยู่ใน
  legacy allowlist อยู่แล้วจึงไม่ error แม้จะเพิ่มโค้ด)

## Verification

1. ไม่มี migration/seed ต้องรัน (cookie ล้วนๆ ไม่แตะ schema)
2. `pnpm lint` / `tsc --noEmit` / `pnpm test` ต้องผ่านทั้งหมด (regression: `AuthorizeOrchestrator.spec.ts` เดิม
   ทุก test ต้องผ่านต่อโดยไม่ต้องแก้ expectation เดิมเลย เพราะพารามิเตอร์ใหม่เป็น optional)
3. Manual verification (DB dev, ตาม [[project_dev_supabase_no_real_data]]):
   - login เป็น user ที่มี membership 2 workspace ขึ้นไป → ไป `/workspaces` → กด "สลับไปที่นี่" ของอันที่ไม่
     active → ต้องพาไปหน้าแรก (ไม่มี error `Error in input stream`) และ sidebar/ข้อมูลทั้งหมดต้องเป็นของ workspace ใหม่ทันที
   - กลับไป `/workspaces` อีกครั้ง → workspace ที่เพิ่งสลับไปต้องมี badge "กำลังใช้งาน" แล้ว
   - ลอง sign out แล้ว sign in ใหม่ด้วย account เดิม → ต้องกลับไปที่ workspace ที่สลับไว้ล่าสุด (cookie
     persist ข้าม session ตาม `maxAge`)
   - ลบ membership ของ user นี้ออกจาก workspace ที่กำลัง active อยู่ (ผ่าน DB ตรงๆ หรือหน้า `/users` ถ้าเป็น
     workspace อื่น) แล้ว refresh → ต้อง fallback ไป workspace อื่นที่ยังเป็นสมาชิกอยู่ได้เอง ไม่ error/ค้าง
   - ลอง sign out → cookie `active_workspace_id` ต้องถูกลบออกจาก browser (เช็คผ่าน DevTools)
