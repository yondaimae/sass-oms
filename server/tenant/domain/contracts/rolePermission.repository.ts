export interface IRolePermissionRepository {
    findFeatureKeysByRoleId(roleId: string): Promise<string[]>;
}
