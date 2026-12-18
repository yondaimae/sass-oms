// @vitest-environment jsdom
import {beforeAll, describe, expect, it, vi} from 'vitest';
import {fireEvent, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {PaymentMethodEmptyState} from './PaymentMethodEmptyState';

// K17 — สถานะว่างของหน้าช่องทางชำระเงิน ดู docs/feature/settings/k17-payment-methods-mobile.md
beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

describe('PaymentMethodEmptyState', () => {
    it('Rule D: explains what payment methods are for and offers one add button that opens the form', () => {
        const onAdd = vi.fn();
        render(<PaymentMethodEmptyState onAdd={onAdd}/>);

        expect(screen.getByText('ยังไม่มีช่องทางรับเงิน')).toBeInTheDocument();
        expect(screen.getByText(/บิลที่ส่งให้ผู้เช่าจะแสดงเลขบัญชีหรือ QR/)).toBeInTheDocument();
        const buttons = screen.getAllByRole('button');
        expect(buttons).toHaveLength(1);
        expect(buttons[0]).toHaveAccessibleName('เพิ่มช่องทางชำระเงิน');
        fireEvent.click(buttons[0]);
        expect(onAdd).toHaveBeenCalledTimes(1);
    });

    // owner decision 1 ของ K9 — ไม่บล็อกการส่งบิล (docs/keen/k9-onboarding-skip-payment-plan.md)
    it('Rule D: never says payment info is required before sending bills', () => {
        const {container} = render(<PaymentMethodEmptyState onAdd={vi.fn()}/>);
        expect(container.textContent).not.toMatch(/ต้องใส่|จำเป็น|ก่อนส่งบิล/);
        expect(container.textContent).not.toMatch(/content\.paymentMethodPage/);
    });
});
