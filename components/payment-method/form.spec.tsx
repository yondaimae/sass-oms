// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import PaymentMethodForm from './form';
import {paymentMethodCreateAction} from '@/server/billing/infrastructure/actions/paymentMethodCreate.action';
import {decodeQrFromFile} from './decodeQrFromFile';
import {MessageKeyMap} from '@/messages';

vi.mock('i18next', () => ({t: (key: string) => key}));
vi.mock('@/server/billing/infrastructure/actions/paymentMethodCreate.action', () => ({
    paymentMethodCreateAction: vi.fn().mockResolvedValue({success: true}),
}));
vi.mock('@/server/billing/infrastructure/actions/paymentMethodUpdate.action', () => ({
    paymentMethodUpdateAction: vi.fn().mockResolvedValue({success: true}),
}));
vi.mock('./decodeQrFromFile', () => ({decodeQrFromFile: vi.fn()}));
vi.mock('qrcode.react', () => ({
    QRCodeSVG: ({value}: { value: string }) => <svg data-testid="qr-preview" data-value={value}/>,
}));

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
global.ResizeObserver = ResizeObserverMock;

const THAI_QR = '00020101021129370016A000000677010111011300668123456785802TH530376463045D82';

const bankDefaults = {
    type: 'BANK_TRANSFER' as const,
    label: 'ธนาคารกสิกรไทย',
    bankName: 'กสิกรไทย',
    accountNumber: '1234567890',
    isActive: true,
    sortOrder: 0,
};

const fileInput = (container: HTMLElement) => container.querySelector('input[type="file"]') as HTMLInputElement;
const upload = (container: HTMLElement) =>
    fireEvent.change(fileInput(container), {target: {files: [new File(['x'], 'qr.png', {type: 'image/png'})]}});

describe('PaymentMethodForm', () => {
    beforeEach(() => vi.clearAllMocks());

    it('PromptPay: has no QR upload and submits the PromptPay number', async () => {
        const {container} = render(
            <PaymentMethodForm mode="add" onSuccess={vi.fn()}
                               defaultValues={{type: 'PROMPTPAY_QR', label: 'พร้อมเพย์', isActive: true, sortOrder: 0}}/>,
        );
        expect(fileInput(container)).toBeNull();

        fireEvent.change(screen.getByPlaceholderText('เช่น 08xxxxxxxx'), {target: {value: '0812345678'}});
        fireEvent.click(screen.getByRole('button', {name: /บันทึก/}));

        await waitFor(() => expect(paymentMethodCreateAction).toHaveBeenCalledWith(
            expect.objectContaining({type: 'PROMPTPAY_QR', promptPayId: '0812345678'}),
        ));
    });

    it('PromptPay: shows a QR preview once the number is valid', () => {
        render(
            <PaymentMethodForm mode="add" onSuccess={vi.fn()}
                               defaultValues={{type: 'PROMPTPAY_QR', label: 'พร้อมเพย์', isActive: true, sortOrder: 0}}/>,
        );
        expect(screen.queryByTestId('qr-preview')).not.toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('เช่น 08xxxxxxxx'), {target: {value: '0812345678'}});
        expect(screen.getByTestId('qr-preview')).toBeInTheDocument();
    });

    it('Bank transfer: has no PromptPay number field', () => {
        render(<PaymentMethodForm mode="add" onSuccess={vi.fn()} defaultValues={bankDefaults}/>);
        expect(screen.queryByPlaceholderText('เช่น 08xxxxxxxx')).not.toBeInTheDocument();
    });

    // Rule F — รูปที่ไม่มี QR ถูกปฏิเสธที่ฟอร์ม
    it('shows an error and keeps qrPayload empty when the image has no QR code', async () => {
        vi.mocked(decodeQrFromFile).mockResolvedValueOnce(null);
        const {container} = render(<PaymentMethodForm mode="add" onSuccess={vi.fn()} defaultValues={bankDefaults}/>);

        upload(container);
        expect(await screen.findByText(MessageKeyMap.validate.qrNotFound)).toBeInTheDocument();
        expect(screen.queryByTestId('qr-preview')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', {name: /บันทึก/}));
        await waitFor(() => expect(screen.getByRole('button', {name: /บันทึก/})).not.toBeDisabled());
        expect(screen.getByText(MessageKeyMap.validate.qrNotFound)).toBeInTheDocument();
        expect(paymentMethodCreateAction).not.toHaveBeenCalled();
    });

    it('requires a QR for bank transfer when nothing was uploaded', async () => {
        render(<PaymentMethodForm mode="add" onSuccess={vi.fn()} defaultValues={bankDefaults}/>);
        fireEvent.click(screen.getByRole('button', {name: /บันทึก/}));
        expect(await screen.findByText(MessageKeyMap.validate.required)).toBeInTheDocument();
        expect(paymentMethodCreateAction).not.toHaveBeenCalled();
    });

    it('sets qrPayload from the decoded QR and shows the preview', async () => {
        vi.mocked(decodeQrFromFile).mockResolvedValueOnce(THAI_QR);
        const {container} = render(<PaymentMethodForm mode="add" onSuccess={vi.fn()} defaultValues={bankDefaults}/>);

        upload(container);
        expect(await screen.findByTestId('qr-preview')).toHaveAttribute('data-value', THAI_QR);

        fireEvent.click(screen.getByRole('button', {name: /บันทึก/}));
        await waitFor(() => expect(paymentMethodCreateAction).toHaveBeenCalledWith(
            expect.objectContaining({type: 'BANK_TRANSFER', qrPayload: THAI_QR}),
        ));
    });
});
