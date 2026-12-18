# Task: Implementation of Dynamic Billing View

## Story

เพิ่มระบบแสดงรายละเอียดใบแจ้งหนี้แบบยืดหยุ่นสำหรับ Admin เพื่อให้สามารถตรวจสอบยอดเงินได้ตลอดเวลา
แม้ยังไม่ถึงรอบบิลที่กำหนด

1. **Finalized Invoices:** แสดงข้อมูลบิลที่ปิดรอบแล้ว (ผ่านการกดสร้างใบแจ้งหนี้)
2. **Live Preview (Non-finalized):** แสดงยอดคำนวณแบบ Real-time โดยดึงข้อมูลมิเตอร์ล่าสุด
   หากข้อมูลส่วนใดยังไม่บันทึกให้แสดงเป็น `0`

## Execution Policy

1. **Analyze:** อ่านและทำความเข้าใจ Pattern การเขียนโค้ดจาก `@CLAUDE.md` ก่อนเริ่มงานทุกขั้นตอน
2. **Sequential Execution:** ทำตามลำดับ Task ด้านล่างทีละข้อ
3. **Wait for Approval:** หลังจากจบแต่ละ Task ให้ **"หยุด"** รอการยืนยันจากผู้ใช้ก่อนเริ่ม Task ถัดไปเสมอ
4. **Quality Gates:** รัน `pnpm lint`, `tsc --noEmit`, และ `pnpm test` ก่อนจบงานทุก Task

---

## Critical Files to Review Before Implementation

> **อ่านไฟล์เหล่านี้ก่อนเริ่ม Task ทุกครั้ง** — มีจุดแตกหักที่ส่งผลต่อทุก Task

| ไฟล์ | เหตุผลที่ต้องอ่าน |
|------|------------------|
| `prisma/schema.prisma` (L408-426) | `BillingCycle` ถูกเปลี่ยนจาก `month`/`year` เป็น `startDate`/`endDate`/`dueDate` โดย migration `20260619032434` — **Schema ปัจจุบันกับ server code ยังไม่ตรงกัน** |
| `prisma/migrations/20260619032434_add_date_billing_cycle/migration.sql` | ยืนยันว่า `month` และ `year` column ถูก DROP แล้ว |
| `server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts` | Queries ทั้งหมดยังใช้ `month`/`year` field (ซึ่งไม่มีใน schema แล้ว) — ต้องแก้ทุก method |
| `server/billing/domain/services/billingCalculation.service.ts` | Core calculation logic ที่จะ reuse สำหรับ Live Preview — อ่านเพื่อเข้าใจ `BillingGenerationData` structure |
| `server/billing/domain/repositories/billingCycle.repository.ts` | Interface ที่ต้องเพิ่ม method ใหม่ |
| `server/billing/domain/repositories/invoice.repository.ts` | Interface ที่ต้องเพิ่ม `findByRoomAndCycle` |
| `server/billing/applications/dto/billingCycle.dto.ts` | DTOs ที่ใช้ `month`/`year` filter — ต้องอัปเดต |
| `app/billing/page.tsx` | Reference สำหรับ UI patterns (invoice detail dialog, item rendering, fetch-on-flag pattern) |
| `server/billing/infrastructure/prisma/billingConfig.prisma.repository.ts` | มี `cutoffDay` ที่ใช้คำนวณ `startDate`/`endDate` ของรอบบิล |

---

## Architecture Decision

### Dual-Mode Logic สำหรับ Invoice Preview

```
invoicePreview(workSpaceId, roomId, month, year):
  step 1 → find BillingCycle ที่ startDate อยู่ในเดือน/ปีนั้น
  step 2 → ถ้าเจอ → หา Invoice ของ roomId ใน cycle นั้น
             └─ มี Invoice → return { mode: 'FINALIZED', invoice }
  step 3 → ถ้าไม่มี cycle หรือไม่มี invoice ของห้องนั้น
             └─ fetch raw data (meter, subscription, adjustment, commonExpense, specialCharge) สำหรับห้องเดียว
             └─ run BillingCalculationService.calculate()
             └─ return { mode: 'LIVE_PREVIEW', invoice } (missing data = 0 automatically)
```

