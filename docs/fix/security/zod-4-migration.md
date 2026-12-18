# ย้าย zod 3 → 4 (advisory GHSA-mrhx-c7xc-m3w5)

> **Status: ✅ Implemented** — branch `fix/storage-action-permission`, 24 ต.ค. 2569 (ยังไม่ commit — รอ user review) — `zod 4.6.7`,
> `@hookform/resolvers 5.9.2`, `pnpm audit --prod` = 0
> ที่มา: security audit ทั้ง codebase 24 ต.ค. 2569 — `pnpm audit --prod` เหลือ high 1 ตัวหลังอัปเกรด Next.js

## บริบท/ปัญหา

### advisory
- `zod <4.6.6` — "Zod can exhaust memory while validating oversized constrained collections" (high)
- ติดตั้งอยู่ `zod 3.25.76` (`package.json`: `^3.24.1`) — **ไม่มี patch ใน v3** ต้องขึ้น major เป็น `>=4.6.6` (ล่าสุด 4.6.7)
- ความเสี่ยงจริงตอนนี้ต่ำ (body ของ server action จำกัด 12mb, `bodySizeLimit` ใน `next.config.mjs`) แต่ทุก server action parse input ของ client
  ด้วย zod จึงควรปิด

### ขนาดงาน (ไล่จากโค้ดจริง 24 ต.ค. 2569)
- **50 ไฟล์** import `zod` — DTO ฝั่ง server 41 ไฟล์ (billing 15, auth 8, tenant 5, …), schema ใน component 9 ไฟล์
- **25 ฟอร์ม** ใช้ `zodResolver` (`@hookform/resolvers 3.10.0` — **ไม่รองรับ zod 4** ต้องขึ้น `^5`)
- dependency อื่นที่ใช้ zod: `eslint-plugin-react-hooks` (dev, มี zod 3 ของตัวเองผ่าน pnpm — ไม่กระทบ ไม่อยู่ใน `--prod`)

### breaking change ที่โดนจริงในโค้ดนี้

| เรื่อง | จุดที่โดน | v4 |
|---|---|---|
| `required_error` / `invalid_type_error` ถูกลบ | 18 จุด — `slip.dto.ts`, `billingCycle.dto.ts`, `utilitySetting.dto.ts`, `EditInvoiceDialog.tsx` (10), `ConfirmPaymentDialog.tsx`, `ReplaceSlipDialog.tsx` | `{error: '...'}` |
| `z.ZodIssueCode.custom` | 3 จุดใน `paymentMethod.dto.ts` (`superRefine`) | `code: 'custom'` |
| `z.ZodTypeAny` | `server/share/zod/schema.ts` (`RequestListSchema`), `adjustment.dto.ts` (`withPeriodRefine`), `listRequest.dto.spec.ts` | `z.ZodType` |
| input type ของ `z.coerce.*` เป็น `unknown` | 49 จุด — ฟอร์มที่ใช้ `useForm<z.infer<…>>` คู่กับ schema ที่มี coerce/default จะ type error | `useForm<z.input<typeof s>, unknown, z.output<typeof s>>` (resolvers v5 แยก input/output) |
| ข้อความ error ตั้งต้นเปลี่ยน | field ที่ไม่ได้ส่งข้อความเอง (เช่น `z.string().min(1)` ใน filter schema) | ข้อความภาษาอังกฤษใหม่ — UI แสดงผ่าน `t(message)` ซึ่งคืนข้อความเดิมถ้าไม่ใช่ key |
| `.email()` regex เข้มขึ้น | `signup.dto.ts`, `userManagement.dto.ts`, `share/zod/schema.ts`, `env.schema.ts` | ยังใช้ได้ (deprecated → `z.email()`) |

