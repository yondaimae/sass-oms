# B1–B3: ตรวจไฟล์ upload ฝั่ง server, security headers, ตรวจ env ตอนเริ่ม

> **สถานะ:** ✅ Implemented (2026-10-04) — เหลือ review ของผู้ใช้ก่อน commit — branch `fix/security/b1-b3-hardening` แตกจาก `develop`
>
> ที่มา: ข้อ B1, B2, B3 ของ `docs/release/production-readiness-2026-10-03.md`

## บริบท/ปัญหา

### B1 — ไฟล์ upload ไม่ถูกตรวจที่ server

- ทางเข้าเดียว: `storageUploadAction` → `StorageUploadOrchestrator` (`server/storage/applications/storage-upload/storageUpload.orchestrator.ts`) →
  `StorageSupabaseRepository.upload()` (`server/storage/infrastructure/supabase/storage.supabase.repository.ts`)
- `storageUploadSchema` ตรวจแค่ว่าเป็น `File` + bucket/folder อยู่ใน allow-list — **ไม่ตรวจชนิดและขนาด** — orchestrator ตรวจ folder/scope เท่านั้น
- ขนาด/ชนิดตรวจเฉพาะ browser: `accept="image/*"` ทุกฟอร์ม, `MAX_AVATAR_SIZE_MB`/`MAX_LOGO_SIZE_MB`/`MAX_QR_IMAGE_SIZE_MB` = 2,
  `MAX_SLIP_SIZE_MB` = 10 (`PurchasePlanDialog`, `ConfirmPaymentDialog`, `ReplaceSlipDialog`) — เรียก action ตรงข้าม browser ได้ทุกชนิดถึง 12 MB
  (`serverActions.bodySizeLimit`)
- **repository เชื่อข้อมูลจาก client ทั้งหมด:** นามสกุลไฟล์มาจาก `file.name` และ `contentType: file.type` — upload `x.html` แบบ `text/html` ได้ แล้ว
  signed URL จะเสิร์ฟเป็นหน้าเว็บ (stored XSS บนโดเมนของ Supabase Storage / ใช้ทำ phishing ด้วยลิงก์ที่ดูน่าเชื่อถือ)
- ทุกจุดที่ upload ในระบบเป็น**รูปภาพ** (avatar, โลโก้, QR ช่องทางชำระเงิน, สลิปค่าเช่า, สลิปซื้อแผน)

### B2 — ไม่มี security headers

- ไม่มีทั้งใน `next.config.mjs`, `proxy.ts` และ `deploy/Caddyfile` — ไม่มี HSTS, `X-Content-Type-Options`, กันการฝังหน้า (clickjacking),
  `Referrer-Policy`, `Permissions-Policy`
- ตรวจแล้ว: แอป**ไม่มี iframe** — ใช้ `navigator.share` (แชร์ใบแจ้งหนี้ใน `BillingPageClient`) และ `navigator.clipboard.writeText`
  (`validationErrorToast`) — ต้องไม่ถูก `Permissions-Policy` ปิด

### B3 — env ที่สำคัญไม่ถูกตรวจตอนเริ่ม

- `server/share/dto/env.dto.ts` (zod, parse ตอนโหลด module) ไม่ครอบ `PROFILE_PII_ENCRYPTION_KEY` และ `DATABASE_URL`
- key หาย/ผิด: `piiCipher.getKey()` โยนตอนเข้ารหัส/ถอดรหัสครั้งแรก (= request ของผู้ใช้พัง) และ `hashEmailForLog` คืน `[redacted]` เงียบๆ —
  ไม่มีอะไรบอกตอน deploy
- `envDto` ถูกโหลดทั้งตอน `next build` (CI ใช้ secret `PRODUCTION_DOTENV`) และตอนแอปเริ่ม (container `env_file`) — ตรวจที่นี่จึงจับได้ทั้ง 2 จังหวะ

## การตัดสินใจ

