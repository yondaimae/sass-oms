import {describe, it, expect, vi, beforeEach} from 'vitest';

// checklist ตัดสินว่าทั้ง dashboard เป็นหน้าตั้งค่าครั้งแรกหรือไม่ — prod มี 2 replica ที่ cache ไม่แชร์กัน จึงต้องอ่านสดทุกครั้ง
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
const unstableCache = vi.fn((fn: (...args: unknown[]) => unknown) => fn);
vi.mock('next/cache', () => ({unstable_cache: (fn: (...args: unknown[]) => unknown) => unstableCache(fn)}));
vi.mock('@/server/share/libs/prisma', () => ({prisma: {}}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: class {debug() {} info() {} error() {} warn() {}}}));

const paymentMethodCount = vi.fn();
vi.mock('@/server/billing/infrastructure/prisma/paymentMethod.prisma.repository', () => ({
    PaymentMethodPrismaRepository: class {countEverByWorkSpaceId = paymentMethodCount; countActiveByWorkSpaceId = paymentMethodCount},
}));
vi.mock('@/server/billing/infrastructure/prisma/commonExpense.prisma.repository', () => ({
    CommonExpensePrismaRepository: class {existsByWorkSpaceId = async () => true},
}));
vi.mock('@/server/billing/infrastructure/prisma/utilitySetting.prisma.repository', () => ({
    UtilitySettingPrismaRepository: class {existsByWorkSpaceId = async () => true},
}));
vi.mock('@/server/billing/infrastructure/prisma/billingConfig.prisma.repository', () => ({
    BillingConfigPrismaRepository: class {findWorkSpaceExist = async () => true},
}));
vi.mock('@/server/billing/infrastructure/prisma/commonExpenseSetting.prisma.repository', () => ({
    CommonExpenseSettingPrismaRepository: class {isNotCollected = async () => false},
}));
vi.mock('@/server/billing/infrastructure/prisma/paymentSetupSetting.prisma.repository', () => ({
    PaymentSetupSettingPrismaRepository: class {isSkipped = async () => false},
}));
vi.mock('@/server/rooms/di/roomPublic.container', () => ({roomPublicService: () => ({existsByWorkSpaceId: async () => true})}));
vi.mock('@/server/tenant/di/workSpacePublic.container', () => ({workSpacePublicService: () => ({hasCompletedProfile: async () => true})}));

import {onboardingChecklistContainer} from './onboardingChecklist.container';

describe('onboardingChecklistContainer', () => {
    beforeEach(() => {
        unstableCache.mockClear();
        paymentMethodCount.mockReset();
    });

    it('Rule A: the checklist reflects a step saved since the previous read', async () => {
        paymentMethodCount.mockResolvedValueOnce(0).mockResolvedValueOnce(0).mockResolvedValueOnce(1).mockResolvedValueOnce(1);
        const {onboardingChecklistReadUseCase} = onboardingChecklistContainer();

        const before = await onboardingChecklistReadUseCase.handle('ws-1');
        const after = await onboardingChecklistReadUseCase.handle('ws-1');

        expect(before).toMatchObject({hasPaymentMethod: false});
        expect(after).toMatchObject({hasPaymentMethod: true});
    });

    it('Rule A: the checklist read never goes through unstable_cache', async () => {
        paymentMethodCount.mockResolvedValue(1);

        await onboardingChecklistContainer().onboardingChecklistReadUseCase.handle('ws-1');

        expect(unstableCache).not.toHaveBeenCalled();
    });
});
