# แผน: Redesign codenormal.com + เพิ่มหน้า Services โปรโมท Codenormal Dorm

> **สถานะ: ดราฟต์แผนเท่านั้น — ยังไม่มีโค้ดถูกแก้ที่ไหนเลย**
>
> **หมายเหตุตำแหน่งไฟล์:** เอกสารนี้เขียนอยู่ใน repo `dorm` เพราะ session นี้ไม่มีสิทธิ์เข้าถึง repo ของ
> `codenormal.com` โดยตรง — **user จะ copy ไฟล์นี้ไปวางใน repo `codenormal.com` เอง** (แนะนำ path
> `docs/feature/services/dorm-promo-page.md` หรือตามโครง docs ของ repo นั้น) เนื้อหาที่อ้างอิงจากโปรเจกต์
> `dorm` (ราคา, ฟีเจอร์, design token) ดึงจากไฟล์จริงแล้ว ส่วนโครงสร้าง/stack ของ `codenormal.com` เอง
> **เป็นข้อสันนิษฐาน** เพราะยังไม่เห็น codebase จริง — ระบุไว้ชัดเจนเป็นจุดๆ ให้ปรับตอนเริ่ม implement จริง

## บริบท/เป้าหมาย

- `codenormal.com` คือเว็บบริษัท/แบรนด์แม่ (แยก repo จาก `dorm`) จะถูก **redesign** และเพิ่ม **หน้า Services**
  ใหม่ ทำหน้าที่โปรโมท/ขายผลิตภัณฑ์ **Codenormal Dorm** (ระบบจัดการหอพัก)
- `dorm.codenormal.com` เป็นโดเมนของตัว **SaaS app เท่านั้น** (ไม่มี marketing page ของตัวเอง — ตัดสินใจแล้ว
  ดู `docs/feature/marketing/landing-page.md` ในโปรเจกต์นี้) — ปุ่ม CTA บนหน้า Services ทุกปุ่มชี้ไปที่
  `https://dorm.codenormal.com/signup`
- Services page **ไม่ต้อง auth, ไม่ต้อง Supabase/Prisma ของตัวเอง** — เป็น static/SSG content page ล้วนๆ

## ข้อสันนิษฐานเกี่ยวกับ repo `codenormal.com` (ยืนยันก่อน implement จริง)

เพราะยังไม่เห็น codebase จริง ข้อสันนิษฐานด้านล่างใช้เป็นฐานเขียนแผน — **เช็คก่อนเริ่มโค้ดจริงว่าตรงหรือไม่**:

1. **Stack:** Next.js + TypeScript + Tailwind CSS (ให้ตรงแนวทางเดียวกับ `dorm` เพื่อลด context switching) —
   ถ้า repo จริงใช้ CMS สำเร็จรูป (เช่น WordPress, Webflow, Framer) ให้ปรับ "แนวทางแก้ไข" ด้านล่างเป็น
   pattern ของ CMS นั้นแทน (เพิ่ม content type "Services" หรือหน้าใหม่ตาม CMS นั้นๆ)
2. **โครงสร้างหน้า:** มีหน้าแรก (`/`) อยู่แล้วที่กำลังจะ redesign — หน้า Services เป็นหน้าใหม่ที่ path
   `/services` (หรือ `/products/dorm` ถ้า repo วางแผนขายหลายผลิตภัณฑ์ในอนาคต — **ถามทีมที่ดูแล
   codenormal.com ว่าจะรองรับผลิตภัณฑ์อื่นในอนาคตไหม** ถ้าใช่ แนะนำ `/products/dorm` จะ scale ง่ายกว่า
   `/services` เดี่ยวๆ)
3. **Design system:** ถ้า `codenormal.com` มี design system/brand guideline ของตัวเองอยู่แล้ว **ให้ใช้ของ
   `codenormal.com` เป็นหลัก** ไม่ใช่ก็อปสีของแอป `dorm` มาทั้งหมด — ตาราง token ด้านล่างเป็นแค่ทางเลือกสำรอง
   เผื่อยังไม่มี design system กำหนดไว้ (ดูหัวข้อ Design Token)

## แนวทางแก้ไข

### 1. โครงหน้า Services (Section)

