# ตั้งค่า Supabase project ให้แอปรันได้ (dev / staging / production)

> **สถานะ:** ✅ เขียนแล้ว (2026-10-16) — ตรวจกับโค้ดจริงแล้ว — ใช้ตั้ง project ใหม่ทุกครั้ง (staging, production) และตรวจ project dev
>
> เกี่ยวข้อง: `docs/deploy/production-runbook.md` (ขั้น 1, "Staging (UAT)"), `docs/deploy/launch-checklist.md` (หัวข้อ 3, 5.1),
> `docs/feature/auth/email-confirmation-and-trial-block.md` (ที่มาของ Confirm email + template) — **ห้ามใส่ค่า secret ในไฟล์นี้**

## แอปใช้ Supabase ทำอะไรบ้าง

| ส่วน | ใช้ไหม | วิธีใช้ |
|---|---|---|
| Postgres | ✅ | ผ่าน **Prisma บน server เท่านั้น** (`DATABASE_URL`/`DIRECT_URL`) — ไม่อ่านตารางผ่าน supabase-js |
| Auth (email + password) | ✅ | `signUp`, `signInWithPassword`, `signOut`, `getUser`, `resend`, `verifyOtp`, `updateUser`, `admin.createUser`/`generateLink`/`updateUserById`/`deleteUser` |
| Storage | ✅ | bucket private 4 ตัว — อัปโหลด/ลบ/สร้าง signed URL ด้วย **service role บน server** (ไม่มี policy) — เปิดไฟล์ผ่าน signed URL |
| Data API (PostgREST) | ❌ | ไม่ใช้เลย → ปิดได้ |
| Realtime, Edge Functions, OAuth, Phone, Magic link | ❌ | ไม่ใช้ |
| อีเมลลืมรหัสผ่าน / เชิญผู้ใช้ / แจ้งเตือน | ❌ (Supabase) | **แอปส่งเอง** ผ่าน `EMAIL_*` (nodemailer) — Supabase ส่งแค่อีเมลยืนยันตอนสมัคร |

## ค่าต่อ environment

| | dev | staging | production |
|---|---|---|---|
| region | (เดิม Sydney) | Singapore `ap-southeast-1` | Singapore `ap-southeast-1` |
| แผน | Free | Free (pause เมื่อไม่ใช้ ~7 วัน) | **Pro** (daily backup) |
| Site URL | `http://localhost:3000` | URL ของ Vercel staging | `https://dorm.codenormal.com` |
| Custom SMTP | SMTP ทดสอบ | SMTP ทดสอบ (เช่น Mailtrap) — ห้ามส่งถึงคนจริง | ผู้ให้บริการจริง (SPF/DKIM/DMARC แล้ว) |
| `PROFILE_PII_ENCRYPTION_KEY` | ของ dev | **สร้างใหม่** | **สร้างใหม่** |

## 1. Project

- **New project** → ตั้งชื่อ (`dorm-staging` / `dorm-production`) → region ตามตาราง → **Database password**: สร้างแบบสุ่มยาว เก็บใน Bitwarden
  (item "Supabase – dorm <env>") — ลืมได้ reset ที่ Project Settings → Database
- Project Settings → **API Keys**: เก็บ Project URL, publishable key, service role key ลง Bitwarden item เดียวกัน
  - publishable key เปิดเผยได้ (อยู่ใน browser) — **service role key ห้ามขึ้นต้น `NEXT_PUBLIC_`** (ใช้แค่ `server/share/libs/supabase/admin.ts`)
- **Connect** (ปุ่มบนสุด) → connection string:
  - `DATABASE_URL` = **Transaction pooler** port `6543` — แอปตอนรัน
  - `DIRECT_URL` = **Session pooler** port `5432` — Prisma CLI (migrate/seed) + GitHub workflow
  - แทน `[YOUR-PASSWORD]` ด้วยรหัสผ่าน DB — ถ้ารหัสผ่านมีอักขระพิเศษ (`@`, `#`, `/`, `?`) ต้อง URL-encode

## 2. Data API (L3)

- Project Settings → **Data API** → **ปิด** (แอปไม่ใช้) — ถ้าไม่อยากปิด: **Exposed schemas** มีแค่ `public` ห้ามมี `users`, `tenant`, `billing`,
  `rooms`, `meter`, `logger`
- ตาราง business ทุกตัวอยู่ใน schema ของ domain — ใน `public` มีแค่ `_prisma_migrations`

## 3. Storage

สร้าง bucket 4 ตัว **Public bucket = ปิด ทุกตัว** (ชื่อต้องตรงตัวพิมพ์ — `server/share/constants/storageBuckets.ts`):

