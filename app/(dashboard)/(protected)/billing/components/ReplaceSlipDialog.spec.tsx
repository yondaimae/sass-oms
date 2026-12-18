// @vitest-environment jsdom
import {beforeAll, beforeEach, describe, it, expect, vi} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {ReplaceSlipDialog} from './ReplaceSlipDialog';
import {slipListAction} from '@/server/billing/infrastructure/actions/slipList.action';
import {slipUpdateAction} from '@/server/billing/infrastructure/actions/slipUpdate.action';
import {storageUploadAction} from '@/server/storage/infrastructure/actions/storageUpload.action';

vi.mock('@/server/billing/infrastructure/actions/slipList.action', () => ({slipListAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/slipUpdate.action', () => ({slipUpdateAction: vi.fn()}));
vi.mock('@/server/storage/infrastructure/actions/storageUpload.action', () => ({storageUploadAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn(), warning: vi.fn()})}));

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

beforeEach(() => {
    vi.clearAllMocks();
});

const data = {roomId: 'room-1', roomNumber: 'A101', invoiceId: 'inv-1'};

// docs/fix/billing/confirm-payment-full-amount.md Rule H — บิลชำระแล้วที่ไม่มีสลิป (ชำระแบบไม่มีสลิป/ทั้งรอบ)
describe('ReplaceSlipDialog', () => {
    it('Rule H: a paid bill without a slip explains why and offers no upload', async () => {
        vi.mocked(slipListAction).mockResolvedValue({data: [], total: 0} as never);

        render(<ReplaceSlipDialog data={data} onClose={vi.fn()} onSuccess={vi.fn()}/>);

        expect(await screen.findByText(/บิลนี้บันทึกว่าชำระแล้วโดยไม่มีสลิป/)).toBeInTheDocument();
        expect(document.querySelector('input[type="file"]')).toBeNull();
        expect(screen.queryByRole('button', {name: /แทนที่สลิป/})).toBeNull();
        expect(storageUploadAction).not.toHaveBeenCalled();
        expect(slipUpdateAction).not.toHaveBeenCalled();
    });

    it('Rule H: a failed slip lookup says so instead of claiming there is no slip', async () => {
        vi.mocked(slipListAction).mockResolvedValue({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'x'} as never);

        render(<ReplaceSlipDialog data={data} onClose={vi.fn()} onSuccess={vi.fn()}/>);

        expect(await screen.findByText(/โหลดข้อมูลสลิปไม่สำเร็จ/)).toBeInTheDocument();
        expect(screen.queryByText(/โดยไม่มีสลิป/)).toBeNull();
        expect(document.querySelector('input[type="file"]')).toBeNull();
        expect(storageUploadAction).not.toHaveBeenCalled();
    });
});
