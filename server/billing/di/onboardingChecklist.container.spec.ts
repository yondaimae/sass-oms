import {describe, it, expect, vi, beforeEach} from 'vitest';

// checklist ตัดสินว่าทั้ง dashboard เป็นหน้าตั้งค่าครั้งแรกหรือไม่ — prod มี 2 replica ที่ cache ไม่แชร์กัน จึงต้องอ่านสดทุกครั้ง
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
const unstableCache = vi.fn((fn: (...args: unknown[]) => unknown) => fn);
vi.mock('next/cache', () => ({unstable_cache: (fn: (...args: unknown[]) => unknown) => unstableCache(fn)}));
vi.mock('@/server/share/libs/prisma', () => ({prisma: {}}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: class {debug() {} info() {} error() {} warn() {}}}));

const paymentMethodCount = vi.fn();
const hasCompletedProfile = vi.fn();
const hasActiveProduct = vi.fn();
const hasActivePackType = vi.fn();
vi.mock('@/server/billing/infrastructure/prisma/paymentMethod.prisma.repository', () => ({
    PaymentMethodPrismaRepository: class {countEverByWorkSpaceId = paymentMethodCount; countActiveByWorkSpaceId = paymentMethodCount},
}));
vi.mock('@/server/tenant/di/workSpacePublic.container', () => ({workSpacePublicService: () => ({hasCompletedProfile})}));
// B2 — catalog อ่านผ่าน Public Service เท่านั้น (ไม่ import repository ของ catalog ตรง)
vi.mock('@/server/catalog/di/productPublic.container', () => ({productPublicService: () => ({hasActiveProduct})}));
// B3 — แพ็กอ่านผ่าน Public Service ของ catalog เช่นกัน
vi.mock('@/server/catalog/di/packTypePublic.container', () => ({packTypePublicService: () => ({hasActivePackType})}));

import {onboardingChecklistContainer} from './onboardingChecklist.container';

describe('onboardingChecklistContainer', () => {
    beforeEach(() => {
        unstableCache.mockClear();
        paymentMethodCount.mockReset().mockResolvedValue(0);
        hasCompletedProfile.mockReset();
        hasActiveProduct.mockReset().mockResolvedValue(true);
        hasActivePackType.mockReset().mockResolvedValue(true);
    });

    it('Rule F: the checklist reflects a pack type added since the previous read (no cache across replicas)', async () => {
        hasCompletedProfile.mockResolvedValue(true);
        hasActivePackType.mockReset().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        const {onboardingChecklistReadUseCase} = onboardingChecklistContainer();

        expect(await onboardingChecklistReadUseCase.handle('ws-1')).toMatchObject({hasPackType: false});
        expect(await onboardingChecklistReadUseCase.handle('ws-1')).toMatchObject({hasPackType: true});
    });

    it('Rule E: the checklist reflects a product added since the previous read (no cache across replicas)', async () => {
        hasCompletedProfile.mockResolvedValue(true);
        hasActiveProduct.mockReset().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
        const {onboardingChecklistReadUseCase} = onboardingChecklistContainer();

        expect(await onboardingChecklistReadUseCase.handle('ws-1')).toMatchObject({hasProduct: false});
        expect(await onboardingChecklistReadUseCase.handle('ws-1')).toMatchObject({hasProduct: true});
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

    it('wires only the bakery repositories (payment method, workspace profile, catalog product + pack type) — no dorm repo', async () => {
        hasCompletedProfile.mockResolvedValue(true);

        const result = await onboardingChecklistContainer().onboardingChecklistReadUseCase.handle('ws-1');

        expect(hasActiveProduct).toHaveBeenCalledWith('ws-1');
        expect(hasActivePackType).toHaveBeenCalledWith('ws-1');
        expect(result).toEqual({
            hasWorkSpaceProfile: true,
            hasProduct: true,
            hasPackType: true,
            hasPaymentMethod: false,
            hasActivePaymentMethod: false,
        });
    });
});
