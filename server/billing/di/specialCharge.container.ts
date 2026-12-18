import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {SpecialChargePrismaRepository} from "@/server/billing/infrastructure/prisma/specialCharge.prisma.repository";
import {
    SpecialChargeCreateOrchestrator
} from "@/server/billing/applications/special-charge-create/specialChargeCreate.orchestrator";
import {
    SpecialChargeCreateUseCase
} from "@/server/billing/applications/special-charge-create/specialChargeCreate.usecase";
import {
    SpecialChargeListOrchestrator
} from "@/server/billing/applications/special-charge-list/specialChargeList.orchestrator";
import {SpecialChargeListUseCase} from "@/server/billing/applications/special-charge-list/specialChargeList.usecase";
import {
    SpecialChargeUpdateOrchestrator
} from "@/server/billing/applications/special-charge-update/specialChargeUpdate.orchestrator";
import {
    SpecialChargeUpdateUseCase
} from "@/server/billing/applications/special-charge-update/specialChargeUpdate.usecase";
import {
    SpecialChargeDeleteOrchestrator
} from "@/server/billing/applications/special-charge-delete/specialChargeDelete.orchestrator";
import {
    SpecialChargeDeleteUseCase
} from "@/server/billing/applications/special-charge-delete/specialChargeDelete.usecase";
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {SpecialChargeEditableGuardService} from "@/server/billing/domain/services/specialChargeEditableGuard.service";

export const specialChargeContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const specialChargePrismaRepository = new SpecialChargePrismaRepository(prisma);
    const billingCycleRepo = new BillingCyclePrismaRepository(prisma);
    const roomRepository = roomPublicService(); // implements IRoomRepository (ของ billing) — phase 5b
    // Domain Services
    const specialChargeEditableGuard = new SpecialChargeEditableGuardService(billingCycleRepo);
    // Application Layer
    const specialChargeCreateOrchestrator = new SpecialChargeCreateOrchestrator(specialChargePrismaRepository, specialChargeEditableGuard, roomRepository);
    const specialChargeCreateUseCase = new SpecialChargeCreateUseCase(specialChargeCreateOrchestrator, logger);
    const specialChargeListOrchestrator = new SpecialChargeListOrchestrator(specialChargePrismaRepository, specialChargeEditableGuard, roomRepository);
    const specialChargeListUseCase = new SpecialChargeListUseCase(specialChargeListOrchestrator, logger);
    const specialChargeUpdateOrchestrator = new SpecialChargeUpdateOrchestrator(specialChargePrismaRepository, specialChargeEditableGuard, roomRepository);
    const specialChargeUpdateUseCase = new SpecialChargeUpdateUseCase(specialChargeUpdateOrchestrator, logger);
    const specialChargeDeleteOrchestrator = new SpecialChargeDeleteOrchestrator(specialChargePrismaRepository, specialChargeEditableGuard);
    const specialChargeDeleteUseCase = new SpecialChargeDeleteUseCase(specialChargeDeleteOrchestrator, logger);
    // Return
    return {
        specialChargeCreateUseCase,
        specialChargeListUseCase,
        specialChargeUpdateUseCase,
        specialChargeDeleteUseCase,
    }
};
