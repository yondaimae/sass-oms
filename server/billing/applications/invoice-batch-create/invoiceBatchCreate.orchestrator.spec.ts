import {describe, it, expect, vi, beforeEach, afterEach, type Mock} from 'vitest';
import {InvoiceBatchCreateOrchestrator} from './invoiceBatchCreate.orchestrator';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {BillingCalculationService} from '@/server/billing/domain/services/billingCalculation.service';
import {BillingPeriodCalculationService} from '@/server/billing/domain/services/billingPeriod.service';
import {IBillingConfigRepository} from '@/server/billing/domain/contracts/billingConfig.repository';
import {IMeterReadingRepository} from '@/server/billing/domain/contracts/meterReading.repository';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {calendarMonthPeriod} from '@/server/billing/domain/repositories/billingCycle.repository';
import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';
import {
    BillingCycleNotFoundError,
    BillingSetupIncompleteError,
    BillingWindowNotOpenError,
} from '@/server/billing/domain/errors/billing.error';
import {InvoiceBatchCreateCommand} from '@/server/billing/applications/dto/invoiceBatch.dto';

// Use local-date constructor so getDate() returns the expected day in any timezone.
// day=26, cutOffDay=25 → billing window open (26 >= 25)
const FAKE_NOW = new Date(2026, 5, 26); // June 26, 2026 (local midnight)
const CUT_OFF_DAY = 25;
const CYCLE_MONTH = 6;
const CYCLE_YEAR = 2026;

// Dates the orchestrator computes via Date.UTC (cutOffDay=25, cycleMonth=6, cycleYear=2026):
//   endDate         = Date.UTC(2026, 5, 25) → 2026-06-25T00:00:00Z
//   dueDate         = Date.UTC(localY, localM, localD + 10) → 2026-07-06T00:00:00Z  (BR-65: fake system time + 10 days)
//   startDate (no last cycle) = Date.UTC(2026, 4, 26) → 2026-05-26T00:00:00Z  (cycleMonth-2, cutOffDay+1)
const EXPECTED_END_DATE = new Date(Date.UTC(2026, 5, 25));
const EXPECTED_DUE_DATE = new Date(Date.UTC(2026, 6, 6));
const EXPECTED_START_NO_LAST = new Date(Date.UTC(2026, 4, 26));

const BASE_COMMAND: InvoiceBatchCreateCommand = {
    workSpaceId: 'ws-1',
    cycleMonth: CYCLE_MONTH,
    cycleYear: CYCLE_YEAR,
    roomIds: ['room-1', 'room-2'],
};

const makeCycleEntity = (status: 'DRAFT' | 'PUBLISHED' | 'PAID' = 'DRAFT') =>
    BillingCycleEntity.create({
        id: 'cycle-1',
        workSpaceId: 'ws-1',
        startDate: EXPECTED_START_NO_LAST,
        endDate: EXPECTED_END_DATE,
        dueDate: EXPECTED_DUE_DATE,
        cycleMonth: CYCLE_MONTH,
        cycleYear: CYCLE_YEAR,
        status,
        totalAmount: 0,
    });

const makeInvoiceEntity = (roomId: string) =>
    InvoiceEntity.create({id: 'inv-1', billingCycleId: 'cycle-1', roomId, grandTotal: 5000, status: 'DRAFT'});

const makeBillingCycleRepo = (): IBillingCycleRepository => ({
    findPreviousCycle: vi.fn().mockResolvedValue(null),
    findByMonth: vi.fn(),
    fetchGenerationData: vi.fn(),
    persistGeneration: vi.fn(),
    findOrCreateForMonth: vi.fn(),
    appendInvoicesToCycle: vi.fn(),
    replaceDraftInvoices: vi.fn(),
    list: vi.fn(),
    detail: vi.fn(),
    softDelete: vi.fn(),
    publish: vi.fn(),
    markAllWithStatus: vi.fn(),
    updateBillingCycle: vi.fn(),
    existsPaidCycle: vi.fn(),
    findLatestCycleMonthInPeriod: vi.fn(),
    isMonthLocked: vi.fn(),
    existsAnyBillingCycle: vi.fn(),
    findCycleStatus: vi.fn(),
    findCycleInfoByInvoiceId: vi.fn(),
});

