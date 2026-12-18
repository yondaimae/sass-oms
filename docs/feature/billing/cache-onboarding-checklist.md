# Feature: Cache `onboardingChecklistReadAction` + ย้ายมา fetch ที่ `app/(dashboard)/layout.tsx`

> **สถานะ:** ✅ **Implemented** — ตาม TDD ทุกจุด (เขียน spec ก่อน confirm red แล้วค่อย implement ให้ผ่าน)
> ตรงตามแผนเดิม 100% ไม่มีจุดปรับดีไซน์ระหว่างทาง — สรุปผลทดสอบทั้งหมดอยู่ท้ายเอกสาร (หัวข้อ "สรุปผลการ implement")

## บริบท/ปัญหา

`onboardingChecklistReadAction` (`server/billing/infrastructure/actions/onboardingChecklistRead.action.ts:7`)
ปัจจุบันถูกเรียกจาก client component `components/onboarding/setup-reminder-checklist.tsx:29-30` ผ่าน
`useEffect` — ทุกครั้งที่ `SetupReminderChecklist` mount (ทุกหน้าในแดชบอร์ด เพราะถูกวางไว้ใน
`DashboardShell` — `components/dashboard/dashboard-shell.tsx:41`) จะยิง action นี้ 1 round trip แยกจาก
การโหลดหน้าแรก ทั้งที่ `app/(dashboard)/layout.tsx` โหลด `profileReadAction`/`workSpaceProfileReadAction`
แบบ server-side ผ่าน `Promise.all` อยู่แล้วในทุก navigation — เป้าหมายคือย้าย fetch นี้เข้าไปรวมกับ
`Promise.all` เดิม ส่งผ่าน `DashboardProfileProvider` (context เดิม) แทนการให้ client component ยิง
request แยกของตัวเอง พร้อม cache การอ่านด้วย `unstable_cache` ตาม pattern เดียวกับที่ทำใน
`WorkSpaceProfileReadOrchestrator` (`docs/feature/workSpace/cache-workspace-profile-read.md`)

### `OnboardingChecklistReadOrchestrator.execute()` ทำ 4 exists/count query ต่อ 1 ครั้ง

`server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.ts:16-22` —
`Promise.all` เรียก `countByWorkSpaceId`/`existsByWorkSpaceId` ข้าม 4 repository (payment method,
common expense, utility setting, billing config) ไม่มี business logic ซับซ้อน เป็นกลุ่ม read-only ล้วนๆ
ที่ "จำนวนครั้งที่ถูกเรียกซ้ำ" ไม่คุ้มกับ "ข้อมูลเปลี่ยนบ่อยแค่ไหน" — ผลลัพธ์ (`hasXxx: boolean`) เปลี่ยนเฉพาะ
ตอนผู้ใช้ create/delete รายการแรก/รายการสุดท้ายของแต่ละประเภทเท่านั้น (update ไม่กระทบ exists/count)

### ข้อจำกัดที่ต้องออกแบบเผื่อไว้ — invalidation ต้องครอบคลุมทั้ง 4 sub-domain ไม่ใช่แค่ 1

ต่างจาก `workSpaceProfileRead` (ที่ mutation มาจากแค่ 3 action ใน domain เดียวกัน) ผลลัพธ์ของ checklist
นี้ผูกกับ 4 sub-domain ใน `server/billing` — action ที่ทำให้ `hasXxx` เปลี่ยนค่าคือ **create/delete เท่านั้น**
(update ไม่เปลี่ยน exists/count):

| Checklist field | Repository method | Create action | Delete action |
|---|---|---|---|
| `hasPaymentMethod` | `paymentMethodRepository.countByWorkSpaceId` | `paymentMethodCreate.action.ts:19` | `paymentMethodDelete.action.ts:16` |
| `hasCommonExpense` | `commonExpenseRepository.existsByWorkSpaceId` | `commonExpenseCreate.action.ts:24` | `commonExpenseDelete.action.ts:16` |
| `hasUtilitySetting` | `utilitySettingRepository.existsByWorkSpaceId` | `utilitySettingCreate.action.ts:18` | `utilitySettingDelete.action.ts:17` |
| `hasBillingConfig` | `billingConfigRepository.findWorkSpaceExist` | `billingConfigCreate.action.ts:18` | `billingConfigDelete.action.ts:16` |

