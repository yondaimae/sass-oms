# Server-render static data บนหน้า /billing

> **สถานะ:** ✅ Implemented

## บริบท/ปัญหา

ต่อยอดจาก `docs/feature/billing/aggregate-billing-page-static-reads.md` (รวม 5 actions เป็น
`billingStaticDataReadAction` 1 ตัว) — ตอนนี้ปัญหาที่เหลือคือ **จุดที่เรียก action นี้อยู่ฝั่ง client**

`app/(dashboard)/billing/page.tsx:1` เป็น `'use client'` ทั้งไฟล์ และเรียก
`billingStaticDataReadAction()` ผ่าน `useEffect` (บรรทัด 104-122):

```ts
useEffect(() => {
    async function fetchStatic() {
        const res = await billingStaticDataReadAction();
        ...
    }
    fetchStatic();
}, []);
```

Sequence ที่เกิดขึ้นจริงตอนนี้: server ส่ง HTML/JS เปล่า (state เริ่มต้นเป็น `[]`/`null` ทุกตัว) → browser
โหลด JS bundle → hydrate → `useEffect` ยิง → client เรียก action **ข้าม network** อีกครั้ง → รอ response
กลับมา → setState → re-render ถึงจะเห็นข้อมูลจริง เท่ากับผู้ใช้เห็นหน้าเปล่า/ห้องว่างเปล่าอยู่ช่วงหนึ่งก่อน
ข้อมูลจะโผล่ ทั้งที่ข้อมูลชุดนี้ (`roomSubscriptions`, `billingConfig`, `utilitySettings`, `meterRecords`,
`paymentMethods`) ถูก fetch แค่ครั้งเดียวตอน mount เท่านั้น ไม่มีจุดไหนใน `page.tsx` ที่ trigger refetch ซ้ำ
(ต่างจาก cycle data ที่มี `isCycleFetch` คอย refetch ตาม filter/mutation)

เพราะ `'use server'` function ที่ถูกเรียกจาก Server Component เป็นแค่ function call ธรรมดาในโปรเซสเดียวกัน
ไม่ใช่ network round-trip เหมือนตอนเรียกจาก client — ย้ายจุดเรียกไปเป็น Server Component จะตัด round-trip
ฝั่ง client ทิ้งไปทั้งหมด ข้อมูลจะมาพร้อมกับ HTML แรกที่ render เลย

โปรเจกต์นี้มี precedent ของ pattern นี้อยู่แล้ว 2 จุด:
- `app/(dashboard)/page.tsx:7-18` — async Server Component เรียก `roomListAction`/`billingCycleAction`
  ตรงๆ ด้วย `Promise.all` แล้ว derive fallback ด้วย `isResponseError(...) ? [] : res.data` ก่อนส่งเป็น prop
  ให้ client component (`StatsCards`, `RoomStatusTable`)
- `app/(dashboard)/layout.tsx:9-13` — เช่นเดียวกันกับ `profileReadAction`/`workSpaceProfileReadAction`/
  `onboardingChecklistReadAction`

ทั้งสองที่ไม่มี spec test สำหรับตัว page/layout เอง (ตรวจสอบแล้วด้วย `find` — ไม่มีไฟล์
`page.spec.tsx`/`layout.spec.tsx` ใน `app/(dashboard)/`) เพราะ async Server Component ที่พึ่ง
`cookies()`/Supabase ผ่าน `getAuthorizedActionContext()` ทดสอบเป็น unit test ตรงๆ ได้ยาก (ต้อง mock
`next/headers` deep) และ logic จริงที่ควรทดสอบ (auth resolution, per-field fallback) ถูกทดสอบไปแล้วที่
`billingStaticDataRead.action.spec.ts` — งานนี้จะเดินตาม precedent เดิมคือไม่เพิ่ม spec ให้ตัว page.tsx
เอง แต่ย้าย logic ที่ทดสอบได้จริง (state derivation จาก props) ไปอยู่ใน client component แยก ให้ยังคง
unit-test ได้เหมือนเดิม

