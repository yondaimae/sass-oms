// @vitest-environment jsdom
import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';

vi.mock('@/hooks/useRequirePermission', () => ({useRequirePermission: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/utilitySettingList.action', () => ({utilitySettingListAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/utilitySettingDelete.action', () => ({utilitySettingDeleteAction: vi.fn()}));
vi.mock('@/components/utility-setting/form', () => ({default: () => null}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn()})}));

import {utilitySettingListAction} from '@/server/billing/infrastructure/actions/utilitySettingList.action';
import UtilityRatesPage from './page';

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

// ราคาต่อหน่วยแสดงตามที่กรอก 2-4 ตำแหน่ง + คำแนะนำให้ปัดลง (docs/fix/billing/unit-price-four-decimals.md)
describe('UtilityRatesPage — unit price', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(utilitySettingListAction).mockResolvedValue({
            data: [
                {id: 'us-1', type: 'ELECTRIC', unitPrice: 4.7048, isActive: true},
                {id: 'us-2', type: 'WATER', unitPrice: 7, isActive: true},
            ],
            total: 2,
        } as never);
    });

    // การ์ดมือถือ + ตารางเดสก์ท็อป render ทั้งคู่ใน jsdom (ซ่อนด้วย CSS เท่านั้น)
    it('shows a 4-decimal rate as entered on the card and in the table (฿4.7048)', async () => {
        render(<UtilityRatesPage/>);

        expect(await screen.findAllByText('฿4.7048')).toHaveLength(2);
        expect(screen.queryByText('฿4.705')).not.toBeInTheDocument();
    });

    it('shows a whole-number rate with two decimals (฿7.00)', async () => {
        render(<UtilityRatesPage/>);

        expect(await screen.findAllByText('฿7.00')).toHaveLength(2);
    });

    it('shows the round-down hint', async () => {
        render(<UtilityRatesPage/>);

        expect(await screen.findByText('ถ้าปัดอัตรา ให้ปัดลง เพื่อไม่ให้เกินอัตราจริงตามประกาศ สคบ.')).toBeInTheDocument();
    });
});
