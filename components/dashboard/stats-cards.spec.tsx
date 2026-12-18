// @vitest-environment jsdom
import {describe, it, expect, afterEach} from 'vitest';
import {render, screen, cleanup, within} from '@testing-library/react';
import '@testing-library/jest-dom';
import {StatsCards} from './stats-cards';
import {RoomCommand} from '@/server/rooms/applications/dto/room.dto';
import {IResponseBillingCyclePeriod, IResponseInvoiceDetail} from '@/server/billing/applications/dto/billingCycle.dto';

const makeRoom = (overrides: Partial<RoomCommand>): RoomCommand => ({
    id: 'room-1',
    name: '101',
    baseRent: 3000,
    roomTypeId: 0,
    status: 'VACANT',
    ...overrides,
});

const makeInvoice = (overrides: Partial<IResponseInvoiceDetail>): IResponseInvoiceDetail => ({
    id: 'inv-1',
    roomId: 'room-1',
    roomName: '101',
    baseRent: 3000,
    grandTotal: 3500,
    status: 'PAID',
    meter: [],
    invoiceItems: [],
    ...overrides,
});

const makeCycle = (overrides: Partial<IResponseBillingCyclePeriod>): IResponseBillingCyclePeriod => ({
    id: 'cycle-1',
    status: 'PUBLISHED',
    totalAmount: 0,
    cycleMonth: new Date().getMonth() + 1,
    cycleYear: new Date().getFullYear(),
    invoice: [],
    ...overrides,
});

const noCycleResponse: IResponseBillingCyclePeriod = {
    id: undefined,
    status: undefined,
    totalAmount: 0,
    startDate: undefined,
    endDate: undefined,
    dueDate: undefined,
    cycleMonth: undefined,
    cycleYear: undefined,
    invoice: [],
};

// ค้นการ์ดจาก label แล้วอ่าน value/subtitle ที่อยู่ใน container เดียวกัน (label, value, subtitle เป็น <p> พี่น้องกัน)
const getCard = (label: string) => screen.getByText(label).parentElement as HTMLElement;

describe('StatsCards', () => {
    afterEach(() => {
        cleanup();
    });

    it('counts only OCCUPIED rooms as occupied, not the total room count', () => {
        render(<StatsCards
            rooms={[
                makeRoom({id: 'r1', status: 'OCCUPIED'}),
                makeRoom({id: 'r2', status: 'OCCUPIED'}),
                makeRoom({id: 'r3', status: 'VACANT'}),
            ]}
            cyclePeriod={noCycleResponse}
        />);

        expect(within(getCard('ห้องทั้งหมด')).getByText('3')).toBeInTheDocument();
        expect(within(getCard('ห้องมีผู้เช่า')).getByText('2')).toBeInTheDocument();
        expect(within(getCard('ห้องทั้งหมด')).getByText('ว่าง 1 ห้อง')).toBeInTheDocument();
    });

    it('excludes PAID invoices from the unpaid bills count and amount', () => {
        render(<StatsCards
            rooms={[]}
            cyclePeriod={makeCycle({
                invoice: [
                    makeInvoice({id: 'inv-1', roomId: 'r1', status: 'DRAFT', grandTotal: 1000}),
                    makeInvoice({id: 'inv-2', roomId: 'r2', status: 'PUBLISHED', grandTotal: 2000}),
                    makeInvoice({id: 'inv-3', roomId: 'r3', status: 'PAID', grandTotal: 5000}),
                ],
            })}
        />);

        expect(within(getCard('บิลค้างชำระ')).getByText('2')).toBeInTheDocument();
        // 1000 + 2000 = 3,000.00 (formatCurrency ใช้ 2 ตำแหน่งทศนิยม) — ต้องไม่รวม 5000 ของ PAID
        expect(within(getCard('บิลค้างชำระ')).getByText(/3,000\.00/)).toBeInTheDocument();
        expect(within(getCard('บิลค้างชำระ')).queryByText(/8,000\.00/)).not.toBeInTheDocument();
    });

    it('sums only PAID invoice amounts into monthly revenue, never DRAFT or PUBLISHED', () => {
        render(<StatsCards
            rooms={[]}
            cyclePeriod={makeCycle({
                invoice: [
                    makeInvoice({id: 'inv-1', roomId: 'r1', status: 'DRAFT', grandTotal: 1000}),
                    makeInvoice({id: 'inv-2', roomId: 'r2', status: 'PUBLISHED', grandTotal: 2000}),
                    makeInvoice({id: 'inv-3', roomId: 'r3', status: 'PAID', grandTotal: 5000}),
                    makeInvoice({id: 'inv-4', roomId: 'r4', status: 'PAID', grandTotal: 1500}),
                ],
            })}
        />);

        expect(within(getCard('รายได้เดือนนี้')).getByText(/6,500\.00/)).toBeInTheDocument();
        expect(within(getCard('รายได้เดือนนี้')).queryByText(/9,500\.00/)).not.toBeInTheDocument();
    });

    it('renders zero stats without crashing when no billing cycle exists for the current month', () => {
        render(<StatsCards
            rooms={[makeRoom({id: 'r1', status: 'VACANT'})]}
            cyclePeriod={noCycleResponse}
        />);

        expect(within(getCard('บิลค้างชำระ')).getByText('0')).toBeInTheDocument();
        expect(within(getCard('รายได้เดือนนี้')).getByText(/0\.00/)).toBeInTheDocument();
    });

    it('renders zero stats without crashing when cyclePeriod is null (billing cycle fetch failed)', () => {
        render(<StatsCards rooms={[]} cyclePeriod={null}/>);

        expect(within(getCard('บิลค้างชำระ')).getByText('0')).toBeInTheDocument();
        expect(within(getCard('รายได้เดือนนี้')).getByText(/0\.00/)).toBeInTheDocument();
    });

    it('never renders the old fabricated comparison text ("vs last month", "from last month")', () => {
        render(<StatsCards rooms={[]} cyclePeriod={noCycleResponse}/>);

        expect(screen.queryByText(/vs last month/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/from last month/i)).not.toBeInTheDocument();
        expect(screen.queryByText('\u20B1284,000')).not.toBeInTheDocument();
    });
});
