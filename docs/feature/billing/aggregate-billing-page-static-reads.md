# Feature: รวม 5 read action ของหน้า `/billing` เป็น 1 request (`billingStaticDataReadAction`)

> **สถานะ:** ✅ **Implemented** — ตาม TDD ทุกจุด (เขียน spec ก่อน confirm red แล้วค่อย implement ให้ผ่าน)
> ตรงตามแผนสถาปัตยกรรมเดิม 100% (ตำแหน่งไฟล์, `Promise.allSettled`, auth resolve ครั้งเดียว) มี **จุดปรับ
> ระดับ type ระหว่าง implement 3 จุด** (ดูหัวข้อ "แนวทางแก้ไข" และ "สรุปผลการ implement" ด้านล่าง) — เป็น
> ไปตามที่คาดไว้ตอน discuss แผน (ดูหัวข้อ "is this a full solution?" ในบทสนทนา — ระบุไว้แล้วว่า
> `withTrace` generic inference และ union type ที่แท้จริงของแต่ละ usecase ยังไม่ได้ verify ตอนเขียนแผน)

## บริบท/ปัญหา

`app/(dashboard)/billing/page.tsx:107-130` (`fetchStatic()`) เรียก 5 action พร้อมกันผ่าน `Promise.all`:

```ts
const [subRes, configRes, utilityRes, meterRes, paymentMethodRes] = await Promise.all([
    roomSubscriptionListAction({skip: 0, take: 1000}),
    billingConfigReadAction(),
    utilitySettingListAction({skip: 0, take: 100}),
    meterRecordListAction({skip: 0, take: 1000}),
    paymentMethodListAction({skip: 0, take: 1000}),
]);
```

`Promise.all` parallelize แค่ฝั่ง client เท่านั้น — แต่ละตัวยังเป็น Next.js Server Action แยกกัน คือ **5 HTTP
request แยกกัน** (Server Action ที่เรียกจาก client ไม่ได้ถูก batch รวมเป็น request เดียวโดย Next.js เอง)

### สิ่งที่ trace เจอแล้วสำคัญกว่าจำนวน request — auth ถูก resolve ซ้ำ 5 รอบ

ทั้ง 5 action เรียก `getAuthorizedActionContext`/`authorizedHelper` (`server/share/libs/actionContext.ts:9-16`)
ซึ่งท้ายสุดเรียก `AuthorizeOrchestrator.execute()` (`server/auth/applications/authorize/authorize.orchestrator.ts:14-24`)
เหมือนกันทุกตัว — ต่อ 1 ครั้งที่เรียกทำ:

1. `authRepository.getUser()` — **1 network call ไป Supabase Auth** เพื่อ verify JWT
2. `profileRepository.findById(user.id)` — 1 DB query
3. `memberShipRepository.findFirst(profile.id)` — 1 DB query

หมายความว่าการโหลดหน้า `/billing` 1 ครั้ง ทำ **5 Supabase auth call + 10 DB query สำหรับ auth อย่างเดียว**
ก่อนจะได้ข้อมูลจริงเลยสักฟิลด์ ทั้งที่ผลลัพธ์ (`workSpaceId`) เหมือนกันทุกครั้งเพราะเป็น session เดียวกัน — นี่คือ
cost ตัวจริงที่ควรแก้ ไม่ใช่แค่จำนวน HTTP request

### ทั้ง 5 action ยังถูกใช้แยกที่หน้าอื่นด้วย — ห้ามลบ/แก้ของเดิม

| Action | ใช้ที่ `/billing` | ใช้ที่อื่นด้วย |
|---|---|---|
| `roomSubscriptionListAction` | ✓ | `/settings/room-subscription` |
| `billingConfigReadAction` | ✓ | `/billing/report`, `/meter-record` |
| `utilitySettingListAction` | ✓ | `/settings/utility-rates` |
| `meterRecordListAction` | ✓ | `/meter-record` |
| `paymentMethodListAction` | ✓ | `/settings/payment-methods` |

งานนี้จึงต้อง**เพิ่ม action ใหม่** สำหรับหน้า `/billing` โดยเฉพาะ ไม่แก้/ลบ 5 action เดิมเลย

### ข้อจำกัดที่ต้องออกแบบเผื่อไว้ — action รวมข้าม 2 domain (`billing` + `meter`) แต่ ESLint guard ห้าม action ข้าม domain

