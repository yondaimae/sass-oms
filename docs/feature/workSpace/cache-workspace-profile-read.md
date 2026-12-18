# Feature: Cache `workSpaceProfileReadAction` ด้วย Next.js `unstable_cache`

> **สถานะ:** ✅ **Implemented** — ตาม TDD (เขียน spec ก่อน confirm red แล้วค่อย implement ให้ผ่าน) แก้ตามแผนเดิม
> ยกเว้น **1 จุดที่ปรับระหว่างทาง**: ใช้ `updateTag()` แทน `revalidateTag()` ใน 3 action ที่ mutate workspace
> (ดูเหตุผลในหัวข้อ "แนวทางแก้ไข" ข้อ 2 ด้านล่าง) — สรุปผลทดสอบทั้งหมดอยู่ท้ายเอกสาร (หัวข้อ "สรุปผลการ implement")

## บริบท/ปัญหา

`workSpaceProfileReadAction` (`server/workSpaces/infrastructure/actions/workSpaceProfileRead.action.ts:7`)
ถูกเรียกซ้ำบ่อยกว่า action อื่นในระบบมาก เพราะไม่ได้ถูกเรียกแค่ตอน `app/(dashboard)/layout.tsx` โหลด
(1 ครั้งต่อ navigation) แต่ยังถูกเรียกซ้ำจาก client component อีก 2 จุด:

- `components/tour/tour-provider.tsx` — เรียกตอน mount เพื่ออ่าน `tourCompletedAt`
- `components/onboarding/first-time-setup-gate.tsx` — poll ซ้ำเพื่อเช็ค `setupCompletedAt`

ข้อมูลที่อ่านจริง (`name`, `logoUrl`, `setupCompletedAt`, `tourCompletedAt` ฯลฯ) เปลี่ยนน้อยมาก
เทียบกับความถี่ที่ถูกอ่าน — เป็นเป้าหมายที่เหมาะกับการ cache แต่มี 2 ข้อจำกัดที่ trace เจอจากโค้ดจริงแล้ว
ต้องออกแบบเผื่อไว้ตั้งแต่แรก ไม่ใช่แก้ตามหลัง:

### ข้อจำกัดที่ 1 — `findById` เป็น method ที่ใช้ร่วมกันระหว่าง read กับ mutation orchestrators

`IWorkSpaceRepository.findById()` (`server/workSpaces/domain/repositories/workSpace.repository.ts:8`)
ถูกเรียกจาก **4 orchestrators**:

| Orchestrator | ไฟล์ | ใช้ทำอะไร |
|---|---|---|
| `WorkSpaceProfileReadOrchestrator` | `workspace-profile-read/workSpaceProfileRead.orchestrator.ts:17` | อ่านอย่างเดียว |
| `WorkSpaceProfileUpdateOrchestrator` | `workspace-profile-update/workSpaceProfileUpdate.orchestrator.ts:17` | `findById` → mutate entity → `update()` |
| `WorkSpaceSetupCompleteOrchestrator` | `workspace-setup-complete/workSpaceSetupComplete.orchestrator.ts:11` | `findById` → mutate entity → `update()` |
| `WorkSpaceTourCompleteOrchestrator` | `workspace-tour-complete/workSpaceTourComplete.orchestrator.ts:11` | `findById` → mutate entity → `update()` |

`WorkSpacePrismaRepository.update()` (`infrastructure/prisma/workSpace.prisma.repository.ts:40-47`) เขียน
ทั้ง row ผ่าน `toPersistence()` (ไม่ใช่ partial patch) — ถ้า cache `findById` ที่ repository/interface
level ตรงๆ, mutation orchestrator ตัวใดตัวหนึ่งอาจโหลด entity จาก cache ที่ stale แล้ว `update()` ทับ
field อื่นกลับเป็นค่าเก่าโดยไม่ตั้งใจ (เช่น `tour-complete` โหลด entity ที่ยังไม่เห็น `name` ที่เพิ่งถูกแก้
จาก `profile-update` เมื่อครู่ แล้ว `update()` เขียน `name` เก่ากลับทับ) — **ฉะนั้นห้ามแก้
`IWorkSpaceRepository`/`WorkSpacePrismaRepository`/DI container เพื่อ cache `findById` ตรงๆ** ต้อง cache
เฉพาะในขอบเขตของ `WorkSpaceProfileReadOrchestrator` เท่านั้น

