import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {ITransactionClient, prisma} from "@/server/share/libs/prisma";
import {PrismaUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/prisma-unit-of-work.factory";
import {WorkSpacePrismaRepository} from "@/server/tenant/infrastructure/prisma/workSpace.prisma.repository";
import {
    WorkSpaceProfileReadOrchestrator
} from "@/server/tenant/applications/workspace-profile-read/workSpaceProfileRead.orchestrator";
import {WorkSpaceProfileReadUseCase} from "@/server/tenant/applications/workspace-profile-read/workSpaceProfileRead.usecase";
import {
    WorkSpaceProfileUpdateOrchestrator
} from "@/server/tenant/applications/workspace-profile-update/workSpaceProfileUpdate.orchestrator";
import {
    WorkSpaceProfileUpdateUseCase
} from "@/server/tenant/applications/workspace-profile-update/workSpaceProfileUpdate.usecase";
import {
    WorkSpaceSetupCompleteOrchestrator
} from "@/server/tenant/applications/workspace-setup-complete/workSpaceSetupComplete.orchestrator";
import {
    WorkSpaceSetupCompleteUseCase
} from "@/server/tenant/applications/workspace-setup-complete/workSpaceSetupComplete.usecase";
import {
    WorkSpaceTourCompleteOrchestrator
} from "@/server/tenant/applications/workspace-tour-complete/workSpaceTourComplete.orchestrator";
import {
    WorkSpaceTourCompleteUseCase
} from "@/server/tenant/applications/workspace-tour-complete/workSpaceTourComplete.usecase";
import {WorkSpaceListOrchestrator} from "@/server/tenant/applications/workspace-list/workSpaceList.orchestrator";
import {WorkSpaceListUseCase} from "@/server/tenant/applications/workspace-list/workSpaceList.usecase";
import {WorkSpaceCreateOrchestrator} from "@/server/tenant/applications/workspace-create/workSpaceCreate.orchestrator";
import {WorkSpaceCreateUseCase} from "@/server/tenant/applications/workspace-create/workSpaceCreate.usecase";
import {WorkSpaceUpdateOrchestrator} from "@/server/tenant/applications/workspace-update/workSpaceUpdate.orchestrator";
import {WorkSpaceUpdateUseCase} from "@/server/tenant/applications/workspace-update/workSpaceUpdate.usecase";
import {WorkSpaceDeleteOrchestrator} from "@/server/tenant/applications/workspace-delete/workSpaceDelete.orchestrator";
import {WorkSpaceDeleteUseCase} from "@/server/tenant/applications/workspace-delete/workSpaceDelete.usecase";
import {TenantPrismaRepository} from "@/server/tenant/infrastructure/prisma/tenant.prisma.repository";
import {
    TenantWorkspaceLimitCheckOrchestrator
} from "@/server/tenant/applications/tenant-workspace-limit-check/tenantWorkspaceLimitCheck.orchestrator";
import {profilePublicService} from "@/server/users/di/profilePublic.container";
import {membershipAccessPublicService} from "@/server/users/di/membershipAccessPublic.container";
import {storagePublicService} from "@/server/storage/di/storagePublic.container";

export const workSpaceContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const workSpaceRepository = new WorkSpacePrismaRepository(prisma);
    const storageRepository = storagePublicService(); // implements IStorageRepository (workSpaces) — delete ผ่าน scope check
    // โดเมนเดียวกัน — wire orchestrator ของ limit check ตรง ไม่ผ่าน tenantLimitPublicService() (phase 1)
    const tenantLimitRepository = new TenantWorkspaceLimitCheckOrchestrator(new TenantPrismaRepository(prisma));
    const membershipRepository = profilePublicService(); // implements IMembershipRepository (ของ workspaces)

    // Application Layer
    const workSpaceProfileReadOrchestrator = new WorkSpaceProfileReadOrchestrator(workSpaceRepository, storageRepository); // อ่านสด — prefill ฟอร์ม + ทัวร์ (docs/fix/cache/onboarding-checklist-stale-across-replicas.md)
    const workSpaceProfileReadUseCase = new WorkSpaceProfileReadUseCase(workSpaceProfileReadOrchestrator, logger);

    const workSpaceProfileUpdateOrchestrator = new WorkSpaceProfileUpdateOrchestrator(workSpaceRepository, storageRepository);
    const workSpaceProfileUpdateUseCase = new WorkSpaceProfileUpdateUseCase(workSpaceProfileUpdateOrchestrator, logger);

    const workSpaceSetupCompleteOrchestrator = new WorkSpaceSetupCompleteOrchestrator(workSpaceRepository);
    const workSpaceSetupCompleteUseCase = new WorkSpaceSetupCompleteUseCase(workSpaceSetupCompleteOrchestrator, logger);

    const workSpaceTourCompleteOrchestrator = new WorkSpaceTourCompleteOrchestrator(workSpaceRepository);
    const workSpaceTourCompleteUseCase = new WorkSpaceTourCompleteUseCase(workSpaceTourCompleteOrchestrator, logger);

    const workSpaceListOrchestrator = new WorkSpaceListOrchestrator(workSpaceRepository, tenantLimitRepository, membershipAccessPublicService());
    const workSpaceListUseCase = new WorkSpaceListUseCase(workSpaceListOrchestrator, logger);

    const workSpaceCreateOrchestrator = new WorkSpaceCreateOrchestrator(workSpaceRepository, tenantLimitRepository, membershipRepository);
    const workSpaceCreateUseCase = new WorkSpaceCreateUseCase(workSpaceCreateOrchestrator, logger);

    const workSpaceUpdateOrchestrator = new WorkSpaceUpdateOrchestrator(workSpaceRepository);
    const workSpaceUpdateUseCase = new WorkSpaceUpdateUseCase(workSpaceUpdateOrchestrator, logger);

    // ลบ workspace + cascade membership ใน tx เดียว — repository ของ tenant และ Public Service ของ users ผูก tx เดียวกัน
    const workSpaceDeleteUseCase = new WorkSpaceDeleteUseCase(
        new PrismaUnitOfWorkFactory(prisma),
        (tx: ITransactionClient) => new WorkSpaceDeleteOrchestrator(new WorkSpacePrismaRepository(tx), profilePublicService(tx)),
        logger,
    );

    // Return
    return {
        workSpaceProfileReadUseCase,
        workSpaceProfileUpdateUseCase,
        workSpaceSetupCompleteUseCase,
        workSpaceTourCompleteUseCase,
        workSpaceListUseCase,
        workSpaceCreateUseCase,
        workSpaceUpdateUseCase,
        workSpaceDeleteUseCase,
    };
};
