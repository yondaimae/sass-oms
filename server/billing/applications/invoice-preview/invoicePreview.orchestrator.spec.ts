import {describe, it, expect, vi, beforeEach} from 'vitest';
import {InvoicePreviewOrchestrator} from './invoicePreview.orchestrator';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {BillingCalculationService} from '@/server/billing/domain/services/billingCalculation.service';
import {IMeterReadingRepository} from '@/server/billing/domain/contracts/meterReading.repository';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {calendarMonthPeriod} from '@/server/billing/domain/repositories/billingCycle.repository';
import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';

const makeCycleRepo = (): IBillingCycleRepository => ({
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

const makeMeterReadingRepo = (): IMeterReadingRepository => ({
    findByCycle: vi.fn().mockResolvedValue([]),
});

const makeCycleEntity = () => BillingCycleEntity.create({
    id: 'cycle-1',
    workSpaceId: 'ws-1',
    startDate: new Date('2026-05-26'),
    endDate: new Date('2026-06-26'),
    dueDate: new Date('2026-07-03'),
    cycleMonth: 6,
    cycleYear: 2026,
    status: 'DRAFT',
});

const makeInvoiceEntity = () => InvoiceEntity.create({
    id: 'invoice-1',
    billingCycleId: 'cycle-1',
    roomId: 'room-1',
    grandTotal: 5000,
    status: 'DRAFT',
    items: [],
});

const BASE_COMMAND = {workSpaceId: 'ws-1', roomId: 'room-1', month: 6, year: 2026};

const ROOM_DATA_EMPTY = {
    rooms: [{
        roomId: 'room-1',
        baseRent: 5000,
        meterReadings: [],
        subscriptions: [],
        adjustments: [],
        specialCharges: [],
    }],
    commonExpenses: [],
};

describe('InvoicePreviewOrchestrator', () => {
    let cycleRepo: IBillingCycleRepository;
    let invoiceRepo: IInvoiceRepository;
    let meterReadingRepo: IMeterReadingRepository;
    let roomRepo: IRoomRepository;
    let orchestrator: InvoicePreviewOrchestrator;

    beforeEach(() => {
        cycleRepo = makeCycleRepo();
        invoiceRepo = makeInvoiceRepo();
        meterReadingRepo = makeMeterReadingRepo();
        roomRepo = makeBillingRoomRepo();
        orchestrator = new InvoicePreviewOrchestrator(cycleRepo, invoiceRepo, new BillingCalculationService(), meterReadingRepo, roomRepo);
    });

    it('returns FINALIZED when BillingCycle + Invoice exist for room', async () => {
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(makeCycleEntity());
        vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValueOnce(makeInvoiceEntity());

        const result = await orchestrator.execute(BASE_COMMAND);

        expect(result.mode).toBe('FINALIZED');
        expect(result.invoice.roomId).toBe('room-1');
        expect(result.invoice.grandTotal).toBe(5000);
        expect(cycleRepo.fetchGenerationData).not.toHaveBeenCalled();
    });

    it('returns LIVE_PREVIEW when no BillingCycle exists', async () => {
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(null);
        vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(ROOM_DATA_EMPTY);

        const result = await orchestrator.execute(BASE_COMMAND);

        expect(result.mode).toBe('LIVE_PREVIEW');
        expect(roomRepo.findLiveRentsByWorkSpaceId).toHaveBeenCalledWith('ws-1', ['room-1']);
        expect(cycleRepo.fetchGenerationData).toHaveBeenCalledWith('ws-1', [{id: 'room-1', baseRent: 5000}], calendarMonthPeriod(6, 2026));
    });

    it('returns LIVE_PREVIEW when BillingCycle exists but no Invoice for this room', async () => {
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(makeCycleEntity());
        vi.mocked(invoiceRepo.findByRoomAndCycle).mockResolvedValueOnce(null);
        vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(ROOM_DATA_EMPTY);

        const result = await orchestrator.execute(BASE_COMMAND);

        expect(result.mode).toBe('LIVE_PREVIEW');
        expect(cycleRepo.fetchGenerationData).toHaveBeenCalled();
    });

    it('LIVE_PREVIEW grandTotal equals baseRent when no meter/subscription/expense data (padded UTILITY placeholders are amount 0)', async () => {
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(null);
        vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(ROOM_DATA_EMPTY);

        const result = await orchestrator.execute(BASE_COMMAND);

        expect(result.mode).toBe('LIVE_PREVIEW');
        expect(result.invoice.grandTotal).toBe(5000);
        expect(result.invoice.items?.filter((i) => i.category === 'UTILITY').every((i) => i.amount === 0)).toBe(true);
    });

    it('LIVE_PREVIEW includes UTILITY items with amount 0 for both types when no meter readings exist yet', async () => {
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(null);
        vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce({
            rooms: [{roomId: 'room-1', baseRent: 3000, meterReadings: [], subscriptions: [], adjustments: [], specialCharges: []}],
            commonExpenses: [],
        });
        vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);

        const result = await orchestrator.execute(BASE_COMMAND);

        const utilityItems = result.invoice.items?.filter((i) => i.category === 'UTILITY') ?? [];
        expect(utilityItems).toHaveLength(2);
        expect(utilityItems.every((i) => i.amount === 0)).toBe(true);
        expect(result.invoice.grandTotal).toBe(3000);
    });

    it('LIVE_PREVIEW merges a real active meter reading from meterReadingRepository.findByCycle and still pads the missing type', async () => {
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(null);
        vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce({
            rooms: [{roomId: 'room-1', baseRent: 3000, meterReadings: [], subscriptions: [], adjustments: [], specialCharges: []}],
            commonExpenses: [],
        });
        vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([
            {roomId: 'room-1', id: 'mr-1', type: 'ELECTRIC', prevReading: 10, currReading: 30, unitPrice: 8, totalAmount: 160, cycleMonth: 6, cycleYear: 2026, isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null},
        ]);

        const result = await orchestrator.execute(BASE_COMMAND);

        const utilityItems = result.invoice.items?.filter((i) => i.category === 'UTILITY') ?? [];
        expect(utilityItems).toHaveLength(2);
        expect(utilityItems.find((i) => i.amount === 160)).toBeTruthy(); // real ELECTRIC reading
        expect(utilityItems.find((i) => i.amount === 0)).toBeTruthy();   // padded WATER placeholder
        expect(result.invoice.grandTotal).toBe(3160);
    });

    it('calls meterReadingRepository.findByCycle with [roomId], month, and year from the command', async () => {
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(null);
        vi.mocked(cycleRepo.fetchGenerationData).mockResolvedValueOnce(ROOM_DATA_EMPTY);

        await orchestrator.execute(BASE_COMMAND);

        expect(meterReadingRepo.findByCycle).toHaveBeenCalledWith('ws-1', ['room-1'], 6, 2026);
    });
});
