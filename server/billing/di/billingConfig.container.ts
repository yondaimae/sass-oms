import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {BillingConfigPrismaRepository} from "@/server/billing/infrastructure/prisma/billingConfig.prisma.repository";
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {prisma} from "@/server/share/libs/prisma";
import {
    BillingConfigListOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigList.orchestrator";
import {BillingConfigListUseCase} from "@/server/billing/applications/billing-config/billingConfigList.usecase";
import {
    BillingConfigCreateOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigCreate.orchestrator";
import {BillingConfigCreateUseCase} from "@/server/billing/applications/billing-config/billingConfigCreate.usecase";
import {
    BillingConfigUpdateOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigUpdate.orchestrator";
import {BillingConfigUpdateUseCase} from "@/server/billing/applications/billing-config/billingConfigUpdate.usecase";
import {
    BillingConfigDeleteOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigDelete.orchestrator";
import {BillingConfigDeleteUseCase} from "@/server/billing/applications/billing-config/billingConfigDelete.usecase";
import {
    BillingConfigReadOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigRead.orchestrator";
import {BillingConfigReadUseCase} from "@/server/billing/applications/billing-config/billingConfigRead.usecase";

export const BillingConfigContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const billingConfigPrismaRepository = new BillingConfigPrismaRepository(prisma);
    const billingCyclePrismaRepository = new BillingCyclePrismaRepository(prisma);
    // Application Layer
    const billingConfigListOrchestrator = new BillingConfigListOrchestrator(billingConfigPrismaRepository, billingCyclePrismaRepository);
    const billingConfigListUseCase = new BillingConfigListUseCase(billingConfigListOrchestrator, logger);
    const billingConfigCreateOrchestrator = new BillingConfigCreateOrchestrator(billingConfigPrismaRepository);
    const billingConfigCreateUseCase = new BillingConfigCreateUseCase(billingConfigCreateOrchestrator, logger);
    const billingConfigUpdateOrchestrator = new BillingConfigUpdateOrchestrator(billingConfigPrismaRepository, billingCyclePrismaRepository);
    const billingConfigUpdateUseCase = new BillingConfigUpdateUseCase(billingConfigUpdateOrchestrator, logger);
    const billingConfigDeleteOrchestrator = new BillingConfigDeleteOrchestrator(billingConfigPrismaRepository);
    const billingConfigDeleteUseCase = new BillingConfigDeleteUseCase(billingConfigDeleteOrchestrator, logger);
    const billingConfigReadOrchestrator = new BillingConfigReadOrchestrator(billingConfigPrismaRepository); // อ่านสด — วันตัดรอบเลือกเดือนรอบบิล (docs/fix/cache/onboarding-checklist-stale-across-replicas.md)
    const billingConfigReadUseCase = new BillingConfigReadUseCase(billingConfigReadOrchestrator, logger);
    // Return
    return {
        billingConfigListUseCase,
        billingConfigCreateUseCase,
        billingConfigUpdateUseCase,
        billingConfigDeleteUseCase,
        billingConfigReadUseCase
    }
};
