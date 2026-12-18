import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {BillingConfigPrismaRepository} from "@/server/billing/infrastructure/prisma/billingConfig.prisma.repository";
import {SlipPrismaRepository} from "@/server/billing/infrastructure/prisma/slip.prisma.repository";
import {prisma} from "@/server/share/libs/prisma";
import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {meterReadingPublicService} from "@/server/meter/di/meterReadingPublic.container";
import {storagePublicService} from "@/server/storage/di/storagePublic.container";
import {BillingCycleOrchestrator} from "@/server/billing/applications/billing-cycle/billingCycle.orchestrator";
import {BillingCycleUseCase} from "@/server/billing/applications/billing-cycle/billingCycle.usecase";
import {BillingPeriodCalculationService} from "@/server/billing/domain/services/billingPeriod.service";
import {
    BillingCycleListOrchestrator
} from "@/server/billing/applications/billing-cycle-list/billingCycleList.orchestrator";
import {BillingCycleListUseCase} from "@/server/billing/applications/billing-cycle-list/billingCycleList.usecase";
import {
    BillingCycleDetailOrchestrator
} from "@/server/billing/applications/billing-cycle-detail/billingCycleDetail.orchestrator";
import {BillingCycleDetailUseCase} from "@/server/billing/applications/billing-cycle-detail/billingCycleDetail.usecase";
import {
    BillingCycleDeleteOrchestrator
} from "@/server/billing/applications/billing-cycle-delete/billingCycleDelete.orchestrator";
import {BillingCycleDeleteUseCase} from "@/server/billing/applications/billing-cycle-delete/billingCycleDelete.usecase";
import {
    BillingCyclePublishOrchestrator
} from "@/server/billing/applications/billing-cycle-publish/billingCyclePublish.orchestrator";
import {
    BillingCyclePublishUseCase
} from "@/server/billing/applications/billing-cycle-publish/billingCyclePublish.usecase";
import {
    BillingCycleFindByPeriodOrchestrator
} from "@/server/billing/applications/billing-cycle-find-by-period/billingCycleFindByPeriod.orchestrator";
import {
    BillingCycleFindByPeriodUseCase
} from "@/server/billing/applications/billing-cycle-find-by-period/billingCycleFindByPeriod.usecase";
import {
    BillingCycleMarkPaidOrchestrator
} from "@/server/billing/applications/billing-cycle-mark-paid/billingCycleMarkPaid.orchestrator";
import {
    BillingCycleMarkPaidUseCase
} from "@/server/billing/applications/billing-cycle-mark-paid/billingCycleMarkPaid.usecase";
import {
    BillingCyclePeriodPreviewOrchestrator
} from "@/server/billing/applications/billing-cycle-period-preview/billingCyclePeriodPreview.orchestrator";
import {
    BillingCyclePeriodPreviewUseCase
} from "@/server/billing/applications/billing-cycle-period-preview/billingCyclePeriodPreview.usecase";
import {invoiceStaleDraftCheck} from "@/server/billing/di/invoiceStaleDraftCheck.container";
import {
    BillingCycleStaleDraftReadOrchestrator
} from "@/server/billing/applications/billing-cycle-stale-draft-read/billingCycleStaleDraftRead.orchestrator";
import {
    BillingCycleStaleDraftReadUseCase
} from "@/server/billing/applications/billing-cycle-stale-draft-read/billingCycleStaleDraftRead.usecase";

export const billingContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const billingCyclePrismaRepository = new BillingCyclePrismaRepository(prisma);
    const billingConfigPrismaRepository = new BillingConfigPrismaRepository(prisma);
    const slipPrismaRepository = new SlipPrismaRepository(prisma);
    const roomRepository = roomPublicService();
    const meterReadingRepository = meterReadingPublicService();
    const slipStorageRepository = storagePublicService();
    // Domain Services
    const billingPeriodCalculationService = new BillingPeriodCalculationService();
    // Application Layer
    const billingCycleListOrchestrator = new BillingCycleListOrchestrator(billingCyclePrismaRepository);
    const billingCycleListUseCase = new BillingCycleListUseCase(billingCycleListOrchestrator, logger);
    const billingCycleDetailOrchestrator = new BillingCycleDetailOrchestrator(billingCyclePrismaRepository);
    const billingCycleDetailUseCase = new BillingCycleDetailUseCase(billingCycleDetailOrchestrator, logger);
    const billingCycleDeleteOrchestrator = new BillingCycleDeleteOrchestrator(billingCyclePrismaRepository);
    const billingCycleDeleteUseCase = new BillingCycleDeleteUseCase(billingCycleDeleteOrchestrator, logger);
    const billingCyclePublishOrchestrator = new BillingCyclePublishOrchestrator(billingCyclePrismaRepository, invoiceStaleDraftCheck());
    const billingCyclePublishUseCase = new BillingCyclePublishUseCase(billingCyclePublishOrchestrator, logger);
    const billingCycleFindByPeriodOrchestrator = new BillingCycleFindByPeriodOrchestrator(billingCyclePrismaRepository);
    const billingCycleFindByPeriodUseCase = new BillingCycleFindByPeriodUseCase(billingCycleFindByPeriodOrchestrator, logger);
    const billingCycleMarkPaidOrchestrator = new BillingCycleMarkPaidOrchestrator(billingCyclePrismaRepository);
    const billingCycleMarkPaidUseCase = new BillingCycleMarkPaidUseCase(billingCycleMarkPaidOrchestrator, logger);
    const billingCycleOrchestrator = new BillingCycleOrchestrator(billingCyclePrismaRepository, roomRepository, meterReadingRepository, slipPrismaRepository, slipStorageRepository);
    const billingCycleUseCase = new BillingCycleUseCase(billingCycleOrchestrator, logger);
    const billingCyclePeriodPreviewOrchestrator = new BillingCyclePeriodPreviewOrchestrator(
        billingCyclePrismaRepository,
        billingConfigPrismaRepository,
        billingPeriodCalculationService,
    );
    const billingCyclePeriodPreviewUseCase = new BillingCyclePeriodPreviewUseCase(billingCyclePeriodPreviewOrchestrator, logger);
    const staleDraftCheck = invoiceStaleDraftCheck();
    const billingCycleStaleDraftReadUseCase = new BillingCycleStaleDraftReadUseCase(new BillingCycleStaleDraftReadOrchestrator(staleDraftCheck), logger);
    // Return
    return {
        billingCycleStaleDraftReadUseCase,
        billingCycleListUseCase,
        billingCycleDetailUseCase,
        billingCycleDeleteUseCase,
        billingCyclePublishUseCase,
        billingCycleFindByPeriodUseCase,
        billingCycleMarkPaidUseCase,
        billingCycleUseCase,
        billingCyclePeriodPreviewUseCase,
    };
};
