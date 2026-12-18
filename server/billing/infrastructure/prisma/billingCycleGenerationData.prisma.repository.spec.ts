import {describe, it, expect, vi} from 'vitest';
import {Prisma} from '@/server/share/libs/prisma';
import {makeRecordingPrisma} from '@/server/share/testing/recordingPrisma';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';
import {REASON_DEFERRED} from '@/server/billing/domain/constants/auditReason.constant';

// phase 5b — ข้อมูลบิลอ่านแบบ batch ต่อตาราง (ไม่วน query ต่อห้อง) และไม่อ่าน client.room — ห้อง + ค่าเช่ามาจาก RoomPublicService
// ผ่าน orchestrator ดู docs/fix/architecture/phase5b-billing-room-boundary.md
const dec = (n: number) => new Prisma.Decimal(n);
const WS = 'ws-1';
const FROM = new Date(2026, 5, 1);
const TO = new Date(2026, 6, 1);
const PERIOD = {month: 6, year: 2026, from: FROM, to: TO};

const makeClient = (rows: Partial<Record<'subscriptions' | 'adjustments' | 'charges' | 'referenced' | 'deferred' | 'expenses', unknown[]>>) => {
    // specialCharge.findMany ถูกเรียก 3 แบบ แยกด้วย where — ช่วงเวลา (ของเดือนนี้), referenceId (dedupe), reason deferred
    const specialChargeFindMany = vi.fn(async (args: {where: Record<string, unknown>}) => {
        if (args.where.referenceId) return rows.referenced ?? [];
        if (args.where.reason === REASON_DEFERRED) return rows.deferred ?? [];
        return rows.charges ?? [];
    });
    return {
        commonExpense: {findMany: vi.fn().mockResolvedValue(rows.expenses ?? [])},
        roomSubscription: {findMany: vi.fn().mockResolvedValue(rows.subscriptions ?? [])},
        adjustment: {findMany: vi.fn().mockResolvedValue(rows.adjustments ?? [])},
        specialCharge: {findMany: specialChargeFindMany},
        room: {findMany: vi.fn(), findFirst: vi.fn()},
    };
};