## แนวทางแก้ไข

### 1. แยก `page.tsx` เป็น Server Component (thin) + Client Component (logic เดิมทั้งหมด)

**`app/(dashboard)/billing/page.tsx`** — เปลี่ยนเป็น `async function` (ไม่มี `'use client'`), ทำหน้าที่แค่
fetch + derive fallback + ส่งต่อเป็น initial props:

```tsx
import {billingStaticDataReadAction} from "./actions/billingStaticDataRead.action";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {BillingPageClient} from "./components/BillingPageClient";

export default async function BillingGeneratePage() {
    const res = await billingStaticDataReadAction();
    const data = isResponseError(res) ? null : res;

    return (
        <BillingPageClient
            initialRoomSubscriptions={data?.roomSubscriptions?.data ?? []}
            initialBillingConfig={data?.billingConfig ?? null}
            initialUtilitySettings={data?.utilitySettings?.data ?? []}
            initialMeterRecords={data?.meterRecords?.data ?? []}
            initialPaymentMethods={data?.paymentMethods?.data ?? []}
        />
    );
}
```

หมายเหตุ: `data?.xxx` (optional chaining ซ้อน) เพราะ `billingStaticDataReadAction` คืน per-field `null` ได้
อยู่แล้วเมื่อ usecase ตัวใดตัวหนึ่ง fail (ดู `settledOrNull` ใน `billingStaticDataRead.action.ts:43-46`) —
`data === null` คือกรณีที่แย่กว่านั้นคือทั้ง action fail ทั้งก้อน (เช่น `getAuthorizedActionContext` throw
ก่อนถึง `Promise.allSettled`) ซึ่งแทบไม่เกิดในทางปฏิบัติเพราะ `DashboardLayout` resolve auth ผ่านมาแล้วก่อน
ถึง page นี้ แต่ handle ไว้เผื่อเพื่อไม่ให้ page crash

### 2. `BillingPageClient.tsx` — component ใหม่ ย้าย logic เดิมทั้งหมดจาก `page.tsx` มา

**ตำแหน่ง:** `app/(dashboard)/billing/components/BillingPageClient.tsx` (ตำแหน่งเดียวกับ component อื่นๆ
ของหน้านี้ เช่น `CycleFilterCard.tsx`, `BillingRoomList.tsx`)

ย้ายทุกอย่างจาก `page.tsx` ปัจจุบันมาไว้ที่นี่ (`'use client'`, state, effects, handlers, JSX ทั้งหมด) โดย
แก้ 2 จุด:

1. **รับ initial props แทนการเริ่ม state ว่างเปล่า:**
   ```ts
   interface BillingPageClientProps {
       initialRoomSubscriptions: RoomSubscriptionCommand[];
       initialBillingConfig: { cutOffDay: number; invoiceOrientation: 'PORTRAIT' | 'LANDSCAPE' } | null;
       initialUtilitySettings: UtilitySettingCommand[];
       initialMeterRecords: MeterRecordCommand[];
       initialPaymentMethods: IResponsePaymentMethod[];
   }

   export function BillingPageClient({
       initialRoomSubscriptions, initialBillingConfig, initialUtilitySettings,
       initialMeterRecords, initialPaymentMethods,
   }: BillingPageClientProps) {
       const [roomSubscriptions] = useState(initialRoomSubscriptions);
       const [billingConfig] = useState(initialBillingConfig);
       const [utilitySettings] = useState(initialUtilitySettings);
       const [meterRecords, setMeterRecords] = useState(initialMeterRecords); // setter ยังใช้ที่ refetchMeterRecords()
       // filter+sort ย้ายมาจาก fetchStatic เดิม — ยังเป็น business rule เดิม (แสดงเฉพาะ payment method ที่ active,
       // เรียงตาม sortOrder) แค่ย้ายมาทำครั้งเดียวตอน derive initial state แทนที่จะทำหลัง fetch เสร็จ
       const [paymentMethods] = useState(() =>
           initialPaymentMethods.filter((pm) => pm.isActive).sort((a, b) => a.sortOrder - b.sortOrder)
       );
       // ... state/effect/handler ที่เหลือทั้งหมดเหมือนเดิมทุกอย่าง ไม่มีการเปลี่ยนแปลง
   }
   ```

