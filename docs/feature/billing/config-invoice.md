# Billing Config — Invoice Paper Orientation (Portrait / Landscape)

> **สถานะ:** ✅ **Implemented** — ตาม TDD ทุกไฟล์ (เขียน spec ก่อน confirm red แล้วค่อยแก้โค้ดให้ผ่าน) ตรงตามแผน
> ทุกจุด — migrate + generate รันแล้ว, `pnpm build`/`tsc --noEmit`/`pnpm test`/`pnpm lint` ผ่านครบ (ดู
> Verification)
>
> **หมายเหตุระหว่าง implement:** เจอจุดที่แผนเดิมพลาดไป 1 จุด — `billingConfigList.orchestrator.ts` map field
> ผลลัพธ์แบบ explicit ทีละ field (ไม่ spread `...item`) ถ้าไม่เพิ่ม `invoiceOrientation` เข้าไปตรงๆ
> หน้า `/settings/billing-config` (list view) จะไม่เห็นค่านี้เลยแม้ backend อื่นถูกหมด — แก้แล้วพร้อม wiring
> test คุ้มกันไว้ ไม่กระทบดีไซน์ส่วนอื่นของแผน

## บริบท/ปัญหา

ตอนนี้ `BillingConfig` (`prisma/schema/billing.prisma:8-18`) เก็บแค่ `cutoffDay` — ไม่มี field ใดควบคุม
รูปแบบกระดาษ (orientation) ของใบแจ้งหนี้เลย และไม่มีจุดไหนในโค้ดที่ตั้งค่า orientation ได้ทั้งฝั่ง **พิมพ์
(print)** และ **แชร์ (share)** — เป็นการเพิ่ม config ใหม่ทั้งหมด (greenfield) ไม่ใช่ bug fix

Trace โค้ดจริงที่เกี่ยวข้องแล้วพบว่า invoice ถูก render อยู่ **3 จุดที่แยกจากกันโดยสิ้นเชิง** ไม่มี component
ร่วม:

1. **On-screen preview** — `app/billing/components/InvoicePreviewDialog.tsx` (dialog แสดงตัวอย่างก่อนแชร์
   ใช้ Tailwind class ธรรมดา) — **ไม่อยู่ในสโคปของ feature นี้** (user ระบุแค่ "share" กับ "print" เท่านั้น)
2. **Share (export เป็นรูปภาพ)** — `app/billing/page.tsx:273-329 handleShareInvoice()` สร้าง detached DOM
   node แล้ว render `InvoiceCapture` (`app/billing/components/InvoiceCapture.tsx`) ลงไป, capture ด้วย
   `html-to-image` (`toPng(target, {...})`) เป็น PNG แล้วส่งเข้า Web Share API — `InvoiceCapture.tsx` เป็น
   inline-style card **fixed width 400px** (`c.root.width = '400px'`, บรรทัด 27) ไม่มี concept ของ
   orientation เลย เพราะเป็นภาพ raster ไม่ใช่ CSS print media — ต้อง "bake" orientation เข้าไปในขนาด/เลย์เอาต์
   ของ component ตรงๆ ไม่ใช่ผ่าน `@media print`
3. **Print** — `app/billing/report/page.tsx` (หน้า `/billing/report`, ไม่ใช่หน้า invoice เดี่ยว) ใช้
   `window.print()` ล้วนๆ ผ่าน Tailwind `print:` variant (`print:hidden` ซ่อน sidebar/topbar/ปุ่ม) ไม่มี
   `@page` rule หรือการ override orientation ที่ไหนเลยทั้งโปรเจกต์ (`grep "@page"` ทั้ง repo ไม่เจอ) — รองรับทั้ง
   พิมพ์ทั้งฉบับ และพิมพ์รายห้องเดี่ยว (`printRoomId` state, บรรทัด 43-63) ผ่าน mechanism เดียวกัน จึงต้องใช้
   `@page` rule เดียวกันสำหรับทั้งสองโหมด

