# แชร์บิลบนมือถือได้แค่ข้อความ ไม่มีรูป + ข้อความ "เปลี่ยนเบราว์เซอร์" ใน LINE

> **สถานะ: ✅ ข้อ 1 Implemented (2026-11-02) — รอ user ทดสอบซ้ำบน Galaxy A50s / เครื่องอื่นตาม matrix ด้านล่าง**
> ข้อ 2 (ข้อความ "เปลี่ยนเบราว์เซอร์") — ไม่แก้โค้ด รอ user ตรวจบนเครื่องว่าข้อความขึ้นจังหวะไหน
> Launch blocker (rule 4: core flow พัง) — เครื่องทดสอบ: Samsung Galaxy A50s (Android, 2019, CPU ช้า)

## บริบท/ปัญหา

### 1. แชร์บิลได้แค่ข้อความ

ปุ่ม "แชร์ใบแจ้งหนี้" (`InvoicePreviewDialog.tsx:135-141`) เรียก `handleShareInvoice`
(`BillingPageClient.tsx:333-385`) ซึ่งทำงานตามลำดับนี้**หลังกดปุ่ม**:

1. `await shareLibsRef.current` — โหลด `html-to-image`/`react-dom/client` (preload ไว้ตอนเปิด dialog แล้ว `:193-198`)
2. `createRoot(...).render(<TenantInvoice variant="image"/>)` + รอ `requestAnimationFrame` 2 รอบ (`:345-356`)
3. `await toBlob(target, {pixelRatio: 2, cacheBust: true, ...})` (`:357`) — clone DOM ทั้งใบ, inline style ทุก node,
   **fetch โลโก้ใหม่ทุกครั้ง** (`cacheBust` ต่อ `?timestamp` ท้าย signed URL ของ Supabase Storage เลยไม่โดน cache),
   วาดลง canvas ขนาด 2 เท่า แล้ว encode PNG
4. แล้วค่อยเรียก `navigator.canShare`/`navigator.share` (`:362-369`)

สาเหตุที่ trace ได้จากโค้ด (สมมติฐาน H1-H3 เกิดได้พร้อมกัน — จะยืนยันด้วยการวัดและเครื่องจริง):

- **H1 — สร้างรูปหลังกด แล้ว share() หลุดจาก user activation** — `navigator.share()` ต้องมี transient user
  activation (Chrome ~5 วินาที, Safari iOS เข้มกว่านั้น) งานข้อ 2-3 เป็นงาน CPU หนัก + network 1 รอบ ซึ่งบน A50s
  อาจเกินกรอบเวลา → `share()` reject ด้วย `NotAllowedError` → ตกไปที่ `catch` (`:377-380`) ขึ้น toast
  "ไม่สามารถแชร์ได้" (การ preload lib ที่ทำไว้แก้ได้แค่ข้อ 1 ไม่ได้แก้ข้อ 2-3 ซึ่งเป็นงานหลัก)
- **H2 — fallback เป็นข้อความเงียบๆ** — `:364-368` ถ้า `canShare({files})` เป็น false แต่มี `navigator.share`
  จะแชร์แค่ `{title, text}` **โดยตั้งใจ** (comment อ้าง in-app browser ของ LINE/Facebook) — นี่คืออาการ
  "แชร์ได้แค่ข้อความ" ตรงตัว ใน browser ที่รองรับ Web Share แต่ไม่รองรับไฟล์ (เช่น in-app browser บางตัว,
  Samsung Internet บางเวอร์ชัน)
- **H3 — ส่ง `text`/`title` ไปพร้อม `files`** — แอปปลายทางบางแอปบน Android รับ intent ที่มีทั้งข้อความและไฟล์
  แล้วเลือกหยิบแค่ข้อความ รูปจึงหาย ทั้งที่ `canShare` เป็น true (ต้องยืนยันบนเครื่องจริงกับ LINE)
- **โลโก้/QR ข้าม origin ทำ canvas เสีย? — ไม่น่าใช่สาเหตุ:** QR เป็น `QRCodeSVG` inline (same origin) ส่วนโลโก้
  เป็น signed URL ของ Supabase Storage (`workSpaceProfileRead.orchestrator.ts:28`) มี `crossOrigin="anonymous"`
  (`TenantInvoice.tsx:44`) และ `html-to-image` fetch แล้ว inline เป็น data URL ก่อนวาด ถ้า fetch พังรูปโลโก้
  จะหายไปจากภาพแต่ไม่ทำ canvas tainted — CSP ของแอปมีแค่ `frame-ancestors 'none'` (`next.config.mjs:30`) ไม่บล็อก
  fetch — จะตรวจใน Network tab ตอนวัดผลอีกครั้ง
