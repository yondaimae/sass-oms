import {IStorageObjectRepository} from "@/server/storage/domain/repositories/storageObject.repository";
import {IStorageRepository} from "@/server/storage/domain/repositories/storage.repository";

export interface StorageUnclaimedPurgeCommand {
    bucket: string;
    paths: string[];
}

// A6 — ลบไฟล์ค้าง: ลบบันทึกที่ยังไม่ถูก claim ก่อน (statement เดียว) แล้วลบเฉพาะไฟล์ของบันทึกที่ลบได้จริง — ไฟล์ที่ถูก claim แทรกเข้ามา
// หลังจาก list ไม่ถูกลบ — ลบไฟล์ไม่สำเร็จ = ไฟล์ค้างโดยไม่มีบันทึก (ไม่ใช่หลักฐานหาย) ดู docs/fix/security/slip-upload-abuse.md
export class StorageUnclaimedPurgeOrchestrator {
    constructor(
        private readonly storageObjectRepository: IStorageObjectRepository,
        private readonly storageRepository: IStorageRepository,
    ) {
    }

    async execute(command: StorageUnclaimedPurgeCommand): Promise<{ deleted: number }> {
        if (command.paths.length === 0) return {deleted: 0};
        const removed = await this.storageObjectRepository.deleteUnclaimed(command.bucket, command.paths);
        if (removed.length > 0) await this.storageRepository.deleteMany(removed, command.bucket);
        return {deleted: removed.length};
    }
}
