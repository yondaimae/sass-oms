import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {InvoicePrismaRepository} from "@/server/billing/infrastructure/prisma/invoice.prisma.repository";
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {BillingConfigPrismaRepository} from "@/server/billing/infrastructure/prisma/billingConfig.prisma.repository";
import {UtilitySettingPrismaRepository} from "@/server/billing/infrastructure/prisma/utilitySetting.prisma.repository";
import {DashboardAttentionService} from "@/server/billing/domain/services/dashboardAttention.service";
import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {meterReadingPublicService} from "@/server/meter/di/meterReadingPublic.container";
import {
    DashboardAttentionReadOrchestrator
} from "@/server/billing/applications/dashboard-attention-read/dashboardAttentionRead.orchestrator";
import {
    DashboardAttentionReadUseCase
} from "@/server/billing/applications/dashboard-attention-read/dashboardAttentionRead.usecase";

export const dashboardAttentionContainer = () => {
    const logger = new WinstonLogger();
    const dashboardAttentionReadOrchestrator = new DashboardAttentionReadOrchestrator(
        new InvoicePrismaRepository(prisma),
        new BillingCyclePrismaRepository(prisma),
        new BillingConfigPrismaRepository(prisma),
        new UtilitySettingPrismaRepository(prisma),
        roomPublicService(),
        meterReadingPublicService(),
        new DashboardAttentionService(),
    );
    const dashboardAttentionReadUseCase = new DashboardAttentionReadUseCase(dashboardAttentionReadOrchestrator, logger);

    return {dashboardAttentionReadUseCase};
};