2. **ลบ `useEffect`/`fetchStatic` ที่เคยเรียก `billingStaticDataReadAction` ทิ้งทั้งหมด** — ไม่มีการ fetch
   ข้อมูลชุดนี้จาก client อีกต่อไป

`roomSubscriptions`/`billingConfig`/`utilitySettings` ไม่มีจุดไหนเรียก setter อยู่แล้วในโค้ดปัจจุบัน (ไม่มี
mutation ที่แก้ข้อมูลกลุ่มนี้ตรงๆ ในหน้านี้) จึงไม่ต้องมี setter เก็บไว้ก็ได้ — ส่วน `meterRecords` ยังต้องมี
`setMeterRecords` เพราะ `refetchMeterRecords()` (บรรทัด 383-386 เดิม) เรียกใช้อยู่ และ `paymentMethods` ไม่มี
setter เช่นกัน (ไม่มี mutation ในหน้านี้)

### 3. Type ของ props — reuse type ที่มีอยู่แล้ว ไม่สร้างใหม่

`RoomSubscriptionCommand`, `UtilitySettingCommand`, `MeterRecordCommand`, `IResponsePaymentMethod` มี import
อยู่แล้วใน `page.tsx` ปัจจุบัน — ย้าย import ไปที่ `BillingPageClient.tsx` แทน `billingConfig` ใช้ inline type
เดิม (`{ cutOffDay: number; invoiceOrientation: 'PORTRAIT' | 'LANDSCAPE' }`) เหมือนที่ประกาศอยู่แล้วตอนนี้

## Tests

### Business rule tests

ไม่มี — งานนี้เป็นการย้ายตำแหน่งที่เรียก fetch (Server Component แทน client `useEffect`) ไม่มี business
logic ใหม่หรือเปลี่ยนกติกาทางธุรกิจใดๆ (การคำนวณเงิน, guard ต่างๆ ในหน้านี้ไม่ถูกแตะเลย) — `billingStaticDataReadAction`
เองก็มี test ครบอยู่แล้วใน `billingStaticDataRead.action.spec.ts` จากงานก่อนหน้า

### Wiring/plumbing tests

**ไฟล์:** `app/(dashboard)/billing/components/BillingPageClient.spec.tsx` (ใหม่ — component test,
jsdom + Testing Library ตาม `environmentMatchGlobs` ที่ตั้งไว้สำหรับ `app/**/*.spec.tsx`)

- **W1 — ใช้ข้อมูลจาก initial props ทันที ไม่มี loading state คั่นสำหรับ static data**: render
  `<BillingPageClient initialRoomSubscriptions={...} initialBillingConfig={...} .../>` แล้ว assert ว่าเห็น
  ข้อมูลจาก props ปรากฏใน DOM ทันทีตั้งแต่ render แรก (ไม่ต้อง `waitFor`/`act` รอ fetch ใดๆ)
- **W2 — ไม่เรียก `billingStaticDataReadAction` จาก client อีกต่อไป**: `vi.mock` module
  `./actions/billingStaticDataRead.action` แล้ว assert ว่า mock function **ไม่เคยถูกเรียก** หลัง render —
  กัน regression กรณีมีคนเผลอเพิ่ม fetch ซ้ำกลับเข้ามาโดยไม่รู้ตัว
- **W3 — payment methods ที่ได้ต้องถูก filter (เฉพาะ `isActive`) และ sort (ตาม `sortOrder`) จาก initial
  props**: ส่ง `initialPaymentMethods` ที่มีทั้ง active/inactive ปนกันและ sortOrder ไม่เรียง แล้ว assert
  ผลลัพธ์ที่ derive ได้ตรงกับกติกาเดิม (ทดสอบผ่านสิ่งที่ component render ออกมา หรือถ้ามี prop/testid ที่เข้า
  ถึงง่ายกว่า)

