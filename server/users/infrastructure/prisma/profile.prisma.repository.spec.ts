import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProfilePrismaRepository} from './profile.prisma.repository';
import {ProfileEntity} from '@/server/users/domain/entities/profile.entity';
import {PrismaClient} from '@/server/share/libs/prisma';
import * as piiCipher from '@/server/share/libs/crypto/piiCipher';

vi.mock('@/server/share/libs/crypto/piiCipher', () => ({
    encryptPII: vi.fn((value: string) => `enc(${value})`),
    decryptPII: vi.fn((value: string) => value.replace(/^enc\((.*)\)$/, '$1')),
}));

const makeRow = (overrides: Partial<Record<string, unknown>> = {}) => ({
    id: 'p1',
    email: 'a@test.com',
    firstName: 'enc(Somchai)',
    lastName: 'enc(Jaidee)',
    phone: null,
    avatarUrl: null,
    avatarPath: null,
    avatarBucket: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    ...overrides,
});

const makePrisma = (overrides: {
    create?: unknown;
    update?: unknown;
    findUnique?: unknown;
    findMany?: unknown[];
} = {}) =>
    ({
        profile: {
            create: vi.fn().mockResolvedValue(overrides.create ?? null),
            update: vi.fn().mockResolvedValue(overrides.update ?? null),
            findUnique: vi.fn().mockResolvedValue(overrides.findUnique ?? null),
            findMany: vi.fn().mockResolvedValue(overrides.findMany ?? []),
        },
    }) as unknown as PrismaClient;

describe('ProfilePrismaRepository', () => {
    beforeEach(() => {
        vi.mocked(piiCipher.encryptPII).mockClear();
        vi.mocked(piiCipher.decryptPII).mockClear();
    });

    it('encrypts firstName and lastName before persisting on create (Rule A)', async () => {
        const prisma = makePrisma({create: makeRow()});
        const repo = new ProfilePrismaRepository(prisma);

        await repo.create({id: 'p1', email: 'a@test.com', firstName: 'Somchai', lastName: 'Jaidee'});

        expect(piiCipher.encryptPII).toHaveBeenCalledWith('Somchai');
        expect(piiCipher.encryptPII).toHaveBeenCalledWith('Jaidee');
        expect(prisma.profile.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({firstName: 'enc(Somchai)', lastName: 'enc(Jaidee)'}),
            }),
        );
    });

    it('decrypts the persisted row back to plaintext on create result (Rule B)', async () => {
        const prisma = makePrisma({create: makeRow()});
        const repo = new ProfilePrismaRepository(prisma);

        const result = await repo.create({id: 'p1', email: 'a@test.com', firstName: 'Somchai', lastName: 'Jaidee'});

        expect(result?.fullName).toBe('Somchai Jaidee');
    });

    it('encrypts phone when present on update (Rule A)', async () => {
        const entity = ProfileEntity.create({id: 'p1', email: 'a@test.com', firstName: 'Somchai', lastName: 'Jaidee', phone: '0800000000'});
        const prisma = makePrisma({update: makeRow({phone: 'enc(0800000000)'})});
        const repo = new ProfilePrismaRepository(prisma);

        await repo.update(entity);

        expect(piiCipher.encryptPII).toHaveBeenCalledWith('0800000000');
        expect(prisma.profile.update).toHaveBeenCalledWith(
            expect.objectContaining({data: expect.objectContaining({phone: 'enc(0800000000)'})}),
        );
    });

    it('does not call encryptPII for phone when phone is null (Rule C)', async () => {
        const entity = ProfileEntity.create({id: 'p1', email: 'a@test.com', firstName: 'Somchai', lastName: 'Jaidee', phone: null});
        const prisma = makePrisma({update: makeRow({phone: null})});
        const repo = new ProfilePrismaRepository(prisma);

        await repo.update(entity);

        expect(piiCipher.encryptPII).not.toHaveBeenCalledWith(null);
        expect(prisma.profile.update).toHaveBeenCalledWith(
            expect.objectContaining({data: expect.objectContaining({phone: null})}),
        );
    });

    it('decrypts firstName/lastName/phone when reading via findProfileById (Rule B)', async () => {
        const prisma = makePrisma({findUnique: makeRow({phone: 'enc(0800000000)'})});
        const repo = new ProfilePrismaRepository(prisma);

        const entity = await repo.findProfileById('p1');

        expect(entity?.firstName).toBe('Somchai');
        expect(entity?.lastName).toBe('Jaidee');
        expect(entity?.phone).toBe('0800000000');
    });

    it('does not call decryptPII for phone when phone is null (Rule C)', async () => {
        const prisma = makePrisma({findUnique: makeRow({phone: null})});
        const repo = new ProfilePrismaRepository(prisma);

        const entity = await repo.findProfileById('p1');

        expect(entity?.phone).toBeNull();
        expect(piiCipher.decryptPII).not.toHaveBeenCalledWith(null);
    });

    it('returns decrypted entities for findManyByIds', async () => {
        const prisma = makePrisma({findMany: [makeRow()]});
        const repo = new ProfilePrismaRepository(prisma);

        const entities = await repo.findManyByIds(['p1']);

        expect(prisma.profile.findMany).toHaveBeenCalledWith(expect.objectContaining({where: {id: {in: ['p1']}}}));
        expect(entities).toHaveLength(1);
        expect(entities[0].firstName).toBe('Somchai');
    });

    it('skips the query and returns [] when ids is empty', async () => {
        const prisma = makePrisma();
        const repo = new ProfilePrismaRepository(prisma);

        const entities = await repo.findManyByIds([]);

        expect(entities).toEqual([]);
        expect(prisma.profile.findMany).not.toHaveBeenCalled();
    });
});

// phase 2 — docs/fix/architecture/phase2-tenant-context-rooms-users.md
describe('ProfilePrismaRepository.assignToMemberShip', () => {
    it('Rule B: stores the tenantId on the new membership', async () => {
        const client = {membership: {create: vi.fn().mockResolvedValue({})}};
        await new ProfilePrismaRepository(client as unknown as PrismaClient).assignToMemberShip('p1', 'ws-1', 'OWNER', 'tenant-1');
        expect(client.membership.create).toHaveBeenCalledWith({
            data: {profileId: 'p1', workspaceId: 'ws-1', roleId: 'OWNER', tenantId: 'tenant-1'},
        });
    });
});
