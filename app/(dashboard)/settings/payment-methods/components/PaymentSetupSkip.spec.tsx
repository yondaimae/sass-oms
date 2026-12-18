// @vitest-environment jsdom
import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';

vi.mock('@/server/billing/infrastructure/actions/paymentSetupSkip.action', () => ({paymentSetupSkipAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn()})}));

import {paymentSetupSkipAction} from '@/server/billing/infrastructure/actions/paymentSetupSkip.action';
import {PaymentSetupSkip} from './PaymentSetupSkip';

// K9-1 — docs/keen/k9-onboarding-skip-payment-plan.md
beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

describe('PaymentSetupSkip', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule A1: offers "skip for now" with the step explanation while the payment step is not done', async () => {
        vi.mocked(paymentSetupSkipAction).mockResolvedValueOnce(undefined);
        const onSkipped = vi.fn();
        render(<PaymentSetupSkip total={0} paymentStepDone={false} onSkipped={onSkipped}/>);

        expect(screen.getByText(/ใช้แสดงบนบิล ให้ผู้เช่าโอนเข้าบัญชีของคุณโดยตรง/)).toBeInTheDocument();
        expect(screen.getByText(/เราไม่ได้ดึงเงินจากบัญชีนี้/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: 'ข้ามไปก่อน ใส่ทีหลังได้'}));

        await waitFor(() => expect(onSkipped).toHaveBeenCalled());
        expect(paymentSetupSkipAction).toHaveBeenCalledTimes(1);
    });

    it('does not continue when the skip action fails', async () => {
        vi.mocked(paymentSetupSkipAction).mockResolvedValueOnce({success: false, code: 'X', statusCode: 403, message: 'error.common'} as never);
        const onSkipped = vi.fn();
        render(<PaymentSetupSkip total={0} paymentStepDone={false} onSkipped={onSkipped}/>);

        fireEvent.click(screen.getByRole('button', {name: 'ข้ามไปก่อน ใส่ทีหลังได้'}));

        await waitFor(() => expect(paymentSetupSkipAction).toHaveBeenCalled());
        expect(onSkipped).not.toHaveBeenCalled();
    });

    it('Rule E1: shows nothing once the payment step is done (skipped before, or the dorm has/had a method)', () => {
        const {container} = render(<PaymentSetupSkip total={0} paymentStepDone onSkipped={vi.fn()}/>);
        expect(container).toBeEmptyDOMElement();
    });

    it('shows nothing while the workspace has payment methods', () => {
        const {container} = render(<PaymentSetupSkip total={1} paymentStepDone={false} onSkipped={vi.fn()}/>);
        expect(container).toBeEmptyDOMElement();
    });
});