### ข้อจำกัดที่ 2 — Signed URL ของ logo หมดอายุใน 1 ชั่วโมง

`WorkSpaceProfileReadOrchestrator.execute()` (`workSpaceProfileRead.orchestrator.ts:16-31`) เรียก
`storageRepository.createSignedUrl(logoPath, 'workspace', 3600)` สดทุกครั้งหลังอ่าน `findById` ถ้า cache
ผลลัพธ์ทั้งก้อนรวม `logoUrl` ที่ sign แล้วไปด้วย จะได้ URL ที่หมดอายุตอนเสิร์ฟจาก cache หลังผ่านไป 1
ชั่วโมง — ต้องแยก "อ่านข้อมูลดิบจาก DB" (cache ได้) ออกจาก "generate signed URL" (ต้องสดทุกครั้ง เสมอ)

`profileReadAction` (user profile, `server/users/infrastructure/actions/profileRead.action.ts`) ถูกเรียก
แค่ครั้งเดียวต่อ layout load เท่านั้น (ไม่มี client component เรียกซ้ำแบบ workspace) — **ไม่อยู่ใน scope
ของงานนี้**

## แนวทางแก้ไข

### Backend — `server/workSpaces` เท่านั้น (ไม่แตะ domain อื่น) ✅ Implemented ตามแผนนี้ทุกจุด

**1. `applications/workspace-profile-read/workSpaceProfileRead.orchestrator.ts`** — cache เฉพาะ
`this.workSpaceRepository.findById(workSpaceId)` ด้วย `unstable_cache` จาก `next/cache`, key/tag ผูกกับ
`workSpaceId` เสมอ (กัน cache รั่วข้าม tenant), generate signed URL สดหลัง cache lookup ทุกครั้ง:

```ts
import {unstable_cache} from "next/cache";

const WORKSPACE_LOGO_BUCKET = 'workspace';
const SIGNED_URL_EXPIRES_IN = 3600;
const CACHE_SAFETY_NET_SECONDS = 300; // fallback เผื่อ revalidateTag จุดใดจุดหนึ่งพลาด ไม่ใช่กลไกหลัก

export class WorkSpaceProfileReadOrchestrator {
    // ... constructor เดิม ไม่เปลี่ยน

    async execute(workSpaceId: WorkSpaceIdCommand): Promise<IResponseWorkSpaceProfile> {
        const getCachedWorkSpace = unstable_cache(
            async (id: string) => {
                const entity = await this.workSpaceRepository.findById(id);
                return entity ? entity.toJSON() : null;
            },
            [`workspace-profile-${workSpaceId}`],
            {tags: [`workspace-profile:${workSpaceId}`], revalidate: CACHE_SAFETY_NET_SECONDS},
        );

        const props = await getCachedWorkSpace(workSpaceId);
        if (!props) {
            throw new WorkSpaceNotFoundError();
        }
        if (props.logoPath) {
            props.logoUrl = await this.storageRepository.createSignedUrl(
                props.logoPath,
                WORKSPACE_LOGO_BUCKET,
                SIGNED_URL_EXPIRES_IN,
            ); // สดทุกครั้ง — อยู่นอก unstable_cache เสมอ ไม่ว่า props จะมาจาก cache hit หรือ miss
        }
        return props;
    }
}
```

`entity.toJSON()` คืน plain object (ไม่ใช่ class instance) เพราะ `unstable_cache` ต้องการค่าที่
serializable — เหมือน pattern ที่ orchestrator นี้ทำอยู่แล้วก่อนหน้านี้ (`const props = workSpace.toJSON()`)

