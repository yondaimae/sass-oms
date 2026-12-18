# Fix: ปุ่ม "สร้าง Invoice" หายไปทั้งแถบทันทีที่มี BillingCycle เกิดขึ้นแล้ว แม้ยังมีห้องที่ยังไม่ออกบิล

> **สถานะ:** ✅ **Implemented** — ตาม TDD (เขียน spec ของ `shouldShowGenerateBar()` ก่อน confirm red แล้วค่อย
> implement) แก้จุดเดียวใน `page.tsx` ตรงตามแผน

## บริบท/ปัญหา

Bug report จาก user: "เลือกห้องเฉพาะบางห้องตอนสร้าง BillingCycle ครั้งแรก แล้วห้องที่ไม่ได้เลือกตอนนั้น (หรือห้อง
ใหม่ที่เพิ่มเข้ามาทีหลัง) กลับสร้าง invoice ไม่ได้อีกเลยภายใน BillingCycle เดียวกัน"

### สืบจนถึง root cause จริง — ไม่ใช่บั๊ก backend

ตรวจ `InvoiceBatchCreateOrchestrator.execute()` (`server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator.ts:22-75`)
ทีละบรรทัด:

- `findOrCreateForPeriod()` (บรรทัด 36-44) — หา `BillingCycle` เดิมด้วย `{workSpaceId, startDate, endDate}`
  (ไม่รวม `dueDate`) ก่อนเสมอ ถ้าเจอ**คืนตัวเดิม ไม่สร้างซ้ำ** — เรียกซ้ำกี่ครั้งก็ได้ผลลัพธ์เป็น cycle เดียวกัน
- guard เดียวที่มีคือ `if (cycle.status !== 'DRAFT') throw BillingCycleNotDraftError` (บรรทัด 46-48) — บล็อกแค่
  ตอน cycle ถูก publish/mark paid ไปแล้วเท่านั้น ไม่บล็อกตอนยังเป็น DRAFT
- `eligibleRoomIds` (บรรทัด 49-55) — loop `command.roomIds` ที่ frontend ส่งมา เช็คว่าห้องนั้นมี invoice ใน
  cycle นี้อยู่แล้วหรือยัง (`invoiceRepository.findByRoomAndCycle`) ถ้ายังไม่มี → eligible
- `appendInvoicesToCycle()` (บรรทัด 68-74) — insert invoice ใหม่เข้า cycle เดิมที่มีอยู่แล้ว ไม่ใช่ replace

**สรุป: backend รองรับการเพิ่มห้องเข้า cycle เดิมที่ยังเป็น DRAFT อยู่แล้วสมบูรณ์ ปัญหาไม่ได้อยู่ตรงนี้**

### Root cause จริง — `app/billing/page.tsx:541`

```tsx
{!existingCycle && (
    <div className="fixed inset-x-0 bottom-0 ...">
        ...
        <Button onClick={handleGenerate} disabled={!canGenerate}>
            สร้าง Invoice ({selectedCount} ห้อง)
        </Button>
    </div>
)}
```

`existingCycle` (บรรทัด 193): `cyclePeriod?.id && cyclePeriod.status ? cyclePeriod : undefined` — truthy ทันทีที่
มี `BillingCycle` แถวไหนก็ตามอยู่แล้วสำหรับเดือนนี้ **ไม่สนใจเลยว่ายังมีห้องที่ยังไม่ได้ออกบิลเหลืออยู่ไหม** —
ผลคือทั้งแถบปุ่ม "สร้าง Invoice" (ที่เป็นจุดเดียวที่เรียก `handleGenerate()` → `invoiceBatchCreateAction`) **หายไป
จากหน้าจอทั้งหมด** ทันทีที่ cycle ถูกสร้างครั้งแรก ไม่ว่าจะเลือกครบทุกห้องหรือไม่ก็ตาม — checkbox เลือกห้องใน
`BillingRoomList` (บรรทัด 524-537) ยังคงแสดงอยู่ปกติ (ไม่ได้ถูก gate ด้วย `!existingCycle`) ผู้ใช้เลือกห้องได้
แต่ไม่มีปุ่มให้กดส่งอีกต่อไป — ตรงกับอาการที่ user เจอเป๊ะๆ (ไม่ใช่ error จาก backend เลย เป็นแค่ UI ที่ไม่มีทาง
เรียก action)

