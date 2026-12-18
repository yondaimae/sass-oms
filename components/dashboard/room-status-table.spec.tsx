// @vitest-environment jsdom
import {describe, it, expect, afterEach} from 'vitest';
import {render, screen, cleanup, within} from '@testing-library/react';
import '@testing-library/jest-dom';
import {RoomStatusTable} from './room-status-table';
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

const desktopTable = () => screen.getByRole('table');

describe('RoomStatusTable', () => {
    afterEach(() => {
        cleanup();
    });

    it('shows "ยังไม่ออกบิล" for an OCCUPIED room with no invoice this cycle, not a false PAID/DRAFT status', () => {
        render(<RoomStatusTable
            rooms={[makeRoom({id: 'r1', name: '101', status: 'OCCUPIED'})]}
            cyclePeriod={noCycleResponse}
        />);

        const table = desktopTable();
        expect(within(table).getByText('ยังไม่ออกบิล')).toBeInTheDocument();
        expect(within(table).queryByText('ชำระแล้ว')).not.toBeInTheDocument();
    });

    it("shows each OCCUPIED room's real DRAFT/PUBLISHED/PAID bill status from the current cycle", () => {
        render(<RoomStatusTable
            rooms={[
                makeRoom({id: 'r1', name: '101', status: 'OCCUPIED'}),
                makeRoom({id: 'r2', name: '102', status: 'OCCUPIED'}),
                makeRoom({id: 'r3', name: '103', status: 'OCCUPIED'}),
            ]}
            cyclePeriod={makeCycle({
                invoice: [
                    makeInvoice({id: 'inv-1', roomId: 'r1', status: 'DRAFT'}),
                    makeInvoice({id: 'inv-2', roomId: 'r2', status: 'PUBLISHED'}),
                    makeInvoice({id: 'inv-3', roomId: 'r3', status: 'PAID'}),
                ],
            })}
        />);

        const table = desktopTable();
        expect(within(table).getByText('ร่างบิล')).toBeInTheDocument();
        expect(within(table).getByText('รอชำระ')).toBeInTheDocument();
        expect(within(table).getByText('ชำระแล้ว')).toBeInTheDocument();
    });

    it('shows a neutral "ห้องว่าง" placeholder for VACANT rooms instead of "ยังไม่ออกบิล"', () => {
        // cyclePeriod.invoice[] มีแค่ห้อง OCCUPIED ตามพฤติกรรมจริงของ findOccupiedByIds — ห้องว่างจะไม่มี entry เลย
        render(<RoomStatusTable
            rooms={[makeRoom({id: 'r1', name: '101', status: 'VACANT'})]}
            cyclePeriod={noCycleResponse}
        />);

        const table = desktopTable();
        expect(within(table).getByText('ห้องว่าง')).toBeInTheDocument();
        expect(within(table).queryByText('ยังไม่ออกบิล')).not.toBeInTheDocument();
    });

    it('renders without crashing when cyclePeriod is null (billing cycle fetch failed)', () => {
        render(<RoomStatusTable
            rooms={[makeRoom({id: 'r1', name: '101', status: 'OCCUPIED'})]}
            cyclePeriod={null}
        />);

        const table = desktopTable();
        expect(within(table).getByText('ยังไม่ออกบิล')).toBeInTheDocument();
    });

    it('never renders the old mock tenant names ("Maria Santos", "Juan Dela Cruz", etc.)', () => {
        render(<RoomStatusTable
            rooms={[makeRoom({id: 'r1', name: '101', status: 'OCCUPIED'})]}
            cyclePeriod={noCycleResponse}
        />);

        expect(screen.queryByText('Maria Santos')).not.toBeInTheDocument();
        expect(screen.queryByText('Juan Dela Cruz')).not.toBeInTheDocument();
        expect(screen.queryByText('No tenant')).not.toBeInTheDocument();
    });

    it('does not render the old dead per-row action dropdown', () => {
        render(<RoomStatusTable
            rooms={[makeRoom({id: 'r1', name: '101', status: 'OCCUPIED'})]}
            cyclePeriod={noCycleResponse}
        />);

        expect(screen.queryByText('View Details')).not.toBeInTheDocument();
        expect(screen.queryByText('Edit Room')).not.toBeInTheDocument();
        expect(screen.queryByText('Assign Tenant')).not.toBeInTheDocument();
        expect(screen.queryByText('View Tenant')).not.toBeInTheDocument();
    });

    it('"ดูห้องทั้งหมด" links to /rooms', () => {
        render(<RoomStatusTable rooms={[]} cyclePeriod={noCycleResponse}/>);

        const link = screen.getByRole('link', {name: 'ดูห้องทั้งหมด'});
        expect(link).toHaveAttribute('href', '/rooms');
    });

    it('caps the preview table at 50 rooms when more than 50 rooms exist', () => {
        const rooms = Array.from({length: 60}, (_, i) =>
            makeRoom({id: `r${i}`, name: String(100 + i), status: 'VACANT'}));
        render(<RoomStatusTable rooms={rooms} cyclePeriod={noCycleResponse}/>);

        const table = desktopTable();
        // แถวแรกคือ header row ของ thead
        expect(within(table).getAllByRole('row').length - 1).toBe(50);
    });
});