`billingConfigReadAction()` (`server/billing/infrastructure/actions/billingConfigRead.action.ts`) ที่หน้า
เหล่านี้เรียกอยู่แล้ว (หรือควรเรียก) คืนค่าแค่ `{ cutOffDay: number }` — เป็น shape แคบที่ hardcode ไว้ตลอดทั้ง
chain (`IBillingConfigRepository.findByWorkSpaceId` → orchestrator → usecase → action) ต้อง widen ทุกจุดถ้า
จะเพิ่ม field ใหม่ให้ฝั่ง "อ่านเพื่อใช้งาน" เห็น (ต่างจากฝั่ง CRUD ในหน้า settings ที่ใช้ `.toJSON()` ทั้ง entity
อยู่แล้ว ไม่ต้องแก้)

## แนวทางแก้ไข

### 1. Prisma Schema — `prisma/schema/billing.prisma`

เพิ่ม enum ใหม่ข้าง `BillingConfig` (ตามแพทเทิร์น enum อื่นในไฟล์เดียวกัน เช่น `UtilityType`,
`PaymentMethodType`) และ field ใหม่ที่มี default เพื่อไม่กระทบ workspace เดิม:

```prisma
enum InvoiceOrientation {
  PORTRAIT
  LANDSCAPE

  @@schema("billing")
}

model BillingConfig {
  id                 String             @id @default(uuid())
  workspaceId        String             @unique
  workspace          WorkSpaces         @relation(fields: [workspaceId], references: [id])
  cutoffDay          Int                @default(25)
  invoiceOrientation InvoiceOrientation @default(PORTRAIT)
  createdAt          DateTime           @default(now())
  updatedAt          DateTime           @updatedAt
  deletedAt          DateTime?

  @@schema("billing")
}
```

> ตาม [[feedback_prisma_migration_commands]] — Claude แก้ไฟล์ schema เท่านั้น **ไม่รัน** `make migrate-dev` /
> `make prisma-generate` เอง ผู้ใช้จะรันคำสั่งเหล่านี้ด้วยตัวเองหลังเห็นชอบ schema แล้ว (แนะนำชื่อ migration:
> `add_invoice_orientation_to_billing_config`)

### 2. Backend — `server/billing` (domain/entities, dto, repository, applications)

**`domain/entities/billingConfig.entity.ts`** — เพิ่ม `invoiceOrientation: InvoiceOrientationType` ใน
`BillingConfigProps` + getter (ประกาศ type แบบ string-literal ใน entity เอง ไม่ import Prisma enum เข้า domain
layer ตามแพทเทิร์นเดิมของ `PaymentMethodChannelType` ใน `paymentMethod.entity.ts`):

```ts
export type InvoiceOrientationType = 'PORTRAIT' | 'LANDSCAPE';

export interface BillingConfigProps {
    id?: string;
    workSpaceId?: string;
    cutoffDay: number;
    invoiceOrientation: InvoiceOrientationType;
    createdAt?: Date;
    updatedAt?: Date;
    deletedAt?: Date | null;
}
```

**`applications/dto/billingConfig.dto.ts`** — เพิ่ม schema enum แยก (reuse ได้ทั้ง create/update/filter ตาม
แพทเทิร์น `PaymentMethodTypeSchema`):

```ts
export const InvoiceOrientationSchema = z.enum(['PORTRAIT', 'LANDSCAPE']);

export const BillingConfigSchema = z.object({
    // ...เดิม
    invoiceOrientation: InvoiceOrientationSchema.default('PORTRAIT'),
    // ...
});
```

**`domain/repositories/billingConfig.repository.ts`** — widen return type ของ `findByWorkSpaceId`:

```ts
findByWorkSpaceId(workSpaceId: string): Promise<{ cutOffDay: number; invoiceOrientation: InvoiceOrientationType }>;
```

