import {describe, it, expect} from 'vitest';
import {DashboardAttentionInput, DashboardAttentionService} from './dashboardAttention.service';

// เดือนเป้าหมาย (ก.ย. 2569) และเปิดแล้วหรือยัง มาจาก orchestrator (isCycleOpen ใน server/share/libs/billingMonth.ts)
// ดู docs/fix/billing/record-and-bill-after-cutoff.md
const MONTH = {cycleMonth: 9, cycleYear: 2026};

const makeInput = (overrides: Partial<DashboardAttentionInput> = {}): DashboardAttentionInput => ({
    isCycleOpen: true,
    ...MONTH,
    occupiedRoomIds: [],
    requiredUtilityTypes: ['ELECTRIC', 'WATER'],
    meterReadings: [],
    hasCurrentCycle: false,
    overdue: {count: 0, amount: 0},
    draftCount: 0,
    ...overrides,
});

const service = new DashboardAttentionService();
const typesOf = (input: DashboardAttentionInput) => service.evaluate(input).map((item) => item.type);

describe('DashboardAttentionService.evaluate()', () => {
    describe('Rule A — only published invoices past their due date are overdue', () => {
        it('counts PUBLISHED invoices whose due date has passed as overdue', () => {
            const items = service.evaluate(makeInput({overdue: {count: 3, amount: 12500}}));
            expect(items).toContainEqual({type: 'OVERDUE_INVOICES', count: 3, amount: 12500});
        });

        it('shows no overdue item when every published invoice is paid or not yet due', () => {
            expect(typesOf(makeInput({overdue: {count: 0, amount: 0}}))).not.toContain('OVERDUE_INVOICES');
        });
    });

    describe('Rule B — the overdue amount is reported as given by the aggregate', () => {
        it('reports the overdue total amount', () => {
            const [item] = service.evaluate(makeInput({overdue: {count: 2, amount: 7000.5}}));
            expect(item.amount).toBe(7000.5);
        });
    });

    describe('Rule C — ask for meter readings only when they can actually be recorded', () => {
        it('does not ask for meter readings while the month is not open yet', () => {
            const input = makeInput({isCycleOpen: false, occupiedRoomIds: ['r1']});
            expect(typesOf(input)).not.toContain('METER_MISSING');
        });

        it('asks for meter readings of the open month for occupied rooms missing a reading', () => {
            const input = makeInput({occupiedRoomIds: ['r1', 'r2']});
            expect(service.evaluate(input)).toContainEqual({type: 'METER_MISSING', count: 2, ...MONTH});
        });

        it('does not ask for meter readings when no utility is configured', () => {
            const input = makeInput({occupiedRoomIds: ['r1'], requiredUtilityTypes: []});
            expect(typesOf(input)).not.toContain('METER_MISSING');
        });
    });

    describe('Rule C2 — meter reminders stop once the month is billed', () => {
        it('stops asking for meter readings once the current cycle has been generated', () => {
            const input = makeInput({occupiedRoomIds: ['r1'], hasCurrentCycle: true});
            expect(typesOf(input)).not.toContain('METER_MISSING');
        });
    });

    describe('Rule D — count occupied rooms only, once per room', () => {
        it('ignores rooms that are not in the occupied list (vacant rooms)', () => {
            const input = makeInput({
                occupiedRoomIds: ['r1'],
                meterReadings: [{roomId: 'vacant-room', type: 'ELECTRIC'}],
            });
            expect(service.evaluate(input)).toContainEqual({type: 'METER_MISSING', count: 1, ...MONTH});
        });

        it('counts a room once even if both electric and water are missing', () => {
            const input = makeInput({occupiedRoomIds: ['r1']});
            expect(service.evaluate(input)).toContainEqual({type: 'METER_MISSING', count: 1, ...MONTH});
        });

        it('treats a room as complete only when every configured utility type has a reading', () => {
            const input = makeInput({
                occupiedRoomIds: ['r1', 'r2'],
                meterReadings: [
                    {roomId: 'r1', type: 'ELECTRIC'},
                    {roomId: 'r1', type: 'WATER'},
                    {roomId: 'r2', type: 'ELECTRIC'},
                ],
            });
            expect(service.evaluate(input)).toContainEqual({type: 'METER_MISSING', count: 1, ...MONTH});
        });

        it('only requires the utility types that are configured', () => {
            const input = makeInput({
                occupiedRoomIds: ['r1'],
                requiredUtilityTypes: ['ELECTRIC'],
                meterReadings: [{roomId: 'r1', type: 'ELECTRIC'}],
            });
            expect(typesOf(input)).not.toContain('METER_MISSING');
        });
    });

    describe('Rule E — remind to generate the bill once the cut-off day is reached', () => {
        it('flags the current cycle as not generated after cut-off when rooms are occupied', () => {
            const input = makeInput({occupiedRoomIds: ['r1']});
            expect(service.evaluate(input)).toContainEqual({type: 'CYCLE_NOT_GENERATED', count: 1, ...MONTH});
        });

        it('does not flag cycle generation when there are no occupied rooms', () => {
            expect(typesOf(makeInput({occupiedRoomIds: []}))).not.toContain('CYCLE_NOT_GENERATED');
        });

        it('does not flag cycle generation while the month is not open yet', () => {
            const input = makeInput({isCycleOpen: false, occupiedRoomIds: ['r1']});
            expect(typesOf(input)).not.toContain('CYCLE_NOT_GENERATED');
        });

        it('does not flag cycle generation once the cycle exists', () => {
            const input = makeInput({occupiedRoomIds: ['r1'], hasCurrentCycle: true});
            expect(typesOf(input)).not.toContain('CYCLE_NOT_GENERATED');
        });
    });

    describe('Draft invoices', () => {
        it('flags invoices that are still drafts', () => {
            expect(service.evaluate(makeInput({draftCount: 5}))).toContainEqual({type: 'DRAFT_INVOICES', count: 5});
        });
    });

    describe('Rule F — nothing to do means no items', () => {
        it('returns no items when everything is up to date', () => {
            const input = makeInput({
                occupiedRoomIds: ['r1'],
                meterReadings: [{roomId: 'r1', type: 'ELECTRIC'}, {roomId: 'r1', type: 'WATER'}],
                hasCurrentCycle: true,
            });
            expect(service.evaluate(input)).toEqual([]);
        });
    });

    describe('Rule G — priority order', () => {
        it('orders overdue invoices first, then meters, cycle generation and drafts', () => {
            const input = makeInput({
                occupiedRoomIds: ['r1'],
                overdue: {count: 1, amount: 100},
                draftCount: 2,
            });
            expect(typesOf(input)).toEqual(['OVERDUE_INVOICES', 'METER_MISSING', 'CYCLE_NOT_GENERATED', 'DRAFT_INVOICES']);
        });
    });
});
