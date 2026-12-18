// @vitest-environment jsdom
import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';

vi.mock('@/server/billing/infrastructure/actions/utilitySettingCreate.action', () => ({utilitySettingCreateAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/utilitySettingUpdate.action', () => ({utilitySettingUpdateAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/utilityRateChangePreview.action', () => ({utilityRateChangePreviewAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn(), warning: vi.fn()})}));

import {utilitySettingCreateAction} from '@/server/billing/infrastructure/actions/utilitySettingCreate.action';
import {utilitySettingUpdateAction} from '@/server/billing/infrastructure/actions/utilitySettingUpdate.action';
import {utilityRateChangePreviewAction} from '@/server/billing/infrastructure/actions/utilityRateChangePreview.action';
import UtilitySettingForm from './form';

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
global.ResizeObserver = ResizeObserverMock;

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

const water = {id: 'us-1', type: 'WATER' as const, unitPrice: 7, isActive: true};
const QUESTION = 'อัตราใหม่นี้เริ่มใช้เดือนไหน?';

const submit = () => fireEvent.click(screen.getByRole('button', {name: 'บันทึก'}));

// Rule C — ถามเดือนที่เริ่มใช้เฉพาะเมื่อมีเลขมิเตอร์แล้ว (docs/fix/billing/rate-change-flow.md)
describe('UtilitySettingForm — start month', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule C: saves straight away when the type has no meter readings yet', async () => {
        vi.mocked(utilityRateChangePreviewAction).mockResolvedValueOnce(null);
        vi.mocked(utilitySettingUpdateAction).mockResolvedValueOnce(undefined);
        render(<UtilitySettingForm mode="edit" onSuccess={vi.fn()} defaultValues={water}/>);

        submit();

        await waitFor(() => expect(utilitySettingUpdateAction).toHaveBeenCalled());
        expect(vi.mocked(utilitySettingUpdateAction).mock.calls[0][0]).not.toHaveProperty('effectiveFrom');
        expect(screen.queryByText(QUESTION)).not.toBeInTheDocument();
    });

    it('Rule C: asks which month the new rate starts, offering the latest reading month and the month after', async () => {
        vi.mocked(utilityRateChangePreviewAction).mockResolvedValueOnce({cycleMonth: 10, cycleYear: 2026, repriceCount: 4, roomCount: 2});
        render(<UtilitySettingForm mode="edit" onSuccess={vi.fn()} defaultValues={water}/>);

        submit();

        expect(await screen.findByText(QUESTION)).toBeInTheDocument();
        expect(screen.getByRole('button', {name: /ต\.ค\. 2026/})).toBeInTheDocument();
        expect(screen.getByRole('button', {name: /พ\.ย\. 2026/})).toBeInTheDocument();
        expect(screen.getByText(/2 ห้อง/)).toBeInTheDocument();
        expect(utilitySettingUpdateAction).not.toHaveBeenCalled();
    });

    it.each([
        [/ต\.ค\. 2026/, 'LATEST_READING_MONTH'],
        [/พ\.ย\. 2026/, 'NEXT_MONTH'],
    ])('Rule C: saves with the chosen start month (%s)', async (button, effectiveFrom) => {
        vi.mocked(utilityRateChangePreviewAction).mockResolvedValueOnce({cycleMonth: 10, cycleYear: 2026, repriceCount: 4, roomCount: 2});
        vi.mocked(utilitySettingUpdateAction).mockResolvedValueOnce(undefined);
        render(<UtilitySettingForm mode="edit" onSuccess={vi.fn()} defaultValues={water}/>);

        submit();
        fireEvent.click(await screen.findByRole('button', {name: button}));

        await waitFor(() => expect(utilitySettingUpdateAction).toHaveBeenCalledWith(expect.objectContaining({id: 'us-1', effectiveFrom})));
    });

    it('Rule C: the month after December is January of the next year', async () => {
        vi.mocked(utilityRateChangePreviewAction).mockResolvedValueOnce({cycleMonth: 12, cycleYear: 2026, repriceCount: 0, roomCount: 0});
        render(<UtilitySettingForm mode="edit" onSuccess={vi.fn()} defaultValues={water}/>);

        submit();

        expect(await screen.findByRole('button', {name: /ม\.ค\. 2027/})).toBeInTheDocument();
    });

    it('saves nothing when the owner cancels the question', async () => {
        vi.mocked(utilityRateChangePreviewAction).mockResolvedValueOnce({cycleMonth: 10, cycleYear: 2026, repriceCount: 4, roomCount: 2});
        render(<UtilitySettingForm mode="edit" onSuccess={vi.fn()} defaultValues={water}/>);

        submit();
        fireEvent.click(await screen.findByRole('button', {name: 'ยกเลิก'}));

        await waitFor(() => expect(screen.queryByText(QUESTION)).not.toBeInTheDocument());
        expect(utilitySettingUpdateAction).not.toHaveBeenCalled();
    });

    it('adds a first rate without asking (it applies from the start)', async () => {
        vi.mocked(utilitySettingCreateAction).mockResolvedValueOnce(undefined);
        render(<UtilitySettingForm mode="add" onSuccess={vi.fn()} defaultValues={water}/>);

        submit();

        await waitFor(() => expect(utilitySettingCreateAction).toHaveBeenCalled());
        expect(utilityRateChangePreviewAction).not.toHaveBeenCalled();
    });
});

// อัตรารับได้สูงสุด 4 ตำแหน่ง + คำแนะนำให้ปัดลง (docs/fix/billing/unit-price-four-decimals.md Rule B)
describe('UtilitySettingForm — unit price decimals', () => {
    beforeEach(() => vi.clearAllMocks());

    // ช่องราคา step="0.0001" — browser ตรวจเองก่อน submit (ข้อความของ browser) ส่วน schema เดียวกับ server ตรวจซ้ำ
    // (utilitySetting.dto.spec.ts) เผื่อ input ที่ข้าม browser ได้
    it('blocks a rate with five decimals (4.70485) before anything is sent', async () => {
        render(<UtilitySettingForm mode="edit" onSuccess={vi.fn()} defaultValues={water}/>);

        const price = screen.getByLabelText('ราคาต่อหน่วย (฿)');
        fireEvent.change(price, {target: {value: '4.70485'}});
        submit();

        expect(price).toBeInvalid();
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(utilityRateChangePreviewAction).not.toHaveBeenCalled();
        expect(utilitySettingUpdateAction).not.toHaveBeenCalled();
    });

    it('saves a rate with four decimals (4.7048)', async () => {
        vi.mocked(utilityRateChangePreviewAction).mockResolvedValueOnce(null);
        vi.mocked(utilitySettingUpdateAction).mockResolvedValueOnce(undefined);
        render(<UtilitySettingForm mode="edit" onSuccess={vi.fn()} defaultValues={water}/>);

        fireEvent.change(screen.getByLabelText('ราคาต่อหน่วย (฿)'), {target: {value: '4.7048'}});
        submit();

        await waitFor(() => expect(utilitySettingUpdateAction).toHaveBeenCalledWith(expect.objectContaining({unitPrice: 4.7048})));
    });

    it('shows the round-down hint under the price field', () => {
        render(<UtilitySettingForm mode="add" onSuccess={vi.fn()}/>);

        expect(screen.getByText('ถ้าปัดอัตรา ให้ปัดลง เพื่อไม่ให้เกินอัตราจริงตามประกาศ สคบ.')).toBeInTheDocument();
    });
});