### ข้อสังเกตสำคัญ: Filter Convention หลัง Migration

- **MeterReading**: ยังคง filter ด้วย `cycleMonth`/`cycleYear` (model ไม่ได้ถูก migrate)
- **Adjustment**: filter ด้วย `appliedAt: { gte: startDate, lt: endDate }` ของ BillingCycle
- **SpecialCharge**: filter ด้วย `appliedAt: { gte: startDate, lt: endDate }` ของ BillingCycle (pattern เดียวกับ Adjustment)
- **BillingCycle lookup**: `findByMonth` หา cycle ที่ `startDate` อยู่ในเดือน/ปีที่ระบุ

---

## Task Breakdown

### Task 1: Backend — อัปเดต Billing Domain ให้ใช้ Date-based BillingCycle

> **ต้องทำก่อน** เพราะ migration ปัจจุบัน (`20260619032434`) ทำให้ server code ที่ใช้ `month`/`year` พัง

#### 1.1 Entity & DTO

- [ ] **`server/billing/domain/entities/billingCycle.entity.ts`**
  - แทนที่ `month`/`year` ด้วย `startDate: Date`, `endDate: Date`, `dueDate: Date`
  - เพิ่ม getter ทั้ง 3 field

- [ ] **`server/billing/applications/dto/billingCycle.dto.ts`**
  - `BillingCycleGenerateSchema`: เปลี่ยนจาก `{ month, year }` เป็น `{ startDate, endDate, dueDate }` (ISO string → coerce to Date)
  - `BillingCycleFilterSchema`: เพิ่ม `startDate` filter แทน `month`/`year`
  - อัปเดต `IResponseBillingCycle`: แทนที่ `month`/`year` ด้วย `startDate`, `endDate`, `dueDate`

#### 1.2 Repository Interface & Implementation

- [ ] **`server/billing/domain/repositories/billingCycle.repository.ts`**
  - เปลี่ยน `findByMonthYear(workSpaceId, month, year)` → `findByCyclePeriod(workSpaceId, startDate, endDate)`
  - เปลี่ยน `fetchGenerationData(workSpaceId, month, year)` → `fetchGenerationData(workSpaceId, startDate, endDate)`
  - เปลี่ยน `persistGeneration(workSpaceId, month, year, invoices)` → `persistGeneration(workSpaceId, startDate, endDate, dueDate, invoices)`

- [ ] **`server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts`**
  - อัปเดต `findByCyclePeriod`: query ด้วย `{ workSpaceId, startDate, endDate, deletedAt: null }`
  - อัปเดต `fetchGenerationData`: รับ `startDate`/`endDate`; derive `cycleMonth`/`cycleYear` จาก startDate สำหรับ MeterReading filter
  - อัปเดต `persistGeneration`: สร้าง BillingCycle ด้วย `{ startDate, endDate, dueDate, status: 'DRAFT', totalAmount }`
  - อัปเดต `list` + `toDomain`: map date fields ใหม่

#### 1.3 Orchestrators & Actions

- [ ] **`server/billing/applications/billing-cycle-generate/billingCycleGenerate.orchestrator.ts`**
  - เปลี่ยน `command.month`/`command.year` เป็น `command.startDate`/`command.endDate`/`command.dueDate`

- [ ] **`server/billing/infrastructure/action/billingCycleGenerate.action.ts`**
  - อัปเดต schema parsing ให้รับ date fields ใหม่

#### 1.4 Frontend Update