**Trade-off ที่ยอมรับ:** การ import `next/cache` เข้า orchestrator (ปกติควรเป็น pure business logic ไม่ผูก
framework) — ยอมรับเพราะจำกัดอยู่แค่ orchestrator ตัวเดียวที่ยังไม่มี spec เดิมอยู่ก่อน (ดู Tests ด้านล่าง
เรื่อง mock `next/cache`) ไม่กระทบ mutation orchestrators อีก 3 ตัวที่ยังคง inject แค่
`IWorkSpaceRepository`/`IStorageRepository` เหมือนเดิมทุกอย่าง

**2. เพิ่ม cache invalidation ในทุก action ที่ mutate workspace** — เพื่อให้ read ครั้งถัดไปเห็นข้อมูลใหม่ทันที
ไม่ต้องรอ safety-net TTL 300 วินาที:

- `infrastructure/actions/workSpaceProfileUpdate.action.ts:23` — เพิ่มต่อจาก
  `revalidatePath("/settings/information")` เดิม
- `infrastructure/actions/workSpaceSetupComplete.action.ts:14` — **ปัจจุบันไม่มี revalidation ใดๆ เลย**
  เพิ่มใหม่
- `infrastructure/actions/workSpaceTourComplete.action.ts:14` — **ปัจจุบันไม่มี revalidation ใดๆ เลย**
  เพิ่มใหม่

**ปรับจากแผนเดิมระหว่าง implement — `revalidateTag` → `updateTag`:** แผนเดิมระบุ `revalidateTag`
แต่โปรเจกต์นี้อยู่บน Next.js **16.2.6** ซึ่งเปลี่ยน signature ของ `revalidateTag` เป็น
`revalidateTag(tag: string, profile: string | CacheLifeConfig)` (บังคับมี arg ที่สองเป็น cache-life
profile) — `tsc --noEmit` จับ error `Expected 2 arguments, but got 1` ทันทีตอน implement Next 16
เพิ่มฟังก์ชันใหม่ `updateTag(tag: string)` มาแทนสำหรับเคสนี้โดยเฉพาะ (doc comment ในไฟล์ type ของ Next ระบุ
ตรงๆ ว่า "can only be called from within a Server Action to enable read-your-own-writes semantics") ซึ่งตรงกับ
บริบทของทั้ง 3 action ที่แก้เป๊ะ (เรียกจากใน `'use server'` action ทันทีหลัง mutate สำเร็จ ต้องการให้ read
ครั้งถัดไปเห็นค่าใหม่) จึงใช้ `updateTag` แทนทั้งหมด ไม่ใช้ `revalidateTag`:

```ts
// workSpaceSetupComplete.action.ts
import {updateTag} from "next/cache";
// ...
await workSpaceSetupCompleteUseCase.handle(workSpaceId, traceId, {ip, userAgent, actorId});
updateTag(`workspace-profile:${workSpaceId}`);
```

**ไม่แก้:** `IWorkSpaceRepository`, `WorkSpacePrismaRepository`, `di/workSpace.container.ts` — ตามข้อจำกัด
ที่ 1 ด้านบน

## Tests

### Business rule tests (ต้องผ่านก่อนกลุ่มอื่น)

กติกาที่งานนี้ต้องคุ้มครองมี 4 ข้อ — ทั้งหมดอยู่ใน
`server/workSpaces/applications/workspace-profile-read/workSpaceProfileRead.orchestrator.spec.ts`
(ไฟล์ใหม่ — orchestrator นี้ยังไม่เคยมี spec มาก่อน) โดย mock `next/cache`:
`vi.mock('next/cache', () => ({unstable_cache: (fn: unknown) => fn}))` (passthrough — สิ่งที่ต้องล็อกคือ
"โครงสร้างโค้ดแยก signed-url ออกจากส่วนที่ cache ได้" ไม่ใช่พฤติกรรมจริงของ cache store ของ Next.js เอง):

**Rule A — Signed URL ของ logo ต้อง generate สดทุกครั้ง ไม่ว่าจะมาจาก cache hit หรือ miss**

