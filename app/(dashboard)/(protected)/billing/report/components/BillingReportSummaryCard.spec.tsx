// @vitest-environment jsdom
import {describe, it, expect} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {BillingReportSummaryCard} from './BillingReportSummaryCard';
import {CycleBreakdown} from '@/app/(dashboard)/(protected)/billing/components/billing.types';
import {IResponseBillingCyclePeriod} from '@/server/billing/applications/dto/billingCycle.dto';

const makeBreakdown = (): CycleBreakdown => ({
    categoryTotals: new Map([
        ['BASE_RENT', 6000],
        ['UTILITY_WATER', 200],
        ['UTILITY_ELECTRIC', 900],
        ['SUBSCRIPTION', 1400],
    ]),
    statusBreakdown: {
        DRAFT: {count: 1, amount: 3500},
        PUBLISHED: {count: 1, amount: 5000},
        PAID: {count: 0, amount: 0},
    },
    grandTotal: 8500,
    roomStats: {total: 3, invoiced: 2, notInvoiced: 1, meterReady: 2},
    invoicedRooms: [],
});

const makeCyclePeriod = (): IResponseBillingCyclePeriod => ({
    id: 'cycle-1',
    status: 'PUBLISHED',
    totalAmount: 8500,
    startDate: new Date('2026-01-01T00:00:00Z'),
    endDate: new Date('2026-02-01T00:00:00Z'),
    dueDate: new Date('2026-02-05T00:00:00Z'),
    cycleMonth: 1,
    cycleYear: 2026,
    invoice: [],
});

const baseProps = {
    cycleMonth: 1,
    cycleYear: 2026,
    periodPreview: null,
};

describe('BillingReportSummaryCard', () => {
    it('renders category totals from the breakdown fixture as given', () => {
        render(<BillingReportSummaryCard {...baseProps} cyclePeriod={makeCyclePeriod()} breakdown={makeBreakdown()}/>);
        expect(screen.getByText('6,000.00 บาท')).toBeInTheDocument();
        expect(screen.getByText('1,400.00 บาท')).toBeInTheDocument();
        expect(screen.getByText('200.00 บาท')).toBeInTheDocument();
        expect(screen.getByText('900.00 บาท')).toBeInTheDocument();
    });

    it('renders status breakdown counts and amounts as given', () => {
        render(<BillingReportSummaryCard {...baseProps} cyclePeriod={makeCyclePeriod()} breakdown={makeBreakdown()}/>);
        expect(screen.getByText('3,500.00 บาท')).toBeInTheDocument();
        expect(screen.getByText('5,000.00 บาท')).toBeInTheDocument();
    });

    it('renders room stats as given', () => {
        render(<BillingReportSummaryCard {...baseProps} cyclePeriod={makeCyclePeriod()} breakdown={makeBreakdown()}/>);
        expect(screen.getByText('ห้องทั้งหมด').previousSibling).toHaveTextContent('3');
        expect(screen.getByText('ออกบิลแล้ว').previousSibling).toHaveTextContent('2');
        expect(screen.getByText('ยังไม่ออกบิล').previousSibling).toHaveTextContent('1');
    });

    it("Rule C: the report summary shows the rate from the month's meter readings", () => {
        // release v0.10.0 ข้อ 6 — docs/feature/billing/show-month-rates.md
        const cyclePeriod = makeCyclePeriod();
        cyclePeriod.invoice = [{
            id: 'inv-1', roomId: 'room-1', roomName: 'A101', baseRent: 3000, grandTotal: 3800, status: 'PUBLISHED',
            meter: [{id: 'm1', type: 'ELECTRIC', previousMeter: 100, currentMeter: 200, unitPrice: 8, totalAmount: 800}],
            invoiceItems: [],
        }];
        render(<BillingReportSummaryCard {...baseProps} cyclePeriod={cyclePeriod} breakdown={makeBreakdown()}/>);
        expect(screen.getByTestId('month-rate-ELECTRIC')).toHaveTextContent('ค่าไฟฟ้า ฿8.00/หน่วย');
    });

    it('renders the grand total footer as given', () => {
        render(<BillingReportSummaryCard {...baseProps} cyclePeriod={makeCyclePeriod()} breakdown={makeBreakdown()}/>);
        expect(screen.getByText('ยอดรวมทั้งหมด')).toBeInTheDocument();
        expect(screen.getByText('8,500.00 บาท')).toBeInTheDocument();
    });

    it('shows the empty state when there is no billing cycle for the period', () => {
        const emptyBreakdown: CycleBreakdown = {
            categoryTotals: new Map(),
            statusBreakdown: {DRAFT: {count: 0, amount: 0}, PUBLISHED: {count: 0, amount: 0}, PAID: {count: 0, amount: 0}},
            grandTotal: 0,
            roomStats: {total: 0, invoiced: 0, notInvoiced: 0, meterReady: 0},
            invoicedRooms: [],
        };
        render(<BillingReportSummaryCard {...baseProps} cyclePeriod={null} breakdown={emptyBreakdown}/>);
        expect(screen.getByText('ยังไม่มีรอบบิลสำหรับเดือนนี้')).toBeInTheDocument();
    });
});
