# Billing Report — แสดง Audit Trail บนหน้า `/billing/report` (การ์ด UI เดิม)

> **สถานะ:** ✅ **Implemented** — ตาม TDD ทุกไฟล์ (เขียน spec ก่อน confirm red แล้วค่อยแก้โค้ดให้ผ่าน) implement
> ตรงตามแผนทุกจุด ไม่มีจุดที่ต้องปรับดีไซน์ระหว่างทาง
>
> **Revision 2 (เพิ่มทีหลัง)** — ปรับ layout/interaction ของการ์ดต่อห้อง ตาม UX spec ที่ user ให้มาเพิ่มเติม:
> 1. **Full-width + Accordion** — เปลี่ยนจาก grid การ์ด (`sm:grid-cols-2 xl:grid-cols-3`) เป็น full-width
>    stacked list, ห่อด้วย `<Accordion type="multiple">` (shadcn/Radix, มีอยู่แล้วที่
>    `components/ui/accordion.tsx`) — แต่ละห้องเป็น `AccordionItem` พับเก็บโดย default (เห็นแค่ห้อง/สถานะ/
>    ยอดรวมตอนพับ) กดเพื่อขยายดูรายการ/มิเตอร์
> 2. **แยก badge ตามความยาว/ความหมาย** — รายการที่ถูกยกเลิก (`state: 'removed'`) ใช้ badge สั้นๆ วางแบบ inline
>    ต่อจากชื่อรายการ (ชื่อไม่ขีดฆ่า มีแค่ตัวเลขที่ขีดฆ่า) ส่วนรายการที่ถูกแก้ไข/เพิ่ม (`state: 'revised'`) ใช้
>    sub-line แยกบรรทัดใต้ชื่อ (มี tree-connector เส้นซ้าย) เพราะข้อความเหตุผลยาวกว่า วางแบบ inline จะล้น/ทับกับ
>    ยอดเงินด้านขวา — สี/ไอคอนแยกตาม `reason` จริง ไม่ใช่แค่ตาม `state`: correction=เหลือง/ดินสอ,
>    added=ฟ้า/ป้าย, carried-over=ม่วง/ลูกศร, removed ทุกเหตุผล=แดง/ban
>
> **Scope ที่ตัดออกโดยตั้งใจ** (ไม่ได้อยู่ใน 2 ข้อที่ user ระบุเป็นตัวเลขชัดเจน, ปรากฏแค่ใน reference mockup
> ประกอบ):
> - **ไม่เพิ่มปุ่ม "PDF" แยกต่อห้อง** — mockup มีปุ่มนี้ในหัวการ์ด แต่ export ปัจจุบันเป็น `window.print()`
>   ของทั้งหน้า การทำปุ่มที่กดแล้ว "print เฉพาะห้องนี้" จริงๆ ต้องแยก print stylesheet/isolate content ใหม่
>   ทั้งหมด ไม่ใช่แค่ต่อยอดของเดิม — ถ้าต้องการฟีเจอร์นี้จริงควรแยกคุย scope ต่างหาก
> - **ไม่คำนวณตัวเลขส่วนต่าง (เช่น `(-100.00 ฿)`) ที่เห็นใน mockup** — ตัวเลขนั้นต้องเดิน `referenceId` chain
>   หา "ยอดก่อนแก้ไข" มาหักลบ ซึ่งบางเคส (เช่น `REASON_ADDED` ที่ไม่มี predecessor เลย) ไม่มีค่าให้ diff ได้จริง
>   ตัวเลขใน mockup อ่านได้ว่าเป็นตัวอย่างประกอบ ไม่ใช่ spec ที่ต้อง match เป๊ะ — sub-line ตอนนี้แสดงแค่
>   `item.reason` เฉยๆ ไม่มีตัวเลขส่วนต่างกำกับ (ถ้าต้องการเพิ่มทีหลังทำได้ แต่ต้องออกแบบว่า "ส่วนต่างจากอะไร"
>   ให้ชัดก่อน)
> - **ไม่แตะ `BillingReportSummaryCard`** — mockup มีเวอร์ชัน bullet-list ง่ายๆ ของสรุปภาพรวม แต่ 2 ข้อที่ user
>   ระบุพูดถึงแค่ "room cards" เท่านั้น สรุปภาพรวมด้านบนคงเดิมทุกประการ
>
> **Revision 3 — เพิ่มปุ่ม "พิมพ์เฉพาะห้องนี้" ตามที่ user ขอทีหลัง** (จุดที่ตัดออกใน Revision 2 ถูกขอกลับมา):
> - `BillingReportRoomCard.tsx` เลิกใช้ `AccordionTrigger` wrapper (ที่ห่อ trigger+chevron เป็นก้อนเดียว) มา
>   ประกอบ `AccordionPrimitive.Header`/`AccordionPrimitive.Trigger` เอง เพื่อวางปุ่มพิมพ์เป็น sibling ของปุ่ม
>   trigger (ปุ่มซ้อนปุ่มผิด HTML semantics + จะโดน trigger's click ครอบไปด้วยถ้าซ้อนกัน) — ไม่แก้
>   `components/ui/accordion.tsx` ที่ใช้ร่วมกับ `AuditTimeline.tsx` เพื่อลด blast radius
> - `page.tsx` เปลี่ยน `Accordion` เป็น controlled (`value`/`onValueChange`) เก็บ `openRooms` เอง — จำเป็นเพราะ
>   `AccordionContent` unmount ตอนพับ (Radix ใช้ `Presence`) การ "พิมพ์ห้องที่กำลังพับอยู่" ต้อง force เปิดก่อน
>   ไม่งั้นเนื้อหาจะไม่อยู่ใน DOM ตอน `window.print()` ทำงาน
> - `printRoomId` state คุม `print:hidden` ของ**การ์ดห้องอื่นทุกห้อง + `BillingReportSummaryCard`** (สรุปรวม
>   ทุกห้องไม่ควรอยู่ในกระดาษที่ต้องการแค่ห้องเดียว) — ใช้ `setTimeout(..., 250)` รอ accordion expand animation
>   ก่อนเรียก `window.print()` กัน content โดน `overflow-hidden` ตัดกลางอนิเมชัน, ใช้ `afterprint` event (ยิงทั้ง
>   ตอนพิมพ์จริงและกด cancel) reset กลับปกติเสมอ
> - **ไม่ทดสอบ** timer/`window.print()`/`afterprint` wiring ด้วย automated test (เป็น browser-API glue code
>   ความเสี่ยงต่ำ ไม่ใช่ business logic) — ทดสอบด้วย manual verify แทน ส่วนที่ทดสอบได้จริงคือ contract ของ
>   `BillingReportRoomCard` เอง (`onPrintRoom` callback ถูกเรียกด้วย id ถูกต้อง, `isHiddenForPrint` toggle
>   `print:hidden` ถูกต้อง) ครอบด้วย unit test ครบแล้ว
>
> ต่อเนื่องจาก `docs/feature/billing/billing-report.md` — **ไม่ใช้ดีไซน์ ledger table ที่ค้างอยู่ใน §2.0 ของ
> เอกสารนั้น** ตามที่ตกลงกัน (คง UI การ์ดต่อห้อง `BillingReportRoomCard` เวอร์ชันปัจจุบันที่ deploy อยู่แล้ว) —
> งานรอบนี้เปลี่ยนแค่ **ข้อมูลที่แสดงในการ์ดเดิม** ไม่แตะ layout/ledger table

## บริบท/ปัญหา

จากบทสนทนา (ดู `docs/fix/billing/generation-and-revise-integrity.md` ที่เพิ่งแก้บั๊กข้อมูลซ้ำไปก่อนหน้านี้):
user ตกลงว่าอยากเห็น "audit-trail" บนรายงาน โดยชัดเจนว่าไม่ใช่ full old→new diff (นั่นเป็นหน้าที่ของ
`/billing/audit-log` ที่มีอยู่แล้ว) แต่คือ **ไม่ให้มีตัวเลข/รายการไหนบนรายงานที่ดูลอยๆ อธิบายไม่ได้** — ตรง
กับสาเหตุที่ user ไม่ไว้ใจรายงานตั้งแต่แรก (ข้อมูลซ้ำ/หาย โดยไม่มีคำอธิบาย) 2 จุดที่ระบุไว้ชัดเจน:

### จุดที่ 1 — รายการที่ถูกแก้ไขแล้ว หน้าตาเหมือนรายการปกติทุกประการ

`InvoiceItem.reason` (`server/billing/domain/constants/auditReason.constant.ts`) แยกความหมายไว้อยู่แล้ว:
`REASON_INITIAL` ('บันทึกประจำเดือน') vs `REASON_CORRECTION` ('แก้ไขข้อมูล') vs `REASON_ADDED`
('เพิ่มรายการผ่านการแก้ไขบิล') vs `REASON_CARRIED_OVER` ('ยกยอดจากงวดก่อนหน้า') ฯลฯ — field นี้ถูกส่งมาถึง
frontend อยู่แล้ว (`IResponseInvoiceItem = InvoiceItemProps` มี `reason` เป็น field หนึ่ง,
`billingCycle.dto.ts:30`) แต่ `BillingReportRoomCard.tsx` ไม่เคยอ่าน/แสดงเลย — **ไม่ต้องแก้ backend อะไรเลย
ข้อมูลมีอยู่แล้ว แค่ไม่ถูกใช้**

### จุดที่ 2 — รายการที่ถูกยกเลิก/เลื่อนเก็บเงิน หายไปเงียบๆ ไม่มีร่องรอย

`BillingReportRoomCard.tsx:18` กรอง `invoice.invoiceItems.filter((item) => item.isActive !== false)` — ตัด
ทุกแถวที่ `isActive: false` ทิ้งหมด ซึ่งปนกันอยู่ 2 ความหมายที่ต่างกันโดยสิ้นเชิง:

1. **Superseded (ถูกแทนที่)** — แถวเก่าของรายการที่ถูกแก้ไข (revise) มีแถวใหม่ active มาแทนแล้ว
   (`referenceId` ของแถวใหม่ชี้กลับมาแถวนี้) — **ควรซ่อนจริง** เพราะแถวใหม่แสดงแทนอยู่แล้ว (ซ่อนถูกจุดนี้คือสิ่ง
   ที่ `docs/fix/billing/generation-and-revise-integrity.md` เพิ่งแก้ไม่ให้ซ้ำ)
2. **Terminal removal (ถูกลบ/ยกเลิกถาวร)** — `SpecialChargeInvoiceReviseStrategy.deactivateSource()` /
   `RoomSubscriptionInvoiceReviseStrategy` (deactivateSource, ดู
   `invoiceItemRevise.orchestrator.ts:60-63` op: 'delete') set `isActive: false` บนแถวเดิมตรงๆ พร้อม
   `reason` (`REASON_WAIVED`/`REASON_DEFERRED`/`REASON_REMOVED_FROM_INVOICE`/
   `REASON_SUBSCRIPTION_CANCELLED`) **โดยไม่สร้างแถวใหม่มาแทน** — แถวนี้จะไม่ปรากฏที่ไหนบนรายงานอีกเลย เพราะ
   filter ปัจจุบันตัดทิ้งเหมือนกับกรณีที่ 1 ทุกประการ ทั้งที่ควรแสดงเป็นหลักฐานว่า "รายการนี้เคยมี แล้วถูกยกเลิก
   เพราะอะไร"

`BillingReportRoomCard.tsx` ตอนนี้แยกแยะ 2 กรณีนี้ไม่ได้เลยเพราะดูแค่ `isActive` เฉยๆ

## แนวทางแก้ไข — Frontend-only (เหมือนฟีเจอร์รายงานเดิม ไม่ต้องแก้ backend)

### 2.1 Pure function ใหม่ — แยก "superseded" ออกจาก "terminal removal"

```ts
// app/billing/report/components/billingReport.auditTrail.ts
import {REASON_INITIAL} from "@/server/billing/domain/constants/auditReason.constant";
import {IResponseInvoiceItem} from "@/server/billing/applications/dto/billingCycle.dto";

export type ReportLineItemState = 'normal' | 'revised' | 'removed';

export interface ReportLineItem {
    item: IResponseInvoiceItem;
    state: ReportLineItemState;
}

// "leaf" ของแต่ละสาย correction เท่านั้นที่แสดง — แถวไหนก็ตามที่มีแถวอื่น (active หรือ inactive ก็ตาม) referenceId
// ชี้มาหา ถือว่าถูกแทนที่ไปแล้ว ไม่แสดงซ้ำ (คงพฤติกรรมเดิมที่ docs/fix/billing/generation-and-revise-integrity.md
// เพิ่งปิดบั๊กไป) — ส่วนแถวที่ไม่มีอะไรชี้มาหาเลยคือปลายทางจริงของประวัติเส้นนั้น ไม่ว่าจะ active (แก้ไขล่าสุด) หรือ
// inactive (ยกเลิก/เลื่อนเก็บเงินถาวร ไม่มีแถวใหม่มาแทน) — ต้องเช็คแบบไม่สนใจ active/inactive ของตัวที่ชี้มา เพราะ
// รายการที่ถูกแก้ไขแล้วภายหลังถูกยกเลิกอีกที (correction แล้วค่อย waive) จะทำให้ตัวที่ชี้มาเองก็ isActive:false
// ด้วยเช่นกัน — ถ้าเช็คแค่ "referenced by active item" แถวต้นทางจะโผล่มาซ้ำอย่างผิดๆ
export function computeReportLineItems(items: IResponseInvoiceItem[]): ReportLineItem[] {
    const referencedIds = new Set(
        items.filter((i) => i.referenceId).map((i) => i.referenceId)
    );
    return items
        .filter((item) => !referencedIds.has(item.id))
        .map((item) => ({
            item,
            state: item.isActive === false
                ? 'removed'
                : (item.reason !== REASON_INITIAL ? 'revised' : 'normal'),
        }));
}
```

**Business rule ที่ function นี้ต้องคุ้มครอง** (ดูหัวข้อ Tests):
- แถวที่ถูกแทนที่ (superseded) ต้องไม่โผล่มาเลย ไม่ว่าตัวที่แทนที่จะ active อยู่หรือถูกยกเลิกไปแล้วในภายหลังก็ตาม
- แถว active ที่ reason ไม่ใช่ค่าเริ่มต้น → `state: 'revised'`
- แถว inactive ที่ไม่มีอะไรมาแทนที่ (ปลายทางจริง) → `state: 'removed'` (ไม่ตัดทิ้ง)
- แถว active ปกติ (reason เริ่มต้น) → `state: 'normal'`

### 2.2 `BillingReportRoomCard.tsx` — ใช้ state ที่ได้มาปรับการแสดงผล

แทนที่ `invoice.invoiceItems.filter((item) => item.isActive !== false)` (บรรทัด 18 เดิม) ด้วย
`computeReportLineItems(invoice.invoiceItems)` แล้ว render ตาม `state`:

- **`normal`** — เหมือนเดิมทุกประการ ไม่มี tag เพิ่ม
- **`revised`** — เพิ่ม badge เล็กๆ ต่อท้ายชื่อรายการ แสดงข้อความจาก `item.reason` ตรงๆ (เป็นภาษาไทยอ่านได้เลย
  ไม่ต้อง map label เพิ่ม เช่น "แก้ไขข้อมูล"/"เพิ่มรายการผ่านการแก้ไขบิล"/"ยกยอดจากงวดก่อนหน้า") สีสถานะกลางๆ
  (เช่น amber/blue) ไม่ใช่สีเตือน
- **`removed`** — ชื่อ+จำนวนเงินขีดฆ่า (`line-through`), สีจาง (`text-muted-foreground`), badge แสดง
  `item.reason` (จะเป็น "ยกเลิกรายการ ไม่เรียกเก็บเงิน"/"เลื่อนเก็บเงินไปงวดถัดไป"/ฯลฯ) สีแดงจางๆ — **ไม่นับใน
  ยอดรวมห้อง** (`invoice.grandTotal` เป็นค่าที่ backend คำนวณจาก active items อยู่แล้ว ไม่เปลี่ยน ไม่ต้อง
  recompute ฝั่ง frontend)

`data-testid` เดิม (`room-card-items`) คงไว้เหมือนเดิมเพื่อไม่ breaking spec ที่มีอยู่ (จะปรับ assertion ตามที่
ระบุใน Wiring tests)

### 2.3 CSV export — เพิ่มคอลัมน์ให้สอดคล้องกับสิ่งที่เห็นบนจอ

`billingReport.export.ts` ปัจจุบัน `filter(item => item.isActive !== false)` เหมือนกัน (ตัด removed items ทิ้ง
เงียบๆ เหมือนที่ UI เคยทำ) — ถ้าไม่แก้ตรงนี้ด้วย จะเกิดปัญหาใหม่ที่ตรงข้ามกับเป้าหมายของงานนี้พอดี: **สิ่งที่เห็น
บนจอกับสิ่งที่ export ไม่ตรงกัน** (ผู้ใช้เห็นรายการถูกยกเลิกบนจอ แต่เปิด CSV แล้วหาไม่เจอ) — แก้ให้ตรงกัน:

```ts
// billingReport.export.ts — ใช้ computeReportLineItems() ตัวเดียวกับ UI แทน filter isActive ตรงๆ
const header = ["ห้อง", "สถานะบิล", "หมวดหมู่", "รายการ", "จำนวนเงิน", "สถานะรายการ", "เหตุผล", "ยอดรวมห้อง"];
// สถานะรายการ: "ปกติ" | "แก้ไขแล้ว" | "ยกเลิก/เลื่อนเก็บเงิน" ตาม state
// removed items ใส่ลง CSV ด้วย (จำนวนเงินโชว์ตามจริง) แต่คอลัมน์ "สถานะรายการ" บอกชัดว่าไม่นับรวม — ไม่ตัดออก
```

Rule E เดิม ("1 แถว CSV ต่อ 1 invoiceItem ที่ active") **เปลี่ยนเป็น** "1 แถวต่อ 1 line item ที่
`computeReportLineItems` คืนมา (รวม removed)" — ปรับ test เดิมตามนี้ (ดู Wiring tests)

## Tests

### Business rule tests (ออกแบบก่อน implement)

- **Rule A** — `it('hides a superseded (replaced) invoiceItem even when its replacement was later itself deactivated (correction-then-waive chain)')`
  ป้องกัน edge case ที่ระบุไว้ใน §2.1 (correction แล้วค่อย waive ทำให้ตัวที่ชี้มาเองก็ inactive) — ต้องยัง
  ไม่โผล่แถวต้นทางซ้ำ
- **Rule B** — `it('marks an active item whose reason differs from REASON_INITIAL as state: revised')`
- **Rule C** — `it('marks an active item with REASON_INITIAL as state: normal')`
- **Rule D** — `it('marks a terminally-inactive item (no active or inactive successor referencing it) as state: removed, and still includes it in the output')`
  คุ้มครองจุดที่ 2 ของปัญหาโดยตรง — ต้องไม่ถูกกรองทิ้ง
- **Rule E** — `it('BillingReportRoomCard renders a reason badge for state: revised items')`
- **Rule F** — `it('BillingReportRoomCard renders a removed item with strikethrough styling and its reason, excluded from the visual sum but still visible')`
- **Rule G** — `it('room subtotal displayed still equals invoice.grandTotal regardless of removed items being rendered')`
  ป้องกัน regression: การแสดงผล removed items ต้องไม่ทำให้ยอดรวมห้องเพี้ยน (ยังคงอ่านจาก `invoice.grandTotal`
  ตรงๆ ไม่ recompute)
- **Rule H** — `it('CSV export includes a row for a removed item with a "สถานะรายการ" value indicating it is excluded from the total')`
- **Rule I** — `it('CSV export still produces exactly one row per superseded-filtered line item, matching what computeReportLineItems returns')`

### Wiring/plumbing tests

- `billingReport.auditTrail.spec.tsx` (ไฟล์ใหม่, `.spec.tsx` แม้ไม่มี JSX ตาม convention ของโปรเจกต์ที่
  `app/**` ต้องเป็น `.spec.tsx` ถึงจะถูก vitest เก็บ — ดู `docs/feature/billing/billing-report.md` บันทึกไว้แล้ว)
  — unit test ของ `computeReportLineItems()` ครอบ Rule A-D
- `BillingReportRoomCard.spec.tsx` — ปรับ fixture เดิมให้มี item ที่ `reason` ไม่ใช่ค่าเริ่มต้น +
  item ที่ `isActive: false` แบบ terminal (ไม่มีอะไรอ้างอิงถึง) เพิ่มจาก fixture เดิม แล้ว assert ตาม
  Rule E/F/G — test เดิม ("excludes inactive (revised) rows") ต้องปรับชื่อ/เนื้อหาให้สะท้อนพฤติกรรมใหม่ (จาก
  "ซ่อนทุก inactive" เป็น "ซ่อนเฉพาะ superseded")
- `billingReport.export.spec.tsx` — ปรับ fixture/assertion ตาม Rule H/I, อัปเดต header คอลัมน์ที่ assert อยู่

**ไม่มี integration/E2E ใหม่** — ข้อมูลทั้งหมด (`reason`/`isActive`/`referenceId`) มีอยู่แล้วใน response ที่
`billingCycleAction` คืนมา ไม่มี query ใหม่ ไม่มีการเปลี่ยน backend contract ใดๆ

## Verification

1. `pnpm lint` — ผ่านไม่มี error ใหม่
2. `pnpm build` (`tsc --noEmit`) — ผ่าน (เช็คว่า import `REASON_INITIAL` จาก `server/billing/domain/constants`
   เข้า client component ได้ไม่มีปัญหา bundling — ไฟล์นั้นเป็น plain string const ไม่มี side effect ไม่ใช่
   `'server-only'`)
3. `pnpm test` — ผ่าน 100% รวม spec ใหม่/ที่ปรับทั้งหมด
4. Manual verify บน `pnpm dev`:
   - เปิดรอบบิลที่มี invoice ผ่านการแก้ไขมาแล้ว (correction) → เห็น badge "แก้ไขข้อมูล" ต่อรายการที่ถูกแก้
   - เปิดรอบบิลที่มี special charge ที่เคยถูก waive/defer → เห็นรายการนั้นบนการ์ด ขีดฆ่า + badge เหตุผล ไม่ใช่
     หายไปเงียบๆ เหมือนก่อนหน้านี้
   - ยอดรวมห้อง (footer การ์ด) ยังตรงกับ `CycleSummaryDialog`/`EditInvoiceDialog` เหมือนเดิม แม้จะมี removed
     item แสดงอยู่ในรายการด้านบนก็ตาม
   - เปิด CSV → เห็นคอลัมน์ "สถานะรายการ"/"เหตุผล" ใหม่ และแถวของ removed item ปรากฏอยู่ (ไม่หายไปจาก export
     เหมือนที่หายจากจอเดิม)
