import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {StorageSupabaseRepository} from "@/server/storage/infrastructure/supabase/storage.supabase.repository";
import {StorageObjectPrismaRepository} from "@/server/storage/infrastructure/prisma/storageObject.prisma.repository";
import {StorageUploadOrchestrator} from "@/server/storage/applications/storage-upload/storageUpload.orchestrator";
import {StorageUploadUseCase} from "@/server/storage/applications/storage-upload/storageUpload.usecase";
import {StorageObjectPruneOrchestrator} from "@/server/storage/applications/storage-object-prune/storageObjectPrune.orchestrator";
import {StorageObjectPruneUseCase} from "@/server/storage/applications/storage-object-prune/storageObjectPrune.usecase";

export const storageContainer = () => {
    const logger = new WinstonLogger();
    const storageRepository = new StorageSupabaseRepository();
    const storageObjectRepository = new StorageObjectPrismaRepository(prisma);

    const storageUploadOrchestrator = new StorageUploadOrchestrator(storageRepository, storageObjectRepository);
    const storageUploadUseCase = new StorageUploadUseCase(storageUploadOrchestrator, logger);

    // job รายวัน (cron upload-cleanup) — ดู docs/fix/security/slip-upload-abuse.md
    const storageObjectPruneUseCase = new StorageObjectPruneUseCase(new StorageObjectPruneOrchestrator(storageObjectRepository), logger);

    return {
        storageUploadUseCase,
        storageObjectPruneUseCase,
    };
};
