# Gap assessment — หลักการ ISO/IEC 27001 + OWASP ASVS

> **สถานะ:** ผลการตรวจเท่านั้น — ยังไม่มีโค้ดถูกแก้ (2026-10-09) — ตรวจจากโค้ดบน `develop` (`6d8af11`) และ doc ใน repo ทุกข้อมีไฟล์อ้างอิง
> ข้อที่ต้องแก้โค้ดต้องเขียนแผนแยกตาม workflow Trace → Plan → Approve → TDD — ข้อที่เป็นการตั้งค่า (Supabase, VPS, บัญชี) ผู้ใช้ทำเอง
>
> ต่อยอด: `docs/release/production-readiness-2026-10-03.md`, `docs/risk/security.md`, `docs/deploy/infrastructure-architecture.md`

## Launch cut (ตัดสินใจ 2026-10-09)

ผู้ใช้ตัดสินใจ: ก่อน launch ทำเฉพาะสิ่งที่ **พลาดแล้วกู้คืนไม่ได้, ผิดกฎหมาย หรือทำให้แอปใช้ไม่ได้** — ที่เหลือ **ยอมรับความเสี่ยงไว้ก่อนโดยตั้งใจ** (risk
acceptance ตามหลัก 27001) และทบทวนเมื่อมีลูกค้าจ่ายเงิน หรือเมื่อข้อใดเร่งด่วนขึ้นมา — ส่วนนี้มีผลเหนือการจัด P0/P1/P2 ในส่วนที่ 4

**ต้องทำก่อน launch (ทั้งหมดเป็นการตั้งค่าของผู้ใช้):**

| # | เรื่อง | เหตุผลที่ขาดไม่ได้ |
|---|---|---|
| L1 | production ใช้งานได้: Supabase project (Singapore) + VPS + ขั้นตอนใน runbook (migrate, seed, bucket), `CRON_SECRET` ใน `PRODUCTION_DOTENV`, ส่งอีเมลได้จริง (SMTP, Confirm email, template, Site URL, SPF/DKIM ของโดเมน) | บังคับยืนยันอีเมลตอนสมัครแล้ว — อีเมลไม่ถึง = สมัครไม่ได้ |
| L2 | backup/PITR + ซ้อม restore 1 ครั้ง + สำเนา `PROFILE_PII_ENCRYPTION_KEY` นอกเครื่อง (G1) | ข้อมูล/ key หาย = กู้ไม่ได้ |
| L3 | ตรวจ Exposed schemas ของ Supabase Data API (G4) | ตั้งผิด = publishable key ใน browser อ่านตารางได้ |
| L4 | MFA บัญชี Supabase/GitHub/ผู้ให้บริการอีเมล/โดเมน + SSH key อย่างเดียว + firewall ของ VPS (ส่วนบัญชีของ G5) | บัญชีหลุด = เข้าถึงทุกอย่าง โค้ดป้องกันไม่ได้ |
| L5 | uptime alert ภายนอก (G2) | ต้นทุนเกือบศูนย์ — กันรู้ว่าล่มจากลูกค้า |

**ทำถ้ามีเวลา (ไม่ขวาง launch):**

- G6 — error ดิบรั่วถึง client (โค้ดเล็ก) — เปิดเผยรายละเอียดภายใน แต่ไม่ใช่ช่องโหว่ที่ใช้โจมตีได้ด้วยตัวเอง
- G3 แบบย่อ — 1 ย่อหน้า: ถ้าข้อมูลส่วนบุคคลรั่วต้องแจ้ง สคส. ภายใน 72 ชม. + secret ไหน rotate ที่ไหน — runbook เต็มทำทีหลัง

**ยอมรับไว้ก่อน (เลื่อน):** G5 ส่วนรายการ secret/branch protection, G7–G20 ทั้งหมด และ `@vercel/analytics` — ทบทวนตามส่วนที่ 5 ข้อ 3

## จุดประสงค์และขอบเขต

ไม่ได้ทำเพื่อขอ certification — ใช้มาตรฐานเป็น **checklist ที่มีคนคิดมาแล้ว** เพื่อหาสิ่งที่ยังไม่ได้ป้องกัน ไม่ใช่สร้างเอกสาร:

