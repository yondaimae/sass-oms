import {describe, it, expect} from 'vitest';
import {IResponseOnboardingChecklistStatus, isOnboardingComplete} from './onboardingChecklist.dto';

const complete: IResponseOnboardingChecklistStatus = {
    hasWorkSpaceProfile: true,
    hasPaymentMethod: true,
    hasCommonExpense: true,
    hasUtilitySetting: true,
    hasBillingConfig: true,
    hasRoom: true,
    paymentSetupSkipped: false,
    hasActivePaymentMethod: true,
};

describe('isOnboardingComplete', () => {
    it('returns true when every required flag is true', () => {
        expect(isOnboardingComplete(complete)).toBe(true);
    });

    it.each([
        ['hasWorkSpaceProfile'],
        ['hasPaymentMethod'],
        ['hasCommonExpense'],
        ['hasUtilitySetting'],
        ['hasBillingConfig'],
        ['hasRoom'],
    ] as const)('returns false when %s is false (all others true)', (flag) => {
        const checklist = {...complete, [flag]: false};
        expect(isOnboardingComplete(checklist)).toBe(false);
    });

    // K9-1 — hasPaymentMethod = "ขั้นช่องทางชำระเงินเสร็จ" (เคยมีช่องทาง หรือข้ามไว้) ไม่ใช่ "มีช่องทางที่ใช้งานอยู่"
    it('ignores hasActivePaymentMethod — a dorm with no active method but a done payment step is complete', () => {
        expect(isOnboardingComplete({...complete, hasActivePaymentMethod: false, paymentSetupSkipped: true})).toBe(true);
    });
});
