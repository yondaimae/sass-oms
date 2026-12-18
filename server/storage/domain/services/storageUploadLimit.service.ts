import {AVATAR_BUCKET, PLATFORM_SLIP_BUCKET, SLIP_BUCKET, WORKSPACE_BUCKET} from "@/server/share/constants/storageBuckets";

// A6 — จำกัดจำนวนอัปโหลดต่อผู้ใช้ต่อ bucket ใน 1 ชั่วโมง กันยิงอัปโหลดวนจน storage เต็ม ดู docs/fix/security/slip-upload-abuse.md
export const UPLOAD_LIMIT_WINDOW_MINUTES = 60;

export const MAX_UPLOADS_PER_WINDOW_BY_BUCKET: Record<string, number> = {
    // สลิปค่าแผน — ใบค้างได้ทีละใบ แนบได้ครั้งเดียวจนกว่าจะถูกตีกลับ
    [PLATFORM_SLIP_BUCKET]: 10,
    // สลิปค่าเช่า — เจ้าของอาจยืนยันการชำระทั้งตึก (100+ ห้อง) ในรอบเดียว
    [SLIP_BUCKET]: 300,
    [WORKSPACE_BUCKET]: 20,
    [AVATAR_BUCKET]: 20,
};

// เก็บแถว StorageObject นานกว่า window ของ rate limit — แถวของไฟล์ค้างใน bucket ที่มี job เก็บกวาดไม่ถูกลบตามอายุ (job ลบพร้อมไฟล์)
export const STORAGE_OBJECT_RETENTION_DAYS = 7;

export function isUploadLimitReached(bucket: string, recentUploads: number): boolean {
    const max = MAX_UPLOADS_PER_WINDOW_BY_BUCKET[bucket];
    return max === undefined || recentUploads >= max;
}
