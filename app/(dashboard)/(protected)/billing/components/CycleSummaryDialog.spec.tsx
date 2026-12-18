// @vitest-environment jsdom
import {describe, it, expect, vi} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {CycleSummaryDialog} from './CycleSummaryDialog';
import {IResponseBillingCyclePeriod} from '@/server/billing/applications/dto/billingCycle.dto';

const makeCyclePeriod = (): IResponseBillingCyclePeriod => ({
    id: 'cycle-1',
    status: 'PUBLISHED',
    totalAmount: 8500,
    startDate: new Date('2026-01-01T00:00:00Z'),
    endDate: new Date('2026-02-01T00:00:00Z'),
    dueDate: new Date('2026-02-05T00:00:00Z'),
    cycleMonth: 1,
    cycleYear: 2026,
    invoice: [
        {
            id: 'inv-1',
            roomId: 'room-1',
            roomName: 'A101',
            baseRent: 3000,
            grandTotal: 3500,
            status: 'DRAFT',
            meter: [
                {type: 'WATER', previousMeter: 10, currentMeter: 15, unitPrice: 20, totalAmount: 100},
                {type: 'ELECTRIC', previousMeter: 100, currentMeter: 150, unitPrice: 8, totalAmount: 400},
            ],
            invoiceItems: [
                {id: 'item-1', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true},
                {id: 'item-2', name: 'ค่าน้ำประปา', amount: 100, category: 'UTILITY', isActive: true},
                {id: 'item-3', name: 'ค่าไฟฟ้า', amount: 999, category: 'UTILITY', isActive: false},
                {id: 'item-4', name: 'ค่าไฟฟ้า', amount: 400, category: 'UTILITY', isActive: true},
            ],
        },
        {
            id: 'inv-2',
            roomId: 'room-2',
            roomName: 'A102',
            baseRent: 3000,
            grandTotal: 5000,
            status: 'PUBLISHED',
            meter: [
                {type: 'WATER', previousMeter: 5, currentMeter: 10, unitPrice: 20, totalAmount: 100},
                {type: 'ELECTRIC', previousMeter: 50, currentMeter: 100, unitPrice: 10, totalAmount: 500},
            ],
            invoiceItems: [
                {id: 'item-5', name: 'ค่าเช่าห้อง', amount: 3000, category: 'BASE_RENT', isActive: true},
                {id: 'item-6', name: 'ค่าน้ำประปา', amount: 100, category: 'UTILITY', isActive: true},
                {id: 'item-7', name: 'ค่าไฟฟ้า', amount: 500, category: 'UTILITY', isActive: true},
                {id: 'item-8', name: 'ค่าบริการเสริม', amount: 1400, category: 'SUBSCRIPTION', isActive: true},
            ],
        },
        {
            id: undefined,
            roomId: 'room-3',
            roomName: 'A103',
            baseRent: 3000,
            grandTotal: 0,
            status: undefined,
            meter: [],
            invoiceItems: [],
        },
    ],
});

const baseProps = {
    open: true,
    onOpenChange: vi.fn(),
    cycleMonth: 1,
    cycleYear: 2026,
    periodPreview: null,
};

describe('CycleSummaryDialog', () => {
    it('shows the empty state when no billing cycle exists for the period', () => {
        render(<CycleSummaryDialog {...baseProps} cyclePeriod={null}/>);
        expect(screen.getByText('ยังไม่มีรอบบิลสำหรับเดือนนี้')).toBeInTheDocument();
    });

    it('sums category totals from active invoice items only, excluding inactive (revised) rows', () => {
        render(<CycleSummaryDialog {...baseProps} cyclePeriod={makeCyclePeriod()}/>);
        // BASE_RENT: 3000 + 3000 = 6000
        expect(screen.getByText('6,000.00 บาท')).toBeInTheDocument();
        // SUBSCRIPTION: 1400
        expect(screen.getByText('1,400.00 บาท')).toBeInTheDocument();
    });

    it('splits UTILITY into separate WATER and ELECTRIC rows, excluding the inactive (revised) row', () => {
        render(<CycleSummaryDialog {...baseProps} cyclePeriod={makeCyclePeriod()}/>);
        expect(screen.getByText('ค่าน้ำประปา')).toBeInTheDocument();
        expect(screen.getByText('ค่าไฟฟ้า')).toBeInTheDocument();
        // WATER: 100 + 100 = 200
        expect(screen.getByText('200.00 บาท')).toBeInTheDocument();
        // ELECTRIC: 400 + 500 = 900 — the inactive 999 row must be excluded
        expect(screen.getByText('900.00 บาท')).toBeInTheDocument();
        expect(screen.queryByText('1,899.00 บาท')).not.toBeInTheDocument();
    });

    it('breaks down invoice count and amount per status, ignoring the not-yet-invoiced room', () => {
        render(<CycleSummaryDialog {...baseProps} cyclePeriod={makeCyclePeriod()}/>);
        const draftAmounts = screen.getAllByText('3,500.00 บาท');
        expect(draftAmounts.length).toBeGreaterThan(0);
        const publishedAmounts = screen.getAllByText('5,000.00 บาท');
        expect(publishedAmounts.length).toBeGreaterThan(0);
    });

    it('renders room stats counting invoiced vs not-yet-invoiced rooms', () => {
        render(<CycleSummaryDialog {...baseProps} cyclePeriod={makeCyclePeriod()}/>);
        expect(screen.getByText('ห้องทั้งหมด').previousSibling).toHaveTextContent('3');
        expect(screen.getByText('ออกบิลแล้ว').previousSibling).toHaveTextContent('2');
        expect(screen.getByText('ยังไม่ออกบิล').previousSibling).toHaveTextContent('1');
    });

    it('shows the grand total footer as the sum of invoiced rooms only', () => {
        render(<CycleSummaryDialog {...baseProps} cyclePeriod={makeCyclePeriod()}/>);
        expect(screen.getByText('ยอดรวมทั้งหมด')).toBeInTheDocument();
        expect(screen.getByText('8,500.00 บาท')).toBeInTheDocument();
    });
});
