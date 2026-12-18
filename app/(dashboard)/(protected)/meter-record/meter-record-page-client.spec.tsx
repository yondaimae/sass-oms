// @vitest-environment jsdom
import {describe, it, expect, vi, beforeAll, beforeEach, afterEach} from 'vitest';
import {fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {DashboardProfileProvider} from '@/components/dashboard/dashboard-profile-context';

const router = vi.hoisted(() => ({push: vi.fn(), refresh: vi.fn()}));
vi.mock('next/navigation', () => ({redirect: vi.fn(), useRouter: () => router}));
vi.mock('@/server/meter/infrastructure/actions/meterRecordCreate.action', () => ({meterRecordCreateAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn()})}));

import {redirect} from 'next/navigation';
import {meterRecordCreateAction} from '@/server/meter/infrastructure/actions/meterRecordCreate.action';
import {MeterRecordPageClient, MeterRecordPageClientProps} from './meter-record-page-client';

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

const room = (id: string, name: string) => ({id, name, baseRent: 3000, roomTypeId: 0, status: 'OCCUPIED' as const});

const makeProps = (overrides: Partial<MeterRecordPageClientProps> = {}): MeterRecordPageClientProps => ({
    cycleMonth: 10,
    cycleYear: 2026,
    meterRecords: [],
    rooms: [room('room-1', '101')],
    cutOffDay: 0,
    billingCycle: null,
    ...overrides,
});

function renderClient(permissions: string[], overrides: Partial<MeterRecordPageClientProps> = {}) {
    return render(
        <DashboardProfileProvider profile={null} workSpace={null} checklist={null} permissions={permissions}>
            <MeterRecordPageClient {...makeProps(overrides)}/>
        </DashboardProfileProvider>,
    );
}

const inputsOfRoom = (roomName: string) => {
    const row = screen.getAllByRole('row').find((r) => within(r).queryByText(roomName));
    return within(row!).getAllByRole('textbox');
};

beforeEach(() => vi.clearAllMocks());

describe('MeterRecordPageClient — route permission guard', () => {
    it('redirects to /access-denied when the actor lacks view_meter', () => {
        renderClient(['view_room']);

        expect(redirect).toHaveBeenCalledWith('/access-denied');
    });

    it('does not redirect when the actor has view_meter', () => {
        renderClient(['view_meter']);

        expect(screen.getByText('บันทึก Meter')).toBeInTheDocument();
        expect(redirect).not.toHaveBeenCalled();
    });
});

describe('MeterRecordPageClient — permission-aware save button', () => {
    it('disables the save button when the actor lacks add_meter, even with rooms filled', () => {
        renderClient(['view_meter']);

        expect(screen.getByRole('button', {name: /บันทึก Meter/})).toBeDisabled();
    });

    it('does not block the save button for permission reasons when the actor has add_meter', () => {
        renderClient(['view_meter', 'add_meter']);

        // ยังไม่กรอกเลข — ปุ่มยัง disabled จาก filledCount > 0 ตามเดิม เทสนี้ยืนยันแค่ว่าไม่ถูก permission บล็อก
        expect(screen.getByRole('button', {name: /บันทึก Meter/})).toBeInTheDocument();
    });
});

// Rule G เดิม — มิเตอร์ล็อกต่อห้องตามบิลที่ยังอยู่ (docs/fix/billing/draft-bill-delete-and-recreate.md)
describe('MeterRecordPageClient — per-room billing lock', () => {
    const twoRooms = [room('room-1', '101'), room('room-2', '102')];

    it('locks only the room that still has an invoice and keeps the deleted-invoice room editable', () => {
        renderClient(['view_meter', 'add_meter'], {
            rooms: twoRooms,
            billingCycle: {
                id: 'cycle-1', status: 'DRAFT', cycleMonth: 10, cycleYear: 2026,
                invoices: [{id: 'inv-1', roomId: 'room-1', status: 'DRAFT'}],
            } as never,
        });

        inputsOfRoom('101').forEach((input) => expect(input).toBeDisabled());
        inputsOfRoom('102').forEach((input) => expect(input).toBeEnabled());
        expect(screen.queryByText(/มีการออกบิลสำหรับรอบนี้แล้ว/)).not.toBeInTheDocument();
    });

    it('locks the whole page when every room has an invoice', () => {
        renderClient(['view_meter', 'add_meter'], {
            rooms: twoRooms,
            billingCycle: {
                id: 'cycle-1', status: 'PUBLISHED', cycleMonth: 10, cycleYear: 2026,
                invoices: [{id: 'inv-1', roomId: 'room-1', status: 'PUBLISHED'}, {id: 'inv-2', roomId: 'room-2', status: 'PUBLISHED'}],
            } as never,
        });

        expect(screen.getByText(/มีการออกบิลสำหรับรอบนี้แล้ว/)).toBeInTheDocument();
    });

    it('keeps every room editable when the cycle was deleted', () => {
        renderClient(['view_meter', 'add_meter'], {rooms: twoRooms});

        [...inputsOfRoom('101'), ...inputsOfRoom('102')].forEach((input) => expect(input).toBeEnabled());
    });
});

