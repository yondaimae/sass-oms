import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {ITransactionClient, prisma, PrismaClient} from "@/server/share/libs/prisma";
import {
    WorkSpaceCreateDefaultOrchestrator
} from "@/server/tenant/applications/workspace-create-default/workSpaceCreateDefault.orchestrator";
import {
    WorkSpaceCreateDefaultUseCase
} from "@/server/tenant/applications/workspace-create-default/workSpaceCreateDefault.usecase";
import {WorkSpacePrismaRepository} from "@/server/tenant/infrastructure/prisma/workSpace.prisma.repository";
import {
    WorkSpaceProfileCompleteCheckOrchestrator
} from "@/server/tenant/applications/workspace-profile-complete-check/workSpaceProfileCompleteCheck.orchestrator";
import {
    WorkSpaceProfileCompleteCheckUseCase
} from "@/server/tenant/applications/workspace-profile-complete-check/workSpaceProfileCompleteCheck.usecase";
import {WorkSpacePublicService} from "@/server/tenant/infrastructure/services/workSpacePublic.service";
import {WorkSpaceFindNameOrchestrator} from "@/server/tenant/applications/workspace-find-name/workSpaceFindName.orchestrator";
import {WorkSpaceFindNameUseCase} from "@/server/tenant/applications/workspace-find-name/workSpaceFindName.usecase";
import {
    WorkSpaceFindTenantIdOrchestrator
} from "@/server/tenant/applications/workspace-find-tenant-id/workSpaceFindTenantId.orchestrator";
import {
    WorkSpaceFindTenantIdUseCase
} from "@/server/tenant/applications/workspace-find-tenant-id/workSpaceFindTenantId.usecase";

// client — signup ส่ง tx ของตัวเองเข้ามาให้ create atomic กับ tenant/profile (ผู้เรียกอื่นใช้ prisma ปกติ)
export const workSpacePublicService = (client: PrismaClient | ITransactionClient = prisma) => {
    const logger = new WinstonLogger();
    const workSpaceRepository = new WorkSpacePrismaRepository(client);
    const profileCompleteCheckUseCase = new WorkSpaceProfileCompleteCheckUseCase(
        new WorkSpaceProfileCompleteCheckOrchestrator(workSpaceRepository),
        logger,
    );
    return new WorkSpacePublicService(
        profileCompleteCheckUseCase,
        new WorkSpaceCreateDefaultUseCase(new WorkSpaceCreateDefaultOrchestrator(workSpaceRepository), logger),
        new WorkSpaceFindTenantIdUseCase(new WorkSpaceFindTenantIdOrchestrator(workSpaceRepository), logger),
        new WorkSpaceFindNameUseCase(new WorkSpaceFindNameOrchestrator(workSpaceRepository), logger),
    );
};