- `it('calls storageRepository.createSignedUrl on every execute() call, not only the first')`
  — เรียก `orchestrator.execute(workSpaceId)` 2 ครั้งติดกันด้วย mock repository ตัวเดิม (`findById`
  resolve entity ที่มี `logoPath` เสมอ) แล้วตรวจ `storageRepository.createSignedUrl` ถูกเรียก
  `toHaveBeenCalledTimes(2)` — ยืนยันว่า signed-url generation ไม่ได้ถูกห่อเข้าไปในฟังก์ชันที่ผ่าน
  `unstable_cache`

**Rule B — ต้อง throw `WorkSpaceNotFoundError` เสมอเมื่อไม่พบ workspace ไม่ว่าจะผ่าน cache layer หรือไม่**

- `it('throws WorkSpaceNotFoundError when repository.findById resolves null')`
  — `repo.findById` mock resolve `null`, คาดว่า `orchestrator.execute(workSpaceId)` reject เป็น
  `WorkSpaceNotFoundError` (เทสเดิมที่ควรมีอยู่แล้ว แต่ปัจจุบันไฟล์ spec นี้ยังไม่มีเลย — เพิ่มเป็นส่วนหนึ่งของงานนี้)

**Rule C — Cache ต้อง scope แยกตาม `workSpaceId` เสมอ ห้ามรั่วข้าม tenant**

- `it('keys and tags the cache with the given workSpaceId')`
  — mock `unstable_cache` แบบ spy (ไม่ใช่ passthrough เฉยๆ) จับ argument ที่สองและสาม
  (`keyParts`, `options.tags`) ที่ `WorkSpaceProfileReadOrchestrator` เรียก แล้วตรวจว่ามี `workSpaceId`
  ที่ส่งเข้า `execute()` ปรากฏอยู่ใน `keyParts`/`tags` string — เรียก `execute('ws-1')` กับ `execute('ws-2')`
  แล้วตรวจว่า key/tag ที่ใช้ต่างกัน (กัน regression ที่อาจเผลอ hardcode key/tag แบบ static ข้ามทุก workspace)

**Rule D — ผลลัพธ์ที่คืนต้องเหมือนพฤติกรรมเดิมทุกประการเมื่อไม่มี `logoPath` (ไม่ auto sign url เปล่าๆ)**

- `it('does not call createSignedUrl when logoPath is null/undefined')` — ล็อก behavior เดิมที่มีอยู่แล้ว
  ไม่ให้ regress ตอนแก้โครงสร้างไฟล์

### Wiring / plumbing tests

ไม่มีการเพิ่ม spec ระดับ action สำหรับ `updateTag` ใน 3 action ที่แก้ (`workSpaceProfileUpdate.action.ts`,
`workSpaceSetupComplete.action.ts`, `workSpaceTourComplete.action.ts`) — สอดคล้องกับ convention ปัจจุบันของ
โปรเจกต์ (ไม่มี `.action.spec.ts` ไฟล์ไหนในระบบเลยสักไฟล์ ยืนยันด้วย `find server -path
"*infrastructure/actions*" -name "*.spec.ts"` ที่คืนค่าว่าง) — action layer ถูกคลุมด้วย manual
verification แทน (ดูหัวข้อ Verification)

## Verification

1. `pnpm lint`, `tsc --noEmit` (หรือ `pnpm build`), `pnpm test` — ต้องผ่านทั้งหมด (spec ใหม่ 4 เทสตาม
   Business rules ด้านบน + เทสเดิมทั้งหมดต้องไม่ regress)
2. Manual — เปิด dashboard แล้วสังเกต query log ของ Postgres (หรือใส่ `console.log` ชั่วคราวใน
   `WorkSpacePrismaRepository.findById`) ยืนยันว่า `TourProvider`/`first-time-setup-gate` ที่ poll ซ้ำ
   ไม่ยิง query ใหม่ทุกครั้งอีกต่อไปภายในช่วง TTL
