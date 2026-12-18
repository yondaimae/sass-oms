import {describe, it, expect, vi} from 'vitest';
import {PlatformAdminPrismaRepository} from './platformAdmin.prisma.repository';
import {PrismaClient} from '@/server/share/libs/prisma';

describe('PlatformAdminPrismaRepository', () => {
    it('isPlatformAdmin ignores soft-deleted admin rows', async () => {
        const count = vi.fn().mockResolvedValue(0);
        const prisma = {platformAdmin: {count}} as unknown as PrismaClient;

        const result = await new PlatformAdminPrismaRepository(prisma).isPlatformAdmin('p-1');

        expect(result).toBe(false);
        expect(count).toHaveBeenCalledWith({where: {profileId: 'p-1', deletedAt: null}});
    });

    it('isPlatformAdmin is true when an active row exists', async () => {
        const prisma = {platformAdmin: {count: vi.fn().mockResolvedValue(1)}} as unknown as PrismaClient;
        expect(await new PlatformAdminPrismaRepository(prisma).isPlatformAdmin('p-1')).toBe(true);
    });

    // phase 6 — อ่านเฉพาะตารางของตัวเอง ชื่อ/อีเมลไป resolve ที่ users (docs/fix/architecture/phase6-boundary-closeout.md)
    it('listActiveProfileIds reads only its own table, never the profile', async () => {
        const findMany = vi.fn().mockResolvedValue([{profileId: 'p-1'}, {profileId: 'p-2'}]);
        const prisma = {platformAdmin: {findMany}} as unknown as PrismaClient;

        const ids = await new PlatformAdminPrismaRepository(prisma).listActiveProfileIds();

        expect(ids).toEqual(['p-1', 'p-2']);
        expect(findMany).toHaveBeenCalledWith({where: {deletedAt: null}, select: {profileId: true}});
    });
});
