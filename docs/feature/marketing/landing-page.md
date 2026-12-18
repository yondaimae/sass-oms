# Landing Page สำหรับขายระบบ (แยกโปรเจกต์) + แพ็กเกจราคาจาก Feature จริง

> **สถานะ: ดราฟต์แผนเท่านั้น — ยังไม่มีโค้ดถูกแก้**

## บริบท/ปัญหา

ต้องการหน้า Landing Page สำหรับขายระบบจัดการหอพัก ตรวจโค้ดจริงแล้วพบว่าใส่ในโปรเจกต์นี้ตรงๆ ไม่เหมาะ:

- `/` คือ Dashboard (`app/(dashboard)/(protected)/page.tsx`) และไม่มี `app/page.tsx`
- `proxy.ts` → `updateSession` (`server/share/libs/supabase/proxy.ts`) redirect ผู้ใช้ที่ยังไม่ login ทุก path ไปที่ `/signin`
  ยกเว้น `/signin`, `/signup`, `/forgot-password`, `/reset-password`, `/privacy`, `/terms` และเรียก
  `supabase.auth.getUser()` (network call) ทุก request รวมถึงหน้า public
- Landing page เปลี่ยนบ่อย (copy, ราคา, campaign) ถ้าอยู่ในโปรเจกต์เดียวกัน ทุกครั้งที่แก้ต้อง deploy ทั้งแอป
  (Prisma + Supabase + billing) และ commit ผิดครั้งเดียวกระทบ production

**ข้อสรุป:** แยกเป็นโปรเจกต์ใหม่ `www.<brand>` (marketing) และคงแอปนี้ไว้ที่ `app.<brand>`

## ขอบเขต

1. โปรเจกต์ใหม่แยก repo (Next.js static/SSG หรือ Astro) — **ไม่ต้องใช้ Supabase/Prisma/DDD module**
2. ไม่แก้โครงสร้างแอปนี้ ยกเว้นข้อ "แนวทางแก้ไข → ฝั่งแอปนี้" ด้านล่าง
3. ราคา/แพ็กเกจ **hardcode ในฝั่ง landing ก่อน** (รอบแรก) แล้วมี test กัน drift กับ `prisma/seed.ts` — endpoint ราคาสาธารณะ
   เป็น follow-up

## แพ็กเกจที่ขาย (อ้างอิง `prisma/seed.ts`)

Feature ทุกตัวใน seed เปิดให้ทุกแผนที่ขายได้ (`PlanFeature`) — ความต่างของแผนคือ **ราคาและ limit** เท่านั้น

| แพ็กเกจ        | ราคา/เดือน | ห้องพัก      | ผู้ใช้ (ต่อ tenant) | Workspace (หอพัก) | หมายเหตุ                                  |
|---------------|-----------|-------------|--------------------|-------------------|------------------------------------------|
| **Free Trial** | ฟรี 30 วัน | ไม่จำกัด      | 3                  | 1                 | สมัครแล้วได้ทันที (`isPurchasable: false`)    |
| **Basic**      | 100 บาท    | 10 ห้อง      | 3                  | 1                 | สำหรับหอพักขนาดเล็ก                          |
| **Starter**    | 200 บาท    | 20 ห้อง      | 3                  | 1                 | สำหรับหอพักที่โตขึ้น                          |

> `Reference` (ราคา 0, `isPurchasable: false`, workspace ไม่จำกัด) เป็นแผนภายใน — **ไม่แสดงบน landing**

### ฟีเจอร์ที่แสดงบน landing (map จาก `Feature.key`)

| featureKey             | ข้อความบน landing (ดราฟต์)                                   |
|------------------------|------------------------------------------------------------|
| `room_management`      | จัดการห้องพัก สถานะห้อง และผู้เช่า                              |
| `meter_management`     | จดมิเตอร์น้ำ-ไฟรายเดือน คำนวณค่าใช้จ่ายอัตโนมัติ                    |
| `billing_management`   | ออกใบแจ้งหนี้ เก็บประวัติ และรายงานบิล                          |
| `setting_management`   | ตั้งค่าอัตราสาธารณูปโภค ค่าส่วนกลาง ช่องทางชำระเงิน                |
| `user_management`      | เชิญทีมงานและกำหนดสิทธิ์ตามบทบาท (สูงสุด 3 คน)                    |
| `workspace_management` | จัดการหอพัก (รอบแรก 1 หอต่อบัญชี)                              |
| `dashboard_management` | แดชบอร์ดสรุปภาพรวม                                           |

## แนวทางแก้ไข