Action ใหม่ต้องเรียก usecase ของทั้ง `server/billing` (4 ตัว) และ `server/meter` (1 ตัว —
`meterRecordListUseCase`) — ตรวจ `eslint-rules/ddd-boundaries.mjs` ตัวจริงแล้วยืนยันว่า:

```js
// ข้อยกเว้นเดียวที่อนุญาตสำหรับไฟล์ .action.ts ข้าม domain
if (isAction && importedDomain === "auth" && /\/di\//.test(resolved)) return;
```

ไม่มี exception ให้ action import ข้าม domain อื่นเลยนอกจาก `auth` (สำหรับ `authorizedHelper`) — ถ้าวางไฟล์นี้
ไว้ใน `server/billing/infrastructure/actions/` แล้ว import `server/meter/di/meterRecord.container` ตรงๆ
จะโดน lint error ทันที (`crossDomain` message) และสร้าง Public Service ใหม่ฝั่ง `meter` แค่เพื่องานรวม read
ของหน้าเดียวก็เกินความจำเป็น (Public Service มีไว้สำหรับ business dependency ข้าม domain แบบ synchronous ที่
domain อื่นต้องพึ่งจริงๆ — ไม่ใช่ page-level composition)

**ทางแก้ที่ตรงกับ pattern ที่มีอยู่แล้วในโปรเจกต์:** `extractDomain()` ของ ESLint rule จับ domain จาก path
`/server/<domain>/` เท่านั้น — path ใต้ `app/` จะได้ `currentDomain = null` แล้ว rule return `{}` ทันที (ไม่ตรวจ
เลย) ซึ่งเป็น pattern เดียวกับที่ `app/(dashboard)/layout.tsx` ใช้อยู่แล้ว (import action จาก `users`,
`workSpaces`, `billing` ตรงๆ 3 domain ในไฟล์เดียว) — **วางไฟล์ action ใหม่นี้ไว้ใต้ `app/` แทน `server/<domain>/`**

`find app -iname "*.action.ts"` คืนค่าว่างในปัจจุบัน — นี่จะเป็นไฟล์ `.action.ts` ตัวแรกที่วางอยู่นอก
`server/<domain>/infrastructure/actions/` ในโปรเจกต์นี้ (pattern ใหม่ ไม่ใช่ของเดิมที่มีอยู่แล้ว) ไฟล์ใหม่:
`app/(dashboard)/billing/actions/billingStaticDataRead.action.ts`

### ข้อจำกัดที่ 2 — ต้องคง partial-failure isolation แบบเดิมไว้ ห้ามกลายเป็น all-or-nothing

พฤติกรรมปัจจุบัน (`billing/page.tsx:116-126`): แต่ละ action เช็ค `isResponseError` แยกกัน — ถ้าตัวใดตัวหนึ่ง
error ตัวอื่นยัง set state ได้ตามปกติ (เช่น payment method ล่มชั่วคราว แต่ room subscription/utility
setting/meter record ยังโชว์ได้) ถ้า implement action รวมแบบ `Promise.all` เดี่ยวๆ (reject ทันทีที่ตัวใดตัว
หนึ่ง reject) จะเปลี่ยนพฤติกรรมเป็น **ทั้งหน้าพังถ้าแหล่งข้อมูลใดแหล่งหนึ่งพัง** — เป็น regression ด้าน UX ที่ต้อง
กันไว้ตั้งแต่ตอนออกแบบ ไม่ใช่แก้ทีหลัง: **ต้องใช้ `Promise.allSettled` แยกผลแต่ละ field เป็น `null` เฉพาะตัวที่
fail ไม่ทำให้ทั้ง action throw**

### ข้อจำกัดที่ 3 — vitest ยังไม่ include ไฟล์ `.spec.ts` (ไม่ใช่ `.spec.tsx`) ใต้ `app/`

`vitest.config.ts:12` — `include: ['server/**/*.spec.ts', 'components/**/*.spec.ts', 'app/**/*.spec.tsx',
'components/**/*.spec.tsx']` — ไฟล์ spec ของ action ใหม่นี้เป็น pure logic ไม่มี JSX จึงควรเป็น
`billingStaticDataRead.action.spec.ts` (นามสกุล `.ts`) แต่ pattern `app/**/*.spec.tsx` ครอบแค่ `.tsx` — ถ้า
ไม่แก้ config เทสใหม่จะไม่ถูกรันเลยแบบเงียบๆ (silent gap) **ต้องเพิ่ม `'app/**/*.spec.ts'` เข้า `include`
array ด้วย** เป็นส่วนหนึ่งของงานนี้

