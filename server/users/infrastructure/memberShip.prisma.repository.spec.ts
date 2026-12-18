import {describe, it, expect, vi} from 'vitest';
import {MemberShipPrismaRepository} from './memberShip.prisma.repository';

const makePrisma = () => ({
    membership: {findFirst: vi.fn().mockResolvedValue(null), count: vi.fn().mockResolvedValue(0), groupBy: vi.fn().mockResolvedValue([]), findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn().mockResolvedValue({count: 0})},
});

// T3 — fallback ของ AuthorizeOrchestrator (ไม่มี/cookie workspace ใช้ไม่ได้) ดู
// docs/fix/security/list-scope-and-membership-fallback.md
describe('MemberShipPrismaRepository.findFirst()', () => {
    // phase 2: ไม่ join workspace แล้ว — membership ของ workspace ที่ถูกลบถูก soft-delete ตามไปด้วย (cascade) จึงกรองด้วย
    // deletedAt ของ membership อย่างเดียวพอ ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md
    it('Rule D: ignores deleted memberships without joining the workspaces table', async () => {
        const prisma = makePrisma();
        await new MemberShipPrismaRepository(prisma as never).findFirst('profile-1');
        const where = prisma.membership.findFirst.mock.calls[0][0].where;
        expect(where).toEqual({profileId: 'profile-1', deletedAt: null});
    });

    it('Rule E: picks the oldest active membership so the fallback is deterministic', async () => {
        const prisma = makePrisma();
        await new MemberShipPrismaRepository(prisma as never).findFirst('profile-1');
        expect(prisma.membership.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            orderBy: {createdAt: 'asc'},
        }));
    });

    it('returns the workspace and role of the membership it found', async () => {
        const prisma = makePrisma();
        prisma.membership.findFirst.mockResolvedValueOnce({workspaceId: 'ws-1', roleId: 'OWNER'});
        const result = await new MemberShipPrismaRepository(prisma as never).findFirst('profile-1');
        expect(result).toEqual({workspaceId: 'ws-1', roleId: 'OWNER'});
    });
});

// phase 2 — docs/fix/architecture/phase2-tenant-context-rooms-users.md
describe('MemberShipPrismaRepository — tenant scope and cascade', () => {
    // ส่วนเพิ่ม A — นับคนไม่ซ้ำ (profileId) ไม่ใช่จำนวน membership: owner ที่มีหลาย workspace = 1 seat
    it('Rule A: counts distinct people of the tenant, one row per profile', async () => {
        const prisma = makePrisma();
        prisma.membership.groupBy.mockResolvedValueOnce([{profileId: 'p-1'}, {profileId: 'p-2'}]);
        expect(await new MemberShipPrismaRepository(prisma as never).countDistinctProfilesByTenantId('tenant-1')).toBe(2);
        expect(prisma.membership.groupBy).toHaveBeenCalledWith({
            by: ['profileId'], where: {tenantId: 'tenant-1', deletedAt: null},
        });
        expect(prisma.membership.count).not.toHaveBeenCalled();
    });

    it('Rule D: finds the membership of the active workspace without joining the workspaces table', async () => {
        const prisma = makePrisma();
        await new MemberShipPrismaRepository(prisma as never).findByProfileAndWorkspace('profile-1', 'ws-1');
        expect(prisma.membership.findFirst.mock.calls[0][0].where).toEqual({profileId: 'profile-1', workspaceId: 'ws-1', deletedAt: null});
    });

    it('Rule C: soft-deletes every live membership of a workspace in one statement', async () => {
        const prisma = makePrisma();
        await new MemberShipPrismaRepository(prisma as never).softDeleteByWorkspaceId('ws-1');
        expect(prisma.membership.updateMany).toHaveBeenCalledWith({
            where: {workspaceId: 'ws-1', deletedAt: null},
            data: {deletedAt: expect.any(Date)},
        });
    });
});

// เพิ่มสมาชิกเดิมของ tenant เข้า workspace อื่น — docs/feature/users/add-existing-member-to-workspace.md
describe('MemberShipPrismaRepository — existing person', () => {
    it('lists every membership of the person in this tenant, removed ones included', async () => {
        const prisma = makePrisma();
        await new MemberShipPrismaRepository(prisma as never).listByProfileAndTenant('person-1', 'tenant-1');
        expect(prisma.membership.findMany).toHaveBeenCalledWith({
            where: {profileId: 'person-1', tenantId: 'tenant-1'},
            select: {id: true, workspaceId: true, roleId: true, deletedAt: true},
        });
    });

    it('restores only a removed membership', async () => {
        const prisma = makePrisma();
        await new MemberShipPrismaRepository(prisma as never).restore('m-1');
        expect(prisma.membership.updateMany).toHaveBeenCalledWith({
            where: {id: 'm-1', deletedAt: {not: null}},
            data: {deletedAt: null},
        });
    });
});

