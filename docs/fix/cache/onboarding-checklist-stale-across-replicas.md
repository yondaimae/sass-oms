# Checklist ตั้งค่าครั้งแรกค้างค่าเก่าบน production (cache ไม่แชร์ระหว่าง 2 replica)

> **สถานะ:** ✅ Implemented (2026-11-19) — quality gates ผ่าน, เหลือ review ของผู้ใช้ก่อน commit — branch `fix/cache/onboarding-checklist-stale-across-replicas`
> (Step 3 Caddy sticky session ยังไม่ทำ — ทางเลือก รอผู้ใช้ตัดสินใจ)
>
> **ความรุนแรง: launch blocker (ไม่ใช่ cosmetic)** — (1) ลูกค้าติดอยู่หน้าตั้งค่าครั้งแรก, (2) cache ของ workspace profile ทำให้ฟอร์มแสดงค่าเก่า
> แล้วการกดบันทึกซ้ำ**เขียนทับข้อมูลใหม่ใน DB = ข้อมูลหาย**, (3) cache ของ `cutoffDay` แตะ billing (เดือนรอบบิลเริ่มต้น/ปุ่มบันทึกมิเตอร์)
>
> ที่มา: ผู้ใช้เจอบน prod — หน้าตั้งค่าระบบครั้งแรก "เพิ่มข้อมูลแล้วเหมือนไม่ save" ทำให้ขั้นตอน onboarding ไม่ครบ
> ต่อยอดจาก `docs/fix/cache/a2-uncache-guard-reads.md` (A2 เอา cache ออกจาก guard ฝั่ง server แต่คง cache ของหน้าจอไว้ — ข้อนั้นคือสาเหตุของบั๊กนี้)

## บริบท/ปัญหา

### อาการ

บันทึกข้อมูลในขั้น onboarding (เช่น ช่องทางชำระเงิน) สำเร็จ แต่ขั้นนั้นใน checklist ยังไม่ติ๊ก / ยังอยู่ในโหมด `OnboardingShell` —
กด refresh บางครั้งติ๊ก บางครั้งไม่ติ๊ก ข้อมูลใน DB บันทึกจริง ที่ผิดคือการ**อ่าน**

### Root cause (trace จากโค้ดจริง)

1. checklist อ่านผ่าน `CachedOnboardingChecklistReader` (`server/billing/infrastructure/cache/cachedOnboardingChecklist.reader.ts:16`)
   = `unstable_cache` key ต่อ workspace, `revalidate: 300` — ห่อโดย `server/billing/di/onboardingChecklist.container.ts:42`
2. action ที่บันทึกแต่ละขั้นเรียก `updateTag('onboarding-checklist:<ws>')` เช่น `server/billing/infrastructure/actions/paymentMethodCreate.action.ts:19`
   — `updateTag` ล้าง cache ได้**เฉพาะ instance ที่รับ request นั้น**
3. production รัน 2 replica (`docker-compose.yml`: `web-1`/`web-2`) หลัง Caddy `lb_policy round_robin` (`deploy/Caddyfile`) ไม่มี `cacheHandler` กลาง
   → save ที่ web-1 ล้างแค่ web-1 → request ถัดไปไป web-2 ซึ่งยังถือ checklist เก่าได้ถึง 5 นาที
4. checklist ไม่ได้ "แสดงผลล้วน" อย่างที่ A2 สรุปไว้ — `app/(dashboard)/layout.tsx:85-106` ใช้มันตัดสินว่าทั้ง dashboard เป็น `OnboardingShell`
   (ไม่มี sidebar) หรือ `DashboardShell`, `app/(dashboard)/(protected)/layout.tsx:22-23` ใช้บังคับ setup ก่อนเข้าหน้า protected และ
   `OnboardingCompleteRedirect` ใช้ redirect ตอนตั้งค่าครบ → ค่าเก่า = flow ของผู้ใช้ผิด
