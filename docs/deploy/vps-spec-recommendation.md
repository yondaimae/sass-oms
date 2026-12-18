# คำแนะนำสเปก VPS สำหรับ Deploy (Docker + Next.js 2 container + Supabase)

> สถานะ: เอกสารคำแนะนำ — ยังไม่มี Dockerfile / docker-compose / CI ในโปรเจกต์ (อัปเดต 2026-09-29)

## ข้อกำหนด (Requirement)

- รันด้วย Docker
- Next.js container จำนวน 2 unit (replica)
- เชื่อมต่อ Supabase (Postgres + Auth) ที่โฮสต์อยู่บน Supabase Cloud — **ไม่ได้รัน database บน VPS**

## สิ่งที่พบจากโค้ดปัจจุบัน

- **ยังไม่มี `Dockerfile` / `docker-compose.yml`** และ `next.config.mjs` ยังไม่ได้ตั้ง `output: 'standalone'` —
  ควรเพิ่มก่อนทำ container เพื่อลดขนาด image จากประมาณ 1 GB เหลือประมาณ 150–250 MB และลด RAM ที่ใช้ตอนรัน
- **Supabase รับภาระ database และ auth ทั้งหมด** — VPS รันแค่ Next.js จึงไม่ต้องใช้สเปกสูง
- **`images.unoptimized: true`** — ไม่มีภาระ CPU จากการ resize รูป (sharp)
- **Server action รับ upload ได้สูงสุด 12 MB** (สลิปโอนเงิน) — ถ้ามีหลาย upload พร้อมกัน RAM จะพุ่งขึ้นชั่วคราว
  จึงต้องเผื่อ memory ให้แต่ละ container

## ประมาณการ RAM

| ส่วนประกอบ                                          | RAM          |
|--------------------------------------------------|--------------|
| Next.js container × 2 (จำกัดตัวละประมาณ 768 MB)      | ~0.6–1.5 GB  |
| Reverse proxy / load balancer (Caddy หรือ Nginx)   | ~50 MB       |
| OS + Docker daemon                               | ~400–500 MB  |
| เผื่อ spike                                        | ~1.5 GB      |
| **รวม**                                           | **4 GB**     |

## สเปกที่แนะนำ

| ระดับ                   | สเปก                                           | ใช้เมื่อ                                                                     |
|------------------------|------------------------------------------------|---------------------------------------------------------------------------|
| **เริ่มต้น (แนะนำ)**      | **2 vCPU / 4 GB RAM / NVMe 40–60 GB** + swap 2 GB | ผู้ใช้งานพร้อมกันประมาณ 50–100 คน (เช่น หอพักหลักสิบแห่ง แต่ละแห่งมี staff ไม่กี่คน + ผู้เช่าเข้าดูบิล) |
| ขยายตัว                 | 4 vCPU / 8 GB RAM / NVMe 80 GB                  | ผู้ใช้งานพร้อมกันเกิน ~100 คน, เพิ่ม worker/queue container หรือ monitoring (Grafana, Loki) |
| ไม่แนะนำ                | 1 vCPU / 2 GB RAM                               | Next.js 2 replica + Docker แน่นเกินไป เสี่ยงโดน OOM kill                        |

> **ตัวเลขนี้เป็นค่าประมาณ ไม่ใช่ผลจาก load test** — ควรรัน load test สั้นๆ (เช่น k6 หรือ autocannon) กับ
> staging ก่อนเปิดใช้งานจริง เพื่อยืนยันตัวเลขกับ workload ของระบบนี้

### ตัวชี้วัดที่ใช้กำหนดสเปก: ผู้ใช้งานพร้อมกัน ไม่ใช่จำนวน workspace

- **Workspace คืออะไร** — ใน schema `Tenant` (ลูกค้า) มี `WorkSpaces` ได้หลายอัน (`prisma/schema/tenant.prisma`)
  แต่ปัจจุบันตอน signup ระบบสร้าง 1 tenant คู่กับ 1 workspace เสมอ
  (`server/auth/applications/sigup-email/signupEmail.orchestrator.ts`) ในทางปฏิบัติ 1 workspace = หอพัก 1 แห่ง
  = ลูกค้า 1 ราย
- **ทำไมจำนวน workspace ไม่ใช่ตัวกำหนด** — ข้อมูลทั้งหมดอยู่บน Supabase หอพักที่ไม่มีคนใช้งานอยู่
  แทบไม่กินทรัพยากร VPS เลย สิ่งที่กิน CPU/RAM จริงคือ **request ที่เข้ามาพร้อมกัน** (render หน้า SSR, server
  action, upload สลิป 12 MB)
