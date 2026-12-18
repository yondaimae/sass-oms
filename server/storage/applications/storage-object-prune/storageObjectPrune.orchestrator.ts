import {IStorageObjectRepository} from "@/server/storage/domain/repositories/storageObject.repository";
import {STORAGE_OBJECT_RETENTION_DAYS} from "@/server/storage/domain/services/storageUploadLimit.service";
import {PLATFORM_SLIP_BUCKET} from "@/server/share/constants/storageBuckets";

export interface StorageObjectPruneCommand {
    now: Date;
}

// bucket ที่มี job เก็บกวาดไฟล์ค้าง (tenant: สลิปค่าแผน) — บันทึกของไฟล์ค้างต้องอยู่จนกว่า job จะลบไฟล์พร้อมบันทึก
const CLEANED_UP_BUCKETS: readonly string[] = [PLATFORM_SLIP_BUCKET];

// A6 — job รายวันลบบันทึกที่หมดหน้าที่ (เกิน window ของ rate limit แล้ว) ไม่แตะตัวไฟล์ ดู docs/fix/security/slip-upload-abuse.md
export class StorageObjectPruneOrchestrator {
    constructor(private readonly repository: IStorageObjectRepository) {
    }

    async execute(command: StorageObjectPruneCommand): Promise<{ deleted: number }> {
        const cutoff = new Date(command.now.getTime() - STORAGE_OBJECT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
        return {deleted: await this.repository.deleteBefore(cutoff, CLEANED_UP_BUCKETS)};
    }
}
