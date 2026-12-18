import {describe, it, expect, vi, beforeEach} from 'vitest';
import {unstable_cache} from 'next/cache';

// container สร้าง Prisma/logger จริง — mock ให้สร้างได้โดยไม่ต่อ DB
const findFirst = vi.fn();
vi.mock('@/server/share/libs/prisma', () => ({prisma: {billingConfig: {findFirst: (...args: unknown[]) => findFirst(...args)}}}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: class {debug() {} info() {} error() {} warn() {}}}));
vi.mock('next/cache', () => ({unstable_cache: vi.fn((fn: (...args: unknown[]) => unknown) => fn)}));

import {billingConfigPublicService} from './billingConfigPublic.container';

// A2 — production มี 2 replica และ cache ไม่แชร์ระหว่างกัน meter ใช้วันตัดรอบเป็น guard จึงต้องอ่านสดเสมอ
// ดู docs/fix/cache/a2-uncache-guard-reads.md
describe('billingConfigPublicService', () => {
    beforeEach(() => {
        vi.mocked(unstable_cache).mockClear();
        findFirst.mockReset();
    });

    it('Rule A: meter reads the billing config fresh on every call, never through the per-instance cache', async () => {
        findFirst.mockResolvedValue({cutoffDay: 20, invoiceOrientation: 'PORTRAIT'});
        const service = billingConfigPublicService();

        await service.findByWorkSpaceId('ws-1');
        await service.findByWorkSpaceId('ws-1');

        expect(findFirst).toHaveBeenCalledTimes(2);
        expect(unstable_cache).not.toHaveBeenCalled();
    });

    it('Rule A: meter sees a changed cut-off day on the very next call', async () => {
        findFirst
            .mockResolvedValueOnce({cutoffDay: 20, invoiceOrientation: 'PORTRAIT'})
            .mockResolvedValueOnce({cutoffDay: 5, invoiceOrientation: 'PORTRAIT'});
        const service = billingConfigPublicService();

        expect((await service.findByWorkSpaceId('ws-1')).cutOffDay).toBe(20);
        expect((await service.findByWorkSpaceId('ws-1')).cutOffDay).toBe(5);
    });
});