- **path ดาวน์โหลด** (`:370-376`) ใช้ `<a download href="blob:...">` ซึ่ง in-app WebView (LINE บน Android)
  มักไม่รองรับ — เกี่ยวกับข้อ 2 ด้านล่าง

### 2. ข้อความ "เปลี่ยนเบราว์เซอร์" ตอนเปิดจากลิงก์ใน LINE

**ไม่ได้มาจากโค้ดของเรา:**

- ไม่มีโค้ดตรวจ user agent/in-app browser และไม่มีข้อความแนวนี้ในแอปเลย (grep `in-app|webview|Line/|
  openExternalBrowser|เบราว์เซอร์อื่น` ไม่พบ ยกเว้น comment ใน `BillingPageClient.tsx:365`)
- login เป็น email/password ผ่าน server ล้วน — **ไม่มี OAuth** (ไม่มี `signInWithOAuth`) จึงไม่ใช่ Google ที่บล็อก
  embedded webview (`disallowed_useragent`)
- ไม่มี captcha (Turnstile/reCAPTCHA) และ CSP ไม่เกี่ยว

**ผู้ต้องสงสัยที่เหลือ (ต้องมีภาพหน้าจอ + ข้อความจริง + จังหวะที่ขึ้น เพื่อชี้ขาด):**

1. **LINE เอง ตอนกดแชร์/ดาวน์โหลด** — ใน LINE บน Android ที่ไม่มี `navigator.share` โค้ดเราเข้า path ดาวน์โหลด blob
   (`:370-376`) ซึ่ง WebView ของ LINE จัดการไม่ได้ แล้ว LINE ให้เปิดใน browser อื่น — ถ้าข้อความขึ้น**ตอนกดแชร์**
   น่าจะเป็นข้อนี้
2. **Cloudflare** หน้า `dorm.codenormal.com` — ถ้าเปิด Bot Fight Mode/challenge ไว้ หน้า challenge อาจไม่ผ่านใน
   WebView — ถ้าขึ้น**ตอนเปิดลิงก์ทันที** ก่อนเห็นหน้า login ให้ตรวจข้อนี้
3. **Prompt ของระบบ/browser** (เช่น "Open in Chrome"/Samsung) — ไม่ใช่ข้อความ block

**`?openExternalBrowser=1`:** เป็น query parameter ที่ LINE ระบุไว้ในเอกสาร — URL ที่กดจากแชท LINE ซึ่งมี
`openExternalBrowser=1` จะเปิดใน browser ปกติของเครื่องแทน in-app browser (ใช้ได้ทั้ง iOS/Android ต้องต่อด้วย `&`
ถ้า URL มี query อยู่แล้ว) — ยืนยันบนเครื่องจริงใน matrix ด้านล่าง

**จุดที่เราสร้างลิงก์เข้าแอป (ทั้งหมดใช้ `NEXT_PUBLIC_BASE_URL`):**

| ลิงก์ | ที่มา | ส่งทาง |
|---|---|---|
| `/reset-password/<token>` (ลืมรหัสผ่าน) | `server/share/email/domain/services/email.service.ts:21` | อีเมล |
| `/reset-password/<token>` (เชิญผู้ใช้ — ตั้งรหัสผ่าน) | `email.service.ts:47` | อีเมล (เจ้าของหอมักก๊อปไปส่งใน LINE) |
| `/workspaces` (ถูกเพิ่มเป็นสมาชิก) | `server/notification/applications/member-added/memberAdded.handler.ts:43` | อีเมล |
| `/settings/plan`, `/settings/plan/orders/<id>` | `plan-purchase-reviewed/planPurchaseReviewed.handler.ts:38,57` | อีเมล |
| `/settings/plan` (ใกล้หมดอายุ) | `tenant-expiry-reminder/tenantExpiryReminder.handler.ts:40` | อีเมล |
| `/admin/plan-purchases?status=PENDING` (admin) | `plan-purchase-submitted/planPurchaseSubmitted.handler.ts:37` | อีเมล |
| ยืนยันอีเมลตอนสมัคร | template "Confirm email" ใน Supabase dashboard (ไม่อยู่ใน repo) | อีเมล |
| landing → แอป | ไม่อยู่ใน repo นี้ | เว็บ |
| `{{payment_link}}`/`{{portal_link}}` | `server/share/email/email-templates/billing.ts`, `billing-notification.html` — **ไม่มีที่ไหนเรียกใช้** | — |