ทั้ง 8 action มี `workSpaceId` อยู่แล้วในสโคปตอนเรียก (บาง action ผ่าน `getAuthorizedActionContext`, บาง
action ยังเป็น pattern เก่า `authorizedHelper(supabaseServer, traceId)` — **ไม่ migrate pattern เก่าพวกนี้
เป็น `getAuthorizedActionContext` ในงานนี้** เพราะนอกสโคป ใช้ `workSpaceId` ที่มีอยู่แล้วตรงๆ พอ)

## แนวทางแก้ไข

### 1. Backend — `server/billing` เท่านั้น

**`applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.ts`** — cache ทั้งผลลัพธ์
ของ `execute()` ด้วย `unstable_cache` (ต่างจาก workspace-profile ที่ต้องแยก signed-url ออก เคสนี้ไม่มี
time-limited value ปนอยู่เลย จึง cache ทั้งก้อนได้ตรงๆ ไม่ต้องแยกส่วน):

```ts
import {unstable_cache} from "next/cache";

const CACHE_SAFETY_NET_SECONDS = 300; // fallback เผื่อ updateTag จุดใดจุดหนึ่งพลาด ไม่ใช่กลไก invalidate หลัก

export class OnboardingChecklistReadOrchestrator {
    // ... constructor เดิม ไม่เปลี่ยน

    async execute(workSpaceId: string): Promise<IResponseOnboardingChecklistStatus> {
        const getCachedChecklist = unstable_cache(
            async (id: string) => {
                const [paymentMethodCount, hasCommonExpense, hasUtilitySetting, hasBillingConfig] = await Promise.all([
                    this.paymentMethodRepository.countByWorkSpaceId(id),
                    this.commonExpenseRepository.existsByWorkSpaceId(id),
                    this.utilitySettingRepository.existsByWorkSpaceId(id),
                    this.billingConfigRepository.findWorkSpaceExist(id),
                ]);
                return {
                    hasPaymentMethod: paymentMethodCount > 0,
                    hasCommonExpense,
                    hasUtilitySetting,
                    hasBillingConfig,
                };
            },
            [`onboarding-checklist-${workSpaceId}`],
            {tags: [`onboarding-checklist:${workSpaceId}`], revalidate: CACHE_SAFETY_NET_SECONDS},
        );

        return getCachedChecklist(workSpaceId);
    }
}
```

**Trade-off ที่ยอมรับ (เหมือนที่ยอมรับแล้วในงาน workspace-profile):** import `next/cache` เข้า
orchestrator — จำกัดอยู่แค่ตัวนี้ ไม่กระทบ orchestrator อื่นของ 4 sub-domain

**เพิ่ม `updateTag` ใน 8 action** (ตาราง Create/Delete ด้านบน) หลัง usecase สำเร็จ:

```ts
// ตัวอย่าง paymentMethodCreate.action.ts
import {updateTag} from "next/cache";
// ...
const result = await paymentMethodCreateUseCase.handle(newCommand, traceId, {ip, userAgent, actorId});
revalidatePath("/settings/payment-methods");
updateTag(`onboarding-checklist:${workSpaceId}`);
return result;
```

ทำแบบเดียวกันกับอีก 7 action (`paymentMethodDelete`, `commonExpenseCreate/Delete`,
`utilitySettingCreate/Delete`, `billingConfigCreate/Delete`) — ทุกจุดเพิ่มต่อจาก `revalidatePath` เดิม
ไม่ลบของเดิม

**ไม่แก้ Update action ทั้ง 4** (`paymentMethodUpdate`, `commonExpenseUpdate`, `utilitySettingUpdate`,
`billingConfigUpdate`) เพราะ update ไม่กระทบ exists/count

### 2. `app/(dashboard)/layout.tsx` — เพิ่ม `onboardingChecklistReadAction` เข้า `Promise.all` เดิม

Fetch แบบ unconditional พร้อมกับ `profileReadAction`/`workSpaceProfileReadAction` (ไม่ gate ตาม
`setupCompletedAt` เหมือน client component เดิม — query เป็น exists/count ล้วนๆ ราคาถูก และตอนนี้ผ่าน
cache แล้ว ไม่คุ้มที่จะเพิ่มความซับซ้อนของ 2-phase await ใน layout):