> `domain/contracts/billingConfig.repository.ts` (contract แคบที่ `meter` domain ประกาศไว้กับตัวเอง) **ไม่ต้อง
> แก้** — ยัง require แค่ `{ cutOffDay: number }` เหมือนเดิม เพราะ meter ไม่สนใจ orientation เลย และ object ที่
> กว้างกว่า (มี field เพิ่ม) ยัง satisfy interface ที่แคบกว่าได้ตาม structural typing ของ TypeScript —
> `billingConfigPublic.service.ts` (`server/billing/infrastructure/services/`) จึงไม่ต้องแก้โค้ดเช่นกัน
> (`findByWorkSpaceId` แค่ forward ผลจาก `billingConfigReadUseCase.handle()` ตรงๆ)

**`infrastructure/prisma/billingConfig.prisma.repository.ts`** — เพิ่ม mapping ใน `toDomain`/`toPersistence`
และ default ตอนไม่พบ config:

```ts
private toDomain(prismaData: BillingConfig): BillingConfigEntity {
    return BillingConfigEntity.create({
        id: prismaData.id,
        workSpaceId: prismaData.workspaceId,
        cutoffDay: prismaData.cutoffDay,
        invoiceOrientation: prismaData.invoiceOrientation,
    });
}

private toPersistence(entity: BillingConfigEntity): Prisma.BillingConfigCreateInput {
    const data = entity.toJSON();
    return {
        id: data.id as string,
        cutoffDay: data.cutoffDay,
        invoiceOrientation: data.invoiceOrientation,
        workspace: {connect: {id: data.workSpaceId}},
    };
}

public async findByWorkSpaceId(workSpaceId: string): Promise<{ cutOffDay: number; invoiceOrientation: InvoiceOrientationType }> {
    const result = await this.client.billingConfig.findFirst({
        where: {workspaceId: workSpaceId, deletedAt: null},
    });
    return result
        ? {cutOffDay: result.cutoffDay, invoiceOrientation: result.invoiceOrientation}
        : {cutOffDay: 0, invoiceOrientation: 'PORTRAIT'};
}
```

**`applications/billing-config/billingConfigRead.orchestrator.ts` และ `.usecase.ts`** — widen return type
ทุกจุดจาก `Promise<{ cutOffDay: number }>` เป็น `Promise<{ cutOffDay: number; invoiceOrientation: InvoiceOrientationType }>` (pass-through เฉยๆ ไม่มี business logic เพิ่ม)

**`infrastructure/actions/billingConfigRead.action.ts`** — widen return type ของ `withTrace` callback เป็น
`Promise<{ cutOffDay: number; invoiceOrientation: InvoiceOrientationType } | ResponseError>`

**`billingConfigUpdate.orchestrator.ts`** — **ไม่ต้องเพิ่ม guard ใหม่** สำหรับ `invoiceOrientation` — Rule B
ด้านล่างระบุชัดว่า field นี้ไม่ถูกล็อกด้วย `BillingConfigCutoffDayLockedError` เหมือน `cutoffDay` (เพราะเป็น
presentation setting ล้วนๆ ไม่กระทบการคำนวณช่วงบิลย้อนหลัง) — ของเดิม `existing.cutOffDay !== command.cutoffDay`
guard ยังคงเช็คเฉพาะ `cutoffDay` เหมือนเดิม ไม่แตะ

### 3. Frontend — Settings Form (`components/billing-config/form.tsx`)

เพิ่ม `FormField` ใหม่ด้วย `RadioGroup`/`RadioGroupItem` (มีอยู่แล้วที่ `components/ui/radio-group.tsx`) เลือก
ระหว่างแนวตั้ง/แนวนอน ต่อจาก field `cutoffDay` เดิม — **ไม่ล็อกด้วย `isLocked`** (lock เดิมมีไว้ป้องกันแค่
`cutoffDay`):

