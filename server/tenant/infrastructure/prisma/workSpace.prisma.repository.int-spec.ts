import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {WorkSpacePrismaRepository} from './workSpace.prisma.repository';
import {isEncryptedPII} from '@/server/share/libs/crypto/piiCipher';

// Integration: ยิง dev DB จริง — rollback ทุกข้อ — "หอพักของฉัน" ข้าม tenant ดู docs/fix/users/add-member-from-other-tenant.md
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 30000})).rejects.toBeInstanceOf(Rollback);
};

const addTenant = (tx: ITransactionClient, name: string) =>
    tx.tenant.create({data: {name, planId: 'FreeTrial', status: 'TRIALING'}});

describe.skipIf(!process.env.DATABASE_URL)('WorkSpacePrismaRepository.findManyByIds', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule H: returns live workspaces of any tenant in one call and skips deleted ones', async () => {
        await inRolledBackTransaction(async (tx) => {
            const tenantA = await addTenant(tx, 'itest-ws-a');
            const tenantB = await addTenant(tx, 'itest-ws-b');
            const own = await tx.workSpaces.create({data: {name: 'itest-own', tenantId: tenantA.id}});
            const other = await tx.workSpaces.create({data: {name: 'itest-other', tenantId: tenantB.id}});
            const deleted = await tx.workSpaces.create({data: {name: 'itest-deleted', tenantId: tenantB.id, deletedAt: new Date()}});

            const result = await new WorkSpacePrismaRepository(tx).findManyByIds([own.id, other.id, deleted.id]);

            expect(result.map((w) => w.id).sort()).toEqual([own.id, other.id].sort());
            expect(result.find((w) => w.id === other.id)?.tenantId).toBe(tenantB.id);
        });
    });

    it('returns nothing for an empty id list without querying', async () => {
        expect(await new WorkSpacePrismaRepository(prisma).findManyByIds([])).toEqual([]);
    });
});

// F5 Rule E/G — docs/fix/security/encrypt-remaining-pii-f5.md
describe.skipIf(!process.env.DATABASE_URL)('WorkSpacePrismaRepository — encrypted contact fields', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule E: stores workspace address, mobile and phone encrypted and reads them back as plaintext', async () => {
        await inRolledBackTransaction(async (tx) => {
            const tenant = await addTenant(tx, 'itest-ws-pii');
            const repo = new WorkSpacePrismaRepository(tx);
            const created = await repo.create({name: 'itest-pii', tenantId: tenant.id});
            const workSpace = (await repo.findById(created!.id))!;
            workSpace.updateProfile({name: 'itest-pii', address: '1/2 ถนน itest', mobile: '0812223333', phone: '021112222'});
            await repo.update(workSpace);

            const raw = await tx.workSpaces.findUniqueOrThrow({where: {id: created!.id}});
            for (const field of ['address', 'mobile', 'phone'] as const) expect(isEncryptedPII(raw[field]!), field).toBe(true);
            expect(raw.name).toBe('itest-pii');

            const found = await repo.findById(created!.id);
            expect([found?.address, found?.mobile, found?.phone]).toEqual(['1/2 ถนน itest', '0812223333', '021112222']);
            const listed = await repo.listByTenantId(tenant.id);
            expect(listed[0].mobile).toBe('0812223333');
        });
    });

    it('Rule E: keeps empty contact fields as null', async () => {
        await inRolledBackTransaction(async (tx) => {
            const tenant = await addTenant(tx, 'itest-ws-pii-empty');
            const created = await new WorkSpacePrismaRepository(tx).create({name: 'itest-empty', tenantId: tenant.id});
            const raw = await tx.workSpaces.findUniqueOrThrow({where: {id: created!.id}});
            expect([raw.address, raw.mobile, raw.phone]).toEqual([null, null, null]);
        });
    });

    it('Rule G: reads a legacy plaintext workspace (before backfill) unchanged', async () => {
        await inRolledBackTransaction(async (tx) => {
            const tenant = await addTenant(tx, 'itest-ws-legacy');
            const row = await tx.workSpaces.create({data: {name: 'itest-legacy', tenantId: tenant.id, phone: '029998888'}});
            expect((await new WorkSpacePrismaRepository(tx).findById(row.id))?.phone).toBe('029998888');
        });
    });
});
