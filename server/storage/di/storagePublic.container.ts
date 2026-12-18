import {prisma} from "@/server/share/libs/prisma";
import {StorageSupabaseRepository} from "@/server/storage/infrastructure/supabase/storage.supabase.repository";
import {StorageObjectPrismaRepository} from "@/server/storage/infrastructure/prisma/storageObject.prisma.repository";
import {
    StorageCreateSignedUrlOrchestrator
} from "@/server/storage/applications/storage-create-signed-url/storageCreateSignedUrl.orchestrator";
import {
    StorageCreateSignedUrlUseCase
} from "@/server/storage/applications/storage-create-signed-url/storageCreateSignedUrl.usecase";
import {
    StorageCreateSignedUrlsOrchestrator
} from "@/server/storage/applications/storage-create-signed-urls/storageCreateSignedUrls.orchestrator";
import {
    StorageCreateSignedUrlsUseCase
} from "@/server/storage/applications/storage-create-signed-urls/storageCreateSignedUrls.usecase";
import {StorageDeleteOrchestrator} from "@/server/storage/applications/storage-delete/storageDelete.orchestrator";
import {StorageDeleteUseCase} from "@/server/storage/applications/storage-delete/storageDelete.usecase";
import {StorageObjectFindOrchestrator} from "@/server/storage/applications/storage-object-find/storageObjectFind.orchestrator";
import {StorageObjectFindUseCase} from "@/server/storage/applications/storage-object-find/storageObjectFind.usecase";
import {StorageObjectClaimOrchestrator} from "@/server/storage/applications/storage-object-claim/storageObjectClaim.orchestrator";
import {StorageObjectClaimUseCase} from "@/server/storage/applications/storage-object-claim/storageObjectClaim.usecase";
import {StorageUnclaimedListOrchestrator} from "@/server/storage/applications/storage-unclaimed-list/storageUnclaimedList.orchestrator";
import {StorageUnclaimedListUseCase} from "@/server/storage/applications/storage-unclaimed-list/storageUnclaimedList.usecase";
import {StorageUnclaimedPurgeOrchestrator} from "@/server/storage/applications/storage-unclaimed-purge/storageUnclaimedPurge.orchestrator";
import {StorageUnclaimedPurgeUseCase} from "@/server/storage/applications/storage-unclaimed-purge/storageUnclaimedPurge.usecase";
import {StoragePublicService} from "@/server/storage/infrastructure/services/storagePublic.service";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";

export const storagePublicService = () => {
    const logger = new WinstonLogger();
    const storageRepository = new StorageSupabaseRepository();
    const storageObjectRepository = new StorageObjectPrismaRepository(prisma);

    const storageCreateSignedUrlUseCase = new StorageCreateSignedUrlUseCase(
        new StorageCreateSignedUrlOrchestrator(storageRepository),
        logger,
    );
    const storageCreateSignedUrlsUseCase = new StorageCreateSignedUrlsUseCase(
        new StorageCreateSignedUrlsOrchestrator(storageRepository),
        logger,
    );
    // ไม่ส่ง EVIDENCE_BUCKETS — domain ผู้เรียกลบสลิปตามกติกาของตัวเอง ดู docs/fix/security/api-hardening.md
    const storageDeleteUseCase = new StorageDeleteUseCase(
        new StorageDeleteOrchestrator(storageRepository, storageObjectRepository),
        logger,
    );
    // A5/A6 — docs/fix/security/slip-upload-abuse.md
    const storageObjectFindUseCase = new StorageObjectFindUseCase(new StorageObjectFindOrchestrator(storageObjectRepository), logger);
    const storageObjectClaimUseCase = new StorageObjectClaimUseCase(new StorageObjectClaimOrchestrator(storageObjectRepository), logger);
    const storageUnclaimedListUseCase = new StorageUnclaimedListUseCase(new StorageUnclaimedListOrchestrator(storageObjectRepository), logger);
    const storageUnclaimedPurgeUseCase = new StorageUnclaimedPurgeUseCase(
        new StorageUnclaimedPurgeOrchestrator(storageObjectRepository, storageRepository),
        logger,
    );

    return new StoragePublicService(
        storageCreateSignedUrlUseCase, storageCreateSignedUrlsUseCase, storageDeleteUseCase,
        storageObjectFindUseCase, storageObjectClaimUseCase, storageUnclaimedListUseCase, storageUnclaimedPurgeUseCase,
    );
};