```tsx
<FormField
    control={form.control}
    name="invoiceOrientation"
    render={({field}) => (
        <FormItem>
            <FormLabel>รูปแบบกระดาษใบแจ้งหนี้</FormLabel>
            <FormControl>
                <RadioGroup onValueChange={field.onChange} value={field.value} className="flex gap-4">
                    <FormItem className="flex items-center gap-2">
                        <FormControl><RadioGroupItem value="PORTRAIT"/></FormControl>
                        <FormLabel className="font-normal">แนวตั้ง (Portrait)</FormLabel>
                    </FormItem>
                    <FormItem className="flex items-center gap-2">
                        <FormControl><RadioGroupItem value="LANDSCAPE"/></FormControl>
                        <FormLabel className="font-normal">แนวนอน (Landscape)</FormLabel>
                    </FormItem>
                </RadioGroup>
            </FormControl>
            <FormMessage/>
        </FormItem>
    )}
/>
```

`defaultValues` ที่หน้า `app/settings/billing-config/page.tsx` ส่งเข้า form (โหมด add) ต้องมี
`invoiceOrientation: 'PORTRAIT'` เป็นค่าเริ่มต้นชัดเจน (ไม่พึ่ง zod `.default()` ฝั่ง client เพราะ
`defaultValues` ของ react-hook-form ไม่ผ่าน zod default จนกว่าจะ submit)

### 4. Frontend — Print (`app/billing/report/page.tsx`)

หน้านี้ยังไม่เคย fetch `billingConfig` เลย ต้องเพิ่ม fetch ใหม่ (pattern เดียวกับที่ fetch `workSpace` ตอน mount
บรรทัด 31-39) แล้ว inject `<style>` ที่มี `@page` rule ตาม orientation — ครอบคลุมทั้งพิมพ์ทั้งฉบับและพิมพ์
รายห้องเดี่ยว เพราะทั้งคู่ใช้ `window.print()` เดียวกันบนหน้าเดียวกัน:

```tsx
const [invoiceOrientation, setInvoiceOrientation] = useState<'PORTRAIT' | 'LANDSCAPE'>('PORTRAIT');

useEffect(() => {
    async function fetchConfig() {
        const res = await billingConfigReadAction();
        if (isResponseError(res)) return;
        setInvoiceOrientation(res.invoiceOrientation);
    }
    fetchConfig();
}, []);

// ใน JSX วางไว้ต้น <main> — @page เป็น global at-rule ใช้ scoped style (styled-jsx) ไม่ได้ ต้องเป็น <style> ตรงๆ
<style>{`@page { size: A4 ${invoiceOrientation === 'LANDSCAPE' ? 'landscape' : 'portrait'}; }`}</style>
```

### 5. Frontend — Share (`app/billing/components/InvoiceCapture.tsx` + `app/billing/page.tsx`)

`InvoiceCapture` ต้องรับ prop ใหม่ `orientation: 'PORTRAIT' | 'LANDSCAPE'` แล้วปรับ inline style ของ
`c.root`/`c.items` branch ตาม orientation — เพราะภาพ PNG ที่ capture ออกมาเป็น raster ไม่มี concept "กระดาษ" ให้
override แบบ `@page` ต้อง bake ขนาด/เลย์เอาต์เข้าไปตรงๆ:

- **PORTRAIT (ปัจจุบัน)**: `width: 400px`, การ์ดรายการเรียงเป็นคอลัมน์เดียว (เหมือนเดิมทุกอย่าง)
- **LANDSCAPE**: `width: 720px`, การ์ดรายการ (`c.items`) เปลี่ยนจาก `flexDirection: column` เป็น CSS grid
  2 คอลัมน์ (`display: grid, gridTemplateColumns: '1fr 1fr'`) เพื่อใช้พื้นที่แนวนอนที่กว้างขึ้นอย่างมี
  ประโยชน์ — ส่วน header/meta/total/payment คงเลย์เอาต์เดิม (แค่ยืดตามความกว้างใหม่)

```tsx
interface InvoiceCaptureProps {
    // ...เดิม
    orientation: 'PORTRAIT' | 'LANDSCAPE';
}

export function InvoiceCapture({..., orientation}: InvoiceCaptureProps) {
    const isLandscape = orientation === 'LANDSCAPE';
    const rootStyle = {...c.root, width: isLandscape ? '720px' : '400px'};
    const itemsStyle = isLandscape
        ? {...c.items, display: 'grid' as const, gridTemplateColumns: '1fr 1fr'}
        : c.items;
    // ...ใช้ rootStyle/itemsStyle แทน c.root/c.items ตรงๆ
}
```