| bucket | ใช้เก็บ | ขนาดสูงสุดที่แอปรับ (`storageFileGuard.service.ts`) |
|---|---|---|
| `avatars` | รูปโปรไฟล์ | 2 MB |
| `workspace` | โลโก้หอพัก, QR ช่องทางชำระเงิน | 2 MB |
| `slips` | สลิปค่าเช่าของผู้เช่า | 10 MB |
| `platFormSlip` | สลิปซื้อแผน (tenant → platform) | 10 MB |

- สร้างด้วยมือใน dashboard หรือ workflow **Seed Staging Database** / **Seed Production Database** `task=buckets` /
  `pnpm exec tsx scripts/local-docker/create-storage-buckets.ts`
  (idempotent — เตือนถ้า bucket ไหนเป็น public)
- **ไม่ต้องเพิ่ม policy** (RLS ของ `storage.objects` ไม่มี policy = ปฏิเสธ anon/ผู้ใช้ทั้งหมด — แอปใช้ service role)
- จะตั้ง "Restrict file upload size" = 10 MB และ "Allowed MIME types" = `image/*` ก็ได้ (แอปตรวจ byte จริงอยู่แล้ว เป็นชั้นเสริม)
- ⚠️ backup ของ Supabase **ไม่รวมไฟล์ใน Storage** — สลิป (`slips`, `platFormSlip`) สำรองด้วย job `slips` ของ Backup Database
  (`docs/feature/ops/slip-files-backup.md` — role `slip_reader` + token อ่านอย่างเดียว); โลโก้/รูปโปรไฟล์ไม่ได้สำรอง

## 4. Authentication

### 4.1 URL Configuration

Authentication → **URL Configuration** — project ใหม่ตั้งต้นเป็น `http://localhost:3000` เสมอ **ต้องแก้ทุก project ที่ไม่ใช่ dev**
(ไม่แก้ = ลิงก์ในอีเมลยืนยันพาไป localhost)

| environment | Site URL | Redirect URLs |
|---|---|---|
| dev | `http://localhost:3000` | `http://localhost:3000/**` |
| staging | โดเมนถาวรของ Vercel เช่น `https://dorm-staging.vercel.app` | `https://dorm-staging.vercel.app/**` (ลบ localhost ออก) |
| production | `https://dorm.codenormal.com` | `https://dorm.codenormal.com/**` (ลบ localhost ออก) |

- **Site URL = `NEXT_PUBLIC_BASE_URL` ของ environment นั้นตรงตัวอักษร** — ไม่มี `/` ท้าย — template อีเมลใช้ `{{ .SiteURL }}` สร้างลิงก์ยืนยัน
  (4.4) ส่วนอีเมลที่แอปส่งเองใช้ `NEXT_PUBLIC_BASE_URL` — สองค่านี้ต่างกันเมื่อไรลิงก์จะพาไปคนละที่
- staging: เอาโดเมนจาก Vercel → project → **Settings → Domains** (ตัวที่ผูกกับ Production Branch = `staging`) — **ห้ามใช้ URL ต่อ deployment**
  (เช่น `dorm-abc123-<team>.vercel.app`) เพราะเปลี่ยนทุกครั้งที่ deploy
- แก้ `NEXT_PUBLIC_BASE_URL` ใน Vercel แล้วต้อง **Redeploy** (ค่า `NEXT_PUBLIC_*` ฝังตอน build) — แก้ Site URL ใน Supabase มีผลทันที (กด Save)
- **Redirect URLs** = Site URL + `/**` — ไม่ต้องใส่ URL อื่น (แอปไม่ใช้ OAuth/Magic link)

### 4.2 Sign In / Providers → Email

| ตั้งค่า | ค่า | เหตุผล |
|---|---|---|
| Email provider | **เปิด** | |
| Allow new users to sign up | **เปิด** | ปิด = สมัครไม่ได้ (`error.auth.signupEmail`) |
| **Confirm email** | **เปิด** | C1 — สมัครแล้วต้องยืนยันก่อน login (+ กัน trial ซ้ำ C2) |
| Secure email change | เปิด (default) | แอปไม่มีหน้าเปลี่ยนอีเมล |
| Minimum password length | **8** | ตรงกับ `signup.dto.ts` |
| Password requirements | **No required characters** | แอปบังคับเอง (ตัวใหญ่ + อักขระพิเศษ) — ถ้าตั้งให้ต้องมี "digits" Supabase จะปฏิเสธรหัสที่แอปยอมรับ → `error.auth.signupEmail` |
| Leaked password protection (Pro) | ปิด (หรือรู้ว่าเปิดแล้ว) | เปิดแล้วรหัสที่รั่วถูกปฏิเสธ แต่แอปแสดงเป็น error ทั่วไป |
| Phone, Anonymous, OAuth ทั้งหมด | **ปิด** | ไม่ใช้ |
| **CAPTCHA** (Attack Protection) | **ปิด** | แอปไม่ส่ง captcha token — เปิด = สมัคร/login พังทั้งหมด |

