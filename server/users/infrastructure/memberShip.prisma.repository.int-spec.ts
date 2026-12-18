import {describe, it, expect, afterAll} from 'vitest';
import {randomUUID} from 'crypto';
import {EnumRole, ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {MemberShipPrismaRepository} from './memberShip.prisma.repository';

// Integration: ยิง dev DB จริง (DATABASE_URL) — นับ seat ผู้ใช้เป็นจำนวนคนไม่ซ้ำต่อ tenant
// ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md (ส่วนเพิ่ม A)
// ทุกข้อเขียนข้อมูลใน transaction แล้ว throw ทิ้งท้ายเสมอ → rollback ไม่เหลือข้อมูลใน DB
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    })).rejects.toBeInstanceOf(Rollback);
};

// tenant/workspace เป็น scalar (ไม่มี FK หลัง phase 2) จึงใช้ id สมมติได้ — profile ต้องมีจริงเพราะ Membership → Profile มี FK
const seed = (tx: ITransactionClient) => {
    const addPerson = async () => {
        const id = randomUUID();
        await tx.profile.create({data: {id, email: `itest-${id}@example.test`, firstName: 'itest', lastName: 'itest'}});
        return id;
    };
    const addMembership = (profileId: string, tenantId: string, workspaceId: string, deletedAt: Date | null = null, roleId: string = EnumRole.OWNER) =>
        tx.membership.create({data: {profileId, tenantId, workspaceId, roleId, deletedAt}});
    return {addPerson, addMembership};
};

describe.skipIf(!process.env.DATABASE_URL)('MemberShipPrismaRepository.countDistinctProfilesByTenantId (DB)', () => {
    const tenantId = `itest-tenant-${randomUUID()}`;
    afterAll(() => prisma.$disconnect());

    it('Rule A: counts an owner of three workspaces as one seat', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {addPerson, addMembership} = seed(tx);
            const owner = await addPerson();
            for (const ws of ['itest-ws-1', 'itest-ws-2', 'itest-ws-3']) await addMembership(owner, tenantId, ws);

            expect(await new MemberShipPrismaRepository(tx).countDistinctProfilesByTenantId(tenantId)).toBe(1);
        });
    });

    it('Rule A: counts each distinct person once across workspaces', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {addPerson, addMembership} = seed(tx);
            const owner = await addPerson();
            const member = await addPerson();
            for (const ws of ['itest-ws-1', 'itest-ws-2', 'itest-ws-3']) await addMembership(owner, tenantId, ws);
            await addMembership(member, tenantId, 'itest-ws-1');

            expect(await new MemberShipPrismaRepository(tx).countDistinctProfilesByTenantId(tenantId)).toBe(2);
        });
    });

    it('Rule B: does not count a person whose memberships are all removed', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {addPerson, addMembership} = seed(tx);
            const removed = await addPerson();
            const partlyRemoved = await addPerson();
            await addMembership(removed, tenantId, 'itest-ws-1', new Date());
            await addMembership(partlyRemoved, tenantId, 'itest-ws-1', new Date());
            await addMembership(partlyRemoved, tenantId, 'itest-ws-2');

            expect(await new MemberShipPrismaRepository(tx).countDistinctProfilesByTenantId(tenantId)).toBe(1);
        });
    });

    it('Rule C: ignores members of another tenant', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {addPerson, addMembership} = seed(tx);
            await addMembership(await addPerson(), tenantId, 'itest-ws-1');
            await addMembership(await addPerson(), `itest-other-${randomUUID()}`, 'itest-ws-9');

            expect(await new MemberShipPrismaRepository(tx).countDistinctProfilesByTenantId(tenantId)).toBe(1);
        });
    });
});

// เพิ่มสมาชิกเดิมของ tenant เข้า workspace อื่น — docs/feature/users/add-existing-member-to-workspace.md
describe.skipIf(!process.env.DATABASE_URL)('MemberShipPrismaRepository — existing person (DB)', () => {
    const tenantId = `itest-tenant-${randomUUID()}`;
    afterAll(() => prisma.$disconnect());

    it('restores a removed membership without hitting the unique constraint', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {addPerson, addMembership} = seed(tx);
            const person = await addPerson();
            const membership = await addMembership(person, tenantId, 'itest-ws-1', new Date(), EnumRole.OPERATOR);
            const repo = new MemberShipPrismaRepository(tx);

            await repo.restore(membership.id);

            const restored = await tx.membership.findUnique({where: {id: membership.id}});
            expect(restored?.deletedAt).toBeNull();
            expect(await tx.membership.count({where: {profileId: person, workspaceId: 'itest-ws-1'}})).toBe(1);
        });
    });

    it('lists memberships of the person in this tenant only, including removed ones', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {addPerson, addMembership} = seed(tx);
            const person = await addPerson();
            await addMembership(person, tenantId, 'itest-ws-1');
            await addMembership(person, tenantId, 'itest-ws-2', new Date());
            await addMembership(person, `itest-other-${randomUUID()}`, 'itest-ws-9');

            const rows = await new MemberShipPrismaRepository(tx).listByProfileAndTenant(person, tenantId);

            expect(rows.map((r) => [r.workspaceId, r.deletedAt === null]).sort()).toEqual([['itest-ws-1', true], ['itest-ws-2', false]]);
        });
    });
});