ไม่เพิ่ม spec ให้ `page.tsx` เอง (ตาม precedent ของ `app/(dashboard)/page.tsx` และ
`app/(dashboard)/layout.tsx` ที่ไม่มี spec เช่นกัน) เพราะ logic เดียวที่อยู่ใน `page.tsx` หลังแก้คือ
`isResponseError` fallback ธรรมดา ซึ่ง `billingStaticDataRead.action.spec.ts` ครอบคลุมพฤติกรรมของ action
เองไปแล้ว การ mock `next/headers`/`cookies`/Supabase เพิ่มเพื่อ unit-test เปลือกบางๆ นี้ไม่คุ้มค่า
(เข้าเกณฑ์ Pragmatic Testing — เน้นคุณค่า ไม่ใช่ทดสอบทุกไฟล์)

## Verification

1. `pnpm exec vitest run` — ต้องผ่านทั้งหมด รวม 3 test ใหม่ใน `BillingPageClient.spec.tsx`
2. `pnpm exec tsc --noEmit` — ไม่มี type error ใหม่
3. `pnpm exec eslint app/\(dashboard\)/billing/page.tsx app/\(dashboard\)/billing/components/BillingPageClient.tsx` — ไม่มี error ใหม่ (`react-hooks/exhaustive-deps` warning ที่มีอยู่เดิมที่ `previewRoom` ต้องย้ายไปอยู่ใน `BillingPageClient.tsx` ตามเดิม ไม่ใช่ regression ใหม่)
4. Manual (ยังไม่ได้ทำ): เปิด DevTools Network tab ที่หน้า `/billing`, confirm ว่าไม่มี network request เรียก
   `billingStaticDataReadAction` จาก client หลัง hydrate อีกต่อไป, confirm ว่าข้อมูล static โผล่มาพร้อมกับ
   HTML แรกโดยไม่มีช่วงเปล่าคั่น

## สรุปผลการ implement

ทำตามแผนทุกจุด — แยก `page.tsx` เป็น async Server Component (thin) + `BillingPageClient.tsx` (logic เดิม
ทั้งหมด, ย้ายมาแบบ 1:1 ไม่มีการเปลี่ยน business logic ใดๆ) โดยเดินตาม TDD จริง (เขียน spec ก่อน ยืนยัน red
ก่อน implement ทุกไฟล์):

1. `app/(dashboard)/billing/components/billing.types.spec.ts` (ใหม่) — 2 test สำหรับ `sortActivePaymentMethods()`
   ที่แยกออกมาจาก `fetchStatic` เดิมให้เป็น pure function ทดสอบตรงได้ (ยืนยัน red ก่อน: `TypeError:
   sortActivePaymentMethods is not a function` เพราะยังไม่มี implementation)
2. `app/(dashboard)/billing/components/BillingPageClient.spec.tsx` (ใหม่) — ยืนยัน red ก่อน (`Failed to
   resolve import "./BillingPageClient"`) แล้ว implement `BillingPageClient.tsx` ให้ผ่าน
3. `app/(dashboard)/billing/page.tsx` — เปลี่ยนเป็น async Server Component ตามแผน
4. `app/(dashboard)/billing/components/BillingPageClient.tsx` (ใหม่) — ย้าย logic ทั้งหมดจาก `page.tsx` เดิม
   มาโดยไม่เปลี่ยน business rule ใดๆ, รับ 5 initial props แทนการเริ่ม state ว่างเปล่า + fetch เอง

### สิ่งที่ปรับจากแผนตอน implement จริง