5. ปัญหาเดียวกันกับ workspace profile: `CachedWorkSpaceProfileReader` (`server/tenant/infrastructure/cache/cachedWorkSpaceProfile.reader.ts:17`, 300s)
   ถูกใช้ที่ layout → `useDashboardProfile().workSpace` → ฟอร์ม `app/(dashboard)/settings/information/page.tsx:13-20` prefill จากค่านี้
   → อีก replica แสดงค่าเก่าในฟอร์ม และถ้าผู้ใช้กดบันทึกซ้ำ **ค่าเก่าจะทับค่าใหม่ใน DB** (ไม่ใช่แค่ cosmetic)

### ทำไมเทสหลายรอบไม่เจอ

local dev / E2E = โปรเซสเดียว, staging (Vercel) = data cache แชร์กันทุก function — มีแค่ prod (VPS 2 replica) ที่ cache แยกต่อ instance

### Audit: ทุกจุดที่ใช้ `unstable_cache` / `"use cache"` / `updateTag` / `revalidateTag`

ค้นทั้ง repo (ไม่รวม `node_modules`/`.next`/`docs`): ไม่มี `"use cache"`, `cacheTag`, `cacheLife`, `revalidateTag` — มี `unstable_cache` 4 จุด และ `updateTag` 18 จุด

หมวดผลกระทบเมื่ออีก replica เห็นค่าเก่า: **(a)** กำหนด navigation/UI flow, **(b)** plan limit / subscription / การชำระเงิน / เกี่ยวกับเงิน, **(c)** cosmetic ล้วน

| # | cache | ไฟล์ | cache อะไร | TTL | tag ที่ invalidate (ผู้เรียก `updateTag`) | ผู้ใช้ค่า | หมวด | ตัดสินใจ |
|---|---|---|---|---|---|---|---|---|
| 1 | `onboarding-checklist-<ws>` | `server/billing/infrastructure/cache/cachedOnboardingChecklist.reader.ts` | ผล checklist 6 ขั้น (boolean) | 300s | `onboarding-checklist:<ws>` — `paymentMethodCreate/Delete`, `commonExpenseCreate/Delete`, `commonExpenseNotCollectedSet`, `utilitySettingCreate/Delete`, `billingConfigCreate/Delete`, `roomCreate`, `roomBatchCreate`, `roomDelete`, `workSpaceProfileUpdate` | `app/(dashboard)/layout.tsx` (เลือก shell + `OnboardingCompleteRedirect`), `(protected)/layout.tsx` (บังคับ setup), `settings/layout.tsx` (checklist ด้านข้าง) | **(a)** | **เอา cache ออก** |
| 2 | `workspace-profile-<ws>` | `server/tenant/infrastructure/cache/cachedWorkSpaceProfile.reader.ts` | แถว `WorkSpaces` ทั้งแถว (ชื่อ, ที่อยู่, เบอร์, โลโก้ path, `setupCompletedAt`, `tourCompletedAt`) | 300s | `workspace-profile:<ws>` — `workSpaceProfileUpdate`, `workspaceUpdate`, `workSpaceSetupComplete`, `workSpaceTourComplete` | `app/(dashboard)/layout.tsx` → `useDashboardProfile()` (ชื่อ/โลโก้ใน chrome, **prefill ฟอร์ม settings/information**), `components/tour/tour-provider.tsx` (`shouldAutoStartTour` จาก `setupCompletedAt`/`tourCompletedAt`) | **(a)** — tour เริ่มซ้ำ/ไม่เริ่ม, ฟอร์ม prefill ค่าเก่าแล้วบันทึกทับ | **เอา cache ออก** |
| 3 | `billing-config-<ws>` | `server/billing/infrastructure/cache/cachedBillingConfig.reader.ts` (ผ่าน `billingConfig.container.ts:41`) | `cutoffDay`, `invoiceOrientation` | 300s | `billing-config:<ws>` — `billingConfigCreate/Update/Delete` | `meter-record/page.tsx:22-24` (`cutOffDay` → เดือนรอบบิลเริ่มต้นผ่าน `loadDefaultCycle`, banner + ปิดปุ่มบันทึก), `billingStaticDataRead.action.ts` (หน้า `/billing`), `billing/report/page.tsx` (แนวกระดาษ) | **(a)+(b)** — วันตัดรอบเก่าเลือกเดือนรอบบิลผิด/เปิด-ปิดปุ่มบันทึกมิเตอร์ผิด (guard ฝั่ง server อ่านสดแล้วตั้งแต่ A2 แต่ UI พาผู้ใช้ไปรอบผิดได้) | **เอา cache ออก** |
| 4 | `workspace-tenant-<ws>` | `server/tenant/infrastructure/prisma/workSpace.prisma.repository.ts:57` (`findTenantIdById`) | `tenantId` ของ workspace | 86400s | ไม่มี (ไม่มีใคร invalidate) | `AuthorizeOrchestrator` → `tenantId` ใน `getAuthorizedActionContext()` (ใช้ประเมิน plan limit) | ถ้าค่าเปลี่ยนได้จะเป็น (b) — แต่**ค่าไม่มีทางเก่า**: ไม่มีโค้ดใดย้าย workspace ข้าม tenant (ตรวจแล้วใน A2) | **คงไว้** — ใส่ allowlist ใน architecture test พร้อมเหตุผล "immutable" ถ้าวันหนึ่งมี flow ย้าย workspace ข้าม tenant ต้องเอาออก |

