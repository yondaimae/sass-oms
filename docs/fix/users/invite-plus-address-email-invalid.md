# เพิ่มผู้ใช้ด้วยอีเมลที่มี `+` ขึ้น `error.email.invalid` แต่สร้างสมาชิกไปแล้ว

> **สถานะ:** ✅ Implemented — รอ user review/commit

## บริบท/ปัญหา

อาการ (เจอตอนอัดวิดีโอบน staging 2026-11-16): หน้า "เจ้าหน้าที่" → "เพิ่มผู้ใช้" ด้วยอีเมล `staff.demo+1794810215687@example.com`
→ toast แดงขึ้นข้อความดิบ `error.email.invalid`, dialog ไม่ปิด, แต่รีเฟรชแล้ว **สมาชิกถูกสร้างไปแล้ว** และไม่ได้รับอีเมลตั้งรหัสผ่าน
(เข้าใช้งานไม่ได้เลย)

Trace จากโค้ดจริง:

1. ฟอร์ม/DTO ตรวจอีเมลด้วย zod `z.email()` — `server/users/applications/dto/userManagement.dto.ts:16` — ยอมรับ `+` (plus addressing) ผ่าน
2. `UserInviteOrchestrator.execute` (`server/users/applications/user-invite/userInvite.orchestrator.ts`) เขียนข้อมูลตามลำดับ:
   `createAccount` (Supabase auth user) → `profileRepository.create` → `assignToMemberShip` → **แล้วค่อย** `sendInviteEmail` (บรรทัด 63)
3. `sendInviteEmail` → `AccountInviteEmailOrchestrator` → `EmailService.getEmailUserInvite` → `EmailEntity.create`
4. `EmailEntity.validateEmail` (`server/share/email/domain/entities/email.entity.ts:48`) ใช้ regex ของตัวเอง
   `/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,4}$/` — **ไม่มี `+` ใน local part และ TLD ยาวได้แค่ 4 ตัว** → throw `InvalidEmailError`
   (`error.email.invalid`) หลังจากข้อ 2 commit ไปหมดแล้ว
5. ไม่มีคำแปลของ `error.email.invalid` ใน `messages/` เลย → UI แสดง key ดิบ

ต้นเหตุจริงคือ **กติกา "อีเมลที่ถูกต้อง" มีสองชุดที่ไม่ตรงกัน** — ชั้นรับ input (zod) ยอมรับ แต่ชั้นส่งอีเมล (regex เก่า) ปฏิเสธ
ทุกอีเมลที่ผ่าน DTO แล้วตกที่ entity จะเจออาการเดียวกัน:

- `+` ใน local part (`name+tag@gmail.com` — Gmail ใช้กันทั่วไป)
- TLD ยาวกว่า 4 ตัว (`.online`, `.company`, `.studio`)

ทางอื่นที่ใช้ `EmailEntity.create` ก็พังแบบเดียวกัน: ลืมรหัสผ่าน (`ForgotPasswordOrchestrator` — สร้าง token แล้ว throw) และอีเมลแจ้งเตือน
(`EmailNotificationChannel` เช่น แจ้งคนที่ถูกเพิ่มเข้าหอพัก)

## แนวทางแก้ไข

### Backend — `server/share/email`

- `EmailEntity.validateEmail` ใช้ตัวตรวจเดียวกับ DTO (`z.email()` ของ zod) แทน regex ของตัวเอง — อีเมลที่ระบบรับเข้ามาได้ ส่งออกได้เสมอ
  กติกาเดียว ไม่ต้องตามแก้สองที่
- ยังปฏิเสธรูปแบบที่ไม่ใช่อีเมลจริง (ไม่มี `@`, มีช่องว่าง/ขึ้นบรรทัดใหม่, หลายที่อยู่คั่นด้วย `,`) — กัน header injection เหมือนเดิม