| ลำดับ | Section              | เนื้อหา                                                                 |
|-------|------------------------|--------------------------------------------------------------------------|
| 1     | Hero                   | ชื่อผลิตภัณฑ์ "Codenormal Dorm" + tagline + ปุ่ม CTA หลัก ("ทดลองใช้ฟรี 30 วัน") |
| 2     | ปัญหาที่แก้              | Pain point ของเจ้าของหอพัก (จดมิเตอร์มือ, คำนวณบิลผิด, ไม่มีประวัติย้อนหลัง ฯลฯ) |
| 3     | ฟีเจอร์หลัก              | Grid/list ตามตาราง featureKey ด้านล่าง                                    |
| 4     | แพ็กเกจ/ราคา            | การ์ด 3 แผน (Free Trial/Basic/Starter) ตามตารางด้านล่าง                     |
| 5     | FAQ                    | คำถามที่พบบ่อย (ใช้กี่หอพักได้, ยกเลิกได้ไหม, ข้อมูลปลอดภัยไหม ฯลฯ)              |
| 6     | CTA ปิดท้าย             | ปุ่มซ้ำ "เริ่มใช้งานฟรี" ชี้ `https://dorm.codenormal.com/signup`             |

### 2. เนื้อหา — ดึงจากข้อมูลจริงของ `prisma/seed.ts` ในโปรเจกต์ dorm (ห้าม hardcode ผิดจากนี้)

**แพ็กเกจ:**

| แพ็กเกจ        | ราคา/เดือน | ห้องพัก | ผู้ใช้ (ต่อ tenant) | Workspace | หมายเหตุ                |
|---------------|-----------|---------|--------------------|-----------|---------------------------|
| **Free Trial** | ฟรี 30 วัน | ไม่จำกัด  | 3                  | 1         | สมัครแล้วได้ทันที          |
| **Basic**      | 100 บาท    | 10 ห้อง  | 3                  | 1         | สำหรับหอพักขนาดเล็ก        |
| **Starter**    | 200 บาท    | 20 ห้อง  | 3                  | 1         | สำหรับหอพักที่โตขึ้น        |

> แผน `Reference` (`isPurchasable: false`) เป็นแผนภายใน — **ห้ามแสดง**

**ฟีเจอร์:**

| featureKey             | ข้อความโปรโมท (ดราฟต์)                        |
|------------------------|--------------------------------------------------|
| `room_management`      | จัดการห้องพัก สถานะห้อง และผู้เช่า                    |
| `meter_management`     | จดมิเตอร์น้ำ-ไฟรายเดือน คำนวณค่าใช้จ่ายอัตโนมัติ          |
| `billing_management`   | ออกใบแจ้งหนี้ เก็บประวัติ และรายงานบิล                |
| `setting_management`   | ตั้งค่าอัตราสาธารณูปโภค ค่าส่วนกลาง ช่องทางชำระเงิน       |
| `user_management`      | เชิญทีมงานและกำหนดสิทธิ์ตามบทบาท (สูงสุด 3 คน)          |
| `workspace_management` | จัดการหลายหอพักในบัญชีเดียว (รอบแรก 1 หอต่อบัญชี)      |
| `dashboard_management` | แดชบอร์ดสรุปภาพรวม                                 |

### 3. Design Token (ทางเลือกสำรอง — ใช้เมื่อ `codenormal.com` ยังไม่มี design system ของตัวเอง)

| Token               | Hex       |
|----------------------|-----------|
| Primary               | `#119d60` |
| Primary hover         | `#1bb170` |
| Background (light)    | `#f8faf9` |
| Foreground (light)    | `#1a1f1c` |
| Accent เหลือง (บิล)    | `#eaa92b` |
| Accent ชมพู (ผู้เช่า)   | `#ca346b` |
| Accent ฟ้าอมเขียว (มิเตอร์) | `#19c4c4` |
| Font                  | Satoshi   |
| Border radius         | `0.625rem`|

### 4. CTA

- ทุกปุ่ม CTA (Hero + ปิดท้าย) ชี้ `https://dorm.codenormal.com/signup`
- แนะนำใส่ UTM เพื่อ track ที่มา conversion: `?utm_source=codenormal_site&utm_medium=services_page&utm_campaign=launch`
  (ฝั่ง `dorm` ยังไม่มีการอ่าน UTM ตอนนี้ — ถ้าต้องการ track ต่อใน analytics ของ `dorm` เป็นงาน follow-up แยก
  ในโปรเจกต์ `dorm`)

