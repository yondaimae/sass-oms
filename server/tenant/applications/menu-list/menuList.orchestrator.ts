import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {IRolePermissionRepository} from "@/server/tenant/domain/contracts/rolePermission.repository";
import {IMenuRepository} from "@/server/tenant/domain/repositories/menu.repository";
import {MenuAccessService, MenuTreeNode} from "@/server/tenant/domain/services/menuAccess.service";

export interface MenuListCommand {
    workSpaceId: string;
    roleId: string;
}

export class MenuListOrchestrator {
    constructor(
        private readonly tenantRepository: ITenantRepository,
        private readonly rolePermissionRepository: IRolePermissionRepository,
        private readonly menuRepository: IMenuRepository,
        private readonly menuAccessService: MenuAccessService,
    ) {
    }

    async execute(command: MenuListCommand): Promise<MenuTreeNode[]> {
        const [allowedFeatureKeys, roleFeatureKeys, menus] = await Promise.all([
            this.tenantRepository.findAllowedFeatureKeysByWorkSpaceId(command.workSpaceId),
            this.rolePermissionRepository.findFeatureKeysByRoleId(command.roleId),
            this.menuRepository.list(),
        ]);
        return this.menuAccessService.buildVisibleMenuTree(menus, allowedFeatureKeys, roleFeatureKeys);
    }
}