### 4.3 SMTP Settings (ต้องทำก่อนเปิดใช้ — สาเหตุอันดับ 1 ของ `error.auth.signupEmail`)

- mailer ในตัวของ Supabase **ส่งได้เฉพาะอีเมลของสมาชิกทีมใน Supabase** และจำกัดไม่กี่ฉบับ/ชม. → ทุก environment ต้องตั้ง **Custom SMTP**
- Authentication → **Emails → SMTP Settings** → Enable custom SMTP:
  - Sender email = `EMAIL_USER` (หรืออีเมลที่ยืนยันโดเมนแล้ว), Sender name = `EMAIL_ORG`
  - Host / Port / Username / Password = ชุดเดียวกับ `EMAIL_SERVER`/`EMAIL_PORT`/`EMAIL_USER`/`EMAIL_PASSWORD` ของ environment นั้น
- หลังเปิด custom SMTP: Authentication → **Rate Limits** → "emails sent per hour" ปรับได้ (เริ่ม 30 พอ)

### 4.4 Email Templates → Confirm signup

**ทำหลัง deploy โค้ดที่มีหน้า `/verify-email/[token]` แล้วเท่านั้น** — ลิงก์ต้องชี้หน้าของแอป ไม่ใช่ลิงก์ default ของ Supabase:

- Subject: `ยืนยันการสมัครสมาชิก` (ชื่อเดียวกับ `getEmailSignUp()` ใน `server/share/email/domain/services/email.service.ts`)
- Body: วางทั้งก้อนด้านล่าง (โหมด Source) — หน้าตาเดียวกับอีเมลที่แอปส่งเอง (`server/share/email/email-templates/template.html`:
  header เขียว `#119d60` + โลโก้ CodeNormal Dorm, footer เทา) ต่างจากต้นฉบับแค่:
  - style เป็น inline ทั้งหมด (โปรแกรมอีเมลหลายตัวตัด `<style>` ทิ้ง) — ปุ่มใช้ inline style แทน class `reset-btn`
  - **ตัด `{{portal_link}}`/`{{help_link}}` และข้อความเรื่องบิล/ที่อยู่ตัวอย่างใน footer ออก** — Supabase อ่าน `{{ }}` เป็น Go template
    ตัวแปรที่ไม่รู้จักทำให้ template พัง/บันทึกไม่ได้
  - ไม่มีชื่อผู้ใช้ (แอปไม่ส่งชื่อให้ Supabase ตอน `signUp`) — ใช้คำทักทายกลางๆ

```html
<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ยืนยันการสมัครสมาชิก</title>
</head>
<body style="margin: 0; padding: 0; width: 100%; background-color: #f4f6f8; font-family: sans-serif;">
<table border="0" cellpadding="0" cellspacing="0" role="presentation" width="100%"
       style="background-color: #f4f6f8; padding: 40px 20px;">
  <tr>
    <td>
      <table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation" width="600"
             style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden;">
        <!-- Header -->
        <tr>
          <td style="background-color: #119d60; padding: 32px 40px; text-align: center;">
            <table align="center" border="0" cellpadding="0" cellspacing="0" role="presentation">
              <tr>
                <td style="background-color: #ffffff; border-radius: 8px; padding: 8px 12px;">
                  <span style="font-size: 24px; font-weight: 700; letter-spacing: -0.5px;"><span style="color: #cb0032;">CodeNormal</span> <span style="color: #00cba9;">Dorm</span></span>
                </td>
              </tr>
            </table>
            <p style="color: rgba(255, 255, 255, 0.85); font-size: 14px; margin: 12px 0 0 0;">Dormitory Management System</p>
          </td>
        </tr>
        <!-- Content -->
        <tr>
          <td style="padding: 40px; color: #334155; font-size: 15px; line-height: 1.7;">
            <h1 style="color: #1a1a1a; font-size: 20px; font-weight: 600; margin: 0 0 16px 0;">ยืนยันอีเมลของคุณ</h1>
            <p style="margin: 0 0 24px 0;">
              ขอบคุณที่สมัครสมาชิกกับระบบของเรา<br>
              กรุณายืนยันอีเมลของคุณเพื่อเปิดใช้งานบัญชีโดยคลิกปุ่มด้านล่างนี้
            </p>
            <table border="0" cellpadding="0" cellspacing="0" role="presentation" width="100%">
              <tr>
                <td style="text-align: center; padding: 8px 0;">
                  <a href="{{ .SiteURL }}/verify-email/{{ .TokenHash }}" target="_blank"
                     style="display: inline-block; background-color: #119d60; color: #ffffff; font-size: 16px; font-weight: 600; text-decoration: none; padding: 16px 48px; border-radius: 8px;">ยืนยันอีเมล</a>
                </td>
              </tr>
            </table>
            <p style="margin: 32px 0 0 0;">
              ลิงก์นี้จะหมดอายุใน 1 ชั่วโมงเพื่อความปลอดภัย<br><br>
              หากคุณไม่ได้สมัครบัญชีนี้ กรุณา <b>ไม่ต้องดำเนินการใด ๆ</b><br>
              หากมีคำถามหรือต้องการความช่วยเหลือเพิ่มเติม กรุณาติดต่อทีมงานของเรา
            </p>
          </td>
        </tr>
        <!-- Footer -->
        <tr>
          <td style="background-color: #f8fafc; padding: 32px 40px; text-align: center; border-top: 1px solid #e2e8f0;">
            <p style="margin: 0 0 16px 0;">
              <a href="mailto:support@dorm.codenormal.com" style="color: #119d60; font-size: 13px; text-decoration: none;">Email Support</a>
            </p>
            <p style="color: #94a3b8; font-size: 12px; margin: 0;">
              <span style="color: #cb0032;">CodeNormal</span> <span style="color: #00cba9;">Dorm</span> - Dormitory Management System
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
```