| ใช้อะไร | ทำไม |
|---|---|
| **ISO/IEC 27001:2022 — หลัก risk-based** (risk register + ทบทวนเป็นรอบ + เรียนรู้จาก incident) | บอกว่า*ควรกังวลเรื่องไหนก่อน* — กันการ harden สิ่งที่ไม่สำคัญแล้วพลาดสิ่งที่สำคัญ |
| **Annex A เฉพาะ control ที่เกี่ยวกับระบบ** (กลุ่ม 8 technological + บางข้อของกลุ่ม 5) | ครอบเรื่องที่โค้ดไม่ได้ครอบ: backup, monitoring, incident, บัญชีผู้ดูแล |
| **OWASP ASVS 5.0 Level 2** (อ้างตามชื่อหมวด) | requirement ระดับวิศวกรรมที่เขียน test ได้ — ส่วนที่ 27001 ไม่ได้บอก "ทำอย่างไร" |

**ไม่ทำ:** control ด้าน HR, physical, supplier contract, policy document ที่ไม่มีคนอ่าน (ทีมคือผู้ใช้คนเดียว) — ถ้าวันหนึ่งต้องขอ certificate
ค่อยเติมส่วนนี้

**สัญลักษณ์:** ✅ มีแล้ว (อ้างหลักฐาน) · ⚠️ มีบางส่วน · ❌ ยังไม่มี · ❓ ตรวจจากโค้ดไม่ได้ — ต้องดูใน dashboard/บัญชี

---

## 1. Risk register (หัวใจของ 27001)

โอกาส/ผลกระทบ: สูง/กลาง/ต่ำ — ทบทวนทุก 3 เดือน และทุกครั้งที่มี incident หรือ feature ใหญ่

| # | ความเสี่ยง | โอกาส | ผลกระทบ | control ที่มี | ช่องว่าง | สถานะ |
|---|---|---|---|---|---|---|
| R1 | **DB/ไฟล์หายและกู้ไม่ได้** (ลบผิด, migration พัง, Supabase มีปัญหา) | กลาง | สูงมาก — ธุรกิจจบ | expand→contract migration, `migrate-production.yml` ต้องพิมพ์ยืนยัน | backup/PITR ยังไม่เปิด, ไม่เคยซ้อม restore, ไม่รู้ว่าครอบ Storage ไหม (G1) | ❌ |
| R2 | **`PROFILE_PII_ENCRYPTION_KEY` หาย** | ต่ำ | สูงมาก — ชื่อผู้ใช้ทั้งหมดอ่านไม่ได้ | key ตรวจตอนเริ่ม (`server/share/dto/env.schema.ts`) | ไม่มีสำเนานอกเครื่อง (G1) | ❌ |
| R3 | **ข้อมูลรั่วข้าม tenant** | ต่ำ | สูง — PDPA + ความเชื่อใจ | authorize ทุก action, scope `workSpaceId` จาก context, `architecture/schemaOwnership.spec.ts`, audit T1-T6 ปิดครบ | ตรวจ Data API ของ Supabase (G4) | ⚠️ |
| R4 | **secret รั่ว** (service-role key, DB URL) | ต่ำ | สูงมาก — เข้าถึงทุกอย่าง | `.env` ไม่ติด image (BuildKit secret, `.dockerignore`), service-role ฝั่ง server เท่านั้น | ไม่มีขั้นตอน rotate/รับมือ (G3), บัญชีผู้ดูแลไม่มี MFA ที่ยืนยันได้ (G5) | ⚠️ |
| R5 | **บิลคำนวณผิด** | กลาง | สูง — เงินลูกค้า | `BillingCalculationService` + spec, E2E บิล (B7), ปัดเงินจุดเดียว (`server/share/libs/money.ts`) | ปัดด้วย float (G12) | ⚠️ |
| R6 | **ระบบล่มโดยไม่มีใครรู้** | กลาง | กลาง | 2 replica + health check (Caddy), error digest รายวัน | ไม่มี uptime alert ภายนอก (G2) | ❌ |
| R7 | **บัญชีผู้ใช้ถูกยึด** (เดารหัส, รหัสซ้ำจากที่อื่น) | กลาง | กลาง-สูง (OWNER/platform admin) | rate limit sign-in (`authRateLimit.service.ts`), ยืนยันอีเมล | ไม่มี MFA ของ platform admin (G10), policy รหัสผ่าน (G8) | ⚠️ |
| R8 | **dependency มีช่องโหว่** | กลาง | สูง | `pnpm audit --prod --audit-level=high` ใน CI | ไม่มีการอัปเดตอัตโนมัติ — รู้เมื่อ build พัง (G13) | ⚠️ |
| R9 | **ทำ PDPA ไม่ทัน** (แจ้งเหตุรั่ว 72 ชม., ลบข้อมูลตามคำขอ) | ต่ำ | สูง — โทษตามกฎหมาย | ผู้ควบคุม+ช่องทางติดต่อใน `/privacy` (A3), retention (B6) | ไม่มี incident runbook (G3), ไม่มีขั้นตอนลบข้อมูล tenant (G14) | ❌ |
| R10 | **deploy พังระบบ** | กลาง | กลาง | CI gate, rollback ด้วย image tag (runbook), E2E ก่อนส่งงาน | int/E2E ไม่อยู่ใน CI (G15), ไม่มี staging (ยอมรับ) | ⚠️ |