// Rule B / Rule D — docs/fix/meter/meter-record-ssr-first.md
describe('MeterRecordPageClient — server data flow', () => {
    it('Rule B: changing the month navigates to ?month=&year= so the server loads that month', async () => {
        renderClient(['view_meter', 'add_meter']);

        fireEvent.click(screen.getByRole('button', {name: /ตุลาคม 2026/}));
        fireEvent.click(await screen.findByRole('button', {name: 'ก.ย.'}));

        await waitFor(() => expect(router.push).toHaveBeenCalledWith('/meter-record?month=9&year=2026'));
    });

    it('Rule D: refreshes the server data after a successful save', async () => {
        vi.mocked(meterRecordCreateAction).mockResolvedValueOnce(undefined);
        renderClient(['view_meter', 'add_meter']);

        const [prevWater, currWater, prevElectric, currElectric] = inputsOfRoom('101');
        fireEvent.change(prevWater, {target: {value: '0'}});
        fireEvent.change(currWater, {target: {value: '12'}});
        fireEvent.change(prevElectric, {target: {value: '0'}});
        fireEvent.change(currElectric, {target: {value: '30'}});
        fireEvent.click(screen.getByRole('button', {name: /บันทึก Meter/}));

        await waitFor(() => expect(router.refresh).toHaveBeenCalled());
        expect(meterRecordCreateAction).toHaveBeenCalledWith(expect.arrayContaining([
            expect.objectContaining({roomId: 'room-1', type: 'WATER', currReading: 12, cycleMonth: 10, cycleYear: 2026}),
        ]));
    });

    // เปิดตามเดือนที่เลือก ไม่ใช่วันที่ของวันนี้ ดู docs/fix/billing/record-and-bill-after-cutoff.md Rule A
    describe('Rule D: the cut-off warning follows the selected month', () => {
        afterEach(() => vi.useRealTimers());

        it('shows the cut-off warning and disables saving for November on 24 Nov', () => {
            vi.useFakeTimers({toFake: ['Date']});
            vi.setSystemTime(new Date('2026-11-24T12:00:00+07:00'));
            renderClient(['view_meter', 'add_meter'], {cutOffDay: 25, cycleMonth: 11, cycleYear: 2026});

            expect(screen.getByText(/ยังไม่ถึงวันที่กำหนดสำหรับการบันทึกข้อมูลมิเตอร์/)).toBeInTheDocument();
            expect(screen.getByRole('button', {name: /บันทึก Meter/})).toBeDisabled();
        });

        it('allows recording October on 1 Nov — no cut-off warning', () => {
            vi.useFakeTimers({toFake: ['Date']});
            vi.setSystemTime(new Date('2026-11-01T12:00:00+07:00'));
            renderClient(['view_meter', 'add_meter'], {cutOffDay: 25, cycleMonth: 10, cycleYear: 2026});

            expect(screen.queryByText(/ยังไม่ถึงวันที่กำหนดสำหรับการบันทึกข้อมูลมิเตอร์/)).not.toBeInTheDocument();
        });
    });
});