| คำถาม | ตัดสินใจ |
|---|---|
| B1 ชนิดไฟล์ | **ตรวจจาก byte แรกของไฟล์ (magic bytes)** ไม่เชื่อ `file.type`/นามสกุล — อนุญาต JPEG, PNG, WebP, GIF, HEIC/HEIF (รูปจากกล้อง iPhone) — **ไม่รับ SVG** (มี script ได้) และชนิดอื่นทั้งหมด → `StorageFileTypeNotAllowedError` (400) |
| B1 ขนาด | ต่อ folder ตรงกับที่ UI ประกาศ: avatar/โลโก้/QR = 2 MB, สลิป (`payments`, `plan-purchases`) = 10 MB → `StorageFileTooLargeError` (400) |
| B1 สิ่งที่เก็บ | นามสกุลและ `contentType` มาจากชนิดที่ตรวจได้ ไม่ใช่จาก client — repository รับชนิดที่ตรวจแล้วเป็นพารามิเตอร์ |
| B1 วางตรงไหน | domain service ล้วน (`storageFileGuard.service.ts`, ไม่มี dependency) เรียกใน `StorageUploadOrchestrator` ก่อน upload — ไม่เพิ่ม library |
| B2 วางตรงไหน | `headers()` ใน `next.config.mjs` (ครอบทุก response รวม dev, test ได้จาก config) ไม่ใช่ Caddy |
| B2 ชุด header | `Strict-Transport-Security: max-age=31536000` (ไม่ใส่ `includeSubDomains`/`preload` — ยังไม่รู้ว่า subdomain อื่นของโดเมนเป็น HTTPS ทั้งหมด), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` + `Content-Security-Policy: frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()` (ไม่แตะ web-share/clipboard) |
| B2 CSP เต็ม | **ไม่ทำรอบนี้** — ต้องไล่ origin ของ font (fontshare), รูปจาก Supabase, Vercel analytics, inline script ของ Next — ทำแยกเมื่อมีเวลาทดสอบ ใส่แค่ `frame-ancestors` |
| B3 | เพิ่มใน `envDto`: `PROFILE_PII_ENCRYPTION_KEY` (base64 ที่ถอดได้ 32 bytes พอดี) และ `DATABASE_URL` (ขึ้นต้น `postgres://`/`postgresql://` — ไม่ใช้ `z.url()` เพราะรหัสผ่านที่มี `@` ไม่ escape ทำให้ผิดพลาดได้) — ข้อความ error ไม่พิมพ์ค่า |

## แนวทางแก้ไข

### B1

- `server/storage/domain/services/storageFileGuard.service.ts` (ใหม่):
  ```ts
  export type DetectedImage = { mime: string; ext: string };
  export function detectImageType(head: Uint8Array): DetectedImage | null   // จาก magic bytes
  export const MAX_UPLOAD_BYTES_BY_FOLDER: Record<string, number>          // 2 MB / 10 MB ตาม folder
  export async function assertUploadableImage(file: File, folder: string): Promise<DetectedImage>
  ```
- `StorageUploadOrchestrator`: `const image = await assertUploadableImage(file, command.folder)` หลังตรวจ folder แล้วส่ง `image` ให้ repository
- `IStorageRepository.upload(file, bucket, folder, scopeId, image)` — `StorageSupabaseRepository` ใช้ `image.ext`/`image.mime` แทน `file.name`/`file.type`
  (รวม `mimeType` ใน `StorageEntity`)
- errors ใหม่ใน `server/storage/domain/errors/storage.error.ts` + ข้อความไทยใน `messages/`
- ค่าขนาดใน UI ใช้ค่าคงที่ร่วมไม่ได้ทันที (client component import จาก `server/storage/domain` ข้าม layer) — คงค่าใน UI ไว้ test คุมว่าตรงกัน (wiring)

### B2

- `next.config.mjs`: `async headers() { return [{source: '/:path*', headers: [...]}] }`

### B3

- `server/share/dto/env.dto.ts`: เพิ่ม 2 field ตามตาราง

## Tests

### Business rule tests

- **Rule A — server รับเฉพาะรูปภาพจริง** (`storageFileGuard.service.spec.ts`):
  `it.each(['jpeg','png','webp','gif','heic'])('accepts a real %s image')`,
  `it('rejects an HTML file even when the client calls it image/png')`, `it('rejects an SVG image')`, `it('rejects a PDF')`,
  `it('rejects an empty file')`
- **Rule B — จำกัดขนาดต่อชนิดการใช้งาน** — `it('rejects an avatar, logo or QR image over 2 MB')`, `it('accepts a slip up to 10 MB and rejects above')`
- **Rule C — ไฟล์ที่เก็บใช้ชนิดที่ตรวจได้ ไม่ใช่ที่ client อ้าง** — `storageUpload.orchestrator.spec.ts`:
  `it('stores the file with the detected extension and content type, ignoring the client name and type')`;
  `storage.supabase.repository` spec: `it('uploads with the given content type and extension')`
- **Rule D — ปฏิเสธก่อนแตะ storage** — `it('does not upload a rejected file')`
- **Rule E — security headers ครบทุก path** (`architecture/securityHeaders.spec.ts` อ่าน `next.config.mjs`):
  `it('sends HSTS, nosniff, frame denial, referrer policy and permissions policy on every path')`,
  `it('does not block Web Share or clipboard, which the app uses')`
