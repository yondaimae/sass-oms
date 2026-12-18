import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {ITransactionClient, prisma} from "@/server/share/libs/prisma";
import {UtilitySettingPrismaRepository} from "@/server/billing/infrastructure/prisma/utilitySetting.prisma.repository";
import {
    UtilitySettingCreateOrchestrator
} from "@/server/billing/applications/utility-setting-create/utilitySettingCreate.orchestrator";
import {
    UtilitySettingCreateUseCase
} from "@/server/billing/applications/utility-setting-create/utilitySettingCreate.usecase";
import {
    UtilitySettingListOrchestrator
} from "@/server/billing/applications/utility-setting-list/utilitySettingList.orchestrator";
import {
    UtilitySettingListUseCase
} from "@/server/billing/applications/utility-setting-list/utilitySettingList.usecase";
import {
    UtilitySettingUpdateOrchestrator
} from "@/server/billing/applications/utility-setting-update/utilitySettingUpdate.orchestrator";
import {
    UtilitySettingUpdateUseCase
} from "@/server/billing/applications/utility-setting-update/utilitySettingUpdate.usecase";
import {
    UtilityRateChangePreviewReadOrchestrator
} from "@/server/billing/applications/utility-rate-change-preview-read/utilityRateChangePreviewRead.orchestrator";
import {
    UtilityRateChangePreviewReadUseCase
} from "@/server/billing/applications/utility-rate-change-preview-read/utilityRateChangePreviewRead.usecase";
import {InvoicePrismaRepository} from "@/server/billing/infrastructure/prisma/invoice.prisma.repository";
import {PrismaUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/prisma-unit-of-work.factory";
import {meterReadingPublicService} from "@/server/meter/di/meterReadingPublic.container";
import {
    UtilitySettingDeleteOrchestrator
} from "@/server/billing/applications/utility-setting-delete/utilitySettingDelete.orchestrator";
import {
    UtilitySettingDeleteUseCase
} from "@/server/billing/applications/utility-setting-delete/utilitySettingDelete.usecase";

export const utilitySettingContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const utilitySettingPrismaRepository = new UtilitySettingPrismaRepository(prisma);
    // Application Layer
    const utilitySettingCreateOrchestrator = new UtilitySettingCreateOrchestrator(utilitySettingPrismaRepository);
    const utilitySettingCreateUseCase = new UtilitySettingCreateUseCase(utilitySettingCreateOrchestrator, logger);
    const utilitySettingListOrchestrator = new UtilitySettingListOrchestrator(utilitySettingPrismaRepository);
    const utilitySettingListUseCase = new UtilitySettingListUseCase(utilitySettingListOrchestrator, logger);
    // อัตรา + คิดราคาเลขมิเตอร์ใหม่ใน tx เดียว — meterReadingPublicService(tx) ผูก MeterReading write กับ tx ของ billing
    // ดู docs/fix/billing/rate-change-flow.md Rule A
    const utilitySettingUpdateOrchestratorFactory = (tx: ITransactionClient) => new UtilitySettingUpdateOrchestrator(
        new UtilitySettingPrismaRepository(tx),
        new InvoicePrismaRepository(tx),
        meterReadingPublicService(tx),
    );
    const utilitySettingUpdateUseCase = new UtilitySettingUpdateUseCase(new PrismaUnitOfWorkFactory(prisma), utilitySettingUpdateOrchestratorFactory, logger);
    const utilityRateChangePreviewReadUseCase = new UtilityRateChangePreviewReadUseCase(
        new UtilityRateChangePreviewReadOrchestrator(new InvoicePrismaRepository(prisma), meterReadingPublicService()),
        logger,
    );
    const utilitySettingDeleteOrchestrator = new UtilitySettingDeleteOrchestrator(utilitySettingPrismaRepository);
    const utilitySettingDeleteUseCase = new UtilitySettingDeleteUseCase(utilitySettingDeleteOrchestrator, logger);
    // Return
    return {
        utilitySettingCreateUseCase,
        utilitySettingListUseCase,
        utilitySettingUpdateUseCase,
        utilitySettingDeleteUseCase,
        utilityRateChangePreviewReadUseCase,
    }
}
