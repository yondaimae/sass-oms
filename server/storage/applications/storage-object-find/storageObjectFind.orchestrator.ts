import {IStorageObjectRepository} from "@/server/storage/domain/repositories/storageObject.repository";

export interface StorageObjectFindCommand {
    path: string;
    bucket: string;
}

export interface StorageObjectFindResult {
    sha256: string;
    scopeId: string;
    claimedAt: Date | null;
}

// A5 — SHA-256/scope ของไฟล์ที่อัปโหลดผ่าน server ให้ domain อื่น (ไม่คืนผู้อัปโหลด) ดู docs/fix/security/slip-upload-abuse.md
export class StorageObjectFindOrchestrator {
    constructor(private readonly repository: IStorageObjectRepository) {
    }

    async execute(command: StorageObjectFindCommand): Promise<StorageObjectFindResult | null> {
        const object = await this.repository.findByPath(command.path, command.bucket);
        return object ? {sha256: object.sha256, scopeId: object.scopeId, claimedAt: object.claimedAt} : null;
    }
}
