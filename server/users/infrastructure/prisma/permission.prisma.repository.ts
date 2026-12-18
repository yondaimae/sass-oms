import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {IPermissionRepository} from "@/server/users/domain/repositories/permission.repository";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class PermissionPrismaRepository implements IPermissionRepository {
    // ใช้สำหรับเชื่อมกับ Prisma Client
    constructor(private readonly client: PrismaClientLike) {
    }

    public async findFeatureKeysByRoleId(roleId: string): Promise<string[]> {
        const rolePermissions = await this.client.rolePermission.findMany({
            where: {
                roleId,
                deletedAt: null,
                // เฉพาะ permission "view_*" เท่านั้น — ไม่ใช่ permission ใดๆ ก็ได้ภายใต้ featureKey เดียวกัน
                // (bug ที่เจอ: role มี add_room/change_room/delete_room แต่ view_room ถูกลบไปแล้ว เมนู
                // "ห้องพัก" ยังโผล่อยู่ เพราะ query เดิมนับ permission อื่นที่ยังไม่ลบในฟีเจอร์เดียวกันด้วย)
                permission: {featureKey: {not: null}, deletedAt: null, key: {startsWith: 'view_'}},
            },
            select: {permission: {select: {featureKey: true}}},
        });
        const featureKeys = rolePermissions
            .map((rolePermission) => rolePermission.permission.featureKey)
            .filter((featureKey): featureKey is string => featureKey !== null);
        return Array.from(new Set(featureKeys));
    }

    public async findKeysByRoleId(roleId: string): Promise<string[]> {
        const rolePermissions = await this.client.rolePermission.findMany({
            where: {
                roleId,
                deletedAt: null,
                permission: {deletedAt: null},
            },
            select: {permissionKey: true},
        });
        return rolePermissions.map((rolePermission) => rolePermission.permissionKey);
    }
}