- **ช่วงที่โหลดสูงสุด** — น่าจะเป็นช่วงวันตัดรอบบิลของแต่ละเดือน ที่หลายหอพักจดมิเตอร์และ generate บิลพร้อมกัน
  ให้ประเมินสเปกจากช่วงนี้ ไม่ใช่ค่าเฉลี่ยทั้งเดือน

## ข้อควรระวังที่สำคัญกว่าสเปกเครื่อง

1. **Region ต้องตรงกับ Supabase** — ตั้ง VPS ใน region เดียวกับ Supabase project ทุก Prisma query และ auth call
   วิ่งข้ามเครือข่าย ถ้า VPS อยู่คนละ region หน้าเว็บจะช้าไม่ว่าเครื่องจะแรงแค่ไหน
   - **Supabase project ปัจจุบันอยู่ที่ Sydney (`ap-southeast-2`)** (ดูจาก host ของ `DATABASE_URL`) — VPS จึงควรอยู่
     Sydney ด้วย
   - ข้อสังเกต: ผู้ใช้อยู่ในไทย ระยะทางไทย → Sydney ไกลกว่าไทย → Singapore (latency สูงกว่าประมาณ 80–100 ms ต่อ
     request) ถ้าจะย้าย Supabase project ไป Singapore (`ap-southeast-1`) ควรทำ**ก่อน**มีลูกค้าจริง แล้วค่อยตั้ง VPS
     ที่ Singapore ตาม — ห้ามแยก VPS กับ Supabase ไว้คนละ region
2. **ห้ามรัน `next build` บน VPS** — build อาจใช้ RAM 2–4 GB และแย่ทรัพยากรจาก container ที่รันอยู่ ให้ build
   image บน CI (เช่น GitHub Actions) แล้ว push ขึ้น registry (GHCR) ฝั่ง VPS แค่ `docker pull` อย่างเดียว
3. **Connection pooling** — Next.js 2 container ต่างมี Prisma pool ของตัวเอง อาจทำให้ direct connection ของ
   Supabase เต็ม ให้ชี้ `DATABASE_URL` ไปที่ transaction pooler ของ Supabase (Supavisor, port `6543`)
   และคุมขนาด pool ต่อ container — แอปใช้ `pg` `Pool` ผ่าน `@prisma/adapter-pg` (`server/share/libs/prisma.ts`)
   ค่า default คือ `max: 10` ต่อ container (รวม 20) พารามิเตอร์ `connection_limit` ใน URL **ไม่มีผล** กับ adapter นี้
   ถ้าต้องลดให้ตั้ง `max` ใน `new Pool({...})` แทน ส่วน `DIRECT_URL` เก็บไว้ใช้กับ migration เท่านั้น
4. **จำกัดทรัพยากร container** — ตั้ง `mem_limit: 768m` และ `restart: unless-stopped` ให้ทั้ง 2 container
   เพิ่ม healthcheck และวาง Caddy ไว้ด้านหน้า (ได้ HTTPS อัตโนมัติ + round-robin load balance ระหว่าง 2 replica)

## ตัวอย่างผู้ให้บริการ (สเปกประมาณ 2 vCPU / 4 GB)

เลือก region ให้ตรงกับ Supabase (ปัจจุบัน Sydney):

- **DigitalOcean Basic 4 GB** — region Sydney (`SYD1`) / Singapore (`SGP1`)
- **Vultr High Frequency 4 GB** — region Sydney / Singapore
- **AWS Lightsail 4 GB** — region `ap-southeast-2` (Sydney) / `ap-southeast-1` (Singapore) — Supabase รันบน AWS
  อยู่แล้ว จึงได้ latency ต่ำสุดถ้าอยู่ region เดียวกัน
- **Hetzner CPX21 / CPX22** — ราคาถูกที่สุด แต่**ไม่มี location Sydney** (มี Singapore) ใช้ได้เฉพาะกรณีย้าย Supabase
  ไป Singapore

## งานถัดไป (ยังไม่ได้ทำ)

- [x] เพิ่ม `output: 'standalone'` ใน `next.config.mjs`
- [x] เขียน `Dockerfile` (multi-stage build)
- [x] เขียน `docker-compose.yml` (Next.js 2 replica + Caddy)
- [x] เขียน GitHub Actions workflow สำหรับ build และ push image ขึ้น GHCR (`.github/workflows/docker-image.yml`)
- [ ] ตั้ง `DATABASE_URL` ให้ชี้ Supavisor transaction pooler (port `6543`)
- [ ] รัน load test (k6 หรือ autocannon) กับ staging เพื่อยืนยันจำนวนผู้ใช้งานพร้อมกันที่รองรับได้จริง
