// @vitest-environment jsdom
import {describe, it, expect, vi} from 'vitest';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import BillingConfigForm from './form';
import {billingConfigCreateAction} from '@/server/billing/infrastructure/actions/billingConfigCreate.action';

vi.mock('@/server/billing/infrastructure/actions/billingConfigCreate.action', () => ({
    billingConfigCreateAction: vi.fn().mockResolvedValue({success: true}),
}));
vi.mock('@/server/billing/infrastructure/actions/billingConfigUpdate.action', () => ({
    billingConfigUpdateAction: vi.fn().mockResolvedValue({success: true}),
}));

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
global.ResizeObserver = ResizeObserverMock;

describe('BillingConfigForm — invoiceOrientation', () => {
    it('submits invoiceOrientation: LANDSCAPE after the user selects the landscape radio option', async () => {
        render(
            <BillingConfigForm
                mode="add"
                onSuccess={vi.fn()}
                defaultValues={{cutoffDay: 25, invoiceOrientation: 'PORTRAIT'}}
            />,
        );

        fireEvent.click(screen.getByRole('radio', {name: /แนวนอน/}));
        fireEvent.click(screen.getByRole('button', {name: /บันทึก/}));

        await waitFor(() => {
            expect(billingConfigCreateAction).toHaveBeenCalledWith(
                expect.objectContaining({invoiceOrientation: 'LANDSCAPE'}),
            );
        });
    });

    it('keeps invoiceOrientation: PORTRAIT by default when the user does not touch the radio group', async () => {
        render(
            <BillingConfigForm
                mode="add"
                onSuccess={vi.fn()}
                defaultValues={{cutoffDay: 25, invoiceOrientation: 'PORTRAIT'}}
            />,
        );

        fireEvent.click(screen.getByRole('button', {name: /บันทึก/}));

        await waitFor(() => {
            expect(billingConfigCreateAction).toHaveBeenCalledWith(
                expect.objectContaining({invoiceOrientation: 'PORTRAIT'}),
            );
        });
    });
});
