import {IPaymentMethodStorageRepository} from "@/server/billing/domain/contracts/paymentMethodStorage.repository";
import {ISlipStorageRepository} from "@/server/billing/domain/contracts/slipStorage.repository";
import {IStorageRepository as ITenantStorageRepository} from "@/server/tenant/domain/contracts/storage.repository";
import {IStorageRepository as IUsersStorageRepository} from "@/server/users/domain/contracts/storage.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {
    StorageCreateSignedUrlUseCase
} from "@/server/storage/applications/storage-create-signed-url/storageCreateSignedUrl.usecase";
import {
    StorageCreateSignedUrlsUseCase
} from "@/server/storage/applications/storage-create-signed-urls/storageCreateSignedUrls.usecase";
import {StorageDeleteUseCase} from "@/server/storage/applications/storage-delete/storageDelete.usecase";
import {StorageObjectFindUseCase} from "@/server/storage/applications/storage-object-find/storageObjectFind.usecase";
import {StorageObjectClaimUseCase} from "@/server/storage/applications/storage-object-claim/storageObjectClaim.usecase";
import {StorageUnclaimedListUseCase} from "@/server/storage/applications/storage-unclaimed-list/storageUnclaimedList.usecase";
import {StorageUnclaimedPurgeUseCase} from "@/server/storage/applications/storage-unclaimed-purge/storageUnclaimedPurge.usecase";

export class StoragePublicService implements IPaymentMethodStorageRepository, ISlipStorageRepository, ITenantStorageRepository,
    IUsersStorageRepository {
    constructor(
        private readonly storageCreateSignedUrlUseCase: StorageCreateSignedUrlUseCase,
        private readonly storageCreateSignedUrlsUseCase: StorageCreateSignedUrlsUseCase,
        private readonly storageDeleteUseCase: StorageDeleteUseCase,
        private readonly storageObjectFindUseCase: StorageObjectFindUseCase,
        private readonly storageObjectClaimUseCase: StorageObjectClaimUseCase,
        private readonly storageUnclaimedListUseCase: StorageUnclaimedListUseCase,
        private readonly storageUnclaimedPurgeUseCase: StorageUnclaimedPurgeUseCase,
    ) {
    }

    createSignedUrl(path: string, bucket: string, expiresIn: number) {
        const {traceId, audit} = getAuditContext();
        return this.storageCreateSignedUrlUseCase.handle({path, bucket, expiresIn}, traceId, audit);
    }

    createSignedUrls(paths: string[], bucket: string, expiresIn: number) {
        const {traceId, audit} = getAuditContext();
        return this.storageCreateSignedUrlsUseCase.handle({paths, bucket, expiresIn}, traceId, audit);
    }

    delete(path: string, bucket: string) {
        const {traceId, audit} = getAuditContext();
        // ส่งทั้ง workSpaceId และ actorId — bucket avatars scope ด้วย actorId ส่วน bucket อื่น scope ด้วย workSpaceId
        return this.storageDeleteUseCase.handle(
            {path, bucket, workSpaceId: audit?.workSpaceId, actorId: audit?.actorId},
            traceId,
            audit,
        );
    }

    // A5/A6 — บันทึกไฟล์ที่อัปโหลดผ่าน server ดู docs/fix/security/slip-upload-abuse.md
    findUploadedObject(path: string, bucket: string) {
        const {traceId, audit} = getAuditContext();
        return this.storageObjectFindUseCase.handle({path, bucket}, traceId, audit);
    }

    claimUpload(path: string, bucket: string, now: Date) {
        const {traceId, audit} = getAuditContext();
        return this.storageObjectClaimUseCase.handle({path, bucket, now}, traceId, audit);
    }

    listUnclaimedUploads(bucket: string, before: Date, limit: number) {
        const {traceId, audit} = getAuditContext();
        return this.storageUnclaimedListUseCase.handle({bucket, before, limit}, traceId, audit);
    }

    purgeUnclaimedUploads(bucket: string, paths: string[]) {
        const {traceId, audit} = getAuditContext();
        return this.storageUnclaimedPurgeUseCase.handle({bucket, paths}, traceId, audit);
    }
}