**ไม่โดน (เช็คแล้ว):** `z.record()`, `.merge()`, `z.nativeEnum`, `.strict()`/`.passthrough()`, `.uuid()`, `.ip()`, `errorMap`, `.flatten()`/
`.format()`, `z.function()`, `ZodEffects` — ไม่มีใช้เลย; `error-mapper.ts` ใช้ `error.issues` (มีใน v4) และ `instanceof ZodError` (ยังใช้ได้กับ
error ที่ `parse`/`parseAsync` ของ `zod` throw); `.refine()` 20 จุด, `.pipe()` 14 จุด, `.default()` 31 จุด ใช้ API ที่ยังอยู่

### behavior ที่ต้องพิสูจน์ด้วย test (เปลี่ยนเงียบๆ ได้)
- `.default()` ใน v4 short-circuit เมื่อ input เป็น `undefined` และต้องเป็นค่าของ output type — `RequestListSchema` (`skip`/`take`/`sort.order`)
- `.refine()` ระดับ object ไม่รันถ้า field ข้างในมี issue (เหมือน v3) — `confirmPassword`, `withPeriodRefine`
- `z.coerce.number()` กับค่าจากฟอร์ม (string ว่าง, `"12.5"`, ค่าที่ไม่ใช่ตัวเลข) — เงินและเลขมิเตอร์มาจากทางนี้ทั้งหมด
- `z.number()` v4 ไม่รับ `Infinity` (`"1e999"` → `Infinity` ถูกปฏิเสธ) — เข้มขึ้น ดีกว่าเดิม

## แนวทางแก้ไข

### ทำทีเดียว ไม่แบ่ง incremental
- zod 3.25 มี subpath `zod/v4` ให้ย้ายทีละไฟล์ได้ แต่ 50 ไฟล์เล็กพอทำใน PR เดียว และ type error ของฟอร์มต้องแก้พร้อม resolvers v5 อยู่ดี — แบ่งทำแค่เพิ่ม
  ช่วงที่ 2 version ปนกัน
- **ไม่ใช้ `zod/v3` ของ package v4** เป็นทางลัด — advisory นับที่ version ของ package และโค้ด v3 ที่ bundle มาไม่ใช่สิ่งที่ถูก patch

### ขั้นตอน
1. **Characterization tests ก่อนแตะ dependency** (รันบน zod 3 ให้ผ่านก่อน = กำหนด behavior ที่ต้องคงไว้) — ดูหัวข้อ Tests
2. `pnpm add zod@^4.6.7 @hookform/resolvers@^5`
3. แก้ API ที่ถูกลบ (ตารางด้านบน) — mechanical:
   ```ts
   // ก่อน
   amount: z.coerce.number({required_error: MessageKeyMap.validate.required}).positive(),
   // หลัง — coerce แปลง undefined เป็น NaN ก่อนเสมอ v3 จึงไม่เคยใช้ required_error จริง (ได้ invalid_type) → error เดียวเทียบเท่า
   amount: z.coerce.number({error: MessageKeyMap.validate.required}).positive(),
   ```
   - **แก้ความเข้าใจในแผนเดิม (พบตอน implement):** บน zod 3 `required_error` ของ `z.coerce.number()`/`z.coerce.date()` **ไม่เคยทำงาน** —
     coerce แปลง `undefined` เป็น `NaN`/Invalid Date ก่อนเสมอ ผู้ใช้จึงเห็นข้อความอังกฤษตั้งต้นของ zod; `{error}` ของ v4 ทำงานกับ issue นั้น
     จึงได้ key `validate.required` ตามที่ตั้งใจ → **behavior เปลี่ยน (ดีขึ้น)** ที่ slip `amount`/`paymentDate` และวันที่ของรอบบิล — มี test
     แยกใน "zod 4 behavior changes (intended)"
   - `z.enum(..., {required_error})` ของ `UtilitySettingTypeSchema` ใน v3 ใช้เฉพาะตอนไม่ส่งค่ามา → v4 ใช้ error function
     `(issue) => issue.input === undefined ? required : undefined` คงพฤติกรรมเดิม (ค่าที่ไม่อยู่ใน enum ได้ข้อความตั้งต้น)
   ```ts
   ctx.addIssue({code: 'custom', message: 'validate.required', path: ['qrImagePath']});
   ```
   ```ts
   export const RequestListSchema = <T extends z.ZodType>(filterSchema: T) => z.object({...});
   ```
   - **เพิ่มจากแผน — `.pipe(z.coerce.number())` 14 จุด:** v4 type-check ไม่ผ่านเมื่อ pipe union `string | number` เข้า coerce ที่มี check ต่อท้าย
     (`.gt()`/`.int()`/…) เพราะ input ของ coerce เป็น `unknown` → ระบุ input เป็น `z.coerce.number<string | number>()` ทุกจุด (runtime เหมือนเดิม)
   - `withPeriodRefine` ของ adjustment: constraint เป็น `z.ZodType<{startMonth: string; endMonth: string}>` แทน `ZodTypeAny` + พารามิเตอร์ที่
     annotate เอง