describe('BillingCyclePrismaRepository.fetchGenerationData', () => {
    it('Rule A: assigns subscriptions, adjustments in the month window, special charges in the date range and uncarried deferred charges to their own room', async () => {
        const client = makeClient({
            expenses: [{id: 'e-1', name: 'ขยะ', amount: dec(100), method: 'FIXED'}],
            subscriptions: [
                {id: 's-1', roomId: 'room-1', name: 'จอดรถ', amount: dec(200)},
                {id: 's-2', roomId: 'room-2', name: 'เน็ต', amount: dec(300)},
            ],
            adjustments: [{id: 'a-1', roomId: 'room-2', name: 'ส่วนลด', amount: dec(50), type: 'DISCOUNT'}],
            charges: [{id: 'c-1', roomId: 'room-1', description: 'กุญแจ', amount: dec(150)}],
            referenced: [],
            deferred: [{id: 'd-1', roomId: 'room-3', description: 'ค่าซ่อม', amount: dec(400)}],
        });
        const repo = new BillingCyclePrismaRepository(client as never);

        const data = await repo.fetchGenerationData(WS, [
            {id: 'room-1', baseRent: 3000}, {id: 'room-2', baseRent: 3500}, {id: 'room-3', baseRent: 4000},
        ], PERIOD);

        expect(data.commonExpenses).toEqual([{id: 'e-1', name: 'ขยะ', amount: 100, method: 'FIXED'}]);
        expect(data.rooms).toEqual([
            {roomId: 'room-1', baseRent: 3000, meterReadings: [],
                subscriptions: [{id: 's-1', name: 'จอดรถ', amount: 200}], adjustments: [],
                specialCharges: [{id: 'c-1', description: 'กุญแจ', amount: 150}]},
            {roomId: 'room-2', baseRent: 3500, meterReadings: [],
                subscriptions: [{id: 's-2', name: 'เน็ต', amount: 300}],
                adjustments: [{id: 'a-1', name: 'ส่วนลด', amount: 50, type: 'DISCOUNT'}], specialCharges: []},
            {roomId: 'room-3', baseRent: 4000, meterReadings: [], subscriptions: [], adjustments: [],
                specialCharges: [{id: 'd-1', description: 'ค่าซ่อม', amount: 400, deferredSourceId: 'd-1'}]},
        ]);
    });

    it('Rule A: filters each table exactly as billing did per room — same activity, month window and date range', async () => {
        const client = makeClient({});
        await new BillingCyclePrismaRepository(client as never).fetchGenerationData(WS, [{id: 'room-1', baseRent: 3000}], PERIOD);

        const inRooms = {in: ['room-1']};
        expect(client.commonExpense.findMany).toHaveBeenCalledWith({where: {workSpaceId: WS, isActive: true, deletedAt: null}});
        expect(client.roomSubscription.findMany).toHaveBeenCalledWith({where: {workSpaceId: WS, roomId: inRooms, isActive: true, deletedAt: null}});
        expect(client.adjustment.findMany).toHaveBeenCalledWith({where: {
            workSpaceId: WS, roomId: inRooms, isActive: true, deletedAt: null, startMonth: {lte: '2026-06'}, endMonth: {gte: '2026-06'},
        }});
        const chargeWheres = client.specialCharge.findMany.mock.calls.map(([args]) => args.where);
        expect(chargeWheres).toContainEqual({workSpaceId: WS, roomId: inRooms, isActive: true, deletedAt: null, occurredAt: {gte: FROM, lt: TO}});
        // A2 — แถวที่เลื่อนยกได้เฉพาะเดือนหลังวันที่ของตัวเอง (docs/fix/billing/draft-removals-and-charge-month.md)
        expect(chargeWheres).toContainEqual({
            workSpaceId: WS, roomId: inRooms, isActive: false, isPaid: false, reason: REASON_DEFERRED, deletedAt: null, occurredAt: {lt: FROM},
        });
    });

    it('Rule A: skips a deferred special charge that was already carried to a newer row', async () => {
        const client = makeClient({
            referenced: [{referenceId: 'd-carried'}],
            deferred: [
                {id: 'd-carried', roomId: 'room-1', description: 'ยกไปแล้ว', amount: dec(100)},
                {id: 'd-open', roomId: 'room-1', description: 'ยังค้าง', amount: dec(200)},
            ],
        });
        const data = await new BillingCyclePrismaRepository(client as never).fetchGenerationData(WS, [{id: 'room-1', baseRent: 3000}], PERIOD);

        expect(data.rooms[0].specialCharges).toEqual([{id: 'd-open', description: 'ยังค้าง', amount: 200, deferredSourceId: 'd-open'}]);
        expect(client.specialCharge.findMany.mock.calls.find(([a]) => a.where.referenceId)?.[0].where)
            .toEqual({workSpaceId: WS, referenceId: {not: null}, deletedAt: null});
    });

    it('Rule A: gives a room with no billing items empty lists, not a missing room', async () => {
        const data = await new BillingCyclePrismaRepository(makeClient({}) as never).fetchGenerationData(WS, [{id: 'room-9', baseRent: 2500}], PERIOD);
        expect(data.rooms).toEqual([{roomId: 'room-9', baseRent: 2500, meterReadings: [], subscriptions: [], adjustments: [], specialCharges: []}]);
    });

    it('returns nothing to bill when there are no rooms, without querying', async () => {
        const client = makeClient({});
        expect(await new BillingCyclePrismaRepository(client as never).fetchGenerationData(WS, [], PERIOD)).toEqual({rooms: [], commonExpenses: []});
        expect(client.roomSubscription.findMany).not.toHaveBeenCalled();
    });

    it('Rule B: reads billing data with the same number of queries for 3 rooms and for 30 rooms, never touching rooms', async () => {
        const countQueries = async (n: number) => {
            const {client, queries} = makeRecordingPrisma();
            const rooms = Array.from({length: n}, (_, i) => ({id: `room-${i}`, baseRent: 1000}));
            await new BillingCyclePrismaRepository(client as never).fetchGenerationData(WS, rooms, PERIOD);
            expect(queries.some((q) => q.model === 'room')).toBe(false);
            return queries.length;
        };
        expect(await countQueries(30)).toBe(await countQueries(3));
    });
});