---

## 2. ISO/IEC 27001:2022 Annex A — control ที่เกี่ยวกับระบบนี้

### 2.1 กลุ่ม 8 (Technological)

| Control | ใช้กับเราอย่างไร | หลักฐาน | สถานะ |
|---|---|---|---|
| 8.2 Privileged access | สิทธิ์ระดับ platform admin / service-role / DB owner | platform admin แยก context (`server/share/libs/adminActionContext.ts`) — แต่ app ต่อ DB ด้วย role เจ้าของ schema (G17) | ⚠️ |
| 8.3 Information access restriction | ทุก action ตรวจ user → membership → permission → tenant | `getAuthorizedActionContext()` (`server/share/libs/actionContext.ts`), permission จาก DB (`RolePermission`) | ✅ |
| 8.4 Access to source code | repo GitHub | ❓ branch protection ของ `main`/`develop`, MFA ของ GitHub (G5) | ❓ |
| 8.5 Secure authentication | รหัสผ่าน, session, reset, rate limit | ดูหมวด ASVS 3.1–3.2 | ⚠️ |
| 8.6 Capacity management | memory/CPU ต่อ container | `docker-compose.yml` `mem_limit`/`cpus`, `docs/deploy/vps-spec-recommendation.md` | ✅ |
| 8.8 Technical vulnerabilities | dependency + image | `pnpm audit` ใน `.github/workflows/docker-image.yml:53` — ไม่มี Dependabot/Renovate (G13) | ⚠️ |
| 8.9 Configuration management | env, header, compose | `server/share/dto/env.schema.ts` (B3), `next.config.mjs` headers, compose ใน repo | ✅ |
| 8.10 Information deletion | ลบข้อมูลเมื่อหมดความจำเป็น | job retention `AuditLog` 365 วัน/`ErrorLog` 90 วัน/auth (B6) — **ไม่มีขั้นตอนลบข้อมูลของ tenant ที่เลิกใช้** (G14) | ⚠️ |
| 8.11 Data masking | PII ใน log/DB | ชื่อเข้ารหัส (`server/share/libs/crypto/piiCipher.ts`), log redact + hash อีเมล (`logging.helper.ts`), `architecture/logPii.spec.ts` | ✅ |
| 8.13 Information backup | DB + Storage + key | ❌ ยังไม่เปิด/ไม่ซ้อม (A5) | ❌ |
| 8.14 Redundancy | replica, เครื่อง | 2 replica + Caddy health check — VPS เครื่องเดียว (ยอมรับช่วงเริ่ม, `infrastructure-architecture.md` §11) | ⚠️ |
| 8.15 Logging | ใครทำอะไรเมื่อไร | `AuditLog` ทุก mutation/ความล้มเหลว/การเปิดไฟล์ + `traceId` (`docs/deploy/infrastructure-architecture.md` §10) | ✅ |
| 8.16 Monitoring | รู้ตัวเมื่อผิดปกติ | error digest รายวัน (B4) — ไม่มี uptime alert, ไม่มี alert เหตุการณ์ด้าน security เช่น sign-in ล้มเหลวพุ่ง (G2, G19) | ⚠️ |
| 8.17 Clock sync | เวลาใน log/ตัดรอบบิล | container ใช้เวลาของ host, DB ของ Supabase — ตรวจว่า VPS เปิด NTP (ปกติเปิดอยู่แล้ว) | ❓ |
| 8.20–8.22 Network security | เปิดเฉพาะที่จำเป็น | Caddy เปิดแค่ 80/443, `/api/cron/*` → 404 จากภายนอก (`deploy/Caddyfile`) — firewall/SSH ของ VPS ยังไม่ได้ตั้ง (G5) | ⚠️ |
| 8.24 Use of cryptography | HTTPS, เข้ารหัส PII, hash token | HTTPS+HSTS, AES-GCM `v1.` prefix (`piiCipher.ts`), token reset เก็บเป็น hash (`resetPassword.orchestrator.ts:16`) — ยังไม่มีขั้นตอน rotate key (G3) | ⚠️ |
| 8.25 Secure development life cycle | workflow พัฒนา | Trace → Plan → Approve → TDD → Review (`CLAUDE.md` §3, §6) | ✅ |
| 8.26 Application security requirements | requirement ด้าน security ก่อนเขียน | Business rule tests ในทุก plan doc — ยังไม่ได้ใช้ ASVS เป็น checklist ตอนออกแบบ (ส่วนที่ 5) | ⚠️ |
| 8.27 Secure architecture | แยก domain, ไม่ join ข้าม | `eslint-rules/ddd-boundaries.mjs`, `architecture/*.spec.ts` (ไม่มี baseline) | ✅ |
| 8.28 Secure coding | pattern บังคับด้วยเครื่องมือ | ESLint, tsc strict, zod ทุก action, Prisma (raw SQL เป็น tagged template เท่านั้นใน `server/`) — error message ดิบรั่วถึง client (G6) | ⚠️ |
| 8.29 Security testing | test ด้าน security | test authorize/tenant scope/upload/header (`architecture/securityHeaders.spec.ts`, `storageUploadLimits.spec.ts`) — int/E2E ไม่อยู่ใน CI (G15), ไม่มี coverage threshold (G16) | ⚠️ |
| 8.31 Separation of environments | dev/prod แยก | Supabase dev คนละ project, checkout แยกสำหรับ production (runbook กับดักข้อ 1) — ไม่มี staging (ยอมรับ) | ✅ |
| 8.32 Change management | เปลี่ยนแปลงผ่านขั้นตอน | PR + rebase เข้า `develop`, migration ผ่าน workflow ที่ต้องพิมพ์ยืนยัน (`migrate-production.yml`) | ✅ |
| 8.33 Test information | ข้อมูลที่ใช้ test | DB dev ไม่มีข้อมูลจริง, integration test rollback ทุกข้อ, E2E ใช้ workspace แยก | ✅ |