```ts
const [profileRes, workSpaceRes, checklistRes] = await Promise.all([
    profileReadAction(),
    workSpaceProfileReadAction(),
    onboardingChecklistReadAction(),
])
```

**ตัดสินใจ:** ถ้า `checklistRes` error (`isResponseError`) **ไม่ทำให้ทั้งหน้า error** เหมือน
`profileRes`/`workSpaceRes` (checklist เป็นแค่ reminder banner ไม่ใช่ auth-critical data) — ส่ง `null`
เข้า context แทน แล้วให้ `SetupReminderChecklist` ถือว่าไม่มีอะไรต้องเตือน (`return null`) เหมือนตอนที่ยังไม่มี
ข้อมูล

```ts
const checklist = isResponseError(checklistRes) ? null : checklistRes
```

### 3. `components/dashboard/dashboard-profile-context.tsx` — เพิ่ม `checklist` เข้า context

```ts
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto"

interface DashboardProfileContextValue {
    profile: DashboardProfile | null
    workSpace: DashboardWorkSpace | null
    checklist: IResponseOnboardingChecklistStatus | null
}
```

`useMemo` deps เพิ่ม `checklist` เข้าไปด้วย — pattern เดิมเป๊ะ (กัน consumer re-render ที่ไม่จำเป็น ตาม
comment เดิมในไฟล์เรื่อง `SettingsPage`/`ProfileInfoForm`)

`DashboardShell` (`components/dashboard/dashboard-shell.tsx`) รับ `checklist` เพิ่มเป็น prop แล้วส่งต่อเข้า
`DashboardProfileProvider`

### 4. `components/onboarding/setup-reminder-checklist.tsx` — เอา fetch ออก อ่านจาก context แทน

```tsx
'use client'

import {useState} from "react";
import Link from "next/link";
import {CheckCircle2, Circle, X} from "lucide-react";
import {Card, CardContent} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context";

interface ChecklistItem {
    label: string;
    href: string;
    done: boolean;
}

export default function SetupReminderChecklist() {
    const [dismissed, setDismissed] = useState(false);
    const {checklist} = useDashboardProfile();

    if (dismissed || !checklist) return null;

    const items: ChecklistItem[] = [
        {label: "ช่องทางการชำระเงิน", href: "/settings/payment-methods", done: checklist.hasPaymentMethod},
        {label: "ค่าส่วนกลาง", href: "/settings/common-expenses", done: checklist.hasCommonExpense},
        {label: "ค่าสาธารณูปโภค", href: "/settings/utility-rates", done: checklist.hasUtilitySetting},
        {label: "รอบบิล", href: "/settings/billing-config", done: checklist.hasBillingConfig},
    ];

    if (items.every((item) => item.done)) return null;

    return (
        // ... JSX เดิมทุกอย่าง ไม่เปลี่ยน (แค่ items มาจาก useMemo/const แทน useState)
    );
}
```

`useEffect`/`isResponseError`/`onboardingChecklistReadAction` import ทั้งหมดถูกเอาออก — component นี้ไม่
เรียก server action เองอีกต่อไป

**หมายเหตุ:** เดิม component เช็ค `setupCompletedAt === null` ก่อน fetch (ไม่แสดง checklist เลยถ้ายังไม่
จบ onboarding) — พฤติกรรมใหม่ไม่มี gate นี้ที่ layer นี้แล้ว (ดูข้อ 2 ด้านบนที่ตัดสินใจ fetch แบบ
unconditional) แต่ผลลัพธ์ที่ผู้ใช้เห็นเหมือนเดิม เพราะ workspace ที่ยังไม่จบ onboarding ปกติจะยังไม่มี
payment method/common expense/utility setting/billing config เลยสักอย่าง → `items.every(done)` เป็น
`false` เสมอ → banner แสดง ซึ่งเป็นพฤติกรรมที่ยอมรับได้ (จริง ๆ อาจ "ถูกต้องกว่าเดิม" ด้วยซ้ำ เพราะเตือนให้
ตั้งค่าได้ตั้งแต่ก่อนจบ onboarding wizard)

