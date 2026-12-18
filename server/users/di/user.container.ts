import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {ProfilePrismaRepository} from "@/server/users/infrastructure/prisma/profile.prisma.repository";
import {ProfileReadOrchestrator} from "@/server/users/applications/profile-read/profileRead.orchestrator";
import {ProfileReadUseCase} from "@/server/users/applications/profile-read/profileRead.usecase";
import {ProfileUpdateOrchestrator} from "@/server/users/applications/profile-update/profileUpdate.orchestrator";
import {ProfileUpdateUseCase} from "@/server/users/applications/profile-update/profileUpdate.usecase";
import {PermissionPrismaRepository} from "@/server/users/infrastructure/prisma/permission.prisma.repository";
import {PermissionListOrchestrator} from "@/server/users/applications/permission-list/permissionList.orchestrator";
import {PermissionListUseCase} from "@/server/users/applications/permission-list/permissionList.usecase";
import {MemberShipPrismaRepository} from "@/server/users/infrastructure/memberShip.prisma.repository";
import {UserListOrchestrator} from "@/server/users/applications/user-list/userList.orchestrator";
import {UserListUseCase} from "@/server/users/applications/user-list/userList.usecase";
import {UserInviteOrchestrator} from "@/server/users/applications/user-invite/userInvite.orchestrator";
import {UserInviteUseCase} from "@/server/users/applications/user-invite/userInvite.usecase";
import {UserRoleChangeOrchestrator} from "@/server/users/applications/user-role-change/userRoleChange.orchestrator";
import {UserRoleChangeUseCase} from "@/server/users/applications/user-role-change/userRoleChange.usecase";
import {UserRemoveOrchestrator} from "@/server/users/applications/user-remove/userRemove.orchestrator";
import {UserRemoveUseCase} from "@/server/users/applications/user-remove/userRemove.usecase";
import {tenantLimitPublicService} from "@/server/tenant/di/tenantLimitPublic.container";
import {authAccountPublicService} from "@/server/auth/di/authAccountPublic.container";
import {storagePublicService} from "@/server/storage/di/storagePublic.container";
import {createEventBus} from "@/server/share/events/eventBus.factory";
import {memberNotificationHandlers} from "@/server/notification/di/notificationHandlers.container";
import {MEMBER_ADDED_TO_WORKSPACE_EVENT} from "@/server/users/domain/events/memberAddedToWorkspace.event";

export const userContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const profileRepository = new ProfilePrismaRepository(prisma);
    const storageRepository = storagePublicService(); // implements IStorageRepository (users) — delete ผ่าน scope check
    const permissionRepository = new PermissionPrismaRepository(prisma);
    const memberShipRepository = new MemberShipPrismaRepository(prisma);
    const tenantLimitRepository = tenantLimitPublicService(); // implements ITenantLimitRepository (users)
    const authAccountRepository = authAccountPublicService(); // implements IAuthAccountRepository (users)
    // users เป็นเจ้าของ event จึงผูก handler ของ notification ที่นี่ ดู docs/fix/users/add-member-from-other-tenant.md
    const eventBus = createEventBus();
    const {memberAddedHandler} = memberNotificationHandlers();
    eventBus.subscribe(MEMBER_ADDED_TO_WORKSPACE_EVENT, memberAddedHandler);

    // Application Layer
    const profileReadOrchestrator = new ProfileReadOrchestrator(profileRepository, storageRepository);
    const profileReadUseCase = new ProfileReadUseCase(profileReadOrchestrator, logger);

    const profileUpdateOrchestrator = new ProfileUpdateOrchestrator(profileRepository, storageRepository);
    const profileUpdateUseCase = new ProfileUpdateUseCase(profileUpdateOrchestrator, logger);

    const permissionListOrchestrator = new PermissionListOrchestrator(permissionRepository);
    const permissionListUseCase = new PermissionListUseCase(permissionListOrchestrator, logger);

    const userListOrchestrator = new UserListOrchestrator(memberShipRepository);
    const userListUseCase = new UserListUseCase(userListOrchestrator, logger);

    const userInviteOrchestrator = new UserInviteOrchestrator(
        memberShipRepository, profileRepository, tenantLimitRepository, authAccountRepository, eventBus,
    );
    const userInviteUseCase = new UserInviteUseCase(userInviteOrchestrator, logger);

    const userRoleChangeOrchestrator = new UserRoleChangeOrchestrator(memberShipRepository);
    const userRoleChangeUseCase = new UserRoleChangeUseCase(userRoleChangeOrchestrator, logger);

    const userRemoveOrchestrator = new UserRemoveOrchestrator(memberShipRepository);
    const userRemoveUseCase = new UserRemoveUseCase(userRemoveOrchestrator, logger);

    // Return
    return {
        profileReadUseCase,
        profileUpdateUseCase,
        permissionListUseCase,
        userListUseCase,
        userInviteUseCase,
        userRoleChangeUseCase,
        userRemoveUseCase,
    };
};
