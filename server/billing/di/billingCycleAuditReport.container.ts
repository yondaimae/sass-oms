import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {
    BillingCycleEventPrismaRepository
} from "@/server/billing/infrastructure/prisma/billingCycleEvent.prisma.repository";
import {
    BillingCycleAuditReportOrchestrator
} from "@/server/billing/applications/billing-cycle-audit-report/billingCycleAuditReport.orchestrator";
import {
    BillingCycleAuditReportUseCase
} from "@/server/billing/applications/billing-cycle-audit-report/billingCycleAuditReport.usecase";
import {profilePublicService} from "@/server/users/di/profilePublic.container";

export const billingCycleAuditReportContainer = () => {
    const logger = new WinstonLogger();
    const billingCycleRepository = new BillingCyclePrismaRepository(prisma);
    const billingCycleEventRepository = new BillingCycleEventPrismaRepository(prisma, profilePublicService(), roomPublicService());
    const orchestrator = new BillingCycleAuditReportOrchestrator(billingCycleRepository, billingCycleEventRepository);
    const billingCycleAuditReportUseCase = new BillingCycleAuditReportUseCase(orchestrator, logger);
    return {billingCycleAuditReportUseCase};
};