## แนวทางแก้ไข — Frontend-only

เงื่อนไขที่ควรใช้ตัดสินว่าจะโชว์แถบปุ่มหรือไม่ ไม่ใช่ "cycle มีอยู่หรือยัง" แต่ควรเป็น **"ยังมีห้องที่ยังไม่ได้ออก
บิล (eligible) เหลืออยู่ไหม และ cycle (ถ้ามี) ยังเป็น DRAFT อยู่ไหม"** — ตรงกับ guard ฝั่ง backend ที่
`InvoiceBatchCreateOrchestrator` ใช้จริง (กัน dead-end: กดแล้วโดน `BillingCycleNotDraftError` กลับมา)

แยกเป็น pure function ที่ทดสอบได้โดยไม่ต้อง render ทั้งหน้า (หน้านี้ไม่มี spec อยู่เดิม เพราะ fetch-on-flag ผูก
กับ server action หลายตัว — ตาม Pragmatic Testing เขียน unit test เฉพาะ logic ที่ตัดสินใจสำคัญพอ ไม่ไล่ mock
ทั้งหน้า):

```ts
// app/billing/billingGenerateBar.ts
export function shouldShowGenerateBar(eligibleRoomCount: number, cycleStatus?: 'DRAFT' | 'PUBLISHED' | 'PAID'): boolean {
    if (eligibleRoomCount === 0) return false;
    return cycleStatus === undefined || cycleStatus === 'DRAFT';
}
```

`page.tsx` เปลี่ยนจาก `{!existingCycle && (...)}` เป็น
`{shouldShowGenerateBar(eligibleIds.size, existingCycle?.status) && (...)}`

## Tests

### Business rule tests (ออกแบบก่อน implement)

- **Rule A** — `it('shows the generate bar when no cycle exists yet and there are eligible rooms')`
- **Rule B** — `it('shows the generate bar when the cycle exists, is still DRAFT, and eligible rooms remain (the bug this fix closes)')`
- **Rule C** — `it('hides the generate bar when there are no eligible rooms left, regardless of cycle status')`
- **Rule D** — `it('hides the generate bar when the cycle has been published (no longer DRAFT), even if eligible rooms remain')`
  ป้องกัน dead-end ปุ่ม (กดแล้ว backend โยน `BillingCycleNotDraftError`)
- **Rule E** — `it('hides the generate bar when the cycle has been marked paid')`

### Wiring

- `page.tsx` เปลี่ยนแค่เงื่อนไข render จุดเดียว ไม่มี logic อื่นเปลี่ยน — ไม่ต้องมี wiring test แยก (ความเสี่ยง
  ต่ำ, ครอบด้วย manual verify)

## Verification

1. `pnpm lint` / `tsc --noEmit` / `pnpm test` ผ่านทั้งหมด
2. Manual บน `pnpm dev`: สร้าง BillingCycle ด้วยการเลือกบางห้อง (ไม่ครบ) → เห็นแถบปุ่ม "สร้าง Invoice" ยังอยู่
   สำหรับห้องที่เหลือ → เลือกห้องที่เหลือ กดสร้าง → invoice ห้องนั้นถูกเพิ่มเข้า cycle เดิม (ไม่ใช่ cycle ใหม่)
   → เมื่อครบทุกห้องแล้ว แถบปุ่มหายไปเอง (ไม่มี eligible room เหลือ) → publish cycle แล้วเพิ่มห้องใหม่เข้ามาทีหลัง
   (ห้องที่เพิ่งสร้าง) → แถบปุ่มไม่โผล่มาอีก (cycle ไม่ใช่ DRAFT แล้ว) ตรงตาม Rule D

> **หมายเหตุ (ภายหลัง):** Rule D/E ของเอกสารนี้ถูก **supersede** แล้วโดย
> `docs/feature/billing/allow-missed-room-invoice-after-publish.md` — policy เปลี่ยนเป็นอนุญาตให้เพิ่ม
> invoice ห้องที่ตกหล่นเข้ารอบที่ publish/paid ไปแล้วได้ (แถบปุ่มจึงไม่ซ่อนตาม cycle status อีกต่อไป) เอกสารนี้
> ยังคงถูกต้องตามที่ implement ไว้ ณ ตอนนั้น เก็บไว้เพื่อ trace ประวัติเหตุผลเดิมเท่านั้น