ไม่มีลิงก์ไหนที่เราส่งผ่าน LINE ตรงๆ (ไม่มี LINE channel ใน `server/notification/infrastructure/channels/`) —
ลิงก์ไปถึง LINE ได้ก็ต่อเมื่อผู้ใช้ก๊อปไปวาง หรือมาจากลิงก์ใน rich menu/landing — **ข้อ 2 รอ user ตัดสินใจก่อนแก้**

## แนวทางแก้ไข

### ผลวัด (desktop Chrome, CPU throttling 6x, viewport 412×869, workspace "E2E Billing" — ไม่มีโลโก้)

| | ก่อนแก้ | หลังแก้ |
|---|---|---|
| กด → `navigator.share()` | 980–1412 ms | 1–2 ms |
| `navigator.userActivation.isActive` ตอนเรียก share | true | true |
| ส่ง `text` ไปกับไฟล์ | ใช่ | ไม่ |
| เปิด dialog → ปุ่มแชร์พร้อม (รวม fetch preview จาก DB dev) | — | 4273–4706 ms |

- ก่อนแก้ desktop 6x ยังอยู่ในกรอบ 5 วินาที — **timing (H1) อย่างเดียวอธิบายอาการไม่ได้**: ถ้า activation หมดจริง `share()` จะ reject
  `NotAllowedError` แล้วขึ้น toast error ไม่ใช่แชร์ข้อความ — อาการ "ได้แค่ข้อความ" บน A50s จึงชี้ไปที่ H2 (`canShare({files})` เป็น false
  → แชร์ข้อความ) หรือ H3 (แอปปลายทางหยิบแค่ข้อความ) — การแก้ครอบคลุมทั้ง 3 ข้อ
- iPhone 12 Pro + Safari แชร์รูปได้ก่อนแก้อยู่แล้ว (user ทดสอบ)
- ตัววัดเป็น spec ชั่วคราว (ลบแล้ว ไม่ commit) — mock `canShare`/`share` แล้วบันทึกเวลาจาก `pointerdown` ถึงการเรียก `share()`

### Frontend — ข้อ 1 (สิ่งที่ implement จริง)

> ดีไซน์ที่เปลี่ยนจากแผนเดิมหลัง user approve: (1) **ไม่มีปุ่ม "ดาวน์โหลดรูป"** และไม่สั่งดาวน์โหลดไฟล์ตรงเลย — in-app browser ของ LINE
> จัดการดาวน์โหลดไม่ได้ มุมมองบันทึกรูปมีแค่รูป + "กดค้างเพื่อบันทึกรูป" (2) **ไม่ refetch โลโก้ทุกครั้ง** — ตัด `cacheBust` แล้ว fetch โลโก้
> ครั้งเดียวต่อการโหลดหน้าเป็น data URL (3) รูปในมุมมองบันทึกรูปเป็น data URL ไม่ใช่ `blob:` (บันทึกได้แน่นอนกว่าใน WebView) จึงไม่ต้อง
> `revokeObjectURL` (4) ข้อความใหม่เขียนเป็นภาษาไทยตรงใน component ตามที่ `InvoicePreviewDialog` ใช้อยู่เดิม ไม่ได้เพิ่ม `MessageKeyMap`

- `components/invoiceShareImage.tsx` — `buildInvoiceShareImage(source)` (render `TenantInvoice variant="image"` นอกจอ → `toBlob` ไม่มี
  `cacheBust` → `{file: invoice-<room>.png, dataUrl}` และลบ container เสมอ), `loadLogoDataUrl` (cache ต่อ URL ใน module, fetch พัง →
  ไม่มีโลโก้), `startFileShare(file, onRefused)` (sync: `canShare({files})` false → คืน false; true → `share({files})` อย่างเดียว,
  reject ที่ไม่ใช่ `AbortError` → `onRefused`)