- ลิงก์ = `{{ .SiteURL }}/verify-email/{{ .TokenHash }}` **ตรงตัว** (หน้าแอปแสดงปุ่ม "ยืนยันอีเมล" — ไม่ยืนยันตอนโหลดหน้า กันระบบสแกนอีเมล)
- "หมดอายุใน 1 ชั่วโมง" ตรงกับ Authentication → Sign In / Providers → Email → **Email OTP Expiration** = `3600` (default) — เปลี่ยนค่านั้นต้องแก้ข้อความด้วย
- อีเมล support ใน footer ใช้ตัวเดียวกับ `template.html` — ถ้าเปลี่ยนให้แก้ทั้งสองที่
- กด **Preview** ใน dashboard ก่อน Save — แล้วสมัครบัญชีทดสอบ 1 ครั้ง (หัวข้อ 6 ข้อ 2)
- template อื่น (Invite, Magic link, Reset password, Change email) **ไม่ต้องแก้** — แอปไม่ได้ให้ Supabase ส่ง

### 4.5 ค่าอื่น

- Sessions / JWT expiry — ใช้ default
- Auth Hooks — ไม่ใช้

## 5. Database / Backup

- **ห้ามสร้างตารางเองใน dashboard** — schema มาจาก `prisma migrate deploy` เท่านั้น (staging: workflow **Migrate Staging Database**,
  production: **Migrate Production Database**)
- ข้อมูลตั้งต้น: `prisma/seed.ts` ครั้งเดียวกับ DB เปล่า (staging: workflow **Seed Staging Database** `task=seed`, production: workflow
  **Seed Production Database** `task=seed`)
- production: Project Settings → **Backups** — แผน Pro มี daily backup 7 วัน — ทดลอง restore 1 ครั้งหลังมีข้อมูล (checklist หัวข้อ 10)

## 6. ตรวจหลังตั้งเสร็จ

1. **Advisors → Security Advisor** — ไม่มี error (เช่น ตารางใน schema ที่ expose โดยไม่มี RLS)
2. สมัครบัญชีทดสอบบนแอปของ environment นั้น → ไปหน้า "เช็คอีเมล" → อีเมลยืนยันมาถึง (ภาษาไทย ลิงก์ขึ้นต้นด้วย Site URL ไม่ใช่
   `localhost` — 4.1) → กดปุ่มยืนยัน →
   เข้า dashboard
3. login ก่อนยืนยัน → เห็นข้อความให้ยืนยันอีเมล + ปุ่มส่งซ้ำ
4. อัปโหลดโลโก้หอพัก → แสดงได้ (signed URL) — ใน dashboard ไฟล์อยู่ใน bucket `workspace`
5. ลืมรหัสผ่าน → อีเมลมาถึง (ส่งจากแอปผ่าน `EMAIL_*`)

**ถ้าสมัครแล้วได้ `error.auth.signupEmail`:** Logs → **Auth** ดู request `/signup` ที่ล้ม — ข้อความที่พบบ่อย:
`Email address not authorized` (ยังไม่ตั้ง custom SMTP — 4.3), `Error sending confirmation email` (ค่า SMTP ผิด), `over_email_send_rate_limit`
(rate limit — 4.3), `weak_password` (ข้อกำหนดรหัสผ่าน — 4.2), `Signups not allowed` (4.2)
