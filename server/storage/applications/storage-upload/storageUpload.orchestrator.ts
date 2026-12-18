import {createHash} from "crypto";
import {IStorageRepository} from "@/server/storage/domain/repositories/storage.repository";
import {IStorageObjectRepository} from "@/server/storage/domain/repositories/storageObject.repository";
import {StorageUploadCommand} from "@/server/storage/applications/dto/storage.dto";
import {StorageAccessDeniedError, StorageUploadError, StorageUploadRateLimitedError} from "@/server/storage/domain/errors/storage.error";
import {assertAllowedFolder, resolveStorageScopeId} from "@/server/storage/domain/services/storageScope.service";
import {assertUploadableImage} from "@/server/storage/domain/services/storageFileGuard.service";
import {isUploadLimitReached, UPLOAD_LIMIT_WINDOW_MINUTES} from "@/server/storage/domain/services/storageUploadLimit.service";

export class StorageUploadOrchestrator {
    constructor(
        private readonly storageRepository: IStorageRepository,
        private readonly storageObjectRepository: IStorageObjectRepository,
        private readonly now: () => Date = () => new Date(),
    ) {
    }

    async execute(command: StorageUploadCommand) {
        const file = command.file as File;
        // folder วางหน้า scopeId ใน path — ต้องเป็นค่าที่ server รู้จักของ bucket นี้เท่านั้น ดู
        // docs/fix/storage/storage-upload-folder-allow-list.md
        assertAllowedFolder(command.bucket, command.folder);
        const scopeId = resolveStorageScopeId(command.bucket, command);
        // ชนิด/ขนาดตรวจจาก byte จริงก่อนแตะ storage — นามสกุลและ contentType ที่เก็บมาจากผลตรวจ ไม่ใช่จาก client ดู
        // docs/fix/security/b1-b3-hardening.md
        const image = await assertUploadableImage(file, command.folder);

        // A6 — จำกัดจำนวนอัปโหลดต่อผู้ใช้ต่อ bucket (นับจากบันทึก StorageObject) ดู docs/fix/security/slip-upload-abuse.md
        if (!command.actorId) throw new StorageAccessDeniedError();
        const since = new Date(this.now().getTime() - UPLOAD_LIMIT_WINDOW_MINUTES * 60 * 1000);
        const recentUploads = await this.storageObjectRepository.countByActorSince(command.actorId, command.bucket, since);
        if (isUploadLimitReached(command.bucket, recentUploads)) throw new StorageUploadRateLimitedError();

        // A5 — SHA-256 จาก byte จริง ให้ domain อื่นเทียบไฟล์ซ้ำ (เช่น สลิปเดียวกันแนบหลายใบ)
        const sha256 = createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex');
        const storage = await this.storageRepository.upload(file, command.bucket, command.folder, scopeId, image);
        if (!storage) throw new StorageUploadError();

        try {
            await this.storageObjectRepository.record({
                path: storage.path, bucket: command.bucket, scopeId, actorId: command.actorId,
                sha256, size: file.size, mimeType: image.mime,
            });
        } catch (error) {
            // ไฟล์ที่ไม่มีบันทึกนับ limit/เก็บกวาด/เทียบซ้ำไม่ได้ — ลบทิ้ง (ลบไม่สำเร็จไม่กลบ error เดิม)
            try {
                await this.storageRepository.delete(storage.path, command.bucket);
            } catch {
                // ลบไม่สำเร็จ — คง error เดิมไว้
            }
            throw error;
        }
        return storage.toJSON();
    }
}