- `components/useInvoiceShareImage.ts` — เตรียมรูปเมื่อได้ `source` (memo ใน `BillingPageClient` จาก `previewRoom`/invoice/cyclePeriod/
  workspace/paymentMethods, null ถ้าบิลแชร์ไม่ได้), ทิ้งผลของ source เก่า, `retry()`
- `BillingPageClient.tsx` — ลบ `shareLibsRef`/`isSharing`/handler async เดิม (รวม branch แชร์ข้อความและดาวน์โหลด blob) →
  `handleShareInvoice` เรียก `startFileShare` ทันที ถ้าแชร์ไม่ได้/ถูกปฏิเสธเปิด `isSaveImageOpen`
- `InvoicePreviewDialog.tsx` — prop `shareImageStatus`/`saveImageUrl`/`onRetryShareImage` แทน `isSharing`: "กำลังเตรียมรูป..." (disabled),
  "สร้างรูปไม่สำเร็จ ลองใหม่", และมุมมองรูป + "กดค้างเพื่อบันทึกรูป"

### แผนเดิม (ก่อน implement)

1. **วัดผล baseline ก่อนแก้** — Chrome DevTools, viewport มือถือ, CPU throttling 6x: วัดเวลาตั้งแต่กดจนถึง
   `share()` (render + `toBlob`) ด้วย `performance.now()` ชั่วคราว (ไม่ commit) และดู Network ว่าโลโก้ fetch ผ่าน
2. **แยกการสร้างรูปเป็น helper** `components/invoiceShareImage.ts` (ใน billing components):
   `renderInvoiceImageFile({invoice, cyclePeriod, workSpace, paymentMethods, roomNumber}): Promise<File>` —
   ย้ายโค้ด render + `toBlob` จาก `handleShareInvoice` มาทั้งก้อน คืน `File` (`image/png`, ชื่อ
   `invoice-<roomNumber>.png`)
3. **สร้างรูปตอนเปิด dialog** — `useEffect` บน `previewRoom` (+ invoice/workspaceProfile/paymentMethods): ถ้าบิล
   แชร์ได้ (`isSharableInvoiceStatus`) ให้เริ่มสร้างทันที เก็บ state
   `shareImage: {status: 'preparing' | 'ready' | 'error', file?, objectUrl?}` — ทิ้งผลลัพธ์ที่ค้าง (ใช้ token ต่อรอบ)
   เมื่อสลับห้อง/ปิด dialog และ `URL.revokeObjectURL` ตอนปิด
4. **กดปุ่มแล้ว `share()` ทันที ไม่มี `await` คั่น:**
   ```ts
   const handleShareInvoice = () => {
       const file = shareImage.file;
       if (!file) return; // ปุ่ม disabled อยู่แล้วระหว่างเตรียมรูป
       if (navigator.canShare?.({files: [file]})) {
           navigator.share({files: [file]})            // ★ ไฟล์อย่างเดียว ไม่ส่ง text/title (H3)
               .catch(err => {
                   if (err.name === 'AbortError') return;    // ผู้ใช้ยกเลิกเอง
                   setShowSaveImage(true);                    // NotAllowedError ฯลฯ → ให้บันทึกรูปแทน
               });
           return;
       }
       setShowSaveImage(true);                              // ★ ไม่ fallback เป็นข้อความเด็ดขาด (H2)
   };
   ```
5. **ไม่รองรับแชร์ไฟล์ → แสดงรูปให้บันทึก** — ใน `InvoicePreviewDialog` เพิ่มมุมมอง "บันทึกรูป": แสดง
   `<img src={objectUrl}>` + ข้อความ "กดค้างเพื่อบันทึกรูป" + ปุ่ม "ดาวน์โหลดรูป" (`<a download>`) — ลบ branch
   แชร์ข้อความ (`:364-368`) ทิ้ง
6. **ปุ่มแชร์** ระหว่างเตรียมรูปแสดง "กำลังเตรียมรูป..." และ disabled, ถ้าสร้างรูปไม่สำเร็จแสดงปุ่ม "ลองใหม่"
7. ข้อความใหม่ใส่ `MessageKeyMap` + i18n ตาม convention

### ข้อ 2 — ไม่แก้โค้ด (user ตัดสินใจ 2026-11-02)

