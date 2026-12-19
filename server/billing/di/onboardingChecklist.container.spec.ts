import {describe, it, expect, vi, beforeEach} from 'vitest';

// checklist ตัดสินว่าทั้ง dashboard เป็นหน้าตั้งค่าครั้งแรกหรือไม่ — prod มี 2 replica ที่ cache ไม่แชร์กัน จึงต้องอ่านสดทุกครั้ง
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
const unstableCache = vi.fn((fn: (...args: unknown[]) => unknown) => fn);
vi.mock('next/cache', () => ({unstable_cache: (fn: (...args: unknown[]) => unknown) => unstableCache(fn)}));
vi.mock('@/server/share/libs/prisma', () => ({prisma: {}}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: class {debug() {} info() {} error() {} warn() {}}}));

const paymentMethodCount = vi.fn();
const hasCompletedProfile = vi.fn();
vi.mock('@/server/billing/infrastructure/prisma/paymentMethod.prisma.repository', () => ({
    PaymentMethodPrismaRepository: class {countEverByWorkSpaceId = paymentMethodCount; countActiveByWorkSpaceId = paymentMethodCount},
}));
vi.mock('@/server/billing/infrastructure/prisma/paymentSetupSetting.prisma.repository', () => ({
    PaymentSetupSettingPrismaRepository: class {isSkipped = async () => false},
}));
vi.mock('@/server/tenant/di/workSpacePublic.container', () => ({workSpacePublicService: () => ({hasCompletedProfile})}));

import {onboardingChecklistContainer} from './onboardingChecklist.container';

describe('onboardingChecklistContainer', () => {
    beforeEach(() => {
        unstableCache.mockClear();
        paymentMethodCount.mockReset().mockResolvedValue(0);
        hasCompletedProfile.mockReset();
    });

    it('Rule A: the checklist reflects a shop profile saved since the previous read', async () => {
        hasCompletedProfile.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        const {onboardingChecklistReadUseCase} = onboardingChecklistContainer();

        const before = await onboardingChecklistReadUseCase.handle('ws-1');
        const after = await onboardingChecklistReadUseCase.handle('ws-1');

        expect(before).toMatchObject({hasWorkSpaceProfile: false});
        expect(after).toMatchObject({hasWorkSpaceProfile: true});
    });

    it('Rule A: the checklist read never goes through unstable_cache', async () => {
        hasCompletedProfile.mockResolvedValue(true);

        await onboardingChecklistContainer().onboardingChecklistReadUseCase.handle('ws-1');

        expect(unstableCache).not.toHaveBeenCalled();
    });

    it('wires only the bakery repositories (payment method, payment setup, workspace profile) — no dorm repo', async () => {
        hasCompletedProfile.mockResolvedValue(true);

        const result = await onboardingChecklistContainer().onboardingChecklistReadUseCase.handle('ws-1');

        expect(result).toEqual({
            hasWorkSpaceProfile: true,
            hasPaymentMethod: false,
            paymentSetupSkipped: false,
            hasActivePaymentMethod: false,
        });
    });
});