4. `pnpm exec tsc --noEmit` → แก้ type ของฟอร์มทีละไฟล์: `useForm<FormInput, unknown, FormOutput>` เมื่อ schema มี coerce/default (ส่วนใหญ่
   เป็นฟอร์มเงิน/มิเตอร์) — ค่าที่ `onSubmit` ได้รับยังเป็น output type เดิม logic ไม่เปลี่ยน
5. **คง `{message: ...}` ไว้** (v4 ยังรองรับ แค่ deprecated) — ไม่เปลี่ยน 34 จุดเป็น `{error}` ในรอบนี้ เพื่อให้ diff เล็กและ review ได้; เปลี่ยน
   `.email()` → `z.email()` ก็ไม่ทำ (ยังใช้ได้) — ถ้าอยากล้าง deprecation ทำเป็นรอบแยก
   - ที่แก้จริง 12 ฟอร์ม: billing (`ConfirmPaymentDialog`, `EditInvoiceDialog`, `ReplaceSlipDialog`) + `components/{adjustment,billing-config,
     common-expense,payment-method,room-subscription,rooms,special-charge,utility-setting}/form.tsx` ใช้ `useForm<z.input<typeof S>, unknown,
     Output>`; ฟอร์มที่สลับ schema ตาม mode (billing-config, room-subscription, utility-setting) ใช้ input ของ schema ตอน add
   - `meterConfigSchema` (meter-record page ส่ง `control`/`getValues`/`setValue` ให้ component ลูกที่ type เป็น output) → ระบุ
     `z.coerce.number<number>()` แทนการไล่แก้ type ของลูก (ฟอร์มถือค่าเป็น number อยู่แล้ว)
   - `components/adjustment/form.tsx` `endMonth` มี `.default()` → input เป็น optional → `value={field.value ?? ''}` (`MonthPicker` ถือค่าว่าง
     = ยังไม่เลือกอยู่แล้ว runtime เหมือนเดิม)
6. รัน quality gates ครบ + `pnpm audit --prod` ต้องเหลือ 0
   - **เพิ่มจากแผน:** `@hookform/resolvers` v5 ดึง `ajv` → `fast-uri 3.1.6` ที่มี advisory ใหม่ 7 ตัว (high 2) → เพิ่ม `pnpm.overrides`
     `"fast-uri": "^3.1.9"` (อยู่ในช่วง `^3.0.1` ที่ ajv ประกาศ) → audit = 0

## Tests

### Business rule tests (characterization — เขียนและผ่านบน zod 3 ก่อนอัปเกรด แล้วต้องผ่านเหมือนเดิมบน zod 4)
`architecture/zodContract.spec.ts` (ใหม่) — ใช้ schema จริงของโปรเจกต์ ไม่ใช่ schema ทดสอบ (ตอนแรกวางที่ `server/share/zod/` แต่
`ddd-boundaries` ห้าม `server/share` import DTO ของ domain อื่น จึงย้ายไป `architecture/` ที่ spec ข้าม domain อยู่แล้ว) — 23 ข้อผ่านบน zod 3
ก่อนอัปเกรด และผ่านเหมือนเดิมบน zod 4 โดยไม่แก้ assertion

