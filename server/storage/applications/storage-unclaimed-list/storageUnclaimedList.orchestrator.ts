import {IStorageObjectRepository} from "@/server/storage/domain/repositories/storageObject.repository";

export interface StorageUnclaimedListCommand {
    bucket: string;
    before: Date;
    limit: number;
}

// A6 — ไฟล์ที่ยังไม่มี domain ไหนยืนยันว่าใช้ อัปโหลดก่อน before (เก่าสุดก่อน) ดู docs/fix/security/slip-upload-abuse.md
export class StorageUnclaimedListOrchestrator {
    constructor(private readonly repository: IStorageObjectRepository) {
    }

    execute(command: StorageUnclaimedListCommand): Promise<string[]> {
        return this.repository.listUnclaimedBefore(command.bucket, command.before, command.limit);
    }
}