### 5. ความเสี่ยงเรื่องราคา/ฟีเจอร์ "drift" (คนละ repo แล้ว ไม่มีการ sync อัตโนมัติ)

เพราะ `codenormal.com` เป็นคนละ repo กับ `dorm` **ไม่มีทางแชร์ constant ข้าม repo ได้ตรงๆ เหมือนตอนอยู่โปรเจกต์
เดียวกัน** — ทางเลือกที่ต้องตัดสินใจ (ไม่ใช่ blocker ของการ implement รอบแรก แต่ต้องมีแผนไว้):

1. **รอบแรก (แนะนำ):** hardcode ค่าราคา/limit ไว้ในโค้ดของ `codenormal.com` ตรงๆ ตามตารางข้างบน แล้วตั้ง
   reminder/checklist ไว้ (เช่น comment ในโค้ดชี้กลับมาที่ `dorm/prisma/seed.ts`) ให้คนแก้ราคาใน `dorm` ต้อง
   จำไว้อัปเดตหน้า Services คู่กันด้วยมือ
2. **Follow-up ในอนาคต (ไม่ทำรอบนี้):** เปิด public read-only pricing endpoint จากฝั่ง `dorm`
   (`GET /api/public/plans` หรือคล้ายกัน อ่านจาก `Plan`/`FeatureLimit` table) ให้หน้า Services ของ
   `codenormal.com` fetch ตอน build/runtime แทน hardcode — ต้องพิจารณาความปลอดภัย/rate limit เพิ่มเติมเพราะ
   เป็น public endpoint ข้าม origin

## Tests (ปรับตาม stack จริงของ `codenormal.com` ตอน implement)

### Business rule tests

- **Rule A — ไม่แสดงแผน `Reference` บนหน้า Services:**
  `it('does not render non-purchasable Reference plan')`
- **Rule B — ราคา/limit ที่แสดงตรงกับตารางในเอกสารนี้ (ที่ copy มาจาก `dorm/prisma/seed.ts` ณ วันที่เขียนแผน):**
  `it('renders correct price and limits for FreeTrial/Basic/Starter')`
- **Rule C — ปุ่ม CTA ทุกปุ่มชี้ `dorm.codenormal.com/signup` (ไม่ใช่ path ภายในของ `codenormal.com` เอง):**
  `it('all CTA buttons link to dorm.codenormal.com/signup')`

### Wiring/plumbing tests

- component test: หน้า Services render ครบทุก section, มีการ์ดราคา 3 ใบ
- e2e smoke: เปิดหน้า Services → กด CTA → landing ที่ `dorm.codenormal.com/signup` ถูกต้อง (ข้าม origin —
  ตรวจแค่ URL ปลายทางถูก ไม่ต้อง assert เนื้อหาในแอป `dorm`)

## Verification

1. รัน lint/build/test ตาม convention ของ repo `codenormal.com` เอง (ปรับคำสั่งตามจริง ไม่ใช่ `pnpm` เสมอไปถ้า
   repo นั้นใช้ package manager อื่น)
2. Manual: เปิดหน้า Services บนมือถือ/เดสก์ท็อป, ตรวจ Lighthouse (Performance/SEO/Accessibility), กด CTA
   ครบทุกปุ่มแล้วตรวจว่าไปถึง `dorm.codenormal.com/signup` จริง

## สิ่งที่ต้องยืนยันตอนเริ่ม implement จริงใน repo `codenormal.com`

1. Stack จริงของ repo (Next.js หรืออื่น — ถ้าไม่ใช่ Next.js ต้องเขียนแผน implementation ใหม่ให้ตรง framework)
2. Path ของหน้า (`/services` vs `/products/dorm`)
3. มี design system ของ `codenormal.com` เองอยู่แล้วหรือยัง (ถ้ามี ใช้แทนตาราง token ในเอกสารนี้)
4. จะ hardcode ราคา (ตัวเลือก 1) หรือรอทำ public pricing endpoint ก่อน (ตัวเลือก 2)