`app/billing/page.tsx` — widen state `billingConfig` เป็น
`{ cutOffDay: number; invoiceOrientation: 'PORTRAIT' | 'LANDSCAPE' } | null` แล้วส่ง
`orientation={billingConfig?.invoiceOrientation ?? 'PORTRAIT'}` เข้า `<InvoiceCapture>` ที่ `handleShareInvoice`
(บรรทัด 287-298)

> `app/meter-record/page.tsx` เรียก `billingConfigReadAction()` เหมือนกันแต่ใช้แค่ `cutOffDay`
> (`useState(0)`, ไม่มี type annotation ผูกกับ shape เดิม) — widen return type ของ action ไม่กระทบไฟล์นี้ ไม่ต้อง
> แก้อะไร

### 6. ไม่อยู่ในสโคป (เพื่อกันขอบเขตบวม)

- `app/billing/components/InvoicePreviewDialog.tsx` (on-screen preview) — user ระบุแค่ share/print
- Layout ของ `app/billing/report/components/BillingReportRoomCard.tsx`/`BillingReportLetterhead.tsx` เอง —
  ปรับแค่ `@page` orientation ที่ครอบทั้งหน้า ไม่ต้องปรับ CSS ภายในการ์ดให้ responsive ต่อแนวนอน (ต่างจาก
  `InvoiceCapture` ที่ต้อง bake เพราะเป็นภาพ raster)

## Tests

### Business rule tests

- **Rule A — ค่าเริ่มต้นเป็น `PORTRAIT` เสมอเมื่อยังไม่เคยตั้งค่า**
  `it('returns PORTRAIT as invoiceOrientation default when no billing config row exists for workspace')`
  (`billingConfig.prisma.repository.spec.ts` — integration test, workspace ที่ไม่มี `BillingConfig` เลย)
- **Rule B — เปลี่ยน `invoiceOrientation` ไม่ถูกล็อกด้วย billing cycle เหมือน `cutoffDay`**
  `it('allows updating invoiceOrientation even when workspace already has a billing cycle (unlike cutoffDay)')`
  (`billingConfigUpdate.orchestrator.spec.ts` — mock `billingCycleRepository.existsAnyBillingCycle` คืน `true`,
  ส่ง command ที่เปลี่ยนแค่ `invoiceOrientation` โดย `cutoffDay` เท่าเดิม → ต้อง**ไม่** throw
  `BillingConfigCutoffDayLockedError`)
- **Rule C — validate เฉพาะ `PORTRAIT`/`LANDSCAPE` เท่านั้น**
  `it('rejects invoiceOrientation values other than PORTRAIT or LANDSCAPE')`
  (test บน `BillingConfigSchema.safeParse` โดยตรงใน dto spec ใหม่ หรือรวมไว้ใน orchestrator spec ก็ได้ —
  เลือกเขียนที่ dto level เพราะเป็น zod validation ไม่ใช่ business rule ของ orchestrator)
- **Rule D — ค่า orientation จาก config ต้องสะท้อนไปที่ทั้งพิมพ์ทั้งฉบับและพิมพ์รายห้องเดี่ยวเหมือนกัน**
  (manual/E2E verification เพราะเป็น `window.print()` — ไม่มี jsdom API ตรวจ `@page` ได้จริง ดู Verification
  ด้านล่าง)
- **Rule E — ภาพใบแจ้งหนี้ที่แชร์ต้องเปลี่ยนเลย์เอาต์จริงตาม orientation ไม่ใช่แค่ tag ไว้เฉยๆ**
  `it('renders InvoiceCapture with a wider two-column item grid when orientation is LANDSCAPE')`
  (`InvoiceCapture.spec.tsx` — component test เช็ค inline style ของ root/items เปลี่ยนตาม prop `orientation`)

