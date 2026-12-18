// @vitest-environment jsdom
import {beforeAll, beforeEach, describe, it, expect, vi} from 'vitest';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {ConfirmPaymentDialog} from './ConfirmPaymentDialog';
import {storageUploadAction} from '@/server/storage/infrastructure/actions/storageUpload.action';
import {invoiceConfirmPaymentAction} from '@/server/billing/infrastructure/actions/invoiceConfirmPayment.action';
import {invoiceMarkPaidAction} from '@/server/billing/infrastructure/actions/invoiceMarkPaid.action';
import {slipCreateAction} from '@/server/billing/infrastructure/actions/slipCreate.action';

vi.mock('@/server/storage/infrastructure/actions/storageUpload.action', () => ({storageUploadAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/invoiceConfirmPayment.action', () => ({invoiceConfirmPaymentAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/invoiceMarkPaid.action', () => ({invoiceMarkPaidAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/slipCreate.action', () => ({slipCreateAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn(), warning: vi.fn()})}));

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
    URL.createObjectURL = vi.fn(() => 'blob:slip');
    URL.revokeObjectURL = vi.fn();
});

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(storageUploadAction).mockResolvedValue({path: 'payments/ws-1/slip.jpg'} as never);
    vi.mocked(invoiceConfirmPaymentAction).mockResolvedValue({invoiceId: 'inv-1', slipId: 'slip-1', amount: 5000} as never);
});

const data = {roomId: 'room-1', roomNumber: 'A101', invoiceId: 'inv-1', invoiceAmount: 5000};

const renderWithSlip = () => {
    const props = {onClose: vi.fn(), onSuccess: vi.fn()};
    render(<ConfirmPaymentDialog data={data} {...props}/>);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {target: {files: [new File(['x'], 'slip.jpg', {type: 'image/jpeg'})]}});
    return props;
};

const amountInput = () => document.querySelector('input[type="number"]') as HTMLInputElement;
const submit = () => fireEvent.click(screen.getByRole('button', {name: 'ยืนยันการชำระเงิน'}));

// docs/fix/billing/confirm-payment-full-amount.md Rule G
describe('ConfirmPaymentDialog', () => {
    it('Rule G: an amount below the bill total shows a warning and sends nothing', async () => {
        renderWithSlip();
        fireEvent.change(amountInput(), {target: {value: '3000'}});
        submit();

        expect(await screen.findByText(/น้อยกว่ายอดบิล/)).toBeInTheDocument();
        expect(storageUploadAction).not.toHaveBeenCalled();
        expect(invoiceConfirmPaymentAction).not.toHaveBeenCalled();
    });

    it('Rule G: the full amount confirms once through the single-transaction action', async () => {
        const props = renderWithSlip();
        submit();

        await waitFor(() => expect(invoiceConfirmPaymentAction).toHaveBeenCalledOnce());
        expect(invoiceConfirmPaymentAction).toHaveBeenCalledWith(expect.objectContaining({
            invoiceId: 'inv-1',
            amount: 5000,
            slipPath: 'payments/ws-1/slip.jpg',
        }));
        expect(invoiceMarkPaidAction).not.toHaveBeenCalled();
        expect(slipCreateAction).not.toHaveBeenCalled();
        await waitFor(() => expect(props.onSuccess).toHaveBeenCalledOnce());
    });

    it('Rule G: an overpayment is accepted', async () => {
        renderWithSlip();
        fireEvent.change(amountInput(), {target: {value: '5200'}});
        submit();

        await waitFor(() => expect(invoiceConfirmPaymentAction).toHaveBeenCalledWith(expect.objectContaining({amount: 5200})));
    });
});
