import {isOwnedStoragePath} from "@/server/share/libs/storagePath";
import {SLIP_FOLDER} from "@/server/share/constants/storageBuckets";

// สลิปค่าเช่าต้องเป็นไฟล์ที่ workspace นี้อัปโหลดเอง (`payments/<workSpaceId>/...`) — ใช้ทั้งตอนบันทึก (Rule B) และ
// ตอนสร้าง signed URL (Rule E) ดู docs/fix/storage/storage-path-ownership.md
export function isOwnedSlipPath(slipPath: string, workSpaceId: string): boolean {
    return isOwnedStoragePath(slipPath, SLIP_FOLDER, workSpaceId);
}