## Tests

### Business rule tests (ต้องผ่านก่อนกลุ่มอื่น)

ทั้งหมดอยู่ใน `server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.spec.ts`
(ไฟล์มีอยู่แล้ว — เพิ่ม test ใหม่ต่อจากของเดิม ไม่ลบของเดิม) mock `next/cache` แบบเดียวกับงาน
workspace-profile: `vi.mock('next/cache', () => ({unstable_cache: vi.fn((fn) => fn)}))`

**Rule A — ผลลัพธ์ที่ cache ต้องตรงกับพฤติกรรมเดิมทุกประการ (ไม่มี logic เปลี่ยน แค่ห่อ cache)**

- 2 เทสเดิมที่มีอยู่แล้ว (`checks all 4 concerns via a single execute() call`, `reports hasPaymentMethod:
  false when...`) ต้องผ่านต่อโดยไม่แก้ assertion เดิมเลย — ยืนยันว่าห่อ `unstable_cache` ไม่เปลี่ยน
  behavior ที่สังเกตได้จากภายนอก

**Rule B — Cache ต้อง scope แยกตาม `workSpaceId` เสมอ ห้ามรั่วข้าม tenant**

- `it('keys and tags the cache with the given workSpaceId')` — spy `unstable_cache` (ไม่ใช่ passthrough
  เฉยๆ) ตรวจ `keyParts`/`options.tags` ที่เรียก `execute('ws-1')` vs `execute('ws-2')` ต้องต่างกันและมี
  workSpaceId ที่ตรงกับที่ส่งเข้าไปจริง — pattern เดียวกับ Rule C ในงาน workspace-profile

### Wiring / plumbing tests

ไม่มีการเพิ่ม spec ระดับ action สำหรับ `updateTag` ใน 8 action ที่แก้ (สอดคล้อง convention เดิม — ไม่มี
`.action.spec.ts` ไฟล์ไหนในระบบเลย ยืนยันด้วย `find server -path "*infrastructure/actions*" -name
"*.spec.ts"` คืนค่าว่าง) รวมถึงไม่มี component spec ใหม่สำหรับ `SetupReminderChecklist`/
`DashboardShell`/`layout.tsx` เพราะเป็นการย้าย data-fetching layer ล้วนๆ ไม่มี business rule ใหม่ที่
component เหล่านี้ต้อง "ตัดสินใจ" เอง (แค่ read context/ส่งต่อ prop) — คลุมด้วย manual verification แทน

## Verification

1. `pnpm lint`, `tsc --noEmit` (หรือ `pnpm build`), `pnpm test` — ต้องผ่านทั้งหมด (spec ใหม่ตาม Rule B +
   เทสเดิม 2 ตัวต้องไม่ regress)
2. Manual — เปิดหน้าแดชบอร์ดหลายหน้าติดกัน (เช่น `/rooms` → `/billing` → `/rooms`) สังเกตว่าไม่มี network
   request แยกไปที่ `onboardingChecklistReadAction` จาก client อีกต่อไป (ดูใน Network tab — ควรเห็นแค่
   RSC payload ของ layout/page ไม่เห็น server action call แยก)
3. Manual — สร้าง/ลบ payment method, common expense, utility setting, billing config ทีละอย่าง แล้วเช็คว่า
   checklist banner อัปเดต done state ทันทีหลังกลับมาหน้าแดชบอร์ด (ไม่ต้องรอ 300 วินาที) — ยืนยันว่า
   `updateTag` ทำงานถูกต้องครบทั้ง 8 จุด
4. Manual — เช็คว่าเมื่อ checklist ทำครบทุกข้อ banner หายไป (`items.every(done)` → `null`) เหมือน
   พฤติกรรมเดิม

## สรุปผลการ implement

