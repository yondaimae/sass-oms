import {IPermissionRepository} from "@/server/users/domain/repositories/permission.repository";

export interface PermissionListCommand {
    roleId: string;
}

export class PermissionListOrchestrator {
    constructor(private readonly permissionRepository: IPermissionRepository) {
    }

    async execute(command: PermissionListCommand): Promise<string[]> {
        return this.permissionRepository.findKeysByRoleId(command.roleId);
    }
}
