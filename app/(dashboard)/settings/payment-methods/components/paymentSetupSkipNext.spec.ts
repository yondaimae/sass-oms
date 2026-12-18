import {describe, expect, it} from 'vitest';
import {IResponseOnboardingChecklistStatus} from '@/server/billing/applications/dto/onboardingChecklist.dto';
import {nextAfterPaymentSkip} from './paymentSetupSkipNext';

const checklist = (over: Partial<IResponseOnboardingChecklistStatus> = {}): IResponseOnboardingChecklistStatus => ({
    hasWorkSpaceProfile: true,
    hasPaymentMethod: false,
    hasCommonExpense: true,
    hasUtilitySetting: true,
    hasBillingConfig: true,
    hasRoom: true,
    paymentSetupSkipped: false,
    hasActivePaymentMethod: false,
    ...over,
});

describe('nextAfterPaymentSkip', () => {
    // ถ้า push ไป /settings ตอนขั้นนี้เป็นขั้นสุดท้าย /settings redirect ไป /settings/profile แข่งกับ OnboardingCompleteRedirect ที่พาไป "/"
    it('Rule A1: when payment was the last missing step, only refresh so the layout sends the owner to the dashboard', () => {
        expect(nextAfterPaymentSkip(checklist())).toBe('refresh');
    });

    it('Rule A1: when other steps are still missing, go to /settings to open the next missing step', () => {
        expect(nextAfterPaymentSkip(checklist({hasRoom: false}))).toBe('next-step');
        expect(nextAfterPaymentSkip(checklist({hasCommonExpense: false}))).toBe('next-step');
    });

    it('goes to the next step when the checklist could not be read', () => {
        expect(nextAfterPaymentSkip(null)).toBe('next-step');
    });
});
