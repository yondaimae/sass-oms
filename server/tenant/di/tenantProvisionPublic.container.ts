import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {ITransactionClient, prisma, PrismaClient} from "@/server/share/libs/prisma";
import {TenantPrismaRepository} from "@/server/tenant/infrastructure/prisma/tenant.prisma.repository";
import {TenantCreateOrchestrator} from "@/server/tenant/applications/tenant-create/tenantCreate.orchestrator";
import {TenantCreateUseCase} from "@/server/tenant/applications/tenant-create/tenantCreate.usecase";
import {TenantProvisionPublicService} from "@/server/tenant/infrastructure/services/tenantProvisionPublic.service";

// client — signup ส่ง tx ของตัวเองเข้ามาให้การสร้าง tenant atomic กับ workspace/profile/membership
export const tenantProvisionPublicService = (client: PrismaClient | ITransactionClient = prisma) => {
    const logger = new WinstonLogger();
    const tenantRepository = new TenantPrismaRepository(client);
    return new TenantProvisionPublicService(new TenantCreateUseCase(new TenantCreateOrchestrator(tenantRepository), logger));
};