// B5 — ผู้รับอีเมลเตือนหมดอายุ = OWNER ทุกคนของ tenant ดู docs/feature/tenant/plan-expiry-reminder-email.md
describe.skipIf(!process.env.DATABASE_URL)('MemberShipPrismaRepository.findOwnerProfileIdsByTenantId (DB)', () => {
    const tenantId = `itest-tenant-${randomUUID()}`;
    afterAll(() => prisma.$disconnect());

    it('Rule I: returns each owner of the tenant once across workspaces', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {addPerson, addMembership} = seed(tx);
            const owner = await addPerson();
            const coOwner = await addPerson();
            await addMembership(owner, tenantId, 'itest-ws-1');
            await addMembership(owner, tenantId, 'itest-ws-2');
            await addMembership(coOwner, tenantId, 'itest-ws-2');

            const ids = await new MemberShipPrismaRepository(tx).findOwnerProfileIdsByTenantId(tenantId);
            expect([...ids].sort()).toEqual([owner, coOwner].sort());
        });
    });

    it('Rule I: excludes operators, users, removed members, deleted profiles and other tenants', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {addPerson, addMembership} = seed(tx);
            const owner = await addPerson();
            const operator = await addPerson();
            const user = await addPerson();
            const removedOwner = await addPerson();
            const otherTenantOwner = await addPerson();
            const deletedProfileOwner = await addPerson();
            await tx.profile.update({where: {id: deletedProfileOwner}, data: {deletedAt: new Date()}});
            await addMembership(deletedProfileOwner, tenantId, 'itest-ws-1');
            await addMembership(owner, tenantId, 'itest-ws-1');
            await addMembership(operator, tenantId, 'itest-ws-1', null, EnumRole.OPERATOR);
            await addMembership(user, tenantId, 'itest-ws-1', null, EnumRole.USER);
            await addMembership(removedOwner, tenantId, 'itest-ws-1', new Date());
            await addMembership(otherTenantOwner, `itest-tenant-${randomUUID()}`, 'itest-ws-9');

            expect(await new MemberShipPrismaRepository(tx).findOwnerProfileIdsByTenantId(tenantId)).toEqual([owner]);
        });
    });
});

// docs/fix/users/add-member-from-other-tenant.md — รายการ "หอพักของฉัน" ทุก tenant
describe.skipIf(!process.env.DATABASE_URL)('MemberShipPrismaRepository.listLiveWorkspaceIdsByProfile (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule H: returns every workspace the person is a live member of, across tenants, once each', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {addPerson, addMembership} = seed(tx);
            const person = await addPerson();
            const other = await addPerson();
            await addMembership(person, `itest-tenant-${randomUUID()}`, 'itest-ws-a');
            await addMembership(person, `itest-tenant-${randomUUID()}`, 'itest-ws-b', null, EnumRole.OPERATOR);
            await addMembership(person, `itest-tenant-${randomUUID()}`, 'itest-ws-b', null, EnumRole.USER);
            await addMembership(person, `itest-tenant-${randomUUID()}`, 'itest-ws-removed', new Date());
            await addMembership(other, `itest-tenant-${randomUUID()}`, 'itest-ws-other');

            const ids = await new MemberShipPrismaRepository(tx).listLiveWorkspaceIdsByProfile(person);
            expect([...ids].sort()).toEqual(['itest-ws-a', 'itest-ws-b']);
        });
    });
});

// docs/fix/auth/removed-member-signin.md — sign-in ใช้ findFirst ตัดสินว่ายังเหลือหอพักไหม
describe.skipIf(!process.env.DATABASE_URL)('MemberShipPrismaRepository.findFirst after remove/re-invite (DB)', () => {
    const tenantId = `itest-tenant-${randomUUID()}`;
    afterAll(() => prisma.$disconnect());

    it('Rule D: finds a membership again after it is removed and restored', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {addPerson, addMembership} = seed(tx);
            const person = await addPerson();
            const membership = await addMembership(person, tenantId, 'itest-ws-1', null, EnumRole.OPERATOR);
            const repo = new MemberShipPrismaRepository(tx);

            await repo.softDelete(membership.id);
            expect(await repo.findFirst(person)).toBeNull();

            await repo.restore(membership.id);
            expect(await repo.findFirst(person)).toEqual({workspaceId: 'itest-ws-1', roleId: EnumRole.OPERATOR});
        });
    });
});
