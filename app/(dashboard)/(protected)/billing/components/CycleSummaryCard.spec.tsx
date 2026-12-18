// @vitest-environment jsdom
import {beforeAll, describe, it, expect, vi} from 'vitest';
import {render, screen, fireEvent} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {CycleSummaryCard} from './CycleSummaryCard';
import {IResponseBillingCyclePeriod} from '@/server/billing/applications/dto/billingCycle.dto';

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

type Status = 'DRAFT' | 'PUBLISHED' | 'PAID';

const makeCycle = (status: Status, invoiceStatuses: Status[]) => ({
    id: 'cycle-1',
    status,
    totalAmount: 1000,
    startDate: new Date(2026, 9, 1),
    endDate: new Date(2026, 9, 31),
    invoice: invoiceStatuses.map((s, i) => ({id: `inv-${i}`, roomId: `room-${i}`, status: s})),
}) as unknown as IResponseBillingCyclePeriod;

const baseProps = {
    cycleMonth: 10,
    cycleYear: 2026,
    periodPreview: null,
    selectedCount: 0,
    readyRoomCount: 0,
    cycleInvoiceCount: 1,
    isOverLimit: false,
    canDeleteCycle: true,
    onOpenGlobalAction: vi.fn(),
    onOpenSummary: vi.fn(),
    onDeleteCycle: vi.fn(),
};

// ลบรอบบิลร่างทั้งรอบ — docs/fix/billing/draft-bill-delete-and-recreate.md Rule A
describe('CycleSummaryCard — delete draft cycle', () => {
    it('shows the delete button for a DRAFT cycle whose invoices are all DRAFT and calls onDeleteCycle', () => {
        render(<CycleSummaryCard {...baseProps} cyclePeriod={makeCycle('DRAFT', ['DRAFT', 'DRAFT'])}/>);
        fireEvent.click(screen.getByRole('button', {name: 'ลบรอบบิลร่าง'}));
        expect(baseProps.onDeleteCycle).toHaveBeenCalledOnce();
    });

    it('hides the delete button when a DRAFT cycle has an individually published invoice', () => {
        render(<CycleSummaryCard {...baseProps} cyclePeriod={makeCycle('DRAFT', ['DRAFT', 'PUBLISHED'])}/>);
        expect(screen.queryByRole('button', {name: 'ลบรอบบิลร่าง'})).not.toBeInTheDocument();
    });

    it.each(['PUBLISHED', 'PAID'] as const)('hides the delete button for a %s cycle', (status) => {
        render(<CycleSummaryCard {...baseProps} cyclePeriod={makeCycle(status, [status])}/>);
        expect(screen.queryByRole('button', {name: 'ลบรอบบิลร่าง'})).not.toBeInTheDocument();
    });

    it('hides the delete button without the delete_billing permission', () => {
        render(<CycleSummaryCard {...baseProps} canDeleteCycle={false} cyclePeriod={makeCycle('DRAFT', ['DRAFT'])}/>);
        expect(screen.queryByRole('button', {name: 'ลบรอบบิลร่าง'})).not.toBeInTheDocument();
    });
});

// Rule E — docs/fix/billing/rate-change-flow.md
describe('CycleSummaryCard — stale drafts', () => {
    it('Rule E: disables publish-all while a draft of the cycle is stale', () => {
        render(<CycleSummaryCard {...baseProps} hasStaleDraft cyclePeriod={makeCycle('DRAFT', ['DRAFT'])}/>);
        expect(screen.getByRole('button', {name: 'เผยแพร่ทั้งหมด'})).toBeDisabled();
    });

    it('keeps publish-all enabled when every draft is up to date', () => {
        render(<CycleSummaryCard {...baseProps} cyclePeriod={makeCycle('DRAFT', ['DRAFT'])}/>);
        expect(screen.getByRole('button', {name: 'เผยแพร่ทั้งหมด'})).toBeEnabled();
    });
});