3. Manual — แก้ชื่อ workspace ผ่าน `/settings/information`, กด "จบทัวร์" (tour-complete), และผ่าน
   first-time-setup wizard ทีละอย่าง แล้วเช็คว่าหน้าที่ยังเปิดอยู่/reload เห็นค่าที่อัปเดตทันที (ไม่ต้องรอ 300
   วินาที) — ยืนยันว่า `updateTag` ทำงานถูกต้องทั้ง 3 mutation path
4. Manual — เปลี่ยน logo แล้วรอเกิน 1 ชั่วโมง (หรือลด `SIGNED_URL_EXPIRES_IN`/mock เวลาไว้ทดสอบชั่วคราว)
   ยืนยันว่า `logoUrl` ที่ได้ยังใช้งานได้เสมอ ไม่เคยเป็น URL ที่หมดอายุจาก cache

## สรุปผลการ implement

ทำครบตาม TDD ทุกจุด (เขียน spec `workSpaceProfileRead.orchestrator.spec.ts` ก่อน confirm red 1 เทส —
`keys and tags the cache with the given workSpaceId` — เพราะ `unstable_cache` ยังไม่ถูกเรียกเลยในโค้ดเดิม
ส่วนอีก 3 เทสผ่านทันทีเพราะพฤติกรรมเดิม (ไม่มี cache) ก็ทำถูกอยู่แล้วโดยบังเอิญ แล้วค่อย implement ให้ผ่านทั้ง
4 เทส) รวม 1 จุดปรับดีไซน์ระหว่างทาง (`revalidateTag` → `updateTag`, ดูเหตุผลในหัวข้อ "แนวทางแก้ไข" ข้อ 2)
ผลทดสอบสุดท้าย:

- `pnpm vitest run` → **144 test files / 781 tests ผ่านทั้งหมด** (รวม 4 เทสใหม่ของ orchestrator นี้)
- `tsc --noEmit` → ไม่มี error ใหม่จากไฟล์ที่แก้ในงานนี้เลย (error ที่เหลือเป็น baseline เดิมของ repo ใน
  ไฟล์ที่ไม่ได้แตะ เช่น `adjustment/commonExpense/roomSubscription/utilitySetting/room.prisma.repository.spec.ts`
  ที่ mock `Decimal` ไม่ตรง type, auth orchestrator specs ที่ mock `IAuthRepository` ไม่ครบ, และ
  `top-bar.spec.tsx` ที่มี `@ts-expect-error` ค้าง — ยืนยันว่าไม่เกี่ยวกับงานนี้เพราะไม่มีไฟล์ไหนถูกแก้เลย)
- `pnpm lint` → ไฟล์ที่แก้/เพิ่มในงานนี้ทั้งหมด (`workSpaceProfileRead.orchestrator.ts`,
  `workSpaceProfileRead.orchestrator.spec.ts`, และ 3 action) ไม่มี error/warning ใหม่เลย

**ไฟล์ที่แก้/เพิ่มทั้งหมด:**

`server/workSpaces/applications/workspace-profile-read/workSpaceProfileRead.orchestrator.ts` (cache
`findById` ด้วย `unstable_cache`, key/tag ผูกกับ `workSpaceId`, signed URL generate สดนอก cache เสมอ),
`server/workSpaces/applications/workspace-profile-read/workSpaceProfileRead.orchestrator.spec.ts` (ใหม่ —
4 business rule tests), `server/workSpaces/infrastructure/actions/workSpaceProfileUpdate.action.ts`,
`server/workSpaces/infrastructure/actions/workSpaceSetupComplete.action.ts`,
`server/workSpaces/infrastructure/actions/workSpaceTourComplete.action.ts` (ทั้ง 3 เพิ่ม
`updateTag(\`workspace-profile:${workSpaceId}\`)` หลัง mutate สำเร็จ)

**ยังไม่ได้ทำ:** manual verification จริงในเบราว์เซอร์ (ข้อ 2-4 ใน Verification ด้านบน) — ต้องรัน dev
server และ login จริงเพื่อสังเกต query log/ทดสอบ TTL/signed URL ยังไม่ได้รันเพื่อยืนยัน end-to-end