- ลิงก์ที่จะเติม `openExternalBrowser=1` คือลิงก์ที่ user ตั้งเองใน LINE OA (rich menu, greeting message) — ไม่ใช่ลิงก์ที่โค้ดสร้าง
- user จะแจ้งว่าข้อความ "เปลี่ยนเบราว์เซอร์" ขึ้นจังหวะไหนหลังตรวจบนเครื่อง

ข้อเสนอเดิม (ก่อน user ตัดสินใจ):

- ขอภาพหน้าจอข้อความ + บอกว่าขึ้นตอนเปิดลิงก์ หรือตอนกดแชร์ แล้วค่อยเสนอทางแก้
- ถ้าเป็นข้อ 1 (LINE ตอนดาวน์โหลด) การแก้ข้อ 1 ด้านบนช่วยไปส่วนหนึ่งแล้ว (มี "กดค้างเพื่อบันทึกรูป") — เพิ่มได้คือ
  ใน LINE ให้มีลิงก์ "เปิดในเบราว์เซอร์" ไปหน้าปัจจุบันพร้อม `openExternalBrowser=1`
- ถ้าจะเติม `openExternalBrowser=1` ให้ลิงก์ในตารางด้านบน ทำครั้งเดียวที่ helper สร้าง URL กลาง (param นี้ไม่มีผลนอก
  LINE) — รอ user เลือกว่าเอาลิงก์ไหน

## Tests

### Business rule tests

- **Rule A — รูปพร้อมก่อนกด:** สร้างรูปตอนเปิด dialog ไม่ใช่ตอนกด
  `it('prepares the invoice image when the preview dialog opens, before the share tap')`
  `it('disables the share button while the image is being prepared')`
- **Rule B — share() อยู่ใน user gesture:** กดแล้วเรียก `navigator.share` แบบ synchronous ใน click handler ด้วย
  `File` ที่เตรียมไว้ (`image/png`, `invoice-<room>.png`)
  `it('calls navigator.share synchronously from the tap with the prepared PNG file')`
- **Rule C — แชร์รูปอย่างเดียว:** payload มีแค่ `files` ไม่มี `text`/`title`
  `it('shares only the image file so receiving apps cannot drop it in favour of text')`
- **Rule D — ห้าม fallback เป็นข้อความ และห้ามดาวน์โหลดตรง:** `canShare({files})` false → ไม่เรียก `navigator.share` เลย แสดงรูป +
  "กดค้างเพื่อบันทึกรูป" (ไม่มีปุ่มดาวน์โหลด)
  `it('never shares text-only when file sharing is unsupported — shows the save-image view instead')`
- **Rule E — share ถูกปฏิเสธ → ให้บันทึกรูป:** `NotAllowedError` → มุมมองบันทึกรูป, `AbortError` → ไม่ทำอะไร
  `it('falls back to the save-image view when the browser refuses the share')`
  `it('does nothing when the user cancels the share sheet')`
- **Rule F — แชร์ได้เฉพาะบิลที่เผยแพร่แล้ว (เดิม, `rate-change-flow.md` Rule F):** บิล DRAFT ไม่สร้างรูป
  `it('does not prepare a share image for a draft invoice')`
- **Rule G — รูปตรงห้อง:** สลับห้องระหว่างสร้าง ผลของห้องเก่าถูกทิ้ง
  `it('discards an image prepared for a previously opened room')`

### Wiring/plumbing tests

- `renderInvoiceImageFile` คืน `File` type/name ถูก และ unmount/ลบ container เสมอ (รวมกรณี `toBlob` คืน null → throw)
- ไม่ส่ง `cacheBust` ให้ `html-to-image` และ fetch โลโก้ครั้งเดียวต่อการโหลดหน้า

ไฟล์ spec ที่ implement จริง:
- `BillingPageClient.spec.tsx` — Rule A, B + C, D (ไม่เรียก share และไม่คลิก `<a>` ดาวน์โหลด), E (`NotAllowedError`), F
- `useInvoiceShareImage.spec.tsx` — Rule A (preparing → ready), Rule G, error → retry
- `invoiceShareImage.spec.tsx` — Rule C, D, E ระดับ `startFileShare` + wiring: File type/name, ไม่มี `cacheBust`, ลบ container
  (รวม `toBlob` คืน null), fetch โลโก้ครั้งเดียวต่อ URL และวาดจาก data URL, fetch โลโก้พังยังได้รูป
