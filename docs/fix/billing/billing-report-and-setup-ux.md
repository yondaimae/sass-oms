# UX: ตั้งค่าครบแล้วไป Dashboard, ขยาย/ย่อรายงานบิล, ตัดตัวกรองเดือนใน dialog ดูบิล

> **สถานะ:** ✅ Implemented (2026-10-26) — `pnpm lint`, `tsc --noEmit`, `pnpm test`, `pnpm build`, `pnpm test:e2e` (27 passed, 1 skipped) ผ่าน — ดู "สิ่งที่ต่างจากแผน"
> ท้ายไฟล์

## บริบท/ปัญหา

### 1. ตั้งค่าครบทุกขั้นแล้วไม่ถูกพาไป Dashboard
- `app/(dashboard)/layout.tsx:118` สลับ chrome จาก `OnboardingShell` → `DashboardShell` เมื่อ `isOnboardingComplete(checklist)` แต่ไม่มีการ
  navigate — ผู้ใช้ค้างอยู่หน้า settings ขั้นสุดท้ายที่ทำ (ขั้นไหนเป็นขั้นสุดท้ายก็ได้ทั้ง 6 ขั้น ไม่มีปุ่ม "เสร็จสิ้น" ให้ผูก)
- `server/tenant/infrastructure/actions/workSpaceProfileUpdate.action.ts:16-17` ไม่ `updateTag('onboarding-checklist:<id>')` ต่างจาก action
  ของอีก 5 ขั้น (payment method, common expense, utility, billing config, rooms) — checklist cache
  (`server/billing/infrastructure/cache/cachedOnboardingChecklist.reader.ts`, safety net 300s) ค้างค่าเก่า ถ้า "ข้อมูลหอพัก" เป็นขั้นสุดท้าย
  ผู้ใช้จะติดหน้า onboarding นานสุด 5 นาที

### 2. `/billing/report` ไม่มีขยาย/ย่อทั้งหมด และ PDF พิมพ์ห้องที่พับอยู่ไม่ครบ
- การ์ดห้องเป็น Accordion (`app/(dashboard)/(protected)/billing/report/page.tsx`, state `openRooms`) — `AccordionContent` unmount ตอนพับ
  แก้ด้วย CSS ตอนพิมพ์ไม่ได้
- ปุ่ม PDF เรียก `exportReportToPdf()` = `window.print()` ตรงๆ (`components/billingReport.export.ts:101`) → ห้องที่พับไว้พิมพ์ออกมาแค่หัวการ์ด

### 3. Dialog ดูบิลใน `/billing` มีตัวกรองเดือน/ปีของตัวเอง
- `InvoicePreviewDialog.tsx:51-68` มี `Select` เดือน + `Input` ปี ผูก state `previewMonth/previewYear` แยกจากตัวกรองหลักของหน้า
  (`BillingPageClient.tsx:101-102`)
- แต่ `meterRecords`/`utilitySettings` ที่ส่งเข้า dialog (`BillingPageClient.tsx:686-687`) เป็นของเดือนที่หน้าเลือกอยู่ → เปลี่ยนเดือนใน dialog
  ได้บิลเดือนหนึ่งคู่กับรายละเอียดมิเตอร์อีกเดือน และรูปที่แชร์ (`BillingPageClient.tsx:333-350`) ใช้เดือนของ dialog ซึ่งอาจไม่ตรงกับหน้า
- Dialog แก้ไขบิล (`EditInvoiceDialog.tsx`) ไม่มีตัวกรองเดือน (Select ที่มีคือประเภท ส่วนลด/ส่วนเพิ่ม) — ไม่ต้องแก้

## แนวทางแก้ไข

### 1. Setup → Dashboard
- **`components/settings/onboarding-complete-redirect.tsx`** (client) — `OnboardingCompleteRedirect({isSetupComplete})`: จำค่าก่อนหน้าใน `useRef`
  เมื่อเปลี่ยนจาก `false` → `true` เท่านั้น: `toast.success('ตั้งค่าหอพักครบแล้ว พร้อมใช้งาน')` + `router.replace('/')`; render `null`