### 2.2 กลุ่ม 5 ที่เกี่ยวกับระบบ

| Control | ใช้กับเราอย่างไร | หลักฐาน | สถานะ |
|---|---|---|---|
| 5.9 Inventory of assets | รู้ว่ามีระบบ/บัญชี/secret อะไรบ้าง | `infrastructure-architecture.md` ครอบ component — **ไม่มีรายการบัญชีภายนอก + secret ทั้งหมด** (G5) | ⚠️ |
| 5.15–5.18 Access control / authentication info / access rights | บัญชีผู้ดูแลของ Supabase, GitHub, VPS, อีเมล, โดเมน | ❓ ทั้งหมด (G5) | ❓ |
| 5.23 Cloud services | Supabase, GitHub/GHCR, ผู้ให้บริการอีเมล | region เดียวกับ VPS (runbook กับดักข้อ 4) — ยังไม่ได้ตรวจการตั้งค่า security ของ Supabase (G4) | ⚠️ |
| 5.24–5.28 Incident management | ทำอะไรเมื่อเกิดเหตุ | ❌ ไม่มี runbook (G3) — `traceId` + `AuditLog` พร้อมสำหรับสืบสวนแล้ว | ❌ |
| 5.29–5.30 Continuity / ICT readiness | กลับมาได้เร็วแค่ไหน | rollback image + ขึ้นเครื่องใหม่ตาม runbook ขั้น 6 — ยังไม่กำหนดเป้า RPO/RTO และไม่เคยซ้อม (G1) | ⚠️ |
| 5.31, 5.34 Legal / PII protection (PDPA) | สิทธิ์เจ้าของข้อมูล, แจ้งเหตุรั่ว | `/privacy`, `/terms` (A3) — การลบ/ขอสำเนาข้อมูลทำผ่านอีเมลเท่านั้นแต่ไม่มีขั้นตอนฝั่งเรา (G14), ไม่มีขั้นตอนแจ้ง สคส. ใน 72 ชม. (G3) | ⚠️ |

---

## 3. OWASP ASVS 5.0 Level 2 — ตรวจรายหมวด

### 3.1 Authentication (รหัสผ่าน)

