# B4c — เข้ารหัสหมายเหตุออเดอร์ (`Order.note`)

branch: `feature/bakery-b4c-note-encryption` (แตกจาก `develop` ที่มี B6/B6b แล้ว · ไม่ commit/push)
ที่มา: review M5 ใน `docs/crumb/B4-RESULT.md` — หมายเหตุอาจมีเบอร์โทร/ที่อยู่ลูกค้า

## สิ่งที่เปลี่ยน

1. `server/order/infrastructure/prisma/order.prisma.repository.ts`
   - เขียน: `note: writePII(data.note)` ใน `toContentPersistence` (ทาง `create` และ `replacePending` ใช้ที่เดียวกัน)
   - อ่าน: `note: readPII(row.note, NOTE_PII_REF)` ใน `toDomain` · field ref แยก `{table: 'Order', field: 'note'}`
   - entity ถือ plaintext · `null` (และสตริงว่าง) เก็บเป็น `null` อ่านกลับเป็น `null`
2. `server/logger/logRedaction.ts` — ปิดค่า `note` เมื่ออยู่ใน object เดียวกับ `customerName` (command/entity ของออเดอร์) ทุกชั้น
3. เทสต์: `order.prisma.repository.spec.ts` (+4 ข้อ, ปรับ fake `create` ให้ส่ง note กลับ) · `logRedaction.spec.ts` (+2 ข้อ)

### การตรวจที่อื่นที่อ่าน/เขียน `Order.note`
- เขียน/อ่านตรงเข้า DB มีแค่ `order.prisma.repository.ts` เท่านั้น (grep ทั้ง `server`, `scripts`, `prisma`, `e2e` — ไม่มี raw SQL ที่แตะตาราง Order)
- โค้ด B6 (packing/done/reopen) ไม่แตะ `note` ในระดับ DB: `markDonePending`/`reopenDone` อัปเดตแค่ status/doneAt; รายการแพ็กอ่านผ่าน `findById`/`list` → `toDomain` จึงได้ plaintext ถูกต้อง
- `e2e/support/orderCleanup.ts` ลบแถวอย่างเดียว ไม่เกี่ยว
- ฝั่ง use case log อยู่แล้ว: `orderLogInput` ไม่มี `note` (Rule H) — redaction ใหม่เป็นด่านสำรองชั้นที่สอง

## ข้อ 2: ทำไมไม่ใส่ `note` ใน key ส่วนกลาง
`note` ถูกใช้ใน domain อื่นด้วย: `tenant` บันทึกหมายเหตุสลิปซื้อแผน (`TenantPlanPurchaseSlipAttachUseCase` ส่ง `input: command` ที่มี `note` ลง AuditLog — platform admin ต้องเห็น) และชุด `ENCRYPTED_FIELD_KEYS` ยังถูกใช้ต่อใน `prisma.winston.ts` กับ `scripts/pii-backfill/planRowUpdate.ts` (ซึ่งจะ scrub log เก่าด้วย) — key ส่วนกลางจะซ่อนข้อมูลที่ต้องใช้และไปทับ log เก่าของ tenant
จึงเลือกทางแคบสุด: redact `note` เฉพาะ object ที่มี `customerName` คู่กัน (เทสต์ยืนยันว่า `{purchaseId, note}` ของ tenant ไม่ถูกปิด)
ข้อจำกัดที่ต้องรู้: ด่านสำรองใน `prisma.winston.ts` ใช้ key ส่วนกลางชุดเดิม จึง**ไม่**ปิด `note` ของออเดอร์ — แต่ use case ไม่ log `note` อยู่แล้ว ถ้าอนาคตมีโค้ดส่ง log ผ่านทางอื่นที่ไม่ผ่าน `redactForLog` ต้องระวัง

## ข้อ 3: Schema / migration
- `prisma/schema/order.prisma`: `note String?` → คอลัมน์ `TEXT` (migration `20261220180000_bakery_b4_orders`) ไม่มี `varchar(n)` และไม่มี CHECK ที่จำกัดความยาว (CHECK ที่มีคือ ยอดเงิน ≥ 0, dueOn ≥ orderedOn, ballCount, quantity)
- จึง**ไม่ต้องมี migration** · ความยาว 500 ตัวอักษรจำกัดที่ DTO (`ORDER_NOTE_MAX`) ซึ่งตรวจก่อนเข้ารหัส — ciphertext ยาวกว่า plaintext แต่ `TEXT` ไม่จำกัด

## ข้อ 4: ไม่มี backfill script
- `readPII` อ่านแถวเก่าที่เป็น plaintext ได้ (คืนค่าเดิม + warn `pii.plaintext_read` table `Order` field `note`)
- แถวเก่าจะถูกเข้ารหัสเมื่อ**บันทึกออเดอร์ซ้ำ** (`replacePending` เขียน `note` ใหม่ทุกครั้ง)
- ข้อควรรู้: ออเดอร์ **CANCELLED** แก้/บันทึกซ้ำในแอปไม่ได้ (แก้ได้เฉพาะ PENDING) · ออเดอร์ **DONE** แก้ตรงๆ ไม่ได้เช่นกัน — ต้องกด "กลับเป็นค้าง" (B6b `reopenDone`) ก่อนจึงจะแก้และบันทึกได้ → note เก่าของออเดอร์ DONE/CANCELLED จะยังเป็น plaintext ใน DB จนกว่าจะถูกเปิดกลับมาแก้ (ซึ่ง CANCELLED ทำไม่ได้เลย)
- ตอนนี้ยังไม่มีข้อมูลจริง (ตามบันทึก M5) — ความเสี่ยงจึงอยู่แค่แถวทดสอบ/dev

## ผล gate
| คำสั่ง | ผล |
|---|---|
| `pnpm lint` | ผ่าน (0 error / 0 warning) |
| `pnpm exec tsc --noEmit` | ผ่าน |
| `pnpm test` | ผ่าน — 497 ไฟล์ / 2918 เทสต์ |
| `pnpm build` | ผ่าน (คืน `next-env.d.ts` แล้ว) |

ไม่ได้รัน `test:int` / `test:e2e` (ไม่ได้อยู่ใน gate ของชิ้นนี้ · ไม่ได้แตะ DB หรือ `.env*`) — ไม่มีเทสต์ถูกลบ/skip

## เจ้าของตรวจด้วยมือ
1. `pnpm dev` → ล็อกอิน → หน้า `/` (กรอกออเดอร์) สร้างออเดอร์ใหม่ ใส่หมายเหตุ เช่น `โทร 081-234-5678 ส่งซอย 5`
2. เปิดดูออเดอร์ในรายการ/การ์ด → หมายเหตุต้องแสดงข้อความเดิมครบ
3. กดแก้ออเดอร์นั้น → ช่องหมายเหตุต้องมีข้อความเดิม → เปลี่ยนเป็น `ฝากไว้หน้าบ้าน` บันทึก → เปิดดูอีกครั้งเห็นข้อความใหม่
4. ลองออเดอร์ที่ไม่ใส่หมายเหตุ → ยังว่างเหมือนเดิม
5. (ถ้าอยากดูใน DB) ดูคอลัมน์ `note` ของตาราง `orders.Order` ใน Supabase Studio → ต้องเป็นสตริงขึ้นต้น `v2.` ไม่เห็นเบอร์/ที่อยู่เป็นข้อความ
6. ออเดอร์เก่าที่สร้างก่อนชิ้นนี้ (ถ้ามี) ต้องยังเปิดดูหมายเหตุได้ ปกติ