```ts
private static validateEmail(email: string): void {
    // ใช้กติกาเดียวกับ DTO (z.email) — อีเมลที่ผ่านฟอร์มได้ต้องส่งอีเมลออกได้เสมอ
    if (!z.email().safeParse(email).success) throw new InvalidEmailError();
}
```

### Messages

- เพิ่ม key `error.email.invalid` (`messages/key/error/email.ts`) + คำแปลไทย (`messages/locales/th/error/email.ts`: "อีเมลไม่ถูกต้อง")
  — ถ้าอีเมลผิดรูปแบบจริงๆ หลุดมาถึงชั้นนี้ ผู้ใช้เห็นข้อความไทยแทน key ดิบ

### ทุกจุดที่ตรวจอีเมลในระบบ (ค้นทั้ง repo 2026-11-16)

| จุด | ตรวจด้วย | สถานะ |
|---|---|---|
| สมัคร `signUpEmailSchema` (`server/auth/applications/dto/signup.dto.ts`) | `z.string().email()` = กติกาเดียวกับ `z.email()` ใน zod 4 | ตรงกัน — คุมด้วย `architecture/emailRule.spec.ts` |
| เพิ่มผู้ใช้ `userInviteSchema` (`server/users/applications/dto/userManagement.dto.ts`) | `z.string().email()` | ตรงกัน — คุมด้วย spec เดียวกัน |
| ลืมรหัสผ่าน + ส่งอีเมลยืนยันซ้ำ `EmailSchema` (`server/share/zod/schema.ts`) | `z.string().trim().email()` | ตรงกัน (ตัดช่องว่างหัวท้ายก่อนตรวจ) — คุมด้วย spec เดียวกัน |
| ส่งอีเมลออก `EmailEntity` (เชิญ, ลืมรหัสผ่าน, แจ้งเตือนทุกตัว) | `z.email()` | แก้ในงานนี้ — คุมด้วย spec เดียวกัน |
| เข้าสู่ระบบ `signInEmailSchema` | ไม่ตรวจรูปแบบ (แค่ห้ามว่าง) | **ต่างโดยตั้งใจ** — Supabase เป็นคนตัดสิน และไม่บอกว่าอีเมลไหนมีในระบบ |
| `ProfileEntity.create` (`server/users/domain/entities/profile.entity.ts:84`) | `includes('@')` | **ต่างโดยตั้งใจ** — ทำงานทุกครั้งที่อ่าน profile จาก DB (`toDomain`) ถ้าเข้มขึ้น แถวเก่าที่รูปแบบแปลกจะอ่านไม่ได้ทั้งหน้า ข้อมูลใหม่ผ่าน DTO มาแล้ว |
| `<input type="email">` หน้า signin/signup/forgot-password/resend/เพิ่มผู้ใช้ | browser | ตัวช่วยฝั่งหน้าเว็บ หลวมกว่า (เช่นรับ `a@b`) server ตัดสินจริง |
| `EMAIL_USER` ใน `env.schema.ts` | `z.string().email()` | ค่าตั้งของระบบ ไม่ใช่ input ผู้ใช้ |
| Rate limit ลืมรหัสผ่าน / sign-in | ไม่ตรวจรูปแบบ — ใช้อีเมล lowercase/hash เป็น key | ไม่เกี่ยว |
| Landing (`cms-landing-p1`) | อยู่อีก repo — ไม่มีโค้ดใน repo นี้ | ต้องตรวจที่ repo นั้น |

### เชิญอีเมลเดิมซ้ำหลังลบสมาชิกที่สร้างครึ่งทาง (staging)

การลบสมาชิก = soft-delete membership เท่านั้น (`UserRemoveOrchestrator`) — auth user (Supabase, `email_confirm: true`) และ `Profile` ยังอยู่
เชิญอีเมลเดิมซ้ำ**ไม่ติด**: `UserInviteOrchestrator` เจอ profile เดิม → ทาง "คนที่มีบัญชีแล้ว" → revive membership เดิม (role เดิม) หรือสร้างใหม่ (role อื่น)
แต่ทางนี้**ไม่ส่งลิงก์ตั้งรหัสผ่าน** (ส่งแค่อีเมล "ถูกเพิ่มเข้าหอพัก") — คนที่ไม่เคยได้อีเมลเชิญจึงยังเข้าไม่ได้