### ฝั่ง landing (โปรเจกต์ใหม่)

- Section: Hero → ปัญหาที่แก้ → ฟีเจอร์ → แพ็กเกจ/ราคา → FAQ → CTA
- CTA ทุกปุ่มชี้ไป `https://app.<brand>/signup` พร้อม UTM (`?utm_source=...&utm_campaign=...`) — เก็บ UTM ไว้ใน
  analytics ฝั่ง landing (ไม่ต้องส่งเข้า Supabase ในรอบแรก)
- ลิงก์ `/privacy` และ `/terms` ชี้กลับไปที่แอปนี้ (`app.<brand>/privacy`, `/terms`) เพราะเป็น public path อยู่แล้ว
  และหน้า signup อ้างถึงอยู่ — ไม่ copy ซ้ำ กัน 2 เวอร์ชันไม่ตรงกัน
- ค่าราคา/limit อยู่ในไฟล์เดียว `content/plans.ts` (ไม่กระจายใน JSX)

```ts
// content/plans.ts (landing repo)
export const plans = [
    {id: 'FreeTrial', name: 'Free Trial', price: 0, periodDays: 30, rooms: null, users: 3, workspaces: 1},
    {id: 'Basic', name: 'Basic', price: 100, periodDays: 30, rooms: 10, users: 3, workspaces: 1},
    {id: 'Starter', name: 'Starter', price: 200, periodDays: 30, rooms: 20, users: 3, workspaces: 1},
] as const; // rooms: null = ไม่จำกัด
```

### ฝั่งแอปนี้ (dorm)

1. **CORS/redirect หลัง signup** — ไม่ต้องแก้ เพราะ CTA เป็นแค่ลิงก์ไป `/signup` (ไม่มี cross-origin call)
2. **ผู้ใช้ที่ login แล้วเข้า `app.<brand>/`** — ไม่เปลี่ยน (ยังเป็น Dashboard)
3. **Domain/Env** — ตั้ง `app.<brand>` เป็น production domain ของแอปนี้ แล้วตรวจ Supabase Auth Site URL / Redirect URLs
   (email verify, reset password) ให้ชี้ `app.<brand>` — **ผู้ใช้เป็นคนตั้งค่าเอง** ฝั่ง Supabase/DNS
4. **Follow-up (ไม่ทำรอบนี้):** public read-only pricing endpoint จาก `Plan`/`FeatureLimit` ให้ landing ดึงแทน hardcode

## Tests

### Business rule tests

- **Rule A — ราคาบน landing ต้องตรงกับ seed:** `it('landing plans match prisma seed price and limits')` — อ่าน
  `planData`/`featureLimitData` จาก seed (แยก export เป็นค่าคงที่ก่อน) เทียบกับ `content/plans.ts` (id, price, rooms,
  users, workspaces) ถ้าไม่ตรง test ต้อง fail
- **Rule B — ไม่แสดงแผนภายใน:** `it('does not expose non-purchasable Reference plan on landing')`
- **Rule C — Free Trial ไม่จำกัดห้อง แต่แผนที่ซื้อจำกัดตาม limit:** `it('renders unlimited rooms for FreeTrial and capped rooms for paid plans')`
- **Rule D — CTA ทุกปุ่มชี้ `/signup` ของแอป:** `it('all CTA links point to app signup with UTM preserved')`

### Wiring/plumbing tests

- component test ของ section ราคา render ครบ 3 แผน และแสดงราคาถูกรูปแบบ
- e2e smoke (Playwright): เปิด `/` → กด CTA → ไปถึงหน้า signup ของแอป

## Verification

- landing repo: `pnpm lint`, `pnpm build`, `pnpm test`
- dorm repo (ถ้าแตะ seed เพื่อ export ค่าคงที่): `pnpm lint`, `pnpm build`, `pnpm test`
- Manual: เปิด landing บนมือถือ/เดสก์ท็อป, กด CTA ครบทุกปุ่ม, ตรวจ Lighthouse (Performance/SEO) และตรวจว่า
  email verify/reset password ยังลิงก์กลับ `app.<brand>` ถูกต้อง

## คำถามที่ยังต้องยืนยัน

1. ชื่อ brand/domain จริง (`www.` / `app.`)
2. ราคา/limit ที่ขายจริงตรงกับ seed หรือจะปรับก่อนเปิดขาย (เช่น ผู้ใช้ 3 คนเท่ากันทุกแผนอาจทำให้ไม่มี incentive อัปเกรด)
3. จะเลือก Next.js หรือ Astro สำหรับ landing