- [ ] **`app/billing/page.tsx`**
  - **คง UI `month`/`year` selector ไว้** — ผู้ใช้ยังเลือก month/year เหมือนเดิม (UX ไม่เปลี่ยน)
  - **แปลงก่อนส่ง**: derive `startDate`/`endDate`/`dueDate` จาก `month`/`year` + `cutoffDay` ก่อนเรียก action
    ```ts
    // ตัวอย่าง derive logic (ใช้ billingConfig.cutoffDay)
    const startDate = new Date(year, month - 1, cutoffDay + 1); // เดือนก่อน cutoff → เดือนนี้
    const endDate   = new Date(year, month, cutoffDay + 1);
    const dueDate   = new Date(year, month, cutoffDay + 1 + graceDays);
    ```
  - `existingCycle` check: เปรียบเทียบ `cycle.startDate` กับ derived `startDate` แทน `month`/`year`
  - Generate button: ส่ง `{ startDate, endDate, dueDate }` แทน `{ month, year }`

#### Quality Gates Task 1
```bash
make prisma-generate
pnpm lint
tsc --noEmit
pnpm test
```

---

### Task 2: Backend — Dynamic Billing Calculation Logic (Invoice Preview)

> เริ่มได้หลัง Task 1 ผ่าน Approval

#### 2.1 DTO (ไฟล์ใหม่)

- [ ] **`server/billing/applications/dto/invoicePreview.dto.ts`**
  ```ts
  // Input
  export const InvoicePreviewSchema = z.object({
      workSpaceId: z.string().optional(),
      roomId: z.string(),
      month: z.coerce.number().int().min(1).max(12),
      year: z.coerce.number().int(),
  });
  export type InvoicePreviewCommand = z.infer<typeof InvoicePreviewSchema>;

  // Output
  export type InvoicePreviewMode = 'FINALIZED' | 'LIVE_PREVIEW';
  export interface IResponseInvoicePreview {
      mode: InvoicePreviewMode;
      invoice: IResponseInvoice; // reuse จาก billingCycle.dto.ts
  }
  ```

#### 2.2 Repository Contracts (เพิ่ม method ใหม่)

- [ ] **`server/billing/domain/repositories/billingCycle.repository.ts`**
  - เพิ่ม: `findByMonth(workSpaceId, month, year): Promise<BillingCycleEntity | null>`
  - เพิ่ม: `fetchGenerationDataForRoom(workSpaceId, roomId, month, year): Promise<BillingGenerationData>`

- [ ] **`server/billing/domain/repositories/invoice.repository.ts`**
  - เพิ่ม: `findByRoomAndCycle(roomId, billingCycleId): Promise<InvoiceEntity | null>`

#### 2.3 Repository Implementations

- [ ] **`server/billing/infrastructure/prisma/billingCycle.prisma.repository.ts`**
  - Implement `findByMonth`: `findFirst` ที่ `startDate >= firstDayOfMonth && startDate < firstDayOfNextMonth`
  - Implement `fetchGenerationDataForRoom`: เหมือน `fetchGenerationData` แต่ filter rooms ด้วย `id: roomId` เดียว รวมถึง `specialCharge` โดย filter `appliedAt: { gte: startDate, lt: endDate }` (MeterReading ที่ไม่มีข้อมูล → array ว่าง → BillingCalculationService คืน 0 อัตโนมัติ)

- [ ] **`server/billing/infrastructure/prisma/invoice.prisma.repository.ts`**
  - Implement `findByRoomAndCycle`: `findFirst` ด้วย `{ roomId, billingCycleId, deletedAt: null }` include items

#### 2.4 Orchestrator (ไฟล์ใหม่)

- [ ] **`server/billing/applications/invoice-preview/invoicePreview.orchestrator.ts`**

  ```
  execute(command):
    1. findByMonth(workSpaceId, month, year)
    2. if cycle found → findByRoomAndCycle(roomId, cycle.id)
         → if invoice found → return { mode: 'FINALIZED', invoice }
    3. fetchGenerationDataForRoom(workSpaceId, roomId, month, year)
       calculate(data) → return { mode: 'LIVE_PREVIEW', invoice }
  ```

  - Security: `authorizedHelper` ใน action จัดการ Admin-only อยู่แล้ว