- `InvoicePreviewDialog.spec.tsx` — ปุ่ม preparing/ready/retry, มุมมองรูป + "กดค้างเพื่อบันทึกรูป" ไม่มีลิงก์ดาวน์โหลด

## Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build` (คืน `next-env.d.ts`)
- `pnpm test:e2e` สำหรับ billing (แตะ UI)
- วัดผลบน desktop Chrome (CPU 6x + viewport มือถือ): เวลาสร้างรูปก่อน/หลังแก้ และเวลาจากกดจนถึง `share()` หลังแก้ (ควรเกือบ 0)
- **บนเครื่องจริง (user ทดสอบ — Claude ทดสอบบนเครื่องจริงไม่ได้):**

| Browser | ที่คาดหวังหลังแก้ | ผลจริง |
|---|---|---|
| iPhone Safari | share sheet พร้อมรูป | |
| iPhone 12 Pro Safari (ก่อนแก้) | — | แชร์รูปได้ |
| Galaxy A50s — LINE in-app + Firefox (ก่อนแก้) | — | แชร์ได้แค่ข้อความ (ยืนยัน H2: ทั้งสองแชร์ไฟล์ไม่ได้ → เข้า branch แชร์ข้อความ) |
| Firefox Android (A50s) | มุมมองบันทึกรูป (กดค้าง → Save image) | |
| Android Chrome (A50s) | share sheet พร้อมรูป, LINE ได้รูป | |
| Samsung Internet (A50s) | share sheet พร้อมรูป หรือมุมมองบันทึกรูป | |
| LINE in-app (iOS) | share sheet พร้อมรูป หรือมุมมองบันทึกรูป | |
| LINE in-app (Android) | มุมมองบันทึกรูป (กดค้าง) | |
| ลิงก์ใน LINE + `?openExternalBrowser=1` | เปิดใน browser ปกติ | |

---

## ส่วนเพิ่ม: แชร์บน PC (เมาส์) — คัดลอกรูป/ดาวน์โหลดรูป

> **สถานะ: ✅ Implemented (2026-11-02) — รอ user ทดสอบ Safari บน Mac / Windows / Firefox และ Galaxy A50s**
>
> ตรวจใน Chromium จริง (Playwright, `pointer: fine` = true): ไม่มีปุ่มแชร์, คัดลอกแล้ว clipboard มี `image/png` 166 KB + toast ขึ้น,
> ดาวน์โหลดได้ไฟล์ `invoice-E2E-B1.png` (spec ชั่วคราว ลบแล้ว) — **Safari บน Mac ยังไม่ได้ทดสอบ** (Claude เปิด Safari จริงไม่ได้)

### บริบท/ปัญหา

- บน PC โค้ดใช้ path เดียวกับมือถือ: Chrome/Edge บน Windows เปิด Windows share panel ซึ่งผู้ใช้ไทยงงและ**ไม่มี LINE** ให้เลือก ส่วน
  browser ที่แชร์ไฟล์ไม่ได้ (Firefox, Chrome บน Linux) แสดงมุมมอง "กดค้างเพื่อบันทึกรูป" ซึ่งใช้กับเมาส์ไม่ได้
- เจ้าของหอบน PC ต้องการวางรูปลงแชท LINE PC/Facebook — คัดลอกแล้ว Ctrl+V ตรงที่สุด

### แนวทางแก้ไข (Frontend)

- **แยก PC ด้วย `matchMedia('(pointer: fine)')`** (ไม่ใช่ user agent) — hook `useShareEnvironment()` คืน `{isDesktop, isMac}`
  (`isMac` จาก `navigator.userAgent` ใช้เลือก `⌘+V`/`Ctrl+V`) ฝั่ง server/ไม่มี `matchMedia` = มือถือ (พฤติกรรมเดิม)
