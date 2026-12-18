import {describe, it, expect, vi} from 'vitest';
import {PermissionPrismaRepository} from './permission.prisma.repository';
import {PrismaClient} from '@/server/share/libs/prisma';

const makePrisma = (findManyResult: Array<{ permission: { featureKey: string | null } }>) =>
    ({
        rolePermission: {
            findMany: vi.fn().mockResolvedValue(findManyResult),
        },
    }) as unknown as PrismaClient;

describe('PermissionPrismaRepository.findFeatureKeysByRoleId()', () => {
    it('Rule G: returns deduplicated featureKeys the role has view access to', async () => {
        const prisma = makePrisma([
            {permission: {featureKey: 'dashboard_management'}},
            {permission: {featureKey: 'room_management'}},
            {permission: {featureKey: 'dashboard_management'}},
        ]);
        const repo = new PermissionPrismaRepository(prisma);

        const result = await repo.findFeatureKeysByRoleId('role-1');

        expect(result.sort()).toEqual(['dashboard_management', 'room_management']);
    });

    it('Rule G: excludes permissions with a null featureKey', async () => {
        const prisma = makePrisma([
            {permission: {featureKey: 'dashboard_management'}},
            {permission: {featureKey: null}},
        ]);
        const repo = new PermissionPrismaRepository(prisma);

        const result = await repo.findFeatureKeysByRoleId('role-1');

        expect(result).toEqual(['dashboard_management']);
    });

    it('Rule H (bug fix): queries only view_* permissions when resolving feature keys for menu visibility — ' +
        'previously a role with add_room/change_room/delete_room but deleted view_room still kept the Rooms ' +
        'menu visible, because any permission under the featureKey counted', async () => {
        const prisma = makePrisma([]);
        const repo = new PermissionPrismaRepository(prisma);

        await repo.findFeatureKeysByRoleId('role-1');

        expect(prisma.rolePermission.findMany).toHaveBeenCalledWith({
            where: {
                roleId: 'role-1',
                deletedAt: null,
                permission: {featureKey: {not: null}, deletedAt: null, key: {startsWith: 'view_'}},
            },
            select: {permission: {select: {featureKey: true}}},
        });
    });
});

const makePrismaForKeys = (findManyResult: Array<{ permissionKey: string }>) =>
    ({
        rolePermission: {
            findMany: vi.fn().mockResolvedValue(findManyResult),
        },
    }) as unknown as PrismaClient;

describe('PermissionPrismaRepository.findKeysByRoleId()', () => {
    it('returns all permission keys the role has, not deduplicated by feature', async () => {
        const prisma = makePrismaForKeys([
            {permissionKey: 'view_room'},
            {permissionKey: 'add_room'},
            {permissionKey: 'change_room'},
        ]);
        const repo = new PermissionPrismaRepository(prisma);

        const result = await repo.findKeysByRoleId('role-1');

        expect(result).toEqual(['view_room', 'add_room', 'change_room']);
    });

    it('queries only non-deleted RolePermission/Permission rows for the given role', async () => {
        const prisma = makePrismaForKeys([]);
        const repo = new PermissionPrismaRepository(prisma);

        await repo.findKeysByRoleId('role-1');

        expect(prisma.rolePermission.findMany).toHaveBeenCalledWith({
            where: {
                roleId: 'role-1',
                deletedAt: null,
                permission: {deletedAt: null},
            },
            select: {permissionKey: true},
        });
    });
});
