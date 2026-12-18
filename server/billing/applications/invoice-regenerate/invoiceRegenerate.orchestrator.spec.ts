import {describe, it, expect, vi, beforeEach, afterEach, type Mock} from 'vitest';
import {InvoiceRegenerateOrchestrator} from './invoiceRegenerate.orchestrator';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {BillingCalculationService} from '@/server/billing/domain/services/billingCalculation.service';
import {IBillingConfigRepository} from '@/server/billing/domain/contracts/billingConfig.repository';
import {IMeterReadingRepository} from '@/server/billing/domain/contracts/meterReading.repository';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {calendarMonthPeriod} from '@/server/billing/domain/repositories/billingCycle.repository';
import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';
import {
    BillingCycleNotDraftError,
    BillingCycleNotFoundError,
    BillingSetupIncompleteError,
    BillingWindowNotOpenError,
    InvoiceAlreadyExistError,
} from '@/server/billing/domain/errors/billing.error';

// startDate = May 26 → month = 5, year = 2026 (used for meterReading query)
const START_DATE = new Date('2026-05-26');
const END_DATE = new Date('2026-06-26');
const DUE_DATE = new Date('2026-07-03');

const BASE_COMMAND = {workSpaceId: 'ws-1', billingCycleId: 'cycle-1', roomId: 'room-1'};

const makeCycleEntity = (status: 'DRAFT' | 'PUBLISHED' | 'PAID' = 'DRAFT') =>
    BillingCycleEntity.create({
        id: 'cycle-1',
        workSpaceId: 'ws-1',
        startDate: START_DATE,
        endDate: END_DATE,
        dueDate: DUE_DATE,
        cycleMonth: 5,
        cycleYear: 2026,
        status,
    });

const makeInvoiceEntity = () =>
    InvoiceEntity.create({id: 'inv-1', billingCycleId: 'cycle-1', roomId: 'room-1', grandTotal: 5000, status: 'DRAFT'});