| Requirement (สรุป) | ที่เป็นอยู่ | สถานะ |
|---|---|---|
| ความยาวขั้นต่ำ 8 | `PasswordSchema` `.min(8)` (`server/share/zod/schema.ts:9-12`) | ✅ |
| รับรหัสผ่านยาวได้อย่างน้อย 64 ตัว | `.max(32)` — ตัด passphrase ยาวทิ้ง | ❌ G8 |
| ไม่บังคับ composition rule (ตัวใหญ่/อักขระพิเศษ) | sign-up บังคับตัวใหญ่ + อักขระพิเศษ (`signup.dto.ts:15-17`) แต่ change/reset ไม่บังคับ — ไม่สม่ำเสมอ | ⚠️ G8 |
| ตรวจกับรายการรหัสผ่านที่รั่ว/ใช้บ่อย | ไม่มี — Supabase มีตัวเลือก leaked password protection (ตรวจว่าแผนที่ใช้รองรับ) | ❌ G8 |
| เปลี่ยนรหัสต้องยืนยันรหัสเดิม | `passwordChange.orchestrator.ts:10` sign-in ด้วยรหัสเดิมก่อน | ✅ |
| กันเดารหัส (rate limit) | 5 ครั้ง/คู่อีเมล-IP และ 20/IP ต่อ 15 นาที (`authRateLimit.service.ts:18-19`) เก็บใน DB ใช้ได้ข้าม replica | ✅ |
| ลืมรหัสผ่าน: token ใช้ครั้งเดียว มีอายุ เก็บเป็น hash, ไม่บอกว่ามีบัญชีไหม | hash + ใช้ครั้งเดียว + 60 นาที + no-op เงียบเมื่อไม่มีบัญชี (`forgotPassword.orchestrator.ts:13,39`) | ✅ |
| จำกัดคำขอ reset | 3 ครั้ง/อีเมล/15 นาที — ไม่มีเพดานต่อ IP (ยิงหลายอีเมลจาก IP เดียวได้) | ⚠️ G11 |
| MFA สำหรับบัญชีสิทธิ์สูง (L2) | ไม่มี — platform admin ยืนยันการชำระเงินของทุก tenant ได้ | ❌ G10 |

### 3.2 Session management

| Requirement (สรุป) | ที่เป็นอยู่ | สถานะ |
|---|---|---|
| ออกจากระบบแล้ว session ใช้ไม่ได้ | `supabaseServer.auth.signOut()` (`auth.supabase.repository.ts:94-95`) — default ของ supabase-js คือ scope `global` | ✅ |
| cookie session เป็น `HttpOnly`/`Secure`/`SameSite` | ใช้ cookie option ค่า default ของ `@supabase/ssr` (`server/share/libs/supabase/server.ts`) ซึ่งไม่ใช่ HttpOnly — แต่แอปไม่มี browser client (`createBrowserClient` ไม่ถูกใช้) จึงตั้ง HttpOnly ได้ | ⚠️ G7 |
| เปลี่ยน/reset รหัสแล้ว session อื่นถูกยกเลิก | ❓ reset ใช้ `updatePasswordForUser` (admin) — ต้องตรวจว่า Supabase ยกเลิก refresh token เดิมหรือไม่ | ❓ G9 |
| เอาออกจาก workspace แล้วเข้าถึงไม่ได้ทันที | authorize อ่าน membership สดทุก action (`authorize.orchestrator.ts:38`) ไม่ cache | ✅ |
| cookie workspace | `active_workspace_id` httpOnly + secure (prod) + lax (`workspaceSwitch.action.ts`) + guard หลาย tab | ✅ |

### 3.3 Authorization

| Requirement (สรุป) | ที่เป็นอยู่ | สถานะ |
|---|---|---|
| ตรวจสิทธิ์ฝั่ง server ทุกครั้ง | 98/103 action ผ่าน context กลาง, ที่เหลือตั้งใจเป็นสาธารณะ (readiness §D) | ✅ |
| ไม่เชื่อ id ของ scope จาก client | `workSpaceId`/`tenantId`/`actorProfileId` มาจาก context (มี test เช่น `userInvite.action.spec.ts`) | ✅ |
| กัน IDOR ของไฟล์ | path กำหนดโดย server + ตรวจ ownership (`docs/fix/storage/cross-tenant-storage-idor.md`) | ✅ |
| least privilege ของ role | matrix ใน `prisma/seed.ts` — USER ไม่มี permission จัดการ | ✅ |

### 3.4 Validation, encoding, injection

