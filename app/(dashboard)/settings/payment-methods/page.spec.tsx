// @vitest-environment jsdom
import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import type {IResponsePaymentMethod} from '@/server/billing/applications/dto/paymentMethod.dto';

vi.mock('@/hooks/useRequirePermission', () => ({useRequirePermission: vi.fn()}));
vi.mock('next/navigation', () => ({useRouter: () => ({push: vi.fn(), refresh: vi.fn()})}));
vi.mock('@/server/billing/infrastructure/actions/paymentMethodList.action', () => ({paymentMethodListAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/paymentMethodDelete.action', () => ({paymentMethodDeleteAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/paymentSetupSkip.action', () => ({paymentSetupSkipAction: vi.fn()}));
vi.mock('@/components/payment-method/form', () => ({default: () => null}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn()})}));

let checklist: { hasPaymentMethod: boolean } | null = null;
vi.mock('@/components/dashboard/dashboard-profile-context', () => ({
    useDashboardProfile: () => ({checklist}),
}));

import {paymentMethodListAction} from '@/server/billing/infrastructure/actions/paymentMethodList.action';
import PaymentMethodPage from './page';

// K17 — docs/feature/settings/k17-payment-methods-mobile.md
beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

const method = (id: string): IResponsePaymentMethod => ({
    id, type: 'PROMPTPAY_QR', label: `ช่องทาง ${id}`, promptPayId: '0812345678', isActive: true, sortOrder: 0,
});

const listReturns = (data: IResponsePaymentMethod[]) =>
    vi.mocked(paymentMethodListAction).mockResolvedValue({data, total: data.length} as never);

describe('PaymentMethodPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        checklist = {hasPaymentMethod: true};
    });

    it('Rule F: disables the add button when the dorm already has 2 methods', async () => {
        listReturns([method('pm-1'), method('pm-2')]);
        render(<PaymentMethodPage/>);
        expect(await screen.findByRole('button', {name: 'เพิ่มช่องทางใหม่'})).toBeDisabled();
    });

    it('Rule F: keeps the add button enabled below the cap', async () => {
        listReturns([method('pm-1')]);
        render(<PaymentMethodPage/>);
        expect(await screen.findByRole('button', {name: 'เพิ่มช่องทางใหม่'})).toBeEnabled();
    });

    it('Rule A: renders one mobile card per method next to the desktop table', async () => {
        listReturns([method('pm-1'), method('pm-2')]);
        render(<PaymentMethodPage/>);
        expect(await screen.findAllByTestId('payment-method-card')).toHaveLength(2);
        expect(screen.getAllByRole('row')).toHaveLength(3); // header + 2
    });

    it('Rule D: shows the empty state instead of the list when the dorm has none', async () => {
        listReturns([]);
        render(<PaymentMethodPage/>);
        expect(await screen.findByText('ยังไม่มีช่องทางรับเงิน')).toBeInTheDocument();
        expect(screen.queryByRole('table')).not.toBeInTheDocument();
        expect(screen.queryByText(/ช่องทางสูงสุด/)).not.toBeInTheDocument();
        // ปุ่มหลักปุ่มเดียว — ปุ่มบนหัวหน้าซ่อนตอนว่าง
        expect(screen.queryByRole('button', {name: 'เพิ่มช่องทางใหม่'})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'เพิ่มช่องทางชำระเงิน'})).toBeEnabled();
    });

    // S2a — ช่องทางชำระไม่ใช่ขั้นบังคับของร้านขนม จึงซ่อนกล่อง "ข้ามไปก่อน" (การตัดสินข้อ 2 ของเจ้าของ)
    it('Rule A: a shop with no payment method sees only the empty state — no K9-1 skip box', async () => {
        checklist = {hasPaymentMethod: false};
        listReturns([]);
        render(<PaymentMethodPage/>);
        expect(await screen.findByText('ยังไม่มีช่องทางรับเงิน')).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'ข้ามไปก่อน ใส่ทีหลังได้'})).not.toBeInTheDocument();
    });
});
