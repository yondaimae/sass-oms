import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {TenantPrismaRepository} from "@/server/tenant/infrastructure/prisma/tenant.prisma.repository";
import {
    TenantUserLimitCheckOrchestrator
} from "@/server/tenant/applications/tenant-user-limit-check/tenantUserLimitCheck.orchestrator";
import {
    TenantUserLimitCheckUseCase
} from "@/server/tenant/applications/tenant-user-limit-check/tenantUserLimitCheck.usecase";
import {TenantLimitPublicService} from "@/server/tenant/infrastructure/services/tenantLimitPublic.service";

export const tenantLimitPublicService = () => {
    const logger = new WinstonLogger();
    const tenantRepository = new TenantPrismaRepository(prisma);
    const tenantUserLimitCheckUseCase = new TenantUserLimitCheckUseCase(
        new TenantUserLimitCheckOrchestrator(tenantRepository),
        logger,
    );
    return new TenantLimitPublicService(tenantUserLimitCheckUseCase);
};