| Requirement (สรุป) | ที่เป็นอยู่ | สถานะ |
|---|---|---|
| validate input ฝั่ง server ทุก action | zod `parseAsync` ใน action (pattern บังคับใน `CLAUDE.md` §2) | ✅ |
| ไม่มี SQL injection | Prisma + `$queryRaw` แบบ tagged template เท่านั้นใน `server/` — `$queryRawUnsafe` มีใน script ครั้งเดียว `prisma/fix-migration-checksum-plan-purchase-review.ts` แบบ parameter (`$1`) ปลอดภัย | ✅ |
| ไม่มี XSS | React escape, `dangerouslySetInnerHTML` มีแค่ `components/ui/chart.tsx` (ค่าจาก config) | ✅ |
| CSP | มีแค่ `frame-ancestors 'none'` (`next.config.mjs:30`) | ⚠️ G18 |
| อีเมลที่ใส่ข้อมูลผู้ใช้ (ชื่อหอ, ชื่อคน) ไม่ inject HTML | ❓ ตรวจว่า template ของ `NotificationDispatcher` escape ค่าก่อนใส่ HTML | ❓ G20 |

### 3.5 File handling

| Requirement (สรุป) | ที่เป็นอยู่ | สถานะ |
|---|---|---|
| ตรวจชนิดจาก byte จริง + ขนาดต่อประเภท | B1 (`docs/fix/security/b1-b3-hardening.md`), `architecture/storageUploadLimits.spec.ts` | ✅ |
| ไฟล์ไม่เปิดสาธารณะ | bucket private + signed URL + audit การเปิดไฟล์ | ✅ |
| จำกัด body | Caddy 15 MB, server action 12 MB | ✅ |

### 3.6 Error handling และ logging

| Requirement (สรุป) | ที่เป็นอยู่ | สถานะ |
|---|---|---|
| error ที่ไม่คาดคิดไม่เปิดรายละเอียดภายในให้ client | `mapErrorToResponse` คืน `error.message` ดิบของ `Error` ทั่วไป (`server/share/libs/error-mapper.ts:28-35`) — เช่นข้อความของ Prisma ที่มีชื่อตาราง/คอลัมน์ | ❌ G6 |
| log เหตุการณ์ security (login ล้มเหลว, ถูกปฏิเสธสิทธิ์) | `logAuditFail` ทุกความล้มเหลว + `AuthAttempt` | ✅ |
| ไม่มี PII/secret ใน log | บังคับด้วย `architecture/logPii.spec.ts`, `useCaseLogPii.spec.ts` | ✅ |
| ปกป้อง log จากการแก้ | `AuditLog` อยู่ใน DB ที่ app เขียนได้ (แก้/ลบได้ถ้า app ถูกยึด) — ยอมรับช่วงนี้ | ⚠️ (ยอมรับ) |

### 3.7 Configuration, secrets, dependencies

| Requirement (สรุป) | ที่เป็นอยู่ | สถานะ |
|---|---|---|
| security headers | HSTS, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy (`next.config.mjs:27-32`) | ✅ |
| secret ไม่อยู่ใน repo/image | `.gitignore`, `.dockerignore`, BuildKit secret (`Dockerfile:6-8,32`) | ✅ |
| container ไม่รันเป็น root | `USER nextjs` (`Dockerfile:51`) | ✅ |
| อัปเดต dependency สม่ำเสมอ | ไม่มีระบบอัตโนมัติ (G13) | ⚠️ |
| ไม่มี service/endpoint เกินจำเป็น | `/api/cron/*` ปิดจากภายนอก — ❓ Data API ของ Supabase (G4), ❓ `@vercel/analytics` บน VPS (`infrastructure-architecture.md` §12) | ❓ |

### 3.8 Business logic และความถูกต้องของเงิน

| Requirement (สรุป) | ที่เป็นอยู่ | สถานะ |
|---|---|---|
| ลำดับขั้นตอนบังคับฝั่ง server (สร้าง → เผยแพร่ → ชำระ) | guard ใน orchestrator + editable guard services (`server/billing/domain/services/*Guard.service.ts`) | ✅ |
| กันทำซ้ำ/ข้อมูลซ้ำ | guard ซ้ำในหลาย use case (เช่น invite, รอบบิล) | ✅ |
| การคำนวณเงินแม่นยำ | เก็บ `Decimal` ใน DB แต่คำนวณด้วย JS `number` และปัดด้วย `Math.round(value * factor) / factor` (`server/share/libs/money.ts`) — ค่าเช่น `1.005` ปัด 2 ตำแหน่งได้ `1` ไม่ใช่ `1.01`, ผลรวม float อาจได้ `x.4999…` แทน `x.5` | ⚠️ G12 |
| จำกัด resource ต่อ request | limit จำนวนแถวต่อ generate, batch write (`CLAUDE.md` §2) | ✅ |

---

## 4. Backlog เรียงตามความสำคัญ

**ประเภท:** `ตั้งค่า` = ผู้ใช้ทำในบริการภายนอก · `doc` = เขียนขั้นตอน · `โค้ด` = ต้องมีแผน + TDD