#### 2.5 UseCase (ไฟล์ใหม่)

- [ ] **`server/billing/applications/invoice-preview/invoicePreview.usecase.ts`**
  - Pattern เดียวกับ `InvoiceListUseCase`: wrap orchestrator + audit log

#### 2.6 Action (ไฟล์ใหม่)

- [ ] **`server/billing/infrastructure/action/invoicePreview.action.ts`**
  - `withTrace` + `authorizedHelper` + `InvoicePreviewSchema.parseAsync`

#### 2.7 DI Container

- [ ] **`server/billing/di/invoice.container.ts`**
  - เพิ่ม `InvoicePreviewOrchestrator` + `InvoicePreviewUseCase`
  - inject `BillingCyclePrismaRepository`, `InvoicePrismaRepository`, `BillingCalculationService`

#### Quality Gates Task 2
```bash
pnpm lint
tsc --noEmit
pnpm test
```

---

### Task 3: Frontend — Invoice Preview Modal

> เริ่มได้หลัง Task 2 ผ่าน Approval

#### Target File (แก้ไข)

- [ ] **`app/billing/page.tsx`** — เพิ่ม Invoice Preview Modal แทน separate page

#### การเปลี่ยนแปลงจาก separate page → modal

แสดง invoice preview เป็น Dialog ใน `app/billing/page.tsx` เดิม แทนที่จะ navigate ไปหน้าใหม่

- ลบ `billingCycleDetailAction` + `billingCycleDetail` state ออก (ไม่ต้อง pre-fetch cycle detail แยก)
- ทุกห้องมีปุ่ม "ดูบิล" เสมอ (ไม่ conditional ตาม invoice existence)
- กด "ดูบิล" → เปิด Dialog, fetch `invoicePreviewAction` ทันที

#### UI Specification

```
Dialog (sm:max-w-xl)

[Header]
  ห้อง [roomNumber]  |  [Mode Badge]
  [month selector]   |  [year input]      ← เปลี่ยนรอบดูได้ภายใน modal

[LIVE_PREVIEW Info Banner]  ← แสดงเฉพาะ LIVE_PREVIEW mode
  สีส้ม: "ยอดนี้เป็นการประมาณการ ข้อมูลที่ยังไม่บันทึกจะแสดงเป็น 0"

[Invoice Items]
  รายการแต่ละ item (icon + name + category label + amount)
  UTILITY item → แสดง meter reading breakdown (4 columns):
    | เลขครั้งก่อน | เลขปัจจุบัน | หน่วยที่ใช้ | ราคา/หน่วย |
    ราคา/หน่วย → ดึงจาก UtilitySetting (isActive=true, type ตรงกัน)
                 fallback → unitPrice จาก meterRecord
  amount = 0 → text-muted-foreground

[Grand Total]
  ยอดรวมทั้งหมด: x,xxx.xx บาท
```

#### Data Sources สำหรับ Meter Reading
- `meterRecords` — prevReading, currReading, type (ELECTRIC/WATER)
- `utilitySettings` — unitPrice จาก UtilitySetting (isActive=true, ตรง type)

#### Mode Badge
```
FINALIZED   → Badge สีเขียว (CheckCircle) "บิลที่ปิดรอบแล้ว"
LIVE_PREVIEW → Badge สีส้ม (Zap) "Live Preview"
```

#### State Pattern (fetch-on-flag)

```ts
const [previewRoom, setPreviewRoom] = useState<{ roomId; roomNumber } | null>(null);
const [previewMonth, setPreviewMonth] = useState(INITIAL_CYCLE_MONTH);
const [previewYear, setPreviewYear] = useState(INITIAL_CYCLE_YEAR);
const [preview, setPreview] = useState<IResponseInvoicePreview | null>(null);
const [isPreviewFetch, setIsPreviewFetch] = useState(false);

// previewMonth/Year เปลี่ยน → setIsPreviewFetch(true)
// isPreviewFetch → fetch invoicePreviewAction → setPreview
```

