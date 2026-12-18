import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

// Rule A / Rule B — หน้าจดมิเตอร์โหลดข้อมูลทั้งหมดบน server ครั้งเดียว (docs/fix/meter/meter-record-ssr-first.md)
vi.mock('server-only', () => ({}));
vi.mock('@/server/meter/infrastructure/actions/meterRecordList.action', () => ({meterRecordListAction: vi.fn()}));
vi.mock('@/server/rooms/infrastructure/actions/roomList.action', () => ({roomListAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/billingConfigRead.action', () => ({billingConfigReadAction: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/billingCycleFindByPeriod.action', () => ({billingCycleFindByPeriodAction: vi.fn()}));
vi.mock('./meter-record-page-client', () => ({MeterRecordPageClient: () => null}));

import {meterRecordListAction} from '@/server/meter/infrastructure/actions/meterRecordList.action';
import {roomListAction} from '@/server/rooms/infrastructure/actions/roomList.action';
import {billingConfigReadAction} from '@/server/billing/infrastructure/actions/billingConfigRead.action';
import {billingCycleFindByPeriodAction} from '@/server/billing/infrastructure/actions/billingCycleFindByPeriod.action';
import MeterRecordPage from './page';
import {MeterRecordPageClient} from './meter-record-page-client';

const fail = {success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'x'};
const reading = {id: 'mr-1', roomId: 'room-1', type: 'WATER', unitPrice: 8, cycleMonth: 9, cycleYear: 2026};
const rooms = [{id: 'room-1', name: '101'}];
const cycle = {id: 'cycle-1', status: 'DRAFT', invoices: []};

const open = (searchParams: Record<string, string | string[] | undefined>) =>
    MeterRecordPage({searchParams: Promise.resolve(searchParams)});

describe('MeterRecordPage (server)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(meterRecordListAction).mockResolvedValue({data: [reading], total: 1} as never);
        vi.mocked(roomListAction).mockResolvedValue({data: rooms, total: 1} as never);
        vi.mocked(billingConfigReadAction).mockResolvedValue({cutOffDay: 25} as never);
        vi.mocked(billingCycleFindByPeriodAction).mockResolvedValue(cycle as never);
    });

    it('Rule A: loads readings, rooms, cut-off day and the month\'s cycle on the server and passes them to the client', async () => {
        const element = await open({month: '9', year: '2026'});

        expect(element.type).toBe(MeterRecordPageClient);
        expect(element.props).toEqual({
            cycleMonth: 9,
            cycleYear: 2026,
            meterRecords: [reading],
            rooms,
            cutOffDay: 25,
            billingCycle: cycle,
        });
        expect(meterRecordListAction).toHaveBeenCalledWith({skip: 0, take: 1000});
        expect(roomListAction).toHaveBeenCalledWith({skip: 0, take: 1000});
    });

    it('Rule A: falls back to empty data when a read fails, like the old page did', async () => {
        for (const action of [meterRecordListAction, roomListAction, billingConfigReadAction, billingCycleFindByPeriodAction]) {
            vi.mocked(action).mockResolvedValue(fail as never);
        }

        const element = await open({month: '9', year: '2026'});

        expect(element.props).toEqual({
            cycleMonth: 9, cycleYear: 2026, meterRecords: [], rooms: [], cutOffDay: 0, billingCycle: null,
        });
    });

    it('Rule B: reads the billing cycle of the month in the URL', async () => {
        await open({month: '9', year: '2026'});

        expect(billingCycleFindByPeriodAction).toHaveBeenCalledWith({month: 9, year: 2026});
    });

    describe('R4: default month when the URL has no month', () => {
        afterEach(() => vi.useRealTimers());

        it('opens October on 1 Nov when October has no cycle yet', async () => {
            vi.useFakeTimers({toFake: ['Date']});
            vi.setSystemTime(new Date('2026-11-01T12:00:00+07:00'));
            vi.mocked(billingCycleFindByPeriodAction).mockImplementation(async ({month}) => (month === 10 ? null : cycle) as never);

            const element = await open({});

            expect(element.props).toMatchObject({cycleMonth: 10, cycleYear: 2026, cutOffDay: 25, billingCycle: null});
            expect(billingConfigReadAction).toHaveBeenCalledTimes(1);
        });

        it('opens November on 1 Nov when October is already billed', async () => {
            vi.useFakeTimers({toFake: ['Date']});
            vi.setSystemTime(new Date('2026-11-01T12:00:00+07:00'));

            const element = await open({});

            expect(element.props).toMatchObject({cycleMonth: 11, cycleYear: 2026});
            expect(billingCycleFindByPeriodAction).toHaveBeenCalledWith({month: 11, year: 2026});
        });
    });
});