### P0 — ก่อน launch

| # | เรื่อง | ประเภท | ขั้นตอน/ข้อเสนอ |
|---|---|---|---|
| G1 | backup + ซ้อม restore + สำเนา key | ตั้งค่า | เปิด daily backup/PITR, ตรวจว่าครอบ Storage ไหม (ไม่ครอบ → สำรองแยก), restore เข้า project ทดลอง 1 ครั้ง, เก็บ `PROFILE_PII_ENCRYPTION_KEY` ใน password manager — กำหนดเป้า RPO (ยอมเสียข้อมูลได้กี่ชั่วโมง) / RTO (กลับมาได้ภายในกี่ชั่วโมง) |
| G2 | uptime alert ภายนอก | ตั้งค่า | UptimeRobot/Better Stack (ฟรี) เช็ค `https://dorm.codenormal.com/signin` ทุก 1-5 นาที แจ้งเตือนเข้ามือถือ |
| G3 | incident runbook | doc | `docs/deploy/incident-runbook.md`: (1) secret รั่ว — rotate service-role/DB password/`CRON_SECRET`/SMTP ทีละตัว + redeploy (2) ข้อมูลรั่ว — หยุด, เก็บหลักฐานจาก `AuditLog`/`traceId`, ประเมิน, **แจ้ง สคส. ภายใน 72 ชม.** และเจ้าของข้อมูลถ้าความเสี่ยงสูง (3) ระบบล่ม — rollback image/restore (4) บันทึกหลังเหตุ (สาเหตุ, control ที่ขาด) — ระบุว่า PII key rotate ไม่ได้ตอนนี้ (format มี `v1.` แต่ไม่มีเครื่องมือ re-encrypt) |
| G4 | ตรวจ Supabase Data API | ตั้งค่า | Prisma ใช้ schema `users`/`tenant`/`billing`/… ไม่มี model ใน `public` และไม่ได้เปิด RLS — ต้องยืนยันใน dashboard ว่า **Exposed schemas มีแค่ `public`** (หรือปิด Data API ไปเลยเพราะแอปไม่ใช้) ไม่งั้น publishable key ที่อยู่ใน browser อ่านตารางได้ |
| G5 | บัญชีผู้ดูแล + รายการ secret | ตั้งค่า + doc | MFA ทุกบัญชี (Supabase, GitHub, ผู้ให้บริการอีเมล, โดเมน, VPS provider), SSH key อย่างเดียว + firewall เปิด 22/80/443, branch protection `main`/`develop`, ตาราง "บัญชี/secret อยู่ไหน ใครเข้าถึง rotate ล่าสุดเมื่อไร" (ไม่ใส่ค่า) |
| G6 | error ดิบรั่วถึง client | โค้ด (เล็ก) | `mapErrorToResponse`: `Error` ทั่วไป → `message` คงที่ + `traceId` (รายละเอียดอยู่ใน `ErrorLog` แล้ว) — test ว่า message ของ Prisma ไม่ออกไป |

### P1 — ไม่นานหลัง launch

| # | เรื่อง | ประเภท | ขั้นตอน/ข้อเสนอ |
|---|---|---|---|
| G7 | cookie session เป็น HttpOnly | โค้ด | ตั้ง `cookieOptions: {httpOnly: true, secure, sameSite: 'lax'}` ใน `createServerClient` (server + proxy) — ตรวจว่า refresh session ใน proxy ยังทำงาน |
| G8 | policy รหัสผ่าน | โค้ด | max เป็น 64+, ใช้ schema เดียวกันทุก flow, เลิกบังคับตัวใหญ่/อักขระพิเศษ (หรือคงไว้แต่สม่ำเสมอ — ตัดสินใจ), เปิด leaked password protection ของ Supabase ถ้ามี |
| G9 | ยกเลิก session อื่นหลังเปลี่ยน/reset รหัส | ตรวจ → โค้ด | ทดสอบจริง 2 browser — ถ้าไม่ยกเลิก เรียก sign-out แบบ global ของ user นั้นหลังเปลี่ยนสำเร็จ |
| G10 | MFA ของ platform admin | โค้ด | Supabase MFA (TOTP) บังคับเฉพาะ `getPlatformAdminContext()` (AAL2) |
| G12 | ความแม่นยำของเงิน | โค้ด | เพิ่ม test กรณีขอบ (`1.005`, ผลรวมหลายรายการที่ควรได้ `.5`) ก่อน → ถ้า red เปลี่ยน `roundMoney` ให้คำนวณเป็นสตางค์จำนวนเต็มหรือใช้ decimal library |
| G13 | อัปเดต dependency อัตโนมัติ | ตั้งค่า | `.github/dependabot.yml` (npm + docker + github-actions) รายสัปดาห์ จัดกลุ่ม patch/minor |
| G14 | ขั้นตอนลบ/ส่งออกข้อมูลตามคำขอ PDPA | doc → โค้ดภายหลัง | เขียนขั้นตอนลบข้อมูลของ tenant ทั้งหมด (DB ทุก domain + ไฟล์ใน Storage + บัญชี auth) และกำหนดว่า tenant ที่หมดอายุแล้วเก็บข้อมูลนานเท่าไร — ภายหลังทำเป็น job/คำสั่ง platform admin |
| G20 | escape ข้อมูลผู้ใช้ในอีเมล | ตรวจ → โค้ด | ตรวจ template ของ notification ว่า escape ชื่อหอ/ชื่อคนก่อนใส่ HTML — ถ้าไม่ เพิ่ม escape + test |

