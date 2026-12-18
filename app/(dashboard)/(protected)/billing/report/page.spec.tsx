// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {render, screen, fireEvent, act} from '@testing-library/react';
import '@testing-library/jest-dom';
import BillingReportPage from './page';
import {billingCycleAction} from '@/server/billing/infrastructure/actions/billingCycle.action';
import {exportReportToPdf} from './components/billingReport.export';
import {AccordionContent, AccordionItem, AccordionTrigger} from '@/components/ui/accordion';

vi.mock('@/server/billing/infrastructure/actions/billingCycle.action', () => ({
    billingCycleAction: vi.fn().mockResolvedValue({id: 'cycle-1', invoice: []}),
}));
vi.mock('@/server/billing/infrastructure/actions/billingConfigRead.action', () => ({
    billingConfigReadAction: vi.fn().mockResolvedValue({invoiceOrientation: 'PORTRAIT'}),
}));
vi.mock('@/components/dashboard/dashboard-profile-context', () => ({
    useDashboardProfile: () => ({workSpace: null}),
}));
vi.mock('@/app/(dashboard)/(protected)/billing/components/billing.types', () => ({
    computeCycleBreakdown: () => ({invoicedRooms: [{id: 'inv-1'}, {id: 'inv-2'}]}),
}));
vi.mock('@/app/(dashboard)/(protected)/billing/audit-log/components/AuditReportMonthFilterCard', () => ({
    AuditReportMonthFilterCard: () => null,
}));
vi.mock('./components/BillingReportSummaryCard', () => ({BillingReportSummaryCard: () => null}));
vi.mock('./components/BillingReportLetterhead', () => ({BillingReportLetterhead: () => null}));
vi.mock('./components/billingReport.export', () => ({
    exportInvoiceItemsToCsv: vi.fn(),
    exportReportToPdf: vi.fn(),
}));
// การ์ดห้องจริงใช้ AccordionItem — mock ให้เนื้อหาเห็นได้เฉพาะตอนขยาย (AccordionContent unmount ตอนพับ)
vi.mock('./components/BillingReportRoomCard', () => ({
    BillingReportRoomCard: ({invoice}: { invoice: { id: string } }) => (
        <AccordionItem value={invoice.id}>
            <AccordionTrigger>{`toggle-${invoice.id}`}</AccordionTrigger>
            <AccordionContent>{`content-${invoice.id}`}</AccordionContent>
        </AccordionItem>
    ),
}));

const renderReport = async () => {
    render(<BillingReportPage/>);
    await screen.findByText('toggle-inv-1');
};

// Rule C — docs/fix/billing/billing-report-and-setup-ux.md
describe('BillingReportPage — expand/collapse and PDF', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(() => vi.useRealTimers());

    it('expands and collapses all rooms with the toolbar buttons', async () => {
        await renderReport();
        expect(screen.queryByText('content-inv-1')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', {name: /ขยายทั้งหมด/}));
        expect(screen.getByText('content-inv-1')).toBeInTheDocument();
        expect(screen.getByText('content-inv-2')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', {name: /ย่อทั้งหมด/}));
        expect(screen.queryByText('content-inv-1')).not.toBeInTheDocument();
        expect(screen.queryByText('content-inv-2')).not.toBeInTheDocument();
    });

    it('expands every room before printing the PDF', async () => {
        await renderReport();
        vi.useFakeTimers();

        fireEvent.click(screen.getByRole('button', {name: /PDF/}));
        expect(screen.getByText('content-inv-1')).toBeInTheDocument();
        expect(screen.getByText('content-inv-2')).toBeInTheDocument();
        expect(exportReportToPdf).not.toHaveBeenCalled();

        act(() => vi.advanceTimersByTime(300));
        expect(exportReportToPdf).toHaveBeenCalledTimes(1);
    });

    it('restores the previously open rooms after printing', async () => {
        await renderReport();
        fireEvent.click(screen.getByText('toggle-inv-1'));
        vi.useFakeTimers();

        fireEvent.click(screen.getByRole('button', {name: /PDF/}));
        act(() => vi.advanceTimersByTime(300));
        act(() => {
            window.dispatchEvent(new Event('afterprint'));
        });

        expect(screen.getByText('content-inv-1')).toBeInTheDocument();
        expect(screen.queryByText('content-inv-2')).not.toBeInTheDocument();
    });
});

// Rule F — export ทั้งรอบ (CSV/PDF) เป็นเอกสารที่ส่งต่อได้ — ทำได้เมื่อทุกบิลในรอบเผยแพร่แล้ว (docs/fix/billing/rate-change-flow.md)
describe('BillingReportPage — export only published bills', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule F: disables the CSV and PDF export while the cycle still has a draft bill', async () => {
        vi.mocked(billingCycleAction).mockResolvedValueOnce({
            id: 'cycle-1', invoice: [{id: 'inv-1', status: 'PUBLISHED'}, {id: 'inv-2', status: 'DRAFT'}],
        } as never);
        await renderReport();

        expect(screen.getByRole('button', {name: /CSV/})).toBeDisabled();
        expect(screen.getByRole('button', {name: /PDF/})).toBeDisabled();
        expect(screen.getByText(/มีบิลร่าง 1 ห้อง/)).toBeInTheDocument();
    });

    it('Rule F: allows the export when every bill is published or paid', async () => {
        vi.mocked(billingCycleAction).mockResolvedValueOnce({
            id: 'cycle-1', invoice: [{id: 'inv-1', status: 'PUBLISHED'}, {id: 'inv-2', status: 'PAID'}],
        } as never);
        await renderReport();

        expect(screen.getByRole('button', {name: /CSV/})).toBeEnabled();
        expect(screen.getByRole('button', {name: /PDF/})).toBeEnabled();
        expect(screen.queryByText(/มีบิลร่าง/)).not.toBeInTheDocument();
    });
});
