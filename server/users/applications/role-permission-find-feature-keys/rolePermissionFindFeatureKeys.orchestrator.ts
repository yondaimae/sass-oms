import {IPermissionRepository} from "@/server/users/domain/repositories/permission.repository";

export interface RolePermissionFindFeatureKeysCommand {
    roleId: string;
}

export class RolePermissionFindFeatureKeysOrchestrator {
    constructor(private readonly permissionRepository: IPermissionRepository) {
    }

    async execute(command: RolePermissionFindFeatureKeysCommand): Promise<string[]> {
        return this.permissionRepository.findFeatureKeysByRoleId(command.roleId);
    }
}