- **PC (`pointer: fine`)** — ไม่มีปุ่มแชร์ แสดง:
    - ปุ่มหลัก **"คัดลอกรูป"** → `navigator.clipboard.write([new ClipboardItem({'image/png': file})])` ด้วยรูปที่เตรียมไว้ตอนเปิด
      dialog เรียกทันทีใน click (Safari บน Mac บังคับให้ `clipboard.write` อยู่ใน user gesture เหมือน `share()`)
    - ปุ่มรอง **"ดาวน์โหลดรูป"** → `<a download="invoice-<room>.png">` จาก objectURL (ดาวน์โหลดตรงได้บน PC — ข้อห้ามเดิมเป็นของ
      in-app browser บนมือถือ)
    - ใต้ปุ่ม: "คัดลอกแล้วไปวางในแชท LINE ด้วย Ctrl+V" (Mac: ⌘+V)
    - คัดลอกสำเร็จ → toast "คัดลอกรูปแล้ว ไปที่แชท LINE แล้วกด Ctrl+V เพื่อวาง" (Mac: ⌘+V)
    - คัดลอกไม่สำเร็จ (ไม่มี `ClipboardItem`/`clipboard.write` หรือ reject) → ข้อความไทยใต้ปุ่ม "คัดลอกรูปไม่ได้ในเบราว์เซอร์นี้
      กด "ดาวน์โหลดรูป" แล้วแนบรูปในแชท LINE แทน" ปุ่มดาวน์โหลดยังอยู่และกดได้
    - ระหว่างเตรียมรูปทั้งสองปุ่ม disabled ("กำลังเตรียมรูป...") สร้างรูปพังแสดงปุ่ม "ลองใหม่" เหมือนมือถือ
- **มือถือไม่เปลี่ยน** — ปุ่มแชร์ปุ่มเดียว (ป้ายเดิม "แชร์ใบแจ้งหนี้") + มุมมองบันทึกรูปเมื่อแชร์ไฟล์ไม่ได้
- `invoiceShareImage.tsx` เพิ่ม `copyImageToClipboard(file)` (sync จนถึง `clipboard.write`, ไม่รองรับ → Promise reject) และ
  `downloadImageFile(file)`; `InvoicePreviewDialog` รับ `desktopShare: {pasteShortcut, isCopyFailed, onCopy, onDownload} | null`

### Tests

**Business rule tests**

- **Rule H — PC ไม่มีปุ่มแชร์:** `it('shows copy and download instead of the share button on a mouse device')`,
  `it('never calls navigator.share on a mouse device')`
- **Rule I — คัดลอกด้วยรูปที่เตรียมไว้ ภายใน click:** `it('copies the prepared PNG to the clipboard synchronously from the click')`
- **Rule J — บอกวิธีวาง:** `it('tells the owner to paste with Ctrl+V after copying')`, `it('uses ⌘+V on a Mac')`
- **Rule K — คัดลอกไม่ได้ต้องบอกชัด และยังดาวน์โหลดได้:** `it('shows a Thai message and keeps download when copying fails')`,
  `it('treats a browser without ClipboardItem as unable to copy')`
- **Rule L — ดาวน์โหลดรูปที่เตรียมไว้:** `it('downloads the prepared image as invoice-<room>.png')`
- **Rule M — มือถือไม่เปลี่ยน:** `it('keeps the single share button on a touch device')`

**Wiring/plumbing tests**

- `useShareEnvironment` อ่าน `(pointer: fine)` และ Mac จาก user agent, ไม่มี `matchMedia` → มือถือ

ไฟล์ spec ที่ implement จริง: `useShareEnvironment.spec.ts`, `invoiceShareImage.spec.tsx` (`copyImageToClipboard` Rule I/K,
`downloadImageFile` Rule L), `InvoicePreviewDialog.spec.tsx` (Rule H/J/K/M + disabled ระหว่างเตรียม), `BillingPageClient.spec.tsx`
(Rule H, I + J, J Mac, K, L ทั้ง flow) — ข้อความคัดลอกไม่สำเร็จแสดงใต้ปุ่ม (`role="alert"`) ไม่ใช่ toast เพื่อให้อยู่ค้างคู่กับปุ่มดาวน์โหลด
- ปุ่มคัดลอก/ดาวน์โหลด disabled ระหว่างเตรียมรูป

### Verification

- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`, `pnpm test:e2e` (billing)
- **Manual (user):** Safari บน Mac (คัดลอก → วางใน LINE Mac ด้วย ⌘+V), Chrome/Edge บน Windows (Ctrl+V ใน LINE PC), Firefox บน PC
  (คัดลอกหรือข้อความแจ้ง + ดาวน์โหลด), Galaxy A50s (ยังเป็นปุ่มแชร์เหมือนเดิม)
