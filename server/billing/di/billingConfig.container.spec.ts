import {describe, it, expect, vi, beforeEach} from 'vitest';
import {unstable_cache} from 'next/cache';

const findFirst = vi.fn();
vi.mock('@/server/share/libs/prisma', () => ({prisma: {billingConfig: {findFirst: (...args: unknown[]) => findFirst(...args)}}}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: class {debug() {} info() {} error() {} warn() {}}}));
vi.mock('next/cache', () => ({unstable_cache: vi.fn((fn: (...args: unknown[]) => unknown) => fn)}));

import {BillingConfigContainer} from './billingConfig.container';

// วันตัดรอบเลือกเดือนรอบบิลเริ่มต้นและเปิด/ปิดปุ่มบันทึกมิเตอร์ — prod มี 2 replica ที่ cache ไม่แชร์กัน จึงต้องอ่านสดทุกครั้ง
// (แทน Rule B ของ A2 ที่เคยคง cache ไว้) ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
describe('BillingConfigContainer', () => {
    beforeEach(() => {
        vi.mocked(unstable_cache).mockClear();
        findFirst.mockReset();
    });

    it('Rule C: the billing config read returns the latest cut-off day', async () => {
        findFirst
            .mockResolvedValueOnce({cutoffDay: 20, invoiceOrientation: 'PORTRAIT'})
            .mockResolvedValueOnce({cutoffDay: 5, invoiceOrientation: 'PORTRAIT'});
        const {billingConfigReadUseCase} = BillingConfigContainer();

        expect(await billingConfigReadUseCase.handle('ws-1')).toMatchObject({cutOffDay: 20});
        expect(await billingConfigReadUseCase.handle('ws-1')).toMatchObject({cutOffDay: 5});
    });

    it('Rule C: the billing config read never goes through unstable_cache', async () => {
        findFirst.mockResolvedValue({cutoffDay: 20, invoiceOrientation: 'PORTRAIT'});

        await BillingConfigContainer().billingConfigReadUseCase.handle('ws-1');

        expect(unstable_cache).not.toHaveBeenCalled();
    });
});