## แนวทางแก้ไข

### 1. ไฟล์ใหม่ `app/(dashboard)/billing/actions/billingStaticDataRead.action.ts`

Resolve auth **ครั้งเดียว** แล้วเรียก usecase ของแต่ละ domain ตรงๆ (ไม่เรียกผ่าน 5 action เดิม เพื่อไม่ให้ auth
resolve ซ้ำ) พร้อมกันด้วย `Promise.allSettled` (ไม่ใช่ `Promise.all` — ดูข้อจำกัดที่ 2):

```ts
'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {RequestListRoomSubscriptionSchema} from "@/server/billing/applications/dto/roomSubscription.dto";
import {roomSubscriptionContainer} from "@/server/billing/di/roomSubscription.container";
import {RequestListUtilitySettingSchema} from "@/server/billing/applications/dto/utilitySetting.dto";
import {utilitySettingContainer} from "@/server/billing/di/utilitySetting.container";
import {RequestListPaymentMethodSchema} from "@/server/billing/applications/dto/paymentMethod.dto";
import {paymentMethodContainer} from "@/server/billing/di/paymentMethod.container";
import {BillingConfigContainer} from "@/server/billing/di/billingConfig.container";
import {RequestListMeterRecordSchema} from "@/server/meter/applications/dto/meterRecord.dto";
import {meterRecordContainer} from "@/server/meter/di/meterRecord.container";

const settledOrNull = <T>(result: PromiseSettledResult<T>): T | null =>
    result.status === 'fulfilled' ? result.value : null;

export const billingStaticDataReadAction = async () => {
    return withTrace(
        async (traceId) => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const audit = {ip, userAgent, actorId};

            const [roomSubResult, utilityResult, paymentMethodResult, billingConfigResult, meterResult] =
                await Promise.allSettled([
                    RequestListRoomSubscriptionSchema
                        .parseAsync({skip: 0, take: 1000, filter: {workSpaceId}})
                        .then((cmd) => roomSubscriptionContainer().roomSubscriptionListUseCase.handle(cmd, traceId, audit)),
                    RequestListUtilitySettingSchema
                        .parseAsync({skip: 0, take: 100, filter: {workSpaceId}})
                        .then((cmd) => utilitySettingContainer().utilitySettingListUseCase.handle(cmd, traceId, audit)),
                    RequestListPaymentMethodSchema
                        .parseAsync({skip: 0, take: 1000, filter: {workSpaceId}})
                        .then((cmd) => paymentMethodContainer().paymentMethodListUseCase.handle(cmd, traceId, audit)),
                    BillingConfigContainer().billingConfigReadUseCase.handle(workSpaceId, traceId, audit),
                    RequestListMeterRecordSchema
                        .parseAsync({skip: 0, take: 1000, filter: {workSpaceId}})
                        .then((cmd) => meterRecordContainer().meterRecordListUseCase.handle(cmd, traceId, audit)),
                ]);

            return {
                roomSubscriptions: settledOrNull(roomSubResult),
                utilitySettings: settledOrNull(utilityResult),
                paymentMethods: settledOrNull(paymentMethodResult),
                billingConfig: settledOrNull(billingConfigResult),
                meterRecords: settledOrNull(meterResult),
            };
        },
        (error, traceId) => mapErrorToResponse(error, traceId)
    );
};
```

**Trade-off ที่ยอมรับ:** ไฟล์นี้ import จาก 2 domain (`billing`, `meter`) ตรงๆ ในไฟล์เดียว — ยอมรับได้เพราะอยู่
นอกขอบเขต `server/<domain>/` ที่ ESLint guard คุ้มครอง (เหมือน `layout.tsx` ที่ทำแบบนี้อยู่แล้ว) และเป็น
composition ระดับหน้า ไม่ใช่ business logic ข้าม domain ที่ domain อื่นต้องพึ่งพา

**ไม่แก้:** `roomSubscriptionListAction`, `billingConfigReadAction`, `utilitySettingListAction`,
`meterRecordListAction`, `paymentMethodListAction` เดิมทั้ง 5 ไฟล์ — ยังใช้ที่หน้าอื่นตามตาราง Trade-off ด้านบน