> ไม่มี cache ใดในหมวด (c) — cache ทั้ง 3 ตัวที่ invalidate ได้ล้วนอยู่ใน (a)/(b) จึงเอาออกทั้งหมด เหลือเฉพาะ #4 ที่ค่าไม่เปลี่ยน

## แนวทางแก้ไข

### Step 1 — Backend: เอา cache ออก (ตัวแก้จริง)

**billing**
- `server/billing/di/onboardingChecklist.container.ts`: `new OnboardingChecklistReadUseCase(createOnboardingChecklistReader(), logger)` (ตัด `CachedOnboardingChecklistReader`)
- `server/billing/di/billingConfig.container.ts`: `new BillingConfigReadOrchestrator(billingConfigPrismaRepository)` (ตัด `CachedBillingConfigReader`)
- ลบ `server/billing/infrastructure/cache/cachedOnboardingChecklist.reader.ts(+.spec.ts)` และ `cachedBillingConfig.reader.ts(+.spec.ts)` (โฟลเดอร์ `cache/` ว่างก็ลบ)
- อัปเดต comment ใน `onboardingChecklistRead.orchestrator.ts:10`, `billingConfigRead.orchestrator.ts:5`, `onboardingChecklist.container.ts:18`

**tenant**
- `server/tenant/di/workSpace.container.ts:54`: `new WorkSpaceProfileReadOrchestrator(workSpaceRepository, storageRepository)` (ตัด `CachedWorkSpaceProfileReader`)
- ลบ `server/tenant/infrastructure/cache/cachedWorkSpaceProfile.reader.ts(+.spec.ts)`
- อัปเดต comment ใน `workSpaceProfileRead.orchestrator.ts:12,19` และ `.spec.ts:43`
- `findTenantIdById` (#4) ไม่แตะ

**actions — ลบ `updateTag` ที่ตายแล้วทั้ง 18 จุด** (เหลือ `revalidatePath` เดิมทุกตัว ไม่เปลี่ยน):
`paymentMethodCreate/Delete`, `commonExpenseCreate/Delete`, `commonExpenseNotCollectedSet`, `utilitySettingCreate/Delete`,
`billingConfigCreate/Update/Delete`, `roomCreate`, `roomBatchCreate`, `roomDelete` (+ comment ที่อธิบาย cache),
`workSpaceProfileUpdate`, `workspaceUpdate`, `workSpaceSetupComplete`, `workSpaceTourComplete`
— `workSpaceSetupComplete`/`workSpaceTourComplete` เหลือแค่เรียก use case (ตรวจแล้ว: `workSpaceSetupCompleteAction` ไม่มี UI caller,
`workSpaceTourCompleteAction` ถูกเรียกแบบ fire-and-forget จาก `tour-provider.tsx` ที่ถือ state ฝั่ง client เอง — ไม่ต้องใช้ `revalidatePath` แทน)

**อื่นๆ**
- `prisma/seed-e2e-workspace.ts:11`: ลบหมายเหตุ "restart `pnpm dev` หรือรอ 5 นาที" (ไม่มี cache แล้ว)
- ต้นทุน: checklist = 7 query ใน `Promise.all` เดียว (~1 round trip), workspace profile = 1 query, billing config = 1 query ต่อการโหลดหน้า — ยอมรับได้

### Step 2 — Architecture test กันกลับมา

`architecture/nextCache.ts` + `architecture/nextCache.spec.ts` (ใหม่) — สแกน `server/`, `app/`, `components/`, `hooks/` (ไม่รวม `*.spec.ts(x)`):
- `unstable_cache` / `"use cache"` / `'use cache'` / `cacheTag` / `cacheLife` ใช้ได้เฉพาะไฟล์ใน `ALLOWED_IMMUTABLE_CACHES`
  (ตอนนี้มีแค่ `server/tenant/infrastructure/prisma/workSpace.prisma.repository.ts`) — **ทุก entry ต้องมี `justification` อธิบายว่าทำไมค่า
  ไม่มีทางเปลี่ยน** (ข้อความว่าง/สั้นเกินไป = test fail) เพิ่มไฟล์ใหม่ต้องแก้ allowlist + เขียนเหตุผลนั้น
- `updateTag` / `revalidateTag` ห้ามทั้งหมด — ไม่มี cache ที่ invalidate ด้วย tag เหลือแล้ว และการ invalidate แบบนี้ใช้ไม่ได้ข้าม replica อยู่ดี
- `publicServiceCache.spec.ts` (A2) คงไว้ — ซ้อนกันได้ ไม่ขัดกัน

อัปเดต `docs/fix/cache/a2-uncache-guard-reads.md` เพิ่ม addendum ว่าการตัดสินใจ "คง cache หน้าจอ" ถูกยกเลิกโดย doc นี้

### Step 2b — CLAUDE.md

แทน bullet "cache ไม่แชร์ระหว่าง replica" ในหัวข้อ Data Ownership ด้วย incident note + กติกา (ข้อความตามที่ผู้ใช้กำหนด 2026-11-19):

> Incident 2026-11-19: caches stored per web replica (prod runs 2 replicas behind Caddy round_robin, no shared cache) caused customers to
> get stuck on the setup screen, could show stale form values that overwrite newer data, and affected billing-month defaults. Local, E2E
> and staging never caught it because they run a single cache. Rules:
> - Never cache any value that decides navigation/flow/permissions, or anything touching plans, payments, billing, limits or subscription state. Read from the DB.
> - If unsure whether a cache is 'display-only', treat it as decision-making and do not cache.
> - Any cache must be on the architecture-test allowlist with a written justification.
> - Every plan doc that touches caching must answer: 'What happens if the other replica serves a 5-minute-stale value?'
> - Sticky sessions are insurance, never the fix.

พร้อมชี้ไป `architecture/nextCache.ts` และ doc นี้

### Step 3 — (ทางเลือก, insurance เท่านั้น ไม่ใช่ตัวแก้) Caddy sticky session

`deploy/Caddyfile`: `lb_policy round_robin` → `lb_policy cookie` — ผู้ใช้คนเดิมไป replica เดิม ลดโอกาสเจอ state ต่อ instance ที่อาจหลงเหลือ
(เช่น in-memory ของ Next) แต่**ไม่แก้บั๊กนี้**: ตอน deploy (`deploy/Makefile` release ทีละ replica) หรือ replica ล่ม ผู้ใช้ถูกย้ายไปอีกตัวและจะเห็นค่าเก่าได้อีก
ถ้าไม่ทำ Step 1 — ทำแยก commit ได้ ผู้ใช้ตัดสินใจ; ถ้าทำ ต้องแก้ `architecture/caddyClientIp.spec.ts` ถ้า assert ข้อความเดิม และรัน `caddy validate` บน VPS ก่อน reload

### Frontend

ไม่มีการเปลี่ยนแปลงจาก cache — layout/หน้าต่างๆ เรียก action เดิม แค่ได้ค่าสดทุกครั้ง (การเปลี่ยนแปลงฝั่ง browser อยู่ในหัวข้อ logout ด้านล่าง)

## ล้างข้อมูลฝั่ง browser ตอนออกจากระบบ (เครื่องใช้ร่วมกันในสำนักงานหอ)

ความกังวล: สำนักงานหอมักใช้คอมเครื่องเดียวร่วมกัน — หลังออกจากระบบ คนถัดไปต้องไม่เห็นหน้าของคนก่อน (ชื่อผู้เช่า, บิล, ข้อมูลบัญชีธนาคาร)
ผ่านปุ่ม Back, bfcache หรือ client router cache ของ Next.js — **ไม่เพิ่มการล้าง cache ฝั่ง server ตอน logout** (หลังแก้ข้างบนไม่เหลือ
อะไรค้างให้ล้าง และจะโดนแค่ replica เดียวอยู่ดี)

### Audit พฤติกรรมปัจจุบัน

| เรื่อง | ปัจจุบัน | อ้างอิง |
|---|---|---|
| Cache-Control ของหน้าที่ต้อง login | ทุก route ใต้ `(dashboard)`/`admin`/`workspaces`/`no-workspace` เป็น dynamic (layout อ่าน cookies) → Next ส่ง `private, no-cache, no-store, max-age=0, must-revalidate` ให้เอง (`node_modules/next/dist/server/lib/cache-control.js:15`) — ไม่มีโค้ดของเราตั้ง; `next.config.mjs` ตั้งแค่ security headers (ตั้ง Cache-Control ของ page ใน `next.config` ไม่ได้ — Next เขียนทับใน production) | `next.config.mjs` |
| flow ออกจากระบบ | server action `signOutAction` (`server/auth/infrastructure/actions/signOut.action.ts`) → `supabase.auth.signOut()` (scope ค่าเริ่มต้น = **global**) + ลบ active-workspace cookie; `platformAdminSignOutAction` แบบเดียวกัน | |
| redirect หลังออก | **client-side `router.push("/signin")`** ทั้ง 5 จุด: `components/dashboard/top-bar.tsx:39`, `components/settings/onboarding-shell.tsx:37`, `app/workspaces/workspaces-portal.tsx:64`, `app/no-workspace/sign-out-button.tsx:27`, `components/admin/admin-shell.tsx:26` — top-bar/onboarding/portal **ไม่เช็ค ResponseError** (ออกไม่สำเร็จก็ไป /signin แล้วโดน proxy เด้งกลับ) | |
| client router state | `router.push` = soft navigation — **Router Cache ของ Next ยังถือ RSC payload ของหน้าที่เคยเปิด** (ชื่อผู้เช่า/บิล/บัญชี) และ back/forward ของ App Router **ใช้ payload ที่ cache ไว้โดยไม่ยิง server** → กด Back หลัง logout = เห็นหน้าเดิมพร้อมข้อมูลทันที (proxy ไม่ได้ถูกเรียกเลย) | |
| bfcache | ไม่มีการป้องกันเพิ่ม — Chrome ไม่เก็บ/evict หน้า `no-store` เมื่อ cookie เปลี่ยน แต่ไม่ใช่ทุก browser รับประกัน (Safari) | |
| Back หลัง logout | **เห็นข้อมูลเก่า** — ยืนยันด้วย E2E ข้างล่าง (red ก่อนแก้) | |

### แนวทางแก้ไข (minimal, หลายชั้น — ไม่พึ่งชั้นใดชั้นเดียว)

1. **Full-page navigation หลังออกจากระบบ** — `hooks/useSignOut.ts` (ใหม่) ใช้ร่วมทั้ง 5 จุด: เรียก action → error = toast `t(res.message)` แล้วอยู่หน้าเดิม
   (top-bar/onboarding/portal เดิมไม่เช็ค ResponseError, admin เดิม toast `error.common` — ตอนนี้ทุกจุดทำเหมือน no-workspace);
   สำเร็จ = `window.location.replace('/signin?signedOut=1')` (ทิ้ง document + Router Cache ทั้งก้อน; `replace` = entry ของหน้าที่มีข้อมูลถูกแทนที่ใน history)
2. **`Clear-Site-Data: "cache", "storage"`** — server action ตั้ง response header เองไม่ได้ จึงให้ proxy (`server/share/libs/supabase/proxy.ts`) ใส่
   header บน response ของ `/signin?signedOut=1` **เฉพาะเมื่อไม่มี session แล้ว** (ถ้ายัง login อยู่ proxy redirect ไป `/` ตามเดิม ไม่ล้าง) —
   ล้าง HTTP cache + localStorage (สถานะทัวร์) ของ origin นี้; **best-effort เท่านั้น**: รองรับใน Chromium/Firefox, Safari รองรับบางส่วน/เฉพาะรุ่นใหม่
   → ห้ามพึ่งเป็นชั้นเดียว
3. **`Cache-Control: private, no-store`** — มีอยู่แล้วจาก Next (dynamic route) ไม่ต้องเขียนเพิ่ม; ล็อกด้วย E2E (assert header ของหน้า login แล้ว) +
   manual `curl` บน prod
4. **bfcache guard** — `components/auth/bfcache-reload.tsx` (ใหม่, mount ใน `app/layout.tsx`): `pageshow` ที่ `event.persisted === true` →
   `location.reload()` → server + proxy ตัดสินใหม่ (ไม่มี session = `/signin`) — ครอบคลุม browser ที่ยัง restore หน้า `no-store` จาก bfcache
5. ไม่แตะ signOut scope (global) — เป็นพฤติกรรมเดิม แยกตัดสินใจได้ภายหลัง

### Tests (logout)

- **Rule F — หลังออกจากระบบ ปุ่ม Back ต้องไม่แสดงข้อมูลของผู้ใช้ก่อนหน้า** (`e2e/auth/signOutBack.e2e-spec.ts`):
  login (session จาก global-setup) → เปิด `/settings/profile` (มีอีเมลของผู้ใช้) → ออกจากระบบ → Back → ต้องอยู่ `/signin` และไม่เห็นอีเมล
  - spec นี้ revoke session ร่วม (scope global) จึงแยกเป็น Playwright project `signout` ที่ `dependencies: ['chromium']` — รันหลัง spec อื่นทั้งหมด
- **Rule G — หน้าที่ต้อง login ห้ามให้ browser เก็บ** (ใน spec เดียวกัน): response ของ `/settings/profile` มี `no-store` — `pnpm dev` ส่งแค่
  `no-store` ส่วน production build ส่ง `private, no-cache, no-store, max-age=0, must-revalidate` (ยืนยันด้วยการรัน spec นี้กับ `pnpm start`
  + `curl`; `pnpm build` แสดงทุก route เป็น `ƒ` dynamic) จึง assert `private` ใน E2E ไม่ได้ — ตรวจบน prod ด้วย manual ข้อ 6
  (หมายเหตุ: `response.headers()` ของ Playwright ตัด security header เช่น `Clear-Site-Data` ทิ้ง ต้องใช้ `allHeaders()`)
- **Rule H — response หลังออกจากระบบสั่งล้าง cache/storage** (`proxy.spec.ts`): `/signin?signedOut=1` ไม่มี user → มี `Clear-Site-Data: "cache", "storage"`;
  ยังมี user → redirect `/` ไม่มี header; `/signin` ปกติไม่มี header (+ E2E ตรวจ header จริงของ navigation หลัง logout)
- **Wiring** — `hooks/useSignOut.spec.tsx`: สำเร็จ → `location.replace('/signin?signedOut=1')` ไม่ใช้ `router.push`; error → toast + ไม่ navigate;
  `components/auth/bfcache-reload.spec.tsx`: `pageshow` persisted → reload, ไม่ persisted → ไม่ reload

## Tests

### Business rule tests (ออกแบบก่อน)

- **Rule A — checklist สะท้อนสิ่งที่เพิ่งบันทึกทันที** (`server/billing/di/onboardingChecklist.container.spec.ts` ใหม่, mock prisma ให้ค่าเปลี่ยนระหว่าง 2 การอ่าน)
  - `it('Rule A: the checklist reflects a step saved since the previous read')` — อ่านครั้งแรก `hasPaymentMethod=false` → เปลี่ยนค่าใน mock → อ่านครั้งที่สองได้ `true`
  - `it('Rule A: the checklist read never goes through unstable_cache')`
- **Rule B — ข้อมูลหอพัก (prefill ฟอร์ม + tour) เป็นค่าล่าสุดเสมอ** (`server/tenant/di/workSpace.container.spec.ts` ใหม่หรือเพิ่ม)
  - `it('Rule B: the workspace profile read returns the latest saved name, not an earlier one')`
  - `it('Rule B: the workspace profile read never goes through unstable_cache')`
- **Rule C — วันตัดรอบที่หน้า meter/billing ใช้เป็นค่าล่าสุดเสมอ** (`server/billing/di/billingConfig.container.spec.ts` — กลับด้าน Rule B เดิมของ A2)
  - `it('Rule C: the billing config read returns the latest cut-off day')`
  - `it('Rule C: the billing config read never goes through unstable_cache')`
- **Rule D — ห้าม cache ค่าที่เปลี่ยนได้** (`architecture/nextCache.spec.ts`)
  - `it('Rule D: flags unstable_cache / "use cache" / cacheTag / cacheLife outside the immutable allowlist')` (fixture)
  - `it('Rule D: accepts a file on the immutable allowlist')` (fixture)
  - `it('Rule D: every allowlist entry explains why its value can never change')`
  - `it('Rule D: no mutable value is cached anywhere in the app')` (สแกนจริง)
- **Rule E — ไม่มี tag invalidation ที่ใช้ข้าม replica ไม่ได้** (`architecture/nextCache.spec.ts`)
  - `it('Rule E: flags updateTag / revalidateTag')` (fixture)
  - `it('Rule E: no updateTag or revalidateTag anywhere in the app')` (สแกนจริง)

### Wiring/plumbing tests

- `workSpaceProfileUpdate.action.spec.ts`, `workspaceUpdate.action.spec.ts`: เปลี่ยน assertion `updateTag` → ยังเรียก `revalidatePath` ตามเดิม และ**ไม่**เรียก `updateTag`
- spec ของ action อื่นที่ `vi.mock('next/cache', …updateTag…)` (`roomCreate`, `roomBatchCreate`, `userInvite`, `workSpaceSetupComplete`): ตัด `updateTag` ออกจาก mock
- `billingConfigPublic.container.spec.ts` (A2) ยังผ่านโดยไม่แก้
- ลบ spec ของ `Cached*Reader` ทั้ง 3 ไฟล์พร้อม class
- `workSpaceProfileRead.orchestrator.spec.ts`: signed URL ยังสร้างทุกครั้ง (คงไว้, แก้แค่ comment)

## Verification

```bash
pnpm lint
pnpm exec tsc --noEmit
pnpm test
pnpm test:int      # ไม่แตะ repository/schema แต่รันตามกติกาก่อนส่งงาน
pnpm build && git checkout -- next-env.d.ts
```

ไม่มี migration / seed / script ข้อมูล

### Manual — local
1. `pnpm dev` → workspace ที่ยังตั้งค่าไม่ครบ → เพิ่มช่องทางชำระเงิน → ขั้นนั้นติ๊กทันที; ครบ 6 ขั้น → redirect ไป Dashboard
2. settings/information แก้ชื่อหอ → ไปหน้าอื่นแล้วกลับมา → ฟอร์มแสดงชื่อใหม่

### Manual — prod หลัง deploy (ผู้ใช้รัน)
1. ใช้ workspace ที่ยังตั้งค่าไม่ครบ (หรือสร้างใหม่) — ทำ 1 ขั้น onboarding ให้สำเร็จ (เช่น เพิ่มช่องทางชำระเงิน)
2. **กด refresh ~10 ครั้ง** (round-robin จะสลับ web-1/web-2) — ขั้นนั้นต้อง**ติ๊กทุกครั้ง ไม่กลับเป็น "ยังไม่เสร็จ" แม้แต่ครั้งเดียว**
3. แก้ชื่อหอใน settings/information แล้ว refresh ~10 ครั้ง — ฟอร์มต้องแสดงชื่อใหม่ทุกครั้ง
4. (ถ้ามี workspace ที่ตั้งค่าครบ) แก้วันตัดรอบ แล้วเปิด /meter-record refresh ~10 ครั้ง — banner/เดือนเริ่มต้นตรงกับวันตัดรอบใหม่ทุกครั้ง
5. ออกจากระบบจากหน้าที่มีข้อมูลผู้เช่า/บิล → กด Back หลายครั้ง — ต้องไม่เห็นข้อมูลเดิม (ได้หน้า /signin) ทั้ง Chrome และ Safari
6. DevTools → Network: response ของ `/signin?signedOut=1` มี `Clear-Site-Data: "cache", "storage"`; หน้าใดก็ได้ที่ login แล้วมี
   `Cache-Control: private, no-cache, no-store, …`

### Cache question (กติกาใหม่): ถ้าอีก replica เสิร์ฟค่าที่ค้าง 5 นาที จะเกิดอะไร?

หลังแก้ไม่มีค่าใดที่ค้างได้ — cache ที่เหลือมีแค่ `workspace-tenant` ซึ่งค่าไม่เปลี่ยน ค้างกี่นาทีก็ได้ค่าเดียวกับ DB

## หมายเหตุ: log `schema "pg_pgrst_no_exposed_schemas" does not exist` (prod, 2026-11-19)

เป็น noise ที่คาดไว้ — Supabase Data API (PostgREST) ใช้ schema placeholder นี้เมื่อไม่มี schema ไหนถูก expose ซึ่งเป็นผลของการปิด Data API ตาม
security audit (`project_security_audit_2026_11`) แอปไม่ใช้ PostgREST (ทุก query ผ่าน Prisma, ไม่มี `supabase.from()`/`.rpc()`) — **ไม่ต้องทำอะไร**

## ผลการ implement (2026-11-19)

- **Red ที่ยืนยันก่อนแก้:** container spec 3 ตัว ("never goes through unstable_cache"), `architecture/nextCache.spec.ts` (สแกนเจอ cache 3 ตัว + `updateTag`
  18 จุด), action spec 2 ตัว, proxy Rule H, hook/bfcache (ยังไม่มีไฟล์) และ E2E: หลังออกจากระบบ **กด Back แล้ว URL กลับเป็น `/settings/profile`
  โดยไม่มี request ไป server** (Router Cache คืนหน้าเดิม) + ไม่มี full-page load ของ `/signin`
- spec ของ component ที่เคย assert `router.push('/signin')` (`top-bar`, `admin-shell`, `no-workspace/sign-out-button`) เปลี่ยนเป็น assert
  `location.replace('/signin?signedOut=1')` และไม่เรียก `router.push`
- Playwright: project `chromium` (`testIgnore` spec ออกจากระบบ) + project `signout` (`dependencies: ['chromium']`) — รันเฉพาะ spec นี้:
  `pnpm exec playwright test --project signout --no-deps`