const makeBillingCycleRepo = (): IBillingCycleRepository => ({
    findPreviousCycle: vi.fn(),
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

const makeBillingConfigRepo = (cutOffDay = 25): IBillingConfigRepository => ({
    findByWorkSpaceId: vi.fn().mockResolvedValue({cutOffDay}),
});

const makeMeterReadingRepo = (): IMeterReadingRepository => ({
    findByCycle: vi.fn().mockResolvedValue([]),
});

describe('InvoiceRegenerateOrchestrator', () => {
    let cycleRepo: IBillingCycleRepository;
    let invoiceRepo: IInvoiceRepository;
    let meterReadingRepo: IMeterReadingRepository;
    let roomRepo: IRoomRepository;
    let orchestrator: InvoiceRegenerateOrchestrator;
    let setupGuard: { assertComplete: Mock<(workSpaceId: string) => Promise<void>> };

    beforeEach(() => {
        cycleRepo = makeBillingCycleRepo();
        invoiceRepo = makeInvoiceRepo();
        meterReadingRepo = makeMeterReadingRepo();
        roomRepo = makeBillingRoomRepo();
        setupGuard = {assertComplete: vi.fn().mockResolvedValue(undefined)};
    });

    // BR-40 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-40: refuses to regenerate invoices while first-time setup is incomplete', async () => {
        setupGuard.assertComplete.mockRejectedValueOnce(new BillingSetupIncompleteError());
        orchestrator = new InvoiceRegenerateOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), makeBillingConfigRepo(25), meterReadingRepo, roomRepo, setupGuard);

        await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).rejects.toBeInstanceOf(BillingSetupIncompleteError);
        expect(cycleRepo.detail).not.toHaveBeenCalled();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // Rule C — เปิดตามเดือนของรอบ (cycleMonth/cycleYear) ไม่ใช่วันที่ของวันนี้ ดู docs/fix/billing/record-and-bill-after-cutoff.md
    it('throws BillingWindowNotOpenError when the cycle month has not reached its cut-off day', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-05-10T12:00:00+07:00')); // รอบ พ.ค. ตัดรอบ 25 พ.ค. → ยังไม่เปิด
        vi.mocked(cycleRepo.detail).mockResolvedValueOnce(makeCycleEntity('DRAFT'));

        orchestrator = new InvoiceRegenerateOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), makeBillingConfigRepo(25), meterReadingRepo, roomRepo, setupGuard);

        await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).rejects.toBeInstanceOf(BillingWindowNotOpenError);
        expect(invoiceRepo.findByRoomAndCycle).not.toHaveBeenCalled();
        expect(cycleRepo.appendInvoicesToCycle).not.toHaveBeenCalled();
    });

    it('allows regenerating an October draft on 1 Nov', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-11-01T12:00:00+07:00'));
        const octoberCycle = BillingCycleEntity.create({
            id: 'cycle-1', workSpaceId: 'ws-1', startDate: new Date('2026-09-26'), endDate: new Date('2026-10-25'),
            dueDate: new Date('2026-11-11'), cycleMonth: 10, cycleYear: 2026, status: 'DRAFT',
        });
        vi.mocked(cycleRepo.detail).mockResolvedValueOnce(octoberCycle);
        vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValueOnce(makeInvoiceEntity());

        orchestrator = new InvoiceRegenerateOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), makeBillingConfigRepo(25), meterReadingRepo, roomRepo, setupGuard);

        // ผ่าน window guard แล้ว — ไปหยุดที่ guard ถัดไป (ห้องมีบิลอยู่แล้ว) แทน BillingWindowNotOpenError
        await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).rejects.toBeInstanceOf(InvoiceAlreadyExistError);
    });

    it('throws BillingCycleNotFoundError when the billing cycle does not exist', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-26')); // open

        vi.mocked(cycleRepo.detail).mockResolvedValueOnce(null);

        orchestrator = new InvoiceRegenerateOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), makeBillingConfigRepo(25), meterReadingRepo, roomRepo, setupGuard);

        await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).rejects.toBeInstanceOf(BillingCycleNotFoundError);
        expect(cycleRepo.appendInvoicesToCycle).not.toHaveBeenCalled();
    });

    it('throws BillingCycleNotDraftError when cycle is not DRAFT', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-26')); // open

        vi.mocked(cycleRepo.detail).mockResolvedValueOnce(makeCycleEntity('PUBLISHED'));

        orchestrator = new InvoiceRegenerateOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), makeBillingConfigRepo(25), meterReadingRepo, roomRepo, setupGuard);

        await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).rejects.toBeInstanceOf(BillingCycleNotDraftError);
        expect(cycleRepo.appendInvoicesToCycle).not.toHaveBeenCalled();
    });

    it('throws InvoiceAlreadyExistError when the room already has an active invoice in the cycle', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-26'));

        vi.mocked(cycleRepo.detail).mockResolvedValueOnce(makeCycleEntity('DRAFT'));
        vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValueOnce(makeInvoiceEntity());

        orchestrator = new InvoiceRegenerateOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), makeBillingConfigRepo(25), meterReadingRepo, roomRepo, setupGuard);

        await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).rejects.toBeInstanceOf(InvoiceAlreadyExistError);
        expect(cycleRepo.appendInvoicesToCycle).not.toHaveBeenCalled();
    });

    it('calls fetchGenerationData with [roomId] and correct month/year derived from cycle.startDate', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-26'));

        const cycle = makeCycleEntity();
        vi.mocked(cycleRepo.detail).mockResolvedValueOnce(cycle);
        vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValueOnce(null);
        vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce({
            rooms: [{roomId: 'room-1', baseRent: 5000, meterReadings: [], subscriptions: [], adjustments: [], specialCharges: []}],
            commonExpenses: [],
        });
        vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(cycle);

        orchestrator = new InvoiceRegenerateOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), makeBillingConfigRepo(25), meterReadingRepo, roomRepo, setupGuard);

        await orchestrator.execute(BASE_COMMAND, 'actor-1');

        // START_DATE = May 26, 2026 → month = 5, year = 2026
        expect(cycleRepo.fetchGenerationData).toHaveBeenCalledWith('ws-1', [{id: 'room-1', baseRent: 5000}], calendarMonthPeriod(5, 2026));
    });

    it('calls meterReadingRepository.findByCycle with [roomId] and correct month/year, merging the result into the computed invoice', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-26'));

        const cycle = makeCycleEntity();
        vi.mocked(cycleRepo.detail).mockResolvedValueOnce(cycle);
        vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValueOnce(null);
        vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce({
            rooms: [{roomId: 'room-1', baseRent: 5000, meterReadings: [], subscriptions: [], adjustments: [], specialCharges: []}],
            commonExpenses: [],
        });
        vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([
            {roomId: 'room-1', id: 'mr-1', type: 'WATER', prevReading: 0, currReading: 10, unitPrice: 18, totalAmount: 180, cycleMonth: 5, cycleYear: 2026, isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null},
        ]);
        vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(cycle);

        orchestrator = new InvoiceRegenerateOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), makeBillingConfigRepo(25), meterReadingRepo, roomRepo, setupGuard);

        await orchestrator.execute(BASE_COMMAND, 'actor-1');

        expect(meterReadingRepo.findByCycle).toHaveBeenCalledWith('ws-1', ['room-1'], 5, 2026);
        const computedInvoices = vi.mocked(cycleRepo.appendInvoicesToCycle).mock.calls[0][2];
        expect(computedInvoices[0].items.some((item) => item.category === 'UTILITY' && item.amount === 180)).toBe(true);
    });

    it('calls appendInvoicesToCycle with billingCycleId and returns the updated cycle', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-26'));

        const cycle = makeCycleEntity();
        vi.mocked(cycleRepo.detail).mockResolvedValueOnce(cycle);
        vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValueOnce(null);
        vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce({
            rooms: [{roomId: 'room-1', baseRent: 5000, meterReadings: [], subscriptions: [], adjustments: [], specialCharges: []}],
            commonExpenses: [],
        });
        vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(cycle);

        orchestrator = new InvoiceRegenerateOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), makeBillingConfigRepo(25), meterReadingRepo, roomRepo, setupGuard);

        const result = await orchestrator.execute(BASE_COMMAND, 'actor-1');

        expect(cycleRepo.appendInvoicesToCycle).toHaveBeenCalledWith('cycle-1', 'ws-1', expect.any(Array), 'actor-1', 'INVOICE_REGENERATE');
        expect(result).toBe(cycle);
    });

    it('throws BillingCycleNotFoundError when appendInvoicesToCycle cannot re-fetch the cycle it just wrote', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-06-26'));

        const cycle = makeCycleEntity();
        vi.mocked(cycleRepo.detail).mockResolvedValueOnce(cycle);
        vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValueOnce(null);
        vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce({
            rooms: [{roomId: 'room-1', baseRent: 5000, meterReadings: [], subscriptions: [], adjustments: [], specialCharges: []}],
            commonExpenses: [],
        });
        vi.mocked(cycleRepo.appendInvoicesToCycle).mockResolvedValueOnce(null);

        orchestrator = new InvoiceRegenerateOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), makeBillingConfigRepo(25), meterReadingRepo, roomRepo, setupGuard);

        await expect(orchestrator.execute(BASE_COMMAND, 'actor-1')).rejects.toBeInstanceOf(BillingCycleNotFoundError);
    });
});
