import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {TenantPrismaRepository} from "@/server/tenant/infrastructure/prisma/tenant.prisma.repository";
import {
    TenantExpiryCheckOrchestrator
} from "@/server/tenant/applications/tenant-expiry-check/tenantExpiryCheck.orchestrator";
import {TenantExpiryCheckUseCase} from "@/server/tenant/applications/tenant-expiry-check/tenantExpiryCheck.usecase";
import {TenantExpiryPublicService} from "@/server/tenant/infrastructure/services/tenantExpiryPublic.service";
import {TenantTrialPrismaRepository} from "@/server/tenant/infrastructure/prisma/tenantTrial.prisma.repository";
import {TenantTrialEndOrchestrator} from "@/server/tenant/applications/tenant-trial-end/tenantTrialEnd.orchestrator";
import {TenantTrialEndUseCase} from "@/server/tenant/applications/tenant-trial-end/tenantTrialEnd.usecase";

export const tenantExpiryPublicService = () => {
    const logger = new WinstonLogger();
    const tenantRepository = new TenantPrismaRepository(prisma);
    const tenantExpiryCheckUseCase = new TenantExpiryCheckUseCase(
        new TenantExpiryCheckOrchestrator(tenantRepository),
        logger,
    );
    // C2 — จบ trial ของ alias ที่ยืนยันทีหลัง
    const tenantTrialEndUseCase = new TenantTrialEndUseCase(new TenantTrialEndOrchestrator(new TenantTrialPrismaRepository(prisma)), logger);
    return new TenantExpiryPublicService(tenantExpiryCheckUseCase, tenantTrialEndUseCase);
};
