import {IStorageRepository} from "@/server/storage/domain/repositories/storage.repository";
import {IStorageObjectRepository} from "@/server/storage/domain/repositories/storageObject.repository";
import {StorageDeleteCommand} from "@/server/storage/applications/dto/storage.dto";
import {isPathInScope, resolveStorageScopeId} from "@/server/storage/domain/services/storageScope.service";
import {StorageAccessDeniedError} from "@/server/storage/domain/errors/storage.error";

// ใช้ผ่าน StoragePublicService เท่านั้น — domain ผู้เรียกตรวจกติกาของตัวเองก่อนลบ (tenant ลบเฉพาะสลิปที่ไม่มีใบอ้างถึง, billing แทนที่/ลบสลิป
// ค่าเช่า) ไม่มี server action ให้ client ลบตรง ดู docs/fix/storage/storage-action-permission.md
export class StorageDeleteOrchestrator {
    constructor(
        private readonly storageRepository: IStorageRepository,
        private readonly storageObjectRepository: IStorageObjectRepository,
    ) {}

    async execute(command: StorageDeleteCommand) {
        const scopeId = resolveStorageScopeId(command.bucket, command);
        // path ต้อง namespace ด้วย scopeId ของผู้เรียกเองที่ segment ที่ 2 พอดี (ดู StorageSupabaseRepository.upload())
        // — ป้องกันการลบไฟล์ข้าม workspace/user ด้วยการเดา path (cross-tenant IDOR) ดู
        // docs/fix/storage/storage-path-ownership.md
        if (!isPathInScope(command.path, scopeId)) {
            throw new StorageAccessDeniedError();
        }
        await this.storageRepository.delete(command.path, command.bucket);
        // ไฟล์ลบแล้ว — บันทึกต้องไม่ค้างให้ job เก็บกวาดเห็นเป็นไฟล์ค้าง (docs/fix/security/slip-upload-abuse.md)
        await this.storageObjectRepository.deleteByPath(command.path, command.bucket);
    }
}
