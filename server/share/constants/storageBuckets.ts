// bucket สำหรับสลิปที่ tenant จ่ายค่าแผนให้ platform — S2b ลบ bucket 'slips' (สลิปค่าเช่าของหอ) แล้ว
// แถวซื้อแผนเก่าของ Dorm ที่ slipBucket = 'slips' ไม่มีในฐาน Bakery (baseline ใหม่) — docs/feature/bakery/S2b-schema-baseline-seed.md
// user ต้องสร้าง bucket นี้ใน Supabase เอง (private) — ดู docs/feature/tenant/plan-purchase-admin-confirmation.md
export const PLATFORM_SLIP_BUCKET = 'platFormSlip';

// โฟลเดอร์ใน bucket — path ที่ StorageSupabaseRepository.upload สร้างคือ `${folder}/${workSpaceId}/<ไฟล์>`
export const PLAN_PURCHASE_SLIP_FOLDER = 'plan-purchases';

// bucket/folder ของแต่ละ feature — server เป็นคนกำหนดเสมอ ไม่รับจาก client (ดู
// docs/fix/storage/storage-path-ownership.md) ทั้ง frontend (ตอนอัปโหลด) และ backend (ตอนตรวจ path/สร้าง signed URL)
// ต้องใช้ค่าชุดเดียวกันนี้
export const AVATAR_BUCKET = 'avatars';
export const AVATAR_FOLDER = 'avatars'; // scope ด้วย actorId (profile.id) ไม่ใช่ workSpaceId

export const WORKSPACE_BUCKET = 'workspace';
export const WORKSPACE_LOGO_FOLDER = 'logos';
export const PAYMENT_METHOD_QR_FOLDER = 'payment-method';

// bucket ที่ระบบยอมรับจริง — ใช้ทั้ง validate input ของ upload/delete และ guard ตอนสร้าง signed URL
export const ALLOWED_STORAGE_BUCKETS = [AVATAR_BUCKET, WORKSPACE_BUCKET, PLATFORM_SLIP_BUCKET] as const;

// folder ที่แต่ละ bucket ยอมรับตอนอัปโหลด — exact match เท่านั้น (ห้ามมี `/` หรือ `..` เพราะ folder วางหน้า scopeId
// ใน path) ดู docs/fix/storage/storage-upload-folder-allow-list.md
export const ALLOWED_STORAGE_FOLDERS: Record<(typeof ALLOWED_STORAGE_BUCKETS)[number], readonly string[]> = {
    [AVATAR_BUCKET]: [AVATAR_FOLDER],
    [WORKSPACE_BUCKET]: [WORKSPACE_LOGO_FOLDER, PAYMENT_METHOD_QR_FOLDER],
    [PLATFORM_SLIP_BUCKET]: [PLAN_PURCHASE_SLIP_FOLDER],
};