#### Quality Gates Task 3
```bash
pnpm lint
tsc --noEmit
```
> ทดสอบใน browser: Finalized mode, Live Preview mode, ค่า 0, เปลี่ยน month/year ใน modal

---

### Task 4: Testing & Quality Gates

> เริ่มได้หลัง Task 3 ผ่าน Approval

#### 4.1 Unit Tests — Orchestrator (ไฟล์ใหม่)

- [ ] **`server/billing/applications/invoice-preview/invoicePreview.orchestrator.spec.ts`**
  ```
  ✓ returns FINALIZED when BillingCycle + Invoice exist for room
  ✓ returns LIVE_PREVIEW when no BillingCycle exists
  ✓ returns LIVE_PREVIEW when BillingCycle exists but no Invoice for this room
  ✓ LIVE_PREVIEW grandTotal = baseRent only when no meter data
  ✓ LIVE_PREVIEW has no UTILITY items when meterReadings is empty
  ```

#### 4.2 Unit Tests — Domain Service (ไฟล์ใหม่)

- [ ] **`server/billing/domain/services/billingCalculation.service.spec.ts`**
  ```
  ✓ returns grandTotal = baseRent when no meter/subscription/expense
  ✓ handles empty meterReadings (no UTILITY items)
  ✓ handles empty adjustments
  ✓ DISCOUNT adjustment reduces grandTotal correctly
  ✓ rounds grandTotal to 2 decimal places
  ```

#### 4.3 Unit Tests — Updated Generate Orchestrator

- [ ] **`server/billing/applications/billing-cycle-generate/billingCycleGenerate.orchestrator.spec.ts`**
  - อัปเดต mock ให้ใช้ `startDate`/`endDate` แทน `month`/`year`

#### Quality Gates — Final
```bash
pnpm lint
tsc --noEmit
pnpm test
```

---

## File Map Summary

### ไฟล์ใหม่ที่ต้องสร้าง

```
server/billing/
├── applications/
│   ├── dto/
│   │   └── invoicePreview.dto.ts                          ← Task 2
│   └── invoice-preview/
│       ├── invoicePreview.orchestrator.ts                 ← Task 2
│       ├── invoicePreview.orchestrator.spec.ts            ← Task 4
│       └── invoicePreview.usecase.ts                      ← Task 2
├── domain/
│   └── services/
│       └── billingCalculation.service.spec.ts             ← Task 4
└── infrastructure/
    └── action/
        └── invoicePreview.action.ts                       ← Task 2
```

### ไฟล์ที่ต้องแก้ไข

```
server/billing/
├── domain/
│   ├── entities/billingCycle.entity.ts                   ← Task 1
│   └── repositories/
│       ├── billingCycle.repository.ts                    ← Task 1 + 2
│       └── invoice.repository.ts                         ← Task 2
├── applications/
│   ├── dto/billingCycle.dto.ts                           ← Task 1
│   └── billing-cycle-generate/
│       └── billingCycleGenerate.orchestrator.ts          ← Task 1
├── infrastructure/
│   ├── prisma/
│   │   ├── billingCycle.prisma.repository.ts             ← Task 1 + 2
│   │   └── invoice.prisma.repository.ts                  ← Task 2
│   └── action/
│       └── billingCycleGenerate.action.ts                ← Task 1
└── di/
    └── invoice.container.ts                              ← Task 2

app/billing/page.tsx                                      ← Task 1 + Task 3 (modal)
```

---

## Execution Instructions

ก่อนเริ่ม Task 1 พิมพ์ยืนยัน:

> "ฉันได้อ่าน CLAUDE.md และ Critical Files ทั้งหมดแล้ว พร้อมเริ่ม Task 1 [Update Billing Domain to Date-based BillingCycle] โดยจะแก้ entity → dto → repository interface → repository impl → orchestrator → action → frontend ตามลำดับ"