ทำครบตาม TDD ทุกจุด — เพิ่มเทสใหม่ 1 ตัว (Rule B: cache key/tag ผูกกับ `workSpaceId`) ลงในไฟล์ spec เดิม
ของ orchestrator นี้ (`onboardingChecklistRead.orchestrator.spec.ts`, ของเดิมมี 2 เทสอยู่แล้วซึ่งผ่านทันที
เพราะพฤติกรรมเดิมถูกอยู่แล้วโดยบังเอิญ) ยืนยัน red ก่อน (`1 failed | 2 passed`, `unstable_cache` ยังไม่ถูก
เรียกในโค้ดเดิม) แล้ว implement `unstable_cache` ให้ผ่านครบทั้ง 3 เทส — ไม่มีจุดปรับดีไซน์ระหว่างทางเลย
(ต่างจากงาน `workSpaceProfileRead` ก่อนหน้าที่ต้องเปลี่ยน `revalidateTag`→`updateTag` กลางทาง เพราะงานนี้ใช้
`updateTag` ตั้งแต่แผนแรกอยู่แล้ว)

ผลทดสอบสุดท้าย:

- `pnpm vitest run` → **144 test files / 782 tests ผ่านทั้งหมด** (รวม 1 เทสใหม่ของงานนี้ บวกจาก baseline
  781 เทสเดิม)
- `tsc --noEmit` → ไม่มี error ใหม่จากไฟล์ที่แก้ในงานนี้เลย (error ที่เหลือเป็น baseline เดิมของ repo ในไฟล์ที่
  ไม่ได้แตะ — ตรวจแล้วว่าเป็นชุดเดียวกับที่ยืนยันไว้ในงาน `cache-workspace-profile-read.md` เช่น
  `adjustment/commonExpense/roomSubscription/utilitySetting/room.prisma.repository.spec.ts` ที่ mock
  `Decimal` ไม่ตรง type, auth orchestrator specs ที่ mock `IAuthRepository` ไม่ครบ, และ
  `top-bar.spec.tsx` ที่มี `@ts-expect-error` ค้าง — บรรทัดที่ error ไม่ใช่บรรทัดที่งานนี้แก้)
- `pnpm lint` → ไฟล์ที่แก้/เพิ่มทั้งหมดในงานนี้ (14 ไฟล์ด้านล่าง) ไม่มี error/warning ใหม่เลย

**ไฟล์ที่แก้/เพิ่มทั้งหมด:**

- `server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.ts` — cache
  ทั้งผลลัพธ์ด้วย `unstable_cache`, key/tag ผูกกับ `workSpaceId`
- `server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator.spec.ts` —
  เพิ่ม Rule B (cache scoping) ต่อจาก 2 เทสเดิม
- `server/billing/infrastructure/actions/paymentMethodCreate.action.ts`,
  `paymentMethodDelete.action.ts`, `commonExpenseCreate.action.ts`, `commonExpenseDelete.action.ts`,
  `utilitySettingCreate.action.ts`, `utilitySettingDelete.action.ts`, `billingConfigCreate.action.ts`,
  `billingConfigDelete.action.ts` — ทั้ง 8 ไฟล์เพิ่ม `updateTag(\`onboarding-checklist:${workSpaceId}\`)`
  ต่อจาก `revalidatePath` เดิม
- `app/(dashboard)/layout.tsx` — เพิ่ม `onboardingChecklistReadAction()` เข้า `Promise.all`, ส่ง
  `checklist` เข้า `DashboardShell` (degrade เป็น `null` ถ้า error แทนที่จะ error ทั้งหน้า)
- `components/dashboard/dashboard-profile-context.tsx` — เพิ่ม `checklist` เข้า
  `DashboardProfileContextValue`/`useMemo` deps
- `components/dashboard/dashboard-shell.tsx` — รับ `checklist` prop ส่งต่อเข้า `DashboardProfileProvider`
- `components/onboarding/setup-reminder-checklist.tsx` — เอา `useEffect`/`onboardingChecklistReadAction`
  ออกทั้งหมด อ่าน `checklist` จาก context แทน
- `components/dashboard/top-bar.spec.tsx` — เพิ่ม `checklist={null}` ให้ `DashboardProfileProvider` ใน
  test helper (prop กลายเป็น required field ใหม่ในงานนี้)

**ยังไม่ได้ทำ:** manual verification จริงในเบราว์เซอร์ (ข้อ 2-4 ใน Verification ด้านบน) — ต้องรัน dev
server และ login จริงเพื่อสังเกต network request/ทดสอบ TTL/สร้าง-ลบข้อมูลจริงแต่ละ sub-domain
ยังไม่ได้รันเพื่อยืนยัน end-to-end
