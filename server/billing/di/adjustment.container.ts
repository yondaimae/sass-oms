import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AdjustmentPrismaRepository} from "@/server/billing/infrastructure/prisma/adjustment.prisma.repository";
import {prisma} from "@/server/share/libs/prisma";
import {AdjustmentDeleteUseCase} from "@/server/billing/applications/adjustment-delete/adjustmentDelete.usecase";
import {
    AdjustmentCreateOrchestrator
} from "@/server/billing/applications/adjustment-create/adjustmentCreate.orchestrator";
import {AdjustmentCreateUseCase} from "@/server/billing/applications/adjustment-create/adjustmentCreate.usecase";
import {AdjustmentListOrchestrator} from "@/server/billing/applications/adjustment-list/adjustmentList.orchestrator";
import {AdjustmentListUseCase} from "@/server/billing/applications/adjustment-list/adjustmentList.usecase";
import {
    AdjustmentUpdateOrchestrator
} from "@/server/billing/applications/adjustment-update/adjustmentUpdate.orchestrator";
import {AdjustmentUpdateUseCase} from "@/server/billing/applications/adjustment-update/adjustmentUpdate.usecase";
import {
    AdjustmentDeleteOrchestrator
} from "@/server/billing/applications/adjustment-delete/adjustmentDelete.orchestrator";
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {AdjustmentEditableGuardService} from "@/server/billing/domain/services/adjustmentEditableGuard.service";

export const adjustmentContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const adjustmentPrismaRepository = new AdjustmentPrismaRepository(prisma);
    const billingCycleRepo = new BillingCyclePrismaRepository(prisma);
    const roomRepository = roomPublicService(); // implements IRoomRepository (ของ billing) — phase 5b
    // Domain Services
    const adjustmentEditableGuard = new AdjustmentEditableGuardService(billingCycleRepo);
    // Application Layer
    const adjustmentCreateOrchestrator = new AdjustmentCreateOrchestrator(adjustmentPrismaRepository, adjustmentEditableGuard, roomRepository);
    const adjustmentCreateUseCase = new AdjustmentCreateUseCase(adjustmentCreateOrchestrator, logger);
    const adjustmentListOrchestrator = new AdjustmentListOrchestrator(adjustmentPrismaRepository, adjustmentEditableGuard, roomRepository);
    const adjustmentListUseCase = new AdjustmentListUseCase(adjustmentListOrchestrator, logger);
    const adjustmentUpdateOrchestrator = new AdjustmentUpdateOrchestrator(adjustmentPrismaRepository, adjustmentEditableGuard, roomRepository);
    const adjustmentUpdateUseCase = new AdjustmentUpdateUseCase(adjustmentUpdateOrchestrator, logger);
    const adjustmentDeleteOrchestrator = new AdjustmentDeleteOrchestrator(adjustmentPrismaRepository, adjustmentEditableGuard);
    const adjustmentDeleteUseCase = new AdjustmentDeleteUseCase(adjustmentDeleteOrchestrator, logger);
    // Return
    return {
        adjustmentCreateUseCase,
        adjustmentListUseCase,
        adjustmentUpdateUseCase,
        adjustmentDeleteUseCase,
    }
};
