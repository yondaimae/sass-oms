import {describe, it, expect, vi, beforeEach} from 'vitest';
import {DashboardAttentionReadOrchestrator} from './dashboardAttentionRead.orchestrator';
import {DashboardAttentionService} from '@/server/billing/domain/services/dashboardAttention.service';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {IBillingConfigRepository} from '@/server/billing/domain/repositories/billingConfig.repository';
import {IUtilitySettingRepository} from '@/server/billing/domain/repositories/utilitySetting.repository';
import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';
import {IMeterReadingRepository} from '@/server/billing/domain/contracts/meterReading.repository';
import {UtilitySettingEntity} from '@/server/billing/domain/entities/utilitySetting.entity';

const WS = 'ws-1';
const AFTER_CUTOFF = new Date(2026, 8, 26, 14, 30);
const BEFORE_CUTOFF = new Date(2026, 8, 10);

const occupiedRoom = (id: string) => ({id, name: id, baseRent: 3000, roomTypeId: 0, status: 'OCCUPIED' as const});
const reading = (roomId: string, type: 'ELECTRIC' | 'WATER') => ({
    roomId, type, prevReading: 0, currReading: 10, unitPrice: 8, cycleMonth: 9, cycleYear: 2026, reason: '', referenceId: null,
});

describe('DashboardAttentionReadOrchestrator', () => {
    let invoiceRepo: Pick<IInvoiceRepository, 'aggregateOverdue' | 'countDraft'>;
    let cycleRepo: Pick<IBillingCycleRepository, 'findCycleStatus'>;
    let configRepo: Pick<IBillingConfigRepository, 'findByWorkSpaceId'>;
    let utilityRepo: Pick<IUtilitySettingRepository, 'findForCycle'>;
    let roomRepo: Pick<IRoomRepository, 'findOccupiedByIds'>;
    let meterRepo: IMeterReadingRepository;
    let orchestrator: DashboardAttentionReadOrchestrator;

    beforeEach(() => {
        invoiceRepo = {
            aggregateOverdue: vi.fn().mockResolvedValue({count: 0, amount: 0}),
            countDraft: vi.fn().mockResolvedValue(0),
        };
        cycleRepo = {findCycleStatus: vi.fn().mockResolvedValue(null)};
        configRepo = {findByWorkSpaceId: vi.fn().mockResolvedValue({cutOffDay: 25, invoiceOrientation: 'PORTRAIT'})};
        utilityRepo = {findForCycle: vi.fn().mockResolvedValue({} as UtilitySettingEntity)};
        roomRepo = {findOccupiedByIds: vi.fn().mockResolvedValue([occupiedRoom('r1'), occupiedRoom('r2')])};
        meterRepo = {findByCycle: vi.fn().mockResolvedValue([])};
        orchestrator = new DashboardAttentionReadOrchestrator(
            invoiceRepo as IInvoiceRepository,
            cycleRepo as IBillingCycleRepository,
            configRepo as IBillingConfigRepository,
            utilityRepo as IUtilitySettingRepository,
            roomRepo as IRoomRepository,
            meterRepo,
            new DashboardAttentionService(),
        );
    });

    it('reads all occupied rooms of the workspace (empty ids = all)', async () => {
        await orchestrator.execute(WS, AFTER_CUTOFF);
        expect(roomRepo.findOccupiedByIds).toHaveBeenCalledWith([], WS);
    });

    it('checks the cycle of the current calendar month', async () => {
        await orchestrator.execute(WS, AFTER_CUTOFF);
        expect(cycleRepo.findCycleStatus).toHaveBeenCalledWith(WS, 9, 2026);
    });

    it('counts invoices due before the start of today as overdue (date-only, UTC midnight like @db.Date)', async () => {
        await orchestrator.execute(WS, AFTER_CUTOFF);
        expect(invoiceRepo.aggregateOverdue).toHaveBeenCalledWith(WS, new Date(Date.UTC(2026, 8, 26)));
        expect(invoiceRepo.countDraft).toHaveBeenCalledWith(WS);
    });

    it('reads meter readings of occupied rooms for the current month after the cut-off day', async () => {
        await orchestrator.execute(WS, AFTER_CUTOFF);
        expect(meterRepo.findByCycle).toHaveBeenCalledWith(WS, ['r1', 'r2'], 9, 2026);
    });

    it('does not read meter readings before the cut-off day when last month is billed', async () => {
        vi.mocked(cycleRepo.findCycleStatus).mockResolvedValueOnce('PUBLISHED');
        await orchestrator.execute(WS, BEFORE_CUTOFF);
        expect(cycleRepo.findCycleStatus).toHaveBeenCalledWith(WS, 8, 2026);
        expect(meterRepo.findByCycle).not.toHaveBeenCalled();
    });

    it('does not remind anything when billing config is not set (cutOffDay 0)', async () => {
        vi.mocked(configRepo.findByWorkSpaceId).mockResolvedValueOnce({cutOffDay: 0, invoiceOrientation: 'PORTRAIT'});
        const items = await orchestrator.execute(WS, AFTER_CUTOFF);
        expect(meterRepo.findByCycle).not.toHaveBeenCalled();
        expect(items.map((i) => i.type)).not.toContain('CYCLE_NOT_GENERATED');
    });

    // Rule D — 1 พ.ย. ยังไม่ถึงตัดรอบ พ.ย. → ดูเดือนที่ค้าง (ต.ค.) ดู docs/fix/billing/record-and-bill-after-cutoff.md
    describe('Rule D: before this month cut-off, the dashboard looks at last month', () => {
        const NOV_1 = new Date('2026-11-01T09:00:00+07:00');

        it('flags October as not generated on 1 Nov when October has no cycle', async () => {
            vi.mocked(meterRepo.findByCycle).mockResolvedValueOnce([]);
            const items = await orchestrator.execute(WS, NOV_1);

            expect(cycleRepo.findCycleStatus).toHaveBeenCalledWith(WS, 10, 2026);
            expect(utilityRepo.findForCycle).toHaveBeenCalledWith(WS, 'ELECTRIC', 10, 2026);
            expect(meterRepo.findByCycle).toHaveBeenCalledWith(WS, ['r1', 'r2'], 10, 2026);
            expect(items).toContainEqual({type: 'CYCLE_NOT_GENERATED', count: 1, cycleMonth: 10, cycleYear: 2026});
            expect(items).toContainEqual({type: 'METER_MISSING', count: 2, cycleMonth: 10, cycleYear: 2026});
        });

        it('stays quiet on 1 Nov when October is billed and November is not open', async () => {
            vi.mocked(cycleRepo.findCycleStatus).mockResolvedValueOnce('PUBLISHED');
            const items = await orchestrator.execute(WS, NOV_1);

            expect(items.map((i) => i.type)).not.toContain('CYCLE_NOT_GENERATED');
            expect(items.map((i) => i.type)).not.toContain('METER_MISSING');
        });
    });

    it('does not read meter readings once the current cycle exists', async () => {
        vi.mocked(cycleRepo.findCycleStatus).mockResolvedValueOnce('DRAFT');
        await orchestrator.execute(WS, AFTER_CUTOFF);
        expect(meterRepo.findByCycle).not.toHaveBeenCalled();
    });

    it('does not read meter readings when there are no occupied rooms', async () => {
        vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([]);
        await orchestrator.execute(WS, AFTER_CUTOFF);
        expect(meterRepo.findByCycle).not.toHaveBeenCalled();
    });

    it('requires only the utility types that have an active setting', async () => {
        vi.mocked(utilityRepo.findForCycle).mockImplementation(async (_ws, type) =>
            type === 'ELECTRIC' ? ({} as UtilitySettingEntity) : null);
        vi.mocked(meterRepo.findByCycle).mockResolvedValueOnce([reading('r1', 'ELECTRIC'), reading('r2', 'ELECTRIC')]);

        const items = await orchestrator.execute(WS, AFTER_CUTOFF);

        expect(items.map((i) => i.type)).not.toContain('METER_MISSING');
    });

    it('Rule B: checks the rates of the current month', async () => {
        await orchestrator.execute(WS, AFTER_CUTOFF);

        const month = AFTER_CUTOFF.getMonth() + 1;
        const year = AFTER_CUTOFF.getFullYear();
        expect(utilityRepo.findForCycle).toHaveBeenCalledWith(WS, 'ELECTRIC', month, year);
        expect(utilityRepo.findForCycle).toHaveBeenCalledWith(WS, 'WATER', month, year);
    });

    it('returns the evaluated attention items', async () => {
        vi.mocked(invoiceRepo.aggregateOverdue).mockResolvedValueOnce({count: 2, amount: 6000});
        vi.mocked(meterRepo.findByCycle).mockResolvedValueOnce([reading('r1', 'ELECTRIC'), reading('r1', 'WATER')]);

        const items = await orchestrator.execute(WS, AFTER_CUTOFF);

        expect(items).toEqual([
            {type: 'OVERDUE_INVOICES', count: 2, amount: 6000},
            {type: 'METER_MISSING', count: 1, cycleMonth: 9, cycleYear: 2026},
            {type: 'CYCLE_NOT_GENERATED', count: 1, cycleMonth: 9, cycleYear: 2026},
        ]);
    });
});