### 2. แก้ `app/(dashboard)/billing/page.tsx:107-130` — เรียก action เดียวแทน 5 action

```ts
useEffect(() => {
    async function fetchStatic() {
        const res = await billingStaticDataReadAction();
        if (isResponseError(res)) return;
        if (res.roomSubscriptions) setRoomSubscriptions(res.roomSubscriptions.data);
        if (res.billingConfig) setBillingConfig(res.billingConfig);
        if (res.utilitySettings) setUtilitySettings(res.utilitySettings.data);
        if (res.meterRecords) setMeterRecords(res.meterRecords.data);
        if (res.paymentMethods) {
            setPaymentMethods(
                res.paymentMethods.data
                    .filter((pm) => pm.isActive)
                    .sort((a, b) => a.sortOrder - b.sortOrder),
            );
        }
    }

    fetchStatic();
}, []);
```

`refetchMeterRecords()` (`billing/page.tsx:391-394`, เรียกหลังแก้ไขบิลสำเร็จ) **ไม่แตะ** — ยังเรียก
`meterRecordListAction()` เดิมตัวเดียวตรงๆ เหมือนเดิม เพราะเป็น refetch เฉพาะจุดหลัง mutation ไม่ใช่ initial
static-data load ที่งานนี้ optimize

### 3. `vitest.config.ts:12` — เพิ่ม `'app/**/*.spec.ts'` เข้า `include`

```ts
include: ['server/**/*.spec.ts', 'components/**/*.spec.ts', 'app/**/*.spec.ts', 'app/**/*.spec.tsx', 'components/**/*.spec.tsx'],
```

## Tests

### Business rule tests (ต้องผ่านก่อนกลุ่มอื่น)

ไฟล์ใหม่ `app/(dashboard)/billing/actions/billingStaticDataRead.action.spec.ts` — mock
`getAuthorizedActionContext` และ 5 di container (`roomSubscriptionContainer`, `utilitySettingContainer`,
`paymentMethodContainer`, `BillingConfigContainer`, `meterRecordContainer`) ด้วย `vi.mock` (นี่จะเป็น action
spec ไฟล์แรกในระบบ — ปกติ convention ไม่มี `.action.spec.ts` เลยสักไฟล์ แต่ไฟล์นี้มี business logic ที่ไม่ใช่
pass-through ธรรมดา — partial-failure isolation และ single-auth-resolution — จึงสมควรมี spec เป็นกรณีแรก)

**Rule A — Auth ต้อง resolve แค่ครั้งเดียวต่อการเรียก 1 ครั้ง ไม่ใช่ 5 ครั้ง**

- `it('resolves auth context exactly once, not once per data source')` — mock `getAuthorizedActionContext`
  ด้วย `vi.fn()`, เรียก `billingStaticDataReadAction()` แล้วตรวจ
  `expect(getAuthorizedActionContext).toHaveBeenCalledTimes(1)`

**Rule B — ถ้า 1 ใน 5 usecase ล้มเหลว อีก 4 ตัวต้องยังคืนข้อมูลปกติ (ห้ามกลายเป็น all-or-nothing)**

- `it('returns null only for the failed data source when one usecase rejects, others still resolve')` —
  mock `paymentMethodListUseCase.handle` ให้ reject, อีก 4 mock ให้ resolve ค่าปกติ แล้วตรวจว่า
  `result.paymentMethods === null` แต่ `result.roomSubscriptions`/`utilitySettings`/`billingConfig`/
  `meterRecords` ยังมีค่าตามที่ mock ไว้ (ไม่ throw ทั้งก้อน)

**Rule C — ทั้ง 5 usecase ต้องได้รับ `workSpaceId` เดียวกันจาก auth context เดียวกัน**

- `it('passes the same workSpaceId from auth context to all 5 usecases')` — mock
  `getAuthorizedActionContext` ให้ resolve `workSpaceId: 'ws-1'`, ตรวจว่าทุก mock usecase ที่ถูกเรียก
  (ผ่าน command ที่ validate แล้ว หรือ argument ตรงๆ สำหรับ `billingConfigReadUseCase`) มี/ได้รับ `'ws-1'`
  ตรงกันหมด

### Wiring / plumbing tests