- **Rule A — ข้อความ validation ยังเป็น i18n key เดิม** (UI แปลด้วย `t(key)`)
  - `it('reports the required key for an empty room name')`, `…for a missing slip amount`, `…for a missing billing cycle date`
  - `it('reports the invalid-email key for a malformed sign-up email')`
  - `it('reports the required key on qrImagePath/bankName/accountNumber from the payment method superRefine')`
- **Rule B — เงินและเลขมิเตอร์จากฟอร์มแปลงเป็นตัวเลขเหมือนเดิม**
  - `it('coerces "12.5" to 12.5 and rejects a non-numeric amount')` — `slip.dto`, `EditInvoiceDialog` schema
  - `it('keeps rejecting a zero or negative payment amount')`
  - `it('rejects Infinity from an overflowing numeric string')` — **เปลี่ยนโดยตั้งใจ** (v3 ผ่าน, v4 ปฏิเสธ): เขียนเป็น test ใหม่หลังอัปเกรด
- **Rule C — ค่า default ของ list request ยังเติมให้** (`skip: 0`, `take: 1`, `order: 'DESC'`)
  - `it('fills skip, take and sort order defaults when the client omits them')`
- **Rule D — กติกาข้าม field ยังรายงานที่ field เดิม**
  - `it('reports a mismatched confirmPassword on confirmPassword')`
  - `it('reports an adjustment whose start month is after its end month on endMonth')`
- **Rule E — filter ต้องมี workSpaceId เสมอ** (กติกาเดิมของ `RequestListSchema`) — `listRequest.dto.spec.ts` เดิมต้องผ่านต่อ
- **Rule F — อีเมลจริงที่ใช้กันยังสมัครได้** (v4 regex เข้มขึ้น)
  - `it.each(['a@example.com', 'first.last+tag@sub.example.co.th', 'x_y-z@example.io'])('accepts %s at sign-up')`
- **behavior ที่เปลี่ยนโดยตั้งใจ** (เขียนหลังอัปเกรด): ไม่ส่ง slip amount/paymentDate หรือวันที่ของรอบบิล → key `validate.required`;
  `"1e999"` ถูกปฏิเสธ; ประเภท utility ที่ไม่รู้จักยังได้ข้อความตั้งต้น ไม่ใช่ required
- **Rule G — ZodError ยังถูก map เป็น VALIDATION_ERROR พร้อม issues** — `error-mapper.spec.ts` Rule C เดิม + เพิ่ม
  `it('maps an error thrown by a real schema parseAsync')` (ไม่ใช่ `new ZodError([])` ที่สร้างเอง)

### Wiring/plumbing tests
- spec เดิมทั้งหมดของ DTO/action ต้องผ่านโดยไม่แก้ assertion (แก้ได้เฉพาะ type) — ถ้าต้องแก้ assertion = behavior เปลี่ยน ต้องหยุดคุยก่อน
- component spec ของฟอร์มที่มีอยู่ (`*.spec.tsx`) ต้องผ่าน — ยืนยันว่า `zodResolver` v5 แสดง error ที่ field เดิม

## Verification
- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`
- `pnpm audit --prod` → 0 vulnerabilities
- `pnpm test:e2e` ทั้งชุด — ทุก flow มีฟอร์ม (สมัคร, ห้อง, มิเตอร์, billing ยืนยันชำระ/แก้ใบแจ้งหนี้, ซื้อแผน)
- manual: เปิดฟอร์มเงิน/มิเตอร์ใน billing (`EditInvoiceDialog`, `ConfirmPaymentDialog`) ปล่อยว่าง/ใส่ตัวอักษร → ข้อความภาษาไทยเดิมขึ้นที่ field เดิม
