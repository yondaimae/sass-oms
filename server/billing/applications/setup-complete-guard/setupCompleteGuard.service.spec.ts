import {describe, it, expect, vi} from 'vitest';
import {SetupCompleteGuard} from './setupCompleteGuard.service';
import {BillingSetupIncompleteError} from '@/server/billing/domain/errors/billing.error';
import {OnboardingChecklistReadOrchestrator} from '@/server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator';

const complete = {
    hasWorkSpaceProfile: true, hasPaymentMethod: true, hasCommonExpense: true,
    hasUtilitySetting: true, hasBillingConfig: true, hasRoom: true,
    paymentSetupSkipped: false, hasActivePaymentMethod: true,
};

const makeReader = (status: Partial<typeof complete> = {}) => ({execute: vi.fn().mockResolvedValue({...complete, ...status})});

// BR-40 — docs/fix/business-rules/phase1-br-fixes.md
describe('SetupCompleteGuard', () => {
    it.each([
        'hasWorkSpaceProfile', 'hasPaymentMethod', 'hasCommonExpense', 'hasUtilitySetting', 'hasBillingConfig', 'hasRoom',
    ] as const)('BR-40: blocks while first-time setup is missing %s, even if the page redirect was skipped', async (step) => {
        const reader = makeReader({[step]: false});

        await expect(new SetupCompleteGuard(reader).assertComplete('ws-1')).rejects.toBeInstanceOf(BillingSetupIncompleteError);
        expect(reader.execute).toHaveBeenCalledWith('ws-1');
    });

    it('BR-40: passes once every setup step is done', async () => {
        await expect(new SetupCompleteGuard(makeReader()).assertComplete('ws-1')).resolves.toBeUndefined();
        expect(await new SetupCompleteGuard(makeReader()).isComplete('ws-1')).toBe(true);
    });

    // K9-1 — owner check: หอที่ข้ามขั้นช่องทางชำระเงินยังสร้างบิล/จดมิเตอร์ได้ (guard เดียวกับ invoiceBatchCreate/regenerate/meter)
    // ใช้ checklist orchestrator ตัวจริง (repo เป็น stub) — ไม่ใช่ reader ปลอมที่ตอบ hasPaymentMethod: true เอง
    it('Rule A4: bill generation is allowed for a dorm that skipped the payment step and never had a payment method', async () => {
        const yes = async () => true;
        const reader = new OnboardingChecklistReadOrchestrator(
            {countEverByWorkSpaceId: async () => 0, countActiveByWorkSpaceId: async () => 0} as never,
            {existsByWorkSpaceId: yes} as never,
            {existsByWorkSpaceId: yes} as never,
            {findWorkSpaceExist: yes} as never,
            {existsByWorkSpaceId: yes} as never,
            {hasCompletedProfile: yes} as never,
            {isNotCollected: async () => false} as never,
            {isSkipped: yes} as never,
        );

        await expect(new SetupCompleteGuard(reader).assertComplete('ws-1')).resolves.toBeUndefined();
    });
});
