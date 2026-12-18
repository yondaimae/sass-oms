// @vitest-environment jsdom
import {beforeAll, describe, expect, it, vi} from 'vitest';
import {fireEvent, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {GlobalActionDialog} from './GlobalActionDialog';

// K9-3 — กล่องยืนยัน "เผยแพร่ทั้งหมด" เดิม + บรรทัดเตือน 1 บรรทัดเมื่อไม่มีช่องทางชำระเงินที่เปิดใช้ ไม่บล็อก (owner decision 1, 4)
// ดู docs/keen/k9-onboarding-skip-payment-plan.md §K9-3
beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

const WARNING = 'ยังไม่ได้ใส่ช่องทางชำระเงิน — ใบแจ้งหนี้จะให้ผู้เช่าชำระกับผู้ดูแลหอโดยตรง';

const renderDialog = (props: Partial<React.ComponentProps<typeof GlobalActionDialog>> = {}) => {
    const onAction = vi.fn();
    render(
        <GlobalActionDialog open onOpenChange={vi.fn()} cycleStatus="DRAFT" invoiceCount={2} isActing={false} onAction={onAction} {...props}/>,
    );
    return {onAction};
};

describe('GlobalActionDialog', () => {
    it('Rule P2: publish-all confirm shows the extra warning line but still publishes', () => {
        const {onAction} = renderDialog({showNoPaymentWarning: true});

        expect(screen.getByText(/เผยแพร่รอบบิล — Invoice ทุกห้อง \(2 รายการ\)/)).toBeInTheDocument();
        expect(screen.getByTestId('publish-all-no-payment-warning')).toHaveTextContent(WARNING);

        const publish = screen.getByRole('button', {name: 'เผยแพร่'});
        expect(publish).toBeEnabled();
        fireEvent.click(publish);
        expect(onAction).toHaveBeenCalledOnce();
    });

    it('Rule E2: with an active payment method the dialog keeps its old text only', () => {
        renderDialog({showNoPaymentWarning: false});

        expect(screen.getByText(/เผยแพร่รอบบิล — Invoice ทุกห้อง \(2 รายการ\)/)).toBeInTheDocument();
        expect(screen.queryByTestId('publish-all-no-payment-warning')).not.toBeInTheDocument();
    });

    it('Rule E2: the warning is off when the prop is not passed', () => {
        renderDialog();

        expect(screen.queryByTestId('publish-all-no-payment-warning')).not.toBeInTheDocument();
    });

    it('the warning belongs to publishing only — "mark all paid" never shows it', () => {
        renderDialog({cycleStatus: 'PUBLISHED', showNoPaymentWarning: true});

        expect(screen.getByText(/ยืนยันชำระเงิน — Invoice ทั้งหมด/)).toBeInTheDocument();
        expect(screen.queryByTestId('publish-all-no-payment-warning')).not.toBeInTheDocument();
    });
});
