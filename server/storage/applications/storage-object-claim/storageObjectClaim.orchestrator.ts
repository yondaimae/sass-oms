import {IStorageObjectRepository} from "@/server/storage/domain/repositories/storageObject.repository";

export interface StorageObjectClaimCommand {
    path: string;
    bucket: string;
    now: Date;
}

// A6 — domain ผู้ใช้ไฟล์ยืนยันว่าใช้แล้ว (เช่น แนบสลิปเข้าใบสั่งซื้อ) → job เก็บกวาดไม่แตะ ดู docs/fix/security/slip-upload-abuse.md
export class StorageObjectClaimOrchestrator {
    constructor(private readonly repository: IStorageObjectRepository) {
    }

    execute(command: StorageObjectClaimCommand): Promise<boolean> {
        return this.repository.claim(command.path, command.bucket, command.now);
    }
}