### Wiring/plumbing tests

- `billingConfigRead.orchestrator.spec.ts` — คืนค่า `invoiceOrientation` จาก repository ตรงๆ โดยไม่แปลงค่า
- `billingConfigRead.usecase.spec.ts` — audit log `result` มี `invoiceOrientation` รวมอยู่ด้วย
- `billingConfig.prisma.repository.spec.ts` — `create`/`update` เขียน/อ่าน `invoiceOrientation` กลับมาตรงกับที่
  ส่งเข้าไป (integration, ใช้ test DB จริงตาม pattern เดิม)
- `BillingConfigForm.spec.tsx` — เลือก radio "แนวนอน" แล้ว submit ต้องส่ง `invoiceOrientation: 'LANDSCAPE'`
  เข้า `billingConfigCreateAction`/`billingConfigUpdateAction`

## Verification

ทั้งหมดรันซ้ำหลังผู้ใช้รัน `make migrate-dev name=add_invoice_orientation_to_billing_config` และ
`make prisma-generate` เอง (migration ที่ได้:
`prisma/migrations/20260801062211_billing_add_invoice_orientation/migration.sql` — ตรงกับที่ออกแบบไว้ทุก
ตัวอักษร: `CREATE TYPE billing."InvoiceOrientation"` + `ALTER TABLE ... ADD COLUMN invoiceOrientation ...
DEFAULT 'PORTRAIT'`) — ผลทั้งหมด **ผ่านครบ**:

1. `pnpm lint` — ผ่าน ไม่มี error/warning ใหม่จากไฟล์ที่แก้ (รวมถึง `ddd-boundaries/no-cross-domain-import`
   เพราะมีการแก้ contract ที่ meter domain ใช้ — ไม่กระทบเพราะ `domain/contracts/billingConfig.repository.ts`
   ไม่ได้แตะ)
2. `pnpm test` (`vitest run`) — ผ่านทั้งหมด **124 test files / 692 tests**
3. `tsc --noEmit` — เทียบกับ baseline (checkout โค้ดของ feature นี้ทั้งหมดออกชั่วคราวแล้ว diff ผลลัพธ์) ไม่มี
   error ใหม่แม้แต่จุดเดียวที่เกี่ยวกับ `billingConfig`/`invoiceOrientation` เหลือแต่ error เดิมที่ไม่เกี่ยวกับ
   งานนี้ (Decimal mock shape ใน `adjustment`/`commonExpense`/`roomSubscription`/`utilitySetting`/`room` spec
   และ `IAuthRepository` mock ที่ auth domain — มีอยู่ก่อนแก้โค้ดแล้ว)
4. `pnpm build` (`next build`) — **Compiled successfully**, TypeScript check ผ่าน, generate static pages ผ่าน
   ครบทั้ง 20 routes รวม `/billing`, `/billing/report`, `/settings/billing-config`
5. Manual verification (ยังไม่ทำ — รอ user ทดสอบเองบน dev server):
   - ตั้งค่า orientation เป็น "แนวนอน" ที่หน้า `/settings/billing-config` → เปิด `/billing/report` → กด "PDF"
     (`window.print()`) → ตรวจ print preview ของเบราว์เซอร์ว่าเป็นแนวนอนจริง ทั้งพิมพ์ทั้งฉบับและพิมพ์รายห้อง
     เดี่ยว (ปุ่ม print บน `BillingReportRoomCard`)
   - ที่หน้า `/billing` กด "แชร์ใบแจ้งหนี้" ของห้องใดห้องหนึ่ง → ตรวจภาพ PNG ที่ได้ (จาก share sheet หรือไฟล์ที่
     ดาวน์โหลด) ว่าเป็นเลย์เอาต์แนวนอน 2 คอลัมน์จริง
   - สลับกลับเป็น "แนวตั้ง" แล้วตรวจซ้ำทั้งสองจุดว่ากลับไปเป็นเลย์เอาต์เดิม (regression check)