- **Test scope ของ wiring tests ปรับจาก 3 ข้อ (W1/W2/W3 แยกกัน) เป็น 2 ข้อจริง**: W3 (payment method
  filter/sort) แยกออกมาเป็น pure-function test ใน `billing.types.spec.ts` ตามแผน แต่ W1 ("เห็นข้อมูลจาก
  props ทันที") กับ W2 ("ไม่เรียก action") **รวมเป็น test เดียว** ใน `BillingPageClient.spec.tsx` เพราะพบว่า
  ข้อมูล static ส่วนใหญ่ (roomSubscriptions ฯลฯ) ไม่ได้ render ตรงๆ ในหน้าหลัก แต่ถูกใช้ผ่าน
  `roomBillingData` ที่ derive จาก `cyclePeriod` (cycle-specific data) ร่วมด้วยเสมอ — จึงต้อง mock
  `billingCycleAction` ให้คืนห้องที่ตรงกับ `initialRoomSubscriptions` ที่ส่งเข้าไป แล้วยืนยันว่า
  `activeSubscriptionCount` ที่ render ออกมาตรงกับที่คำนวณจาก props (พิสูจน์ W1) พร้อมกับ assert ว่า
  `billingStaticDataReadAction` ไม่ถูกเรียกเลย (พิสูจน์ W2) ในการ render เดียวกัน
- **ต้อง mock action module เพิ่มอีก 11 ตัว ที่ไม่ได้ระบุไว้ในแผน**: `BillingPageClient.tsx` static import
  dialog ลูกทั้งหมด (`ConfirmPaymentDialog`, `ReplaceSlipDialog`, `EditInvoiceDialog` ฯลฯ) แม้ dialog เหล่านี้
  จะไม่ได้เปิดในเทส แต่ module graph ของแต่ละ dialog import action ('use server') ที่มี `import "server-only"`
  ทางอ้อมผ่าน `getAuthorizedActionContext` — เจอว่า package `server-only` ไม่ได้ติดตั้งจริงใน `node_modules`
  เลย (เป็น transitive dependency ของ `next` ที่ pnpm ไม่ hoist ให้) ทำให้ Vite resolve ไม่เจอและ throw ทันที
  ถ้า action module ไหนไม่ถูก `vi.mock` ครอบไว้ ต้องไล่ mock เพิ่มทีละตัวจนครบ 11 actions
  (`billingCyclePublishAction`, `billingCycleMarkPaidAction`, `invoiceBatchCreateAction`,
  `invoicePreviewAction`, `meterRecordListAction`, `storageUploadAction`, `slipCreateAction`,
  `invoiceMarkPaidAction`, `invoiceItemReviseAction`, `slipListAction`, `slipUpdateAction`) — เป็น
  pre-existing constraint ของ test setup ไม่เกี่ยวกับ business logic ของงานนี้

### ผลการรัน Quality Gates

- `pnpm exec vitest run` — 147 test files / 789 tests ผ่านทั้งหมด (เพิ่มจาก baseline 786 → +3 test ใหม่)
- `pnpm exec tsc --noEmit` — ไม่มี type error ใหม่ (27 error เดิมทั้งหมดเป็น baseline ที่ไม่เกี่ยวกับไฟล์ที่แก้
  — ตรวจสอบด้วย grep ยืนยันแล้วว่าไม่มี error ใดพาดพิงถึง `billing/page.tsx`, `BillingPageClient`, หรือ
  `billing.types`)
- `pnpm exec eslint` (ไฟล์ที่แก้/เพิ่มทั้งหมด) — 0 error, 1 warning (`react-hooks/exhaustive-deps` ที่
  `previewRoom` ใน `BillingPageClient.tsx:163` — เป็น warning เดิมที่มีอยู่แล้วใน `page.tsx` ก่อนแก้ ไม่ใช่
  regression ใหม่)

### ยังไม่ได้ทำ

Manual verification (ข้อ 4 ใน Verification ด้านบน) — เปิด DevTools Network tab จริงเพื่อยืนยันว่าไม่มี
network request เรียก `billingStaticDataReadAction` จาก client อีกต่อไป และข้อมูลมาพร้อม HTML แรก
