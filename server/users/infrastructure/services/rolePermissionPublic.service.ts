import {IRolePermissionRepository} from "@/server/tenant/domain/contracts/rolePermission.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {
    RolePermissionFindFeatureKeysUseCase,
} from "@/server/users/applications/role-permission-find-feature-keys/rolePermissionFindFeatureKeys.usecase";

export class RolePermissionPublicService implements IRolePermissionRepository {
    constructor(
        private readonly rolePermissionFindFeatureKeysUseCase: RolePermissionFindFeatureKeysUseCase,
    ) {
    }

    findFeatureKeysByRoleId(roleId: string) {
        const {traceId, audit} = getAuditContext();
        return this.rolePermissionFindFeatureKeysUseCase.handle({roleId}, traceId, audit);
    }
}