const makeInvoiceRepo = (): IInvoiceRepository => ({
    list: vi.fn(),
    markPaid: vi.fn(),
    publishSingle: vi.fn(),
    findByRoomAndCycle: vi.fn(),
    findById: vi.fn(),
    deleteDraft: vi.fn(),
    createSingle: vi.fn(),
    countNonPaid: vi.fn(),
    aggregateOverdue: vi.fn(),
    countDraft: vi.fn(),
    findPublishedRoomIds: vi.fn(),
    reviseItems: vi.fn(),
});

const makeBillingConfigRepo = (cutOffDay = CUT_OFF_DAY): IBillingConfigRepository => ({
    findByWorkSpaceId: vi.fn().mockResolvedValue({cutOffDay}),
});

const makeMeterReadingRepo = (): IMeterReadingRepository => ({
    findByCycle: vi.fn().mockResolvedValue([]),
});

const makeEmptyGenerationData = (roomIds: string[]) => ({
    rooms: roomIds.map((id) => ({
        roomId: id,
        baseRent: 5000,
        meterReadings: [],
        subscriptions: [],
        adjustments: [],
        specialCharges: [],
    })),
    commonExpenses: [],
});

describe('InvoiceBatchCreateOrchestrator', () => {
    let cycleRepo: IBillingCycleRepository;
    let invoiceRepo: IInvoiceRepository;
    let meterReadingRepo: IMeterReadingRepository;
    let roomRepo: IRoomRepository;
    let orchestrator: InvoiceBatchCreateOrchestrator;
    let setupGuard: { assertComplete: Mock<(workSpaceId: string) => Promise<void>> };

    beforeEach(() => {
        setupGuard = {assertComplete: vi.fn().mockResolvedValue(undefined)};
        vi.useFakeTimers();
        vi.setSystemTime(FAKE_NOW);
        cycleRepo = makeBillingCycleRepo();
        invoiceRepo = makeInvoiceRepo();
        meterReadingRepo = makeMeterReadingRepo();
        roomRepo = makeBillingRoomRepo();
        orchestrator = new InvoiceBatchCreateOrchestrator(
            cycleRepo,
            invoiceRepo,
            new BillingCalculationService(),
            makeBillingConfigRepo(),
            new BillingPeriodCalculationService(),
            meterReadingRepo,
            roomRepo,
            setupGuard,
        );
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // BR-40 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-40: refuses to issue invoices while first-time setup is incomplete, before touching any cycle', async () => {
        setupGuard.assertComplete.mockRejectedValueOnce(new BillingSetupIncompleteError());

        await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).rejects.toBeInstanceOf(BillingSetupIncompleteError);
        expect(setupGuard.assertComplete).toHaveBeenCalledWith('ws-1');
        expect(cycleRepo.findByMonth).not.toHaveBeenCalled();
        expect(cycleRepo.findOrCreateForMonth).not.toHaveBeenCalled();
    });

    // --- BillingWindowNotOpenError ---

    describe('billing window gate', () => {
        it('throws BillingWindowNotOpenError when today is before cutOffDay', async () => {
            vi.setSystemTime(new Date(2026, 5, 10)); // day 10 < cutOffDay 25
            await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).rejects.toBeInstanceOf(BillingWindowNotOpenError);
            expect(cycleRepo.findOrCreateForMonth).not.toHaveBeenCalled();
        });

        it('does not throw when today equals cutOffDay', async () => {
            vi.setSystemTime(new Date(2026, 5, 25)); // day 25 === cutOffDay 25
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity());

            await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).resolves.toBeInstanceOf(BillingCycleEntity);
        });

        it('does not throw when today is after cutOffDay', async () => {
            vi.setSystemTime(new Date(2026, 5, 26)); // day 26 > cutOffDay 25
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity());

            await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).resolves.toBeInstanceOf(BillingCycleEntity);
        });
    });

    // Rule C — เปิดตามเดือนที่ออกบิล ไม่ใช่วันที่ของวันนี้ ดู docs/fix/billing/record-and-bill-after-cutoff.md
    describe('Rule C: the requested month opens on its own cut-off day', () => {
        const command = (cycleMonth: number, cycleYear = 2026): InvoiceBatchCreateCommand => ({...BASE_COMMAND, cycleMonth, cycleYear});
        const mockHappyPath = () => {
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity());
        };

        it('bills October on 1 Nov', async () => {
            vi.setSystemTime(new Date('2026-11-01T12:00:00+07:00'));
            mockHappyPath();
            await expect(orchestrator.execute(command(10), 'actor-1')).resolves.toBeInstanceOf(BillingCycleEntity);
        });

        it('rejects billing November on 24 Nov with BillingWindowNotOpenError', async () => {
            vi.setSystemTime(new Date('2026-11-24T12:00:00+07:00'));
            await expect(orchestrator.execute(command(11), 'actor-1')).rejects.toBeInstanceOf(BillingWindowNotOpenError);
            expect(cycleRepo.findOrCreateForMonth).not.toHaveBeenCalled();
        });

        it('bills November on 25 Nov', async () => {
            vi.setSystemTime(new Date('2026-11-25T12:00:00+07:00'));
            mockHappyPath();
            await expect(orchestrator.execute(command(11), 'actor-1')).resolves.toBeInstanceOf(BillingCycleEntity);
        });

        it('bills October on 1 Nov for a new dorm with no previous cycle — period 26 Sep to 25 Oct', async () => {
            vi.setSystemTime(new Date('2026-11-01T12:00:00+07:00'));
            vi.mocked(cycleRepo.findPreviousCycle).mockResolvedValueOnce(null);
            mockHappyPath();

            await orchestrator.execute(command(10), 'actor-1');

            expect(cycleRepo.findOrCreateForMonth).toHaveBeenCalledWith('ws-1', 10, 2026, expect.objectContaining({
                startDate: new Date(Date.UTC(2026, 8, 26)),
                endDate: new Date(Date.UTC(2026, 9, 25)),
            }), 'actor-1');
        });

        it('rejects billing December on 26 Oct — a future month is never open', async () => {
            vi.setSystemTime(new Date('2026-10-26T12:00:00+07:00'));
            await expect(orchestrator.execute(command(12), 'actor-1')).rejects.toBeInstanceOf(BillingWindowNotOpenError);
            expect(cycleRepo.findOrCreateForMonth).not.toHaveBeenCalled();
        });
    });

    // --- BR-60: 1 หอ 1 รอบต่อเดือน — key คือเดือน/ปี วันของรอบคำนวณเฉพาะตอนสร้างรอบใหม่ ---

    describe('BR-60 one cycle per dorm and month', () => {
        const prevCycle = (endDate: Date, status: 'DRAFT' | 'PUBLISHED' | 'PAID' = 'PUBLISHED') => BillingCycleEntity.create({
            id: 'prev-cycle',
            workSpaceId: 'ws-1',
            startDate: new Date(Date.UTC(2026, 3, 1)),
            endDate,
            dueDate: endDate,
            cycleMonth: 5,
            cycleYear: 2026,
            status,
        });

        beforeEach(() => {
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValue(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValue(makeCycleEntity());
        });

        it('BR-60: adding a missed room to a fully paid month reuses that month\'s cycle instead of creating a second one', async () => {
            const paidCycle = makeCycleEntity('PAID');
            vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(paidCycle);

            await orchestrator.execute(BASE_COMMAND, 'actor-1');

            expect(cycleRepo.findByMonth).toHaveBeenCalledWith('ws-1', CYCLE_MONTH, CYCLE_YEAR);
            expect(cycleRepo.findOrCreateForMonth).not.toHaveBeenCalled();
            expect(cycleRepo.findPreviousCycle).not.toHaveBeenCalled();
            expect(cycleRepo.appendInvoicesToCycle).toHaveBeenCalledWith('cycle-1', 'ws-1', expect.any(Array), 'actor-1', 'INVOICE_BATCH_CREATE');
        });

        it('BR-60: a new month with no earlier cycle starts the day after the previous month\'s cutoff', async () => {
            vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(null);
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());

            await orchestrator.execute(BASE_COMMAND, 'actor-1');

            expect(cycleRepo.findOrCreateForMonth).toHaveBeenCalledWith('ws-1', CYCLE_MONTH, CYCLE_YEAR, {
                startDate: EXPECTED_START_NO_LAST,  // 2026-05-26
                endDate: EXPECTED_END_DATE,         // 2026-06-25
                dueDate: EXPECTED_DUE_DATE,         // 2026-07-06 (BR-65)
            }, 'actor-1');
        });

        it.each(['DRAFT', 'PUBLISHED', 'PAID'] as const)(
            'BR-60: a new month starts the day after the previous cycle ends, even when that cycle is %s',
            async (status) => {
                vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(null);
                vi.mocked(cycleRepo.findPreviousCycle).mockResolvedValueOnce(prevCycle(new Date(Date.UTC(2026, 3, 30)), status));
                vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());

                await orchestrator.execute(BASE_COMMAND, 'actor-1');

                expect(cycleRepo.findPreviousCycle).toHaveBeenCalledWith('ws-1', CYCLE_MONTH, CYCLE_YEAR);
                expect(vi.mocked(cycleRepo.findOrCreateForMonth).mock.calls[0][3].startDate).toEqual(new Date(Date.UTC(2026, 4, 1)));
            },
        );

        it('BR-65: a new cycle is created with a due date 10 days after today', async () => {
            vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(null);
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());

            await orchestrator.execute(BASE_COMMAND, 'actor-1');

            // FAKE_NOW = 26 มิ.ย. 2026 → ครบกำหนด 6 ก.ค. 2026
            expect(vi.mocked(cycleRepo.findOrCreateForMonth).mock.calls[0][3].dueDate).toEqual(new Date(Date.UTC(2026, 6, 6)));
        });
    });

    // --- Cycle status no longer blocks new invoice creation for missed rooms ---
    // (ดู docs/feature/billing/allow-missed-room-invoice-after-publish.md — เดิม guard นี้บล็อกทุกห้องทันทีที่
    // cycle ไม่ใช่ DRAFT แต่ policy ใหม่ lock ที่ invoice ต่อห้อง (ผ่าน eligibleRoomIds filter ด้านล่าง)
    // ไม่ใช่ที่ cycle lifecycle เพื่อให้เพิ่ม invoice ห้องที่ตกหล่นเข้ารอบที่ publish/paid ไปแล้วได้)

    describe('cycle status no longer blocks new invoice creation', () => {
        it('creates invoices for eligible rooms even when the cycle status is PUBLISHED', async () => {
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity('PUBLISHED'));
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity('PUBLISHED'));

            await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).resolves.toBeInstanceOf(BillingCycleEntity);
            expect(cycleRepo.appendInvoicesToCycle).toHaveBeenCalled();
        });

        it('creates invoices for eligible rooms even when the cycle status is PAID', async () => {
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity('PAID'));
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity('PAID'));

            await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).resolves.toBeInstanceOf(BillingCycleEntity);
            expect(cycleRepo.appendInvoicesToCycle).toHaveBeenCalled();
        });
    });

    // --- Eligible room filtering ---

    describe('eligible room filtering', () => {
        it('passes only live rooms without an existing invoice to fetchGenerationData', async () => {
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            // room-1 already invoiced; room-2 is eligible
            vi.mocked(invoiceRepo.findByRoomAndCycle)
                .mockResolvedValueOnce(makeInvoiceEntity('room-1'))
                .mockResolvedValueOnce(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity());

            await orchestrator.execute(BASE_COMMAND, 'actor-1');

            expect(roomRepo.findLiveRentsByWorkSpaceId).toHaveBeenCalledWith('ws-1', ['room-2']);
            expect(cycleRepo.fetchGenerationData).toHaveBeenCalledWith('ws-1', [{id: 'room-2', baseRent: 5000}], calendarMonthPeriod(CYCLE_MONTH, CYCLE_YEAR));
        });

        it('calls appendInvoicesToCycle with empty array when all rooms already have invoices', async () => {
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            vi.mocked(invoiceRepo.findByRoomAndCycle)
                .mockResolvedValueOnce(makeInvoiceEntity('room-1'))
                .mockResolvedValueOnce(makeInvoiceEntity('room-2'));
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce({rooms: [], commonExpenses: []});
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity());

            await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).resolves.toBeInstanceOf(BillingCycleEntity);
            expect(cycleRepo.appendInvoicesToCycle).toHaveBeenCalledWith('cycle-1', 'ws-1', [], 'actor-1', 'INVOICE_BATCH_CREATE');
        });

        it('passes all rooms to fetchGenerationData when none have existing invoices', async () => {
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity());

            await orchestrator.execute(BASE_COMMAND, 'actor-1');

            expect(cycleRepo.fetchGenerationData).toHaveBeenCalledWith('ws-1', [{id: 'room-1', baseRent: 5000}, {id: 'room-2', baseRent: 5000}], calendarMonthPeriod(CYCLE_MONTH, CYCLE_YEAR));
        });
    });

    // --- meterReadingRepository wiring (Fix 2 — docs/fix/billing/generation-and-revise-integrity.md) ---

    describe('meter reading merge', () => {
        it('calls meterReadingRepository.findByCycle with eligible roomIds and cycleMonth/cycleYear', async () => {
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity());

            await orchestrator.execute(BASE_COMMAND, 'actor-1');

            expect(meterReadingRepo.findByCycle).toHaveBeenCalledWith('ws-1', ['room-1', 'room-2'], CYCLE_MONTH, CYCLE_YEAR);
        });

        it('merges an active meter reading into the computed invoice for the matching room', async () => {
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([
                {roomId: 'room-1', id: 'mr-1', type: 'ELECTRIC', prevReading: 0, currReading: 20, unitPrice: 8, totalAmount: 160, cycleMonth: CYCLE_MONTH, cycleYear: CYCLE_YEAR, isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null},
            ]);
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity());

            await orchestrator.execute(BASE_COMMAND, 'actor-1');

            const computedInvoices = vi.mocked(cycleRepo.appendInvoicesToCycle).mock.calls[0][2];
            const room1Invoice = computedInvoices.find((i) => i.roomId === 'room-1')!;
            expect(room1Invoice.items.some((item) => item.category === 'UTILITY' && item.amount === 160)).toBe(true);
            const room2Invoice = computedInvoices.find((i) => i.roomId === 'room-2')!;
            expect(room2Invoice.items.some((item) => item.category === 'UTILITY')).toBe(false);
        });
    });

    // --- appendInvoicesToCycle and return value ---

    describe('appendInvoicesToCycle', () => {
        it('calls appendInvoicesToCycle with cycle.id, workSpaceId, and computed invoices', async () => {
            const expectedCycle = makeCycleEntity();
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(expectedCycle);
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(expectedCycle);

            await orchestrator.execute(BASE_COMMAND, 'actor-1');

            expect(cycleRepo.appendInvoicesToCycle).toHaveBeenCalledWith('cycle-1', 'ws-1', expect.any(Array), 'actor-1', 'INVOICE_BATCH_CREATE');
        });

        it('returns the BillingCycleEntity from appendInvoicesToCycle', async () => {
            const expectedCycle = makeCycleEntity();
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(expectedCycle);

            const result = await orchestrator.execute(BASE_COMMAND, 'actor-1');

            expect(result).toBe(expectedCycle);
        });

        it('throws BillingCycleNotFoundError when appendInvoicesToCycle cannot re-fetch the cycle it just wrote', async () => {
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(null);

            await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).rejects.toBeInstanceOf(BillingCycleNotFoundError);
        });

        it('computed invoices contain one entry per eligible room', async () => {
            vi.mocked(cycleRepo.findOrCreateForMonth).mockResolvedValueOnce(makeCycleEntity());
            vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValue(null);
            vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(makeEmptyGenerationData(['room-1', 'room-2']));
            vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(makeCycleEntity());

            await orchestrator.execute(BASE_COMMAND, 'actor-1');

            const computedInvoices = vi.mocked(cycleRepo.appendInvoicesToCycle).mock.calls[0][2];
            expect(computedInvoices).toHaveLength(2);
            expect(computedInvoices.map((i) => i.roomId)).toEqual(['room-1', 'room-2']);
        });
    });
});
