// @vitest-environment jsdom
import {beforeAll, beforeEach, describe, it, expect, vi} from 'vitest';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {MarkPaidWithoutSlipDialog} from './MarkPaidWithoutSlipDialog';
import {invoiceMarkPaidAction} from '@/server/billing/infrastructure/actions/invoiceMarkPaid.action';

vi.mock('@/server/billing/infrastructure/actions/invoiceMarkPaid.action', () => ({invoiceMarkPaidAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn(), warning: vi.fn()})}));

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(invoiceMarkPaidAction).mockResolvedValue(undefined as never);
});

const data = {roomNumber: 'A101', invoiceId: 'inv-1', invoiceAmount: 5000};

// docs/fix/billing/confirm-payment-full-amount.md Rule F — ชำระรายห้องแบบไม่มีสลิป (เงินสด / ผ่อนชำระที่ได้รับครบแล้ว)
describe('MarkPaidWithoutSlipDialog', () => {
    it('Rule F: tells the owner which room and the full amount before confirming', () => {
        render(<MarkPaidWithoutSlipDialog data={data} onClose={vi.fn()} onSuccess={vi.fn()}/>);
        expect(screen.getByText(/A101/)).toBeInTheDocument();
        expect(screen.getByText(/5,000\.00/)).toBeInTheDocument();
    });

    it('Rule F: confirming marks only this bill paid', async () => {
        const props = {onClose: vi.fn(), onSuccess: vi.fn()};
        render(<MarkPaidWithoutSlipDialog data={data} {...props}/>);
        fireEvent.click(screen.getByRole('button', {name: 'ยืนยันชำระแล้ว'}));

        await waitFor(() => expect(invoiceMarkPaidAction).toHaveBeenCalledOnce());
        expect(invoiceMarkPaidAction).toHaveBeenCalledWith('inv-1');
        await waitFor(() => expect(props.onSuccess).toHaveBeenCalledOnce());
        expect(props.onClose).toHaveBeenCalled();
    });

    it('Rule F: cancelling changes nothing', () => {
        const props = {onClose: vi.fn(), onSuccess: vi.fn()};
        render(<MarkPaidWithoutSlipDialog data={data} {...props}/>);
        fireEvent.click(screen.getByRole('button', {name: 'ยกเลิก'}));
        expect(invoiceMarkPaidAction).not.toHaveBeenCalled();
        expect(props.onClose).toHaveBeenCalled();
    });
});
