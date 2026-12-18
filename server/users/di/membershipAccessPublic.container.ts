import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {MemberShipPrismaRepository} from "@/server/users/infrastructure/memberShip.prisma.repository";
import {
    MembershipFindByProfileAndWorkspaceOrchestrator
} from "@/server/users/applications/membership-find-by-profile-and-workspace/membershipFindByProfileAndWorkspace.orchestrator";
import {
    MembershipFindByProfileAndWorkspaceUseCase
} from "@/server/users/applications/membership-find-by-profile-and-workspace/membershipFindByProfileAndWorkspace.usecase";
import {MembershipFindFirstOrchestrator} from "@/server/users/applications/membership-find-first/membershipFindFirst.orchestrator";
import {MembershipFindFirstUseCase} from "@/server/users/applications/membership-find-first/membershipFindFirst.usecase";
import {RolePermissionCheckOrchestrator} from "@/server/users/applications/role-permission-check/rolePermissionCheck.orchestrator";
import {RolePermissionCheckUseCase} from "@/server/users/applications/role-permission-check/rolePermissionCheck.usecase";
import {
    PermissionFindFeatureKeyOrchestrator
} from "@/server/users/applications/permission-find-feature-key/permissionFindFeatureKey.orchestrator";
import {
    PermissionFindFeatureKeyUseCase
} from "@/server/users/applications/permission-find-feature-key/permissionFindFeatureKey.usecase";
import {MembershipAccessPublicService} from "@/server/users/infrastructure/services/membershipAccessPublic.service";
import {
    MembershipListWorkspaceIdsOrchestrator
} from "@/server/users/applications/membership-list-workspace-ids/membershipListWorkspaceIds.orchestrator";
import {
    MembershipListWorkspaceIdsUseCase
} from "@/server/users/applications/membership-list-workspace-ids/membershipListWorkspaceIds.usecase";

// composition root ของ Public Service ที่ auth ใช้ตอน authorize/สลับ workspace — read-only จึงผูก top-level prisma
export const membershipAccessPublicService = () => {
    const logger = new WinstonLogger();
    const memberShipRepository = new MemberShipPrismaRepository(prisma);
    return new MembershipAccessPublicService(
        new MembershipFindByProfileAndWorkspaceUseCase(new MembershipFindByProfileAndWorkspaceOrchestrator(memberShipRepository), logger),
        new MembershipFindFirstUseCase(new MembershipFindFirstOrchestrator(memberShipRepository), logger),
        new RolePermissionCheckUseCase(new RolePermissionCheckOrchestrator(memberShipRepository), logger),
        new PermissionFindFeatureKeyUseCase(new PermissionFindFeatureKeyOrchestrator(memberShipRepository), logger),
        new MembershipListWorkspaceIdsUseCase(new MembershipListWorkspaceIdsOrchestrator(memberShipRepository), logger),
    );
};