- `app/(dashboard)/layout.tsx` — วางไว้ตำแหน่งเดียวกัน (ถัดจาก `WorkspaceTabGuard`) ในทั้งสอง branch เพื่อให้ React คง instance (และ ref) ข้ามการสลับ chrome
- `workSpaceProfileUpdate.action.ts` — เพิ่ม `updateTag(\`onboarding-checklist:${workSpaceId}\`)`

### 2. รายงานบิล
- ปุ่ม **ขยายทั้งหมด** / **ย่อทั้งหมด** ข้าง CSV/PDF (`print:hidden` อยู่ใน toolbar เดิมแล้ว) → `setOpenRooms(allRoomKeys)` / `setOpenRooms([])`
- PDF: `handlePrintAll` — เก็บ `openRooms` เดิม, `setOpenRooms(allRoomKeys)`, set state `isPrintingAll` → effect รอ 250ms (เหมือน single-room print)
  แล้ว `exportReportToPdf()`; `afterprint` คืน `openRooms` เดิมและ reset `isPrintingAll`
- Ctrl+P ของ browser ยังไม่ขยายอัตโนมัติ (browser พิมพ์ทันที) — path ที่รองรับคือปุ่ม PDF

### 3. Dialog ดูบิล
- `InvoicePreviewDialog` — ลบ `Select`/`Input` + props `onMonthChange/onYearChange`; แสดง label อ่านอย่างเดียว `รอบบิล <เดือน> <ปี>`
- `BillingPageClient` — ลบ state `previewMonth/previewYear` ใช้ `cycleMonth/cycleYear` ของหน้าตรงๆ (preview fetch, share, capture)

## Tests

### Business rule tests (UX rules)
- **Rule A — ไป Dashboard เฉพาะตอนตั้งค่าเพิ่งครบ** (`onboarding-complete-redirect.spec.tsx`)
  - `it('redirects to the dashboard when setup turns complete')`
  - `it('does not redirect when setup was already complete on load')`
  - `it('does not redirect while setup is still incomplete')`
- **Rule B — บันทึกข้อมูลหอพักต้องล้าง checklist cache** (`workSpaceProfileUpdate.action.spec.ts`)
  - `it('invalidates the onboarding checklist so finishing setup on this step is seen at once')`
- **Rule C — PDF พิมพ์ทุกห้องแบบขยาย แล้วคืนสถานะเดิม** (`page.spec.tsx` ของ report)
  - `it('expands every room before printing the PDF')`
  - `it('restores the previously open rooms after printing')`
  - `it('expands and collapses all rooms with the toolbar buttons')`
- **Rule D — dialog ดูบิลแสดงเดือนของหน้าแบบอ่านอย่างเดียว** (`InvoicePreviewDialog.spec.tsx`)
  - `it('shows the billing month as a read-only label')`
  - `it('has no month or year inputs')`

### Wiring/plumbing tests
- `BillingPageClient.spec.tsx` เดิมยังผ่าน (preview ใช้เดือนของหน้า)

## Verification
- `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build`, `pnpm test:e2e` (แตะ UI)
- Manual: workspace ใหม่ทำขั้นสุดท้าย (ลองทั้ง "ห้องพัก" และ "ข้อมูลหอพัก") → toast + ไปหน้า Dashboard; รายงานบิล ขยาย/ย่อทั้งหมด, PDF ทุกห้องขยาย
  และหลังปิด print dialog การ์ดกลับเป็นเหมือนเดิม; dialog ดูบิลแสดงเดือนตามตัวกรองหน้า

## สิ่งที่ต่างจากแผน

- `app/(dashboard)/layout.spec.tsx` mock `OnboardingCompleteRedirect` (ตัวจริงต้องมี app router) และเพิ่ม wiring test 2 ข้อว่า layout ส่ง
  `isSetupComplete` เป็น `false` ใน onboarding และ `true` ใน dashboard
- ปุ่ม "ขยายทั้งหมด" disable เมื่อไม่มีห้อง, "ย่อทั้งหมด" disable เมื่อไม่มีการ์ดเปิด, ปุ่ม PDF disable ระหว่างรอพิมพ์ (กันกดซ้ำ)