### P2 — เมื่อพร้อม

| # | เรื่อง | ประเภท | ขั้นตอน/ข้อเสนอ |
|---|---|---|---|
| G11 | เพดาน reset ต่อ IP | โค้ด | เพิ่ม scope ต่อ IP ใน rate limit เดิม |
| G15 | int/E2E ใน CI | ตั้งค่า + โค้ด | Supabase local ใน GitHub Actions หรือ project ทดสอบแยก — รันก่อน build image |
| G16 | coverage threshold | ตั้งค่า | `coverage.thresholds` ใน `vitest.config.ts` เฉพาะ `server/**/domain`/`applications` ตามเป้า 80% ใน `CLAUDE.md` §4 |
| G17 | DB role แบบ least privilege | ตั้งค่า | role ของ app ที่ไม่มีสิทธิ์ DDL — migration ใช้ role แยก (`DIRECT_URL`) |
| G18 | CSP เต็ม | โค้ด | ไล่ origin (font, รูปจาก Supabase, analytics) แล้วใช้ nonce ของ Next — เริ่มจาก `Content-Security-Policy-Report-Only` |
| G19 | alert เหตุการณ์ security | โค้ด | เพิ่มใน error digest: จำนวน sign-in ล้มเหลว/ถูกปฏิเสธสิทธิ์ที่ผิดปกติ |
| — | `@vercel/analytics` บน VPS | ตรวจ | เอาออกถ้าไม่ได้ใช้ (ลด dependency + ไม่ต้องใส่ใน CSP) |

---

## 5. ทำให้เป็นนิสัย (ส่วน "continual improvement" ของ 27001)

ไม่ต้องมีเอกสารเพิ่ม — แทรกเข้า workflow ที่มีอยู่:

1. **ตอนออกแบบ** (plan doc): ถ้า feature แตะ auth/สิทธิ์/ไฟล์/เงิน/PII ให้มีหัวข้อย่อย "ความเสี่ยง" ใน `## บริบท/ปัญหา` และอย่างน้อย 1 Business rule test
   ที่เป็น security rule (เช่น "ไม่รับ id ของ scope จาก client") — เปิดหมวด ASVS ที่ตรงกับเรื่องนั้นในส่วนที่ 3 ดูประกอบ
2. **หลังทุก bug ที่หลุดถึงผู้ใช้หรือ incident:** เพิ่มย่อหน้าใน plan doc ของ fix นั้น — "control ไหนน่าจะกันได้" แล้วอัปเดต risk register ข้อที่เกี่ยว
3. **ทุก 3 เดือน:** ทบทวนส่วนที่ 1 (โอกาส/ผลกระทบเปลี่ยนไหม มีความเสี่ยงใหม่จาก feature ใหม่ไหม), ไล่ backlog ส่วนที่ 4, รัน `pnpm audit`, ซ้อม restore
4. **doc ที่ต้องแก้ตาม:** `docs/deploy/infrastructure-architecture.md` §12 ยังเขียนว่า B4 "ยังไม่ทำ" — จริงคือ error digest ทำแล้ว เหลือแค่ uptime alert (G2)

## Verification

เอกสารนี้ไม่มีโค้ด — ตรวจโดย: ทุกข้อ ✅ มีไฟล์อ้างอิงที่เปิดดูได้, ข้อ ❓ ปิดได้ด้วยการดู dashboard/บัญชีแล้วอัปเดตสถานะในไฟล์นี้, ข้อ `โค้ด` แต่ละข้อเปิด
plan doc ของตัวเองใน `docs/fix/security/`
