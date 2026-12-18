import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {storagePublicService} from "@/server/storage/di/storagePublic.container";
import {TenantPrismaRepository} from "@/server/tenant/infrastructure/prisma/tenant.prisma.repository";
import {TenantPlanSlipCleanupRunOrchestrator} from "@/server/tenant/applications/tenant-plan-slip-cleanup-run/tenantPlanSlipCleanupRun.orchestrator";
import {TenantPlanSlipCleanupRunUseCase} from "@/server/tenant/applications/tenant-plan-slip-cleanup-run/tenantPlanSlipCleanupRun.usecase";

// job รายวันเก็บกวาดสลิปค่าแผนที่อัปโหลดแล้วไม่ได้แนบ (A6) ดู docs/fix/security/slip-upload-abuse.md
export const tenantPlanSlipCleanupContainer = () => {
    const logger = new WinstonLogger();
    const orchestrator = new TenantPlanSlipCleanupRunOrchestrator(new TenantPrismaRepository(prisma), storagePublicService());
    return {tenantPlanSlipCleanupRunUseCase: new TenantPlanSlipCleanupRunUseCase(orchestrator, logger)};
};
