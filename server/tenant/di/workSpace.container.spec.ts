import {describe, it, expect, vi, beforeEach} from 'vitest';
import {unstable_cache} from 'next/cache';

// ข้อมูลหอพัก prefill ฟอร์ม settings/information และตัดสินว่าทัวร์เริ่มหรือไม่ — prod มี 2 replica ที่ cache ไม่แชร์กัน ค่าเก่าในฟอร์ม
// ที่ถูกบันทึกซ้ำจะทับค่าใหม่ใน DB จึงต้องอ่านสดทุกครั้ง ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
const findFirst = vi.fn();
vi.mock('@/server/share/libs/prisma', () => ({prisma: {workSpaces: {findFirst: (...args: unknown[]) => findFirst(...args)}}}));
vi.mock('@/server/share/libs/crypto/piiField', () => ({readPII: (value: string | null) => value, writePII: (value: string | null) => value}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: class {debug() {} info() {} error() {} warn() {}}}));
vi.mock('next/cache', () => ({unstable_cache: vi.fn((fn: (...args: unknown[]) => unknown) => fn)}));
vi.mock('@/server/users/di/profilePublic.container', () => ({profilePublicService: () => ({})}));
vi.mock('@/server/users/di/membershipAccessPublic.container', () => ({membershipAccessPublicService: () => ({})}));
vi.mock('@/server/storage/di/storagePublic.container', () => ({storagePublicService: () => ({createSignedUrl: vi.fn()})}));

import {workSpaceContainer} from './workSpace.container';

const row = (name: string) => ({
    id: 'ws-1', name, description: null, logoUrl: null, logoPath: null, logoBucket: null, address: 'addr', mobile: null, phone: null,
    tenantId: 't-1', createdAt: new Date(), updatedAt: new Date(), deletedAt: null, setupCompletedAt: null, tourCompletedAt: null,
});

describe('workSpaceContainer — workspace profile read', () => {
    beforeEach(() => {
        vi.mocked(unstable_cache).mockClear();
        findFirst.mockReset();
    });

    it('Rule B: the workspace profile read returns the latest saved name, not an earlier one', async () => {
        findFirst.mockResolvedValueOnce(row('หอเก่า')).mockResolvedValueOnce(row('หอใหม่'));
        const {workSpaceProfileReadUseCase} = workSpaceContainer();

        expect(await workSpaceProfileReadUseCase.handle('ws-1')).toMatchObject({name: 'หอเก่า'});
        expect(await workSpaceProfileReadUseCase.handle('ws-1')).toMatchObject({name: 'หอใหม่'});
    });

    it('Rule B: the workspace profile read never goes through unstable_cache', async () => {
        findFirst.mockResolvedValue(row('หอพักทดสอบ'));

        await workSpaceContainer().workSpaceProfileReadUseCase.handle('ws-1');

        expect(unstable_cache).not.toHaveBeenCalled();
    });
});