ไม่มีการเพิ่ม spec สำหรับการแก้ `app/(dashboard)/billing/page.tsx` (สอดคล้อง convention เดิม — ไม่มี spec
ของ page-level `useEffect` fetch-on-flag ที่ไหนในระบบเลย เช่น `app/rooms/page.tsx` ก็ไม่มี) — คลุมด้วย manual
verification แทน (ดู Verification ด้านล่าง)

## Verification

1. `pnpm lint`, `tsc --noEmit` (หรือ `pnpm build`), `pnpm test` — ต้องผ่านทั้งหมด (spec ใหม่ 3 เทสตาม
   Business rules ด้านบน + เทสเดิมทั้งหมดต้องไม่ regress + ยืนยันว่า `vitest.config.ts` include เปลี่ยนแล้ว
   spec ใหม่ถูกรันจริง ไม่ใช่ถูกข้ามเงียบๆ)
2. Manual — เปิด DevTools Network tab ที่หน้า `/billing` ยืนยันว่าเห็น request ไปยัง server action แค่ 1
   ครั้งสำหรับ static data (ไม่ใช่ 5 ครั้งเหมือนเดิม)
3. Manual — เปิด `/billing` แล้วเช็คว่าทั้ง 5 ส่วนของหน้า (room list, utility rate ที่ใช้คำนวณ preview, meter
   record, payment method ใน invoice preview, cutoffDay banner) แสดงผลถูกต้องเหมือนก่อนแก้ทุกจุด
4. Manual — จำลอง 1 ใน 5 usecase ล้มเหลว (เช่น mock/throw ชั่วคราวใน `paymentMethodListUseCase`) แล้วยืนยัน
   ว่าอีก 4 ส่วนของหน้ายังโหลดได้ปกติ ไม่ใช่ทั้งหน้า error (ยืนยัน partial-failure isolation จริงในสภาพแวดล้อม
   จริง ไม่ใช่แค่ unit test)
5. Manual — ยืนยันว่า `/settings/room-subscription`, `/settings/utility-rates`, `/settings/payment-methods`,
   `/billing/report`, `/meter-record` (หน้าที่ยังใช้ 5 action เดิมแยกกัน) ยังทำงานปกติ ไม่ได้รับผลกระทบเลย

## สรุปผลการ implement

ทำครบตาม TDD ทุกจุด — เขียน `billingStaticDataRead.action.spec.ts` (3 เทสตาม Rule A/B/C) ก่อน confirm red
(ไฟล์ action เป้าหมายยังไม่มีอยู่จริง — `Cannot find module`) แล้วเขียน `billingStaticDataRead.action.ts`
ให้ผ่านครบทั้ง 3 เทส สถาปัตยกรรมตรงตามแผนเดิม 100% (ตำแหน่งไฟล์ใต้ `app/(dashboard)/billing/actions/`,
`Promise.allSettled`, resolve auth ครั้งเดียว) — **แต่มี 3 จุดปรับระดับ type ที่ค้นพบตอน implement (ไม่ใช่
ตอนเขียนแผน)** ตรงตามที่คาดไว้ตอน discuss แผนกับ user ก่อนเริ่ม (คำถาม "is this a full solution?"):

1. **`IResponseListRoomSubscription` → `IResponseListRoomSubscriptionWithLock`** — แผนเดิมสมมติชื่อ type
   จาก `RoomSubscriptionCommand`-style convention เดา แต่ `RoomSubscriptionListUseCase.handle()`
   (`server/billing/applications/room-subscription-list/roomSubscriptionList.usecase.ts:18`) ประกาศ
   return type จริงเป็น `IResponseListRoomSubscriptionWithLock` — แก้ import/interface field ให้ตรงกับ
   ของจริง
2. **ทุก `UseCase.handle()` ประกาศ return type เป็น union กับ `ResponseError` เผื่อไว้** (แม้ implementation
   จริงจะ `throw error` เสมอตอน catch ไม่เคย return ค่านั้นจริง) — ทำให้ `settledOrNull()` ต้องเพิ่มการเช็ค
   `isResponseError()` แล้วแปลงเป็น `null` เหมือนกับ rejected promise ไม่งั้น type ของแต่ละ field ที่ return
   จะหลุด `ResponseError` ปนออกไป ทำให้ `page.tsx` เรียก `.data` ไม่ได้ (`billingConfigReadUseCase.handle()`
   เป็นตัวเดียวที่ไม่มี `| ResponseError` เพราะ return type ประกาศเป็น object ธรรมดาตรงๆ)