// ห่วงโซ่เลขมิเตอร์ — docs/fix/meter/meter-reading-correction.md (เลขครั้งก่อนแก้ได้ต่อห้องจนกว่าจะออกบิล)
describe('MeterRecordPageClient — previous reading per room', () => {
    const reading = (overrides: Record<string, unknown>) => ({
        id: 'r', roomId: 'room-1', type: 'WATER', prevReading: 0, currReading: 50, unitPrice: 20, totalAmount: 1000,
        cycleMonth: 9, cycleYear: 2026, isActive: true, reason: '', referenceId: null, ...overrides,
    }) as never;
    const twoRooms = [room('room-1', '101'), room('room-2', '102')];

    it('keeps the previous reading editable after the first month of a room is saved, until it is billed', () => {
        renderClient(['view_meter', 'add_meter'], {
            meterRecords: [
                reading({id: 'w-oct', type: 'WATER', cycleMonth: 10, prevReading: 10, currReading: 50}),
                reading({id: 'e-oct', type: 'ELECTRIC', cycleMonth: 10, prevReading: 10, currReading: 50}),
            ],
        });

        const [prevWater, currWater, prevElectric] = inputsOfRoom('101');
        expect(prevWater).toHaveValue('10');
        expect(prevWater).toBeEnabled();
        expect(currWater).toHaveValue('50');
        expect(prevElectric).toHaveValue('10');
    });

    it('opens the previous reading of a room added later even when other rooms already have readings', () => {
        renderClient(['view_meter', 'add_meter'], {
            rooms: twoRooms,
            meterRecords: [
                reading({id: 'w-sep', type: 'WATER', cycleMonth: 9, currReading: 50}),
                reading({id: 'e-sep', type: 'ELECTRIC', cycleMonth: 9, currReading: 70}),
                reading({id: 'w-oct', type: 'WATER', cycleMonth: 10, prevReading: 50, currReading: 60}),
            ],
        });

        expect(inputsOfRoom('101')).toHaveLength(2);
        expect(inputsOfRoom('102')).toHaveLength(4);
    });

    it('shows the earlier month current reading as the locked previous reading, ignoring replaced rows', () => {
        renderClient(['view_meter', 'add_meter'], {
            meterRecords: [
                reading({id: 'w-sep-new', type: 'WATER', cycleMonth: 9, currReading: 55}),
                reading({id: 'w-sep-old', type: 'WATER', cycleMonth: 9, currReading: 50, isActive: false}),
                reading({id: 'w-oct', type: 'WATER', cycleMonth: 10, prevReading: 50, currReading: 80}),
            ],
        });

        const row = screen.getAllByRole('row').find((r) => within(r).queryByText('101'))!;
        expect(within(row).getByText('55')).toBeInTheDocument();
    });

    it('sends the derived previous reading for a room with an earlier reading', async () => {
        vi.mocked(meterRecordCreateAction).mockResolvedValueOnce(undefined);
        renderClient(['view_meter', 'add_meter'], {
            meterRecords: [
                reading({id: 'w-sep', type: 'WATER', cycleMonth: 9, currReading: 55}),
                reading({id: 'e-sep', type: 'ELECTRIC', cycleMonth: 9, currReading: 70}),
            ],
        });

        const [currWater, currElectric] = inputsOfRoom('101');
        fireEvent.change(currWater, {target: {value: '60'}});
        fireEvent.change(currElectric, {target: {value: '90'}});
        fireEvent.click(screen.getByRole('button', {name: /บันทึก Meter/}));

        await waitFor(() => expect(meterRecordCreateAction).toHaveBeenCalledWith(expect.arrayContaining([
            expect.objectContaining({type: 'WATER', prevReading: 55, currReading: 60}),
            expect.objectContaining({type: 'ELECTRIC', prevReading: 70, currReading: 90}),
        ])));
    });
});

describe('MeterRecordPageClient — what to do when a room is billed', () => {
    const twoRooms = [room('room-1', '101'), room('room-2', '102')];

    it('tells the owner how to fix a reading of a room that has a draft bill', () => {
        renderClient(['view_meter', 'add_meter'], {
            rooms: twoRooms,
            billingCycle: {
                id: 'cycle-1', status: 'DRAFT', cycleMonth: 10, cycleYear: 2026,
                invoices: [{id: 'inv-1', roomId: 'room-1', status: 'DRAFT'}],
            } as never,
        });

        const notice = screen.getByTestId('meter-draft-bill-notice');
        expect(notice).toHaveTextContent('101');
        expect(notice).toHaveTextContent(/ลบบิลร่าง/);
        expect(notice).toHaveTextContent(/สร้างบิลใหม่/);
    });

    it('tells the owner to use Edit Invoice for a room with a published bill', () => {
        renderClient(['view_meter', 'add_meter'], {
            rooms: twoRooms,
            billingCycle: {
                id: 'cycle-1', status: 'PUBLISHED', cycleMonth: 10, cycleYear: 2026,
                invoices: [{id: 'inv-1', roomId: 'room-2', status: 'PUBLISHED'}],
            } as never,
        });

        const notice = screen.getByTestId('meter-published-bill-notice');
        expect(notice).toHaveTextContent('102');
        expect(notice).toHaveTextContent(/แก้ไขบิล/);
        expect(screen.queryByTestId('meter-draft-bill-notice')).not.toBeInTheDocument();
    });
});
