import {IMemberShipRepository as IAuthMemberShipContract} from "@/server/auth/domain/contracts/memberShip.repository";
import {IMemberWorkspacesRepository} from "@/server/tenant/domain/contracts/memberWorkspaces.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {
    MembershipListWorkspaceIdsUseCase
} from "@/server/users/applications/membership-list-workspace-ids/membershipListWorkspaceIds.usecase";
import {
    MembershipFindByProfileAndWorkspaceUseCase
} from "@/server/users/applications/membership-find-by-profile-and-workspace/membershipFindByProfileAndWorkspace.usecase";
import {MembershipFindFirstUseCase} from "@/server/users/applications/membership-find-first/membershipFindFirst.usecase";
import {RolePermissionCheckUseCase} from "@/server/users/applications/role-permission-check/rolePermissionCheck.usecase";
import {
    PermissionFindFeatureKeyUseCase
} from "@/server/users/applications/permission-find-feature-key/permissionFindFeatureKey.usecase";

// read ของ authorization (hot path — ทุก server action) — UseCase ทุกตัว log สำเร็จที่ระดับ debug ไม่ลง AuditLog
// ดู docs/fix/architecture/auth-cross-domain-public-services.md
export class MembershipAccessPublicService implements IAuthMemberShipContract, IMemberWorkspacesRepository {
    constructor(
        private readonly findByProfileAndWorkspaceUseCase: MembershipFindByProfileAndWorkspaceUseCase,
        private readonly findFirstUseCase: MembershipFindFirstUseCase,
        private readonly rolePermissionCheckUseCase: RolePermissionCheckUseCase,
        private readonly permissionFindFeatureKeyUseCase: PermissionFindFeatureKeyUseCase,
        private readonly listWorkspaceIdsUseCase: MembershipListWorkspaceIdsUseCase,
    ) {
    }

    findByProfileAndWorkspace(profileId: string, workspaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.findByProfileAndWorkspaceUseCase.handle({profileId, workspaceId}, traceId, audit);
    }

    findFirst(profileId: string) {
        const {traceId, audit} = getAuditContext();
        return this.findFirstUseCase.handle({profileId}, traceId, audit);
    }

    hasPermission(roleId: string, permissionKey: string) {
        const {traceId, audit} = getAuditContext();
        return this.rolePermissionCheckUseCase.handle({roleId, permissionKey}, traceId, audit);
    }

    findPermissionFeatureKey(permissionKey: string) {
        const {traceId, audit} = getAuditContext();
        return this.permissionFindFeatureKeyUseCase.handle({permissionKey}, traceId, audit);
    }

    // tenant — รายการ "หอพักของฉัน" ทุก tenant ในหน้า /workspaces ดู docs/fix/users/add-member-from-other-tenant.md
    listLiveWorkspaceIdsByProfile(profileId: string) {
        const {traceId, audit} = getAuditContext();
        return this.listWorkspaceIdsUseCase.handle(profileId, traceId, audit);
    }
}