- **Rule F — deploy ที่ env ผิดล้มตั้งแต่เริ่ม** (`env.schema.spec.ts`): `it('rejects a missing or wrong-length PII encryption key')`,
  `it('rejects a database URL that is not Postgres')`, `it('accepts a password containing @')`, `it('never prints the key in the error')`

### Wiring/plumbing tests

- ค่าขนาดใน 6 ฟอร์มของ UI เท่ากับ `MAX_UPLOAD_BYTES_BY_FOLDER` ของ folder ที่ฟอร์มนั้นใช้ (test อ่าน source ของฟอร์ม) —
  `architecture/storageUploadLimits.spec.ts` + ทุก folder ใน `ALLOWED_STORAGE_FOLDERS` ต้องมี limit

## Verification

1. `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm test:int`, `pnpm build` (ตรวจ env ตอน build), `pnpm test:e2e` (warm `pnpm dev`) — ไม่มี migration
2. `curl -sI http://localhost:3000/signin` เห็น header ครบ
3. Manual: อัปโหลดโลโก้/สลิปรูปปกติได้, ไฟล์ `.html` ที่เปลี่ยนชื่อเป็น `.png` ถูกปฏิเสธ, รูปเกิน 2 MB ที่โลโก้ถูกปฏิเสธ, แชร์ใบแจ้งหนี้ (Web Share) ยังทำงาน

## ผลการ implement

ทำตามแผน ต่างจากแผน 2 จุด:

- **B3:** แยก schema ออกเป็น `server/share/dto/env.schema.ts` — `env.dto.ts` เหลือแค่ `envSchema.parse(process.env)` เพราะ import `env.dto.ts`
  จะ parse `process.env` ทันที (test schema ไม่ได้ถ้าไม่แยก) — spec จึงชื่อ `env.schema.spec.ts` — key ต้องเป็นตัวอักษร base64 ล้วนด้วย
  (`Buffer.from(..., 'base64')` ข้ามตัวอักษรแปลกๆ เงียบๆ) และ `DATABASE_URL` ที่ยังมี `"` ครอบอยู่ (แบบที่ `make` เคยส่ง) ถูกปฏิเสธ
- **ข้อความ error:** `error.storage.*` เดิม (upload/delete/accessDenied) ไม่มีทั้ง key และข้อความไทย — เพิ่ม `messages/key/error/storage.ts` +
  `messages/locales/th/error/storage.ts` ครบทั้ง 5 code (รวม `fileTypeNotAllowed`, `fileTooLarge` ใหม่)

ไฟล์: `storageFileGuard.service.ts` (ใหม่), `storage.error.ts`, `storageUpload.orchestrator.ts`, `storage.repository.ts`,
`storage.supabase.repository.ts`, `next.config.mjs`, `env.schema.ts` (ใหม่), `env.dto.ts`, messages, `production-readiness-2026-10-03.md` (B1–B3 → ✅)

**TDD:** red ก่อนแก้ทุก rule — A/B (ไม่มี module), C/D ใน orchestrator (6 test fail: ยังไม่ส่ง `image` + ไม่ปฏิเสธไฟล์), C ใน repository
(path ลงท้าย `.html` ตามชื่อจาก client), E (ไม่มี header), F (ไม่มี module) → green — test ของ Rule E "ไม่ปิด web-share/clipboard" และ
wiring ของขนาดใน UI เขียวตั้งแต่แรก (เป็นตัวกันถอยหลัง ไม่ใช่ตัวจับ bug) — fixture เดิมของ orchestrator spec (`new File(['content'])`) เปลี่ยนเป็น
byte ของ PNG จริง

**ผล:** `tsc --noEmit` 0 error, `pnpm lint` 0 error (ไม่มี warning ในไฟล์ที่แก้), `pnpm test` 391 files / 2211 tests, `pnpm test:int` 39/39,
`pnpm build` ผ่าน (env ตรวจกับ `.env` จริง), `pnpm test:e2e` 13 passed, 1 skipped — `curl -sI /signin` ได้ header ครบทั้ง 6 ตัว

**ยังไม่ได้ทำ (manual):** อัปโหลดโลโก้/สลิปจริงผ่าน UI, ไฟล์ `.html` เปลี่ยนชื่อเป็น `.png` ถูกปฏิเสธพร้อมข้อความไทย, Web Share บนมือถือ —
และ secret `PRODUCTION_DOTENV` ต้องมี `PROFILE_PII_ENCRYPTION_KEY`/`DATABASE_URL` ที่ถูกต้อง ไม่งั้น build image ล้ม (ตั้งใจให้ล้ม)