3. **`withTrace`'s inner callback ต้องประกาศ return type เป็น `Promise<IResponseBillingStaticData |
   ResponseError>` ไม่ใช่แค่ `Promise<IResponseBillingStaticData>`** — ตาม pattern ที่ใช้ใน action อื่นทุกไฟล์
   ในระบบ (เช่น `paymentMethodCreateAction`) เพราะ `withTrace<T>`'s generic `T` ต้อง unify ทั้ง callback แรก
   (`Promise<T>`) และ `onError` (`T`, คืนค่าจาก `mapErrorToResponse` ที่เป็น `ResponseError` เสมอ) — ถ้า
   callback แรกประกาศ type แคบกว่านั้น TypeScript จะ error ตอน infer `T`

ทั้ง 3 จุดเป็น type-level correction ที่ TDD/`tsc --noEmit` จับได้ทันทีตามที่คาดไว้ ไม่กระทบ business
logic/สถาปัตยกรรมที่ตกลงกันไว้ในแผนเลย

ผลทดสอบสุดท้าย:

- `pnpm vitest run` → **145 test files / 786 tests ผ่านทั้งหมด** (รวม 3 เทสใหม่ของงานนี้ บวกจาก baseline
  783 เทสเดิม) — ยืนยันด้วยว่า `vitest.config.ts` include ที่แก้ (`'app/**/*.spec.ts'`) ทำงานจริง ไม่ใช่ถูก
  ข้ามเงียบๆ (ตอน confirm red เห็น spec รันจริงและ error `Cannot find module` ตามที่คาด)
- `tsc --noEmit` → ไม่มี error ใหม่จากไฟล์ที่แก้ในงานนี้เลย (error ที่เหลือเป็น baseline เดิมของ repo ในไฟล์ที่
  ไม่ได้แตะ — ชุดเดียวกับที่ยืนยันไว้ในงาน `cache-billing-config-read.md`/`cache-workspace-profile-read.md`)
- `pnpm lint` → ไฟล์ที่แก้/เพิ่มทั้งหมดในงานนี้ไม่มี error/warning ใหม่เลย (`billing/page.tsx` มี warning
  `react-hooks/exhaustive-deps` อยู่ก่อนแล้วจากโค้ดเดิมที่ไม่ได้แตะ — ยืนยันด้วย `git stash` แล้ว lint ไฟล์
  เดิมเทียบกัน พบ warning เดียวกันอยู่แล้วก่อนแก้)

**ไฟล์ที่แก้/เพิ่มทั้งหมด:**

- `app/(dashboard)/billing/actions/billingStaticDataRead.action.ts` — ไฟล์ใหม่ (action รวม)
- `app/(dashboard)/billing/actions/billingStaticDataRead.action.spec.ts` — ไฟล์ใหม่ (3 business rule tests)
- `app/(dashboard)/billing/page.tsx` — `fetchStatic()` เรียก action เดียวแทน 5 action, ลบ import ที่ไม่ใช้
  แล้ว 4 ตัว (`roomSubscriptionListAction`, `utilitySettingListAction`, `billingConfigReadAction`,
  `paymentMethodListAction`) — `meterRecordListAction` ยังอยู่ (ใช้ใน `refetchMeterRecords()`)
- `vitest.config.ts` — เพิ่ม `'app/**/*.spec.ts'` เข้า `include` array

**ไม่แตะ:** `roomSubscriptionListAction`, `billingConfigReadAction`, `utilitySettingListAction`,
`meterRecordListAction`, `paymentMethodListAction` เดิมทั้ง 5 ไฟล์ (ยังใช้แยกที่หน้าอื่นตามแผน), 5 usecase/
orchestrator/container ของแต่ละ domain (เรียกใช้ตรงๆ ไม่แก้ signature ใดๆ)

**ยังไม่ได้ทำ:** manual verification จริงในเบราว์เซอร์ (ข้อ 2-5 ใน Verification ด้านบน) — ต้องรัน dev server
และเปิด DevTools Network tab จริงเพื่อยืนยันจำนวน request ลดลงจริง, ทดสอบ partial-failure ด้วยการ mock
usecase ให้ล้มเหลวจริงในสภาพแวดล้อม dev, และเช็ค regression ที่ 5 หน้าที่ยังใช้ action เดิมแยกกัน ยังไม่ได้รัน
เพื่อยืนยัน end-to-end