ขั้นตอนที่ปลอดภัย (ไม่ต้องแตะ DB/Supabase ตรงๆ): หลัง deploy fix นี้ ให้ไม่ต้องลบ/เชิญซ้ำเลย — สมาชิกกด "ลืมรหัสผ่าน" ที่ `/forgot-password`
ด้วยอีเมลนั้นแล้วตั้งรหัสผ่านจากลิงก์ (ก่อน fix ทางนี้พังด้วย `+` เหมือนกัน) — ส่วน "ส่งอีเมลเชิญอีกครั้ง" จากหน้าเจ้าหน้าที่ อยู่ใน backlog AL-23

### ไม่ทำในรอบนี้ (บันทึกไว้)

- ลำดับใน `UserInviteOrchestrator` ยังเขียน DB ก่อนส่งอีเมล — เมื่อกติกาตรงกันแล้ว validation ไม่ fail หลัง commit อีก แต่ถ้าการส่งอีเมล fail
  ด้วยเหตุอื่น สมาชิกจะค้างแบบเดิม → backlog **AL-23** "ส่งอีเมลเชิญอีกครั้ง"
- ยังไม่มี spec ที่บังคับว่าทุก `DomainError.code` ต้องมีคำแปล → backlog **AL-24**

### ข้อมูลบน staging

สมาชิก "มานี ขยันดี" (`staff.demo+1794810462205@example.com`) ถูกสร้างโดยไม่ได้รับอีเมลเชิญ — ลบออกแล้วเพิ่มใหม่หลัง deploy ถ้าต้องใช้
(เป็นบัญชีทดสอบ อีเมลจริงส่งไม่ถึงอยู่แล้ว)

## Tests

### Business rule tests — `server/share/email/domain/entities/email.entity.spec.ts`

- **Rule A:** `it('accepts every address the invite form accepts — plus addressing and long TLDs')`
  — `staff.demo+1794810215687@example.com`, `name+tag@gmail.com`, `owner@dorm.online`, `a@b.company`
- **Rule B:** `it('still rejects strings that are not a single email address')`
  — ไม่มี `@`, มีช่องว่าง, มี `\n`, สองที่อยู่คั่นด้วย `,`
- **Rule C:** `it('agrees with the DTO validator on every sample')` — loop ชุดตัวอย่างเดียวกัน: `EmailEntity.create` ผ่าน ⇔ `z.email()` ผ่าน
- `architecture/emailRule.spec.ts` — **กติกาเดียวทั้งระบบ:** schema สมัคร, เพิ่มผู้ใช้, `EmailSchema` (ลืมรหัสผ่าน/ส่งยืนยันซ้ำ) และ `EmailEntity`
  ตัดสินชุดตัวอย่างตรงกับ `z.email()` ทุกตัว — ใครเปลี่ยนกติกาจุดเดียว test แตก

### Wiring/plumbing tests

- `server/auth/applications/account-invite-email/accountInviteEmail.orchestrator.spec.ts` — ส่งอีเมลเชิญถึงที่อยู่ที่มี `+` ได้
  (ใช้ `EmailService` จริง ไม่ mock entity)
- `server/share/email/domain/errors/email.error.spec.ts` — code ของ `InvalidEmailError` แปลเป็นไทย ไม่ใช่ key ดิบ
  (วางใต้ `server/` เพราะ vitest ไม่ include `messages/**`)

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build` (แล้ว `git checkout -- next-env.d.ts`)
- Manual (หลัง deploy staging): เพิ่มผู้ใช้ด้วย `ชื่อ+tag@example.com` → dialog ปิด, toast สำเร็จ, แถวใหม่ขึ้นในตาราง
