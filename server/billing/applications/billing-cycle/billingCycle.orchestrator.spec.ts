import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingCycleOrchestrator} from './billingCycle.orchestrator';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';
import {IMeterReadingRepository} from '@/server/billing/domain/contracts/meterReading.repository';
import {ISlipRepository} from '@/server/billing/domain/repositories/slip.repository';
import {ISlipStorageRepository} from '@/server/billing/domain/contracts/slipStorage.repository';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';
import {RequestListBillingCycleCommand} from '@/server/billing/applications/dto/billingCycle.dto';
import {SlipEntity} from '@/server/billing/domain/entities/slip.entity';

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
    existsAnyBillingCycle: vi.fn(),
    findLatestCycleMonthInPeriod: vi.fn(),
    isMonthLocked: vi.fn(),
    findCycleStatus: vi.fn(),
    findCycleInfoByInvoiceId: vi.fn(),
});

const makeRoomRepo = (): IRoomRepository => ({
    existsByWorkSpaceId: vi.fn(),
    findOccupiedByIds: vi.fn(),
    findExistByIds: vi.fn(),
    findLiveIdsByWorkSpaceId: vi.fn(),
    findLiveRentsByWorkSpaceId: vi.fn(),
    findNamesByIds: vi.fn(),
});

const makeMeterReadingRepo = (): IMeterReadingRepository => ({
    findByCycle: vi.fn(),
});

const makeSlipRepo = (): ISlipRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findLatestByInvoiceIds: vi.fn(),
});

const makeStorageRepo = (): ISlipStorageRepository => ({
    createSignedUrl: vi.fn(),
    createSignedUrls: vi.fn(),
    delete: vi.fn(),
});

const makeSlip = (overrides?: Partial<Parameters<typeof SlipEntity.create>[0]>) => SlipEntity.create({
    id: 'slip-1',
    invoiceId: 'invoice-1',
    amount: 3200,
    paymentDate: new Date('2026-09-01'),
    slipUrl: 'payments/ws-1/invoice-1/latest.png',
    note: undefined,
    ...overrides,
});

const makeRequest = (overrides?: Partial<RequestListBillingCycleCommand['filter']>): RequestListBillingCycleCommand => ({
    skip: 0,
    take: 1000,
    filter: {
        workSpaceId: 'ws-1',
        cycleMonth: 6,
        cycleYear: 2026,
        ...overrides,
    },
});

const makeRoom = (id: string, name: string) => ({
    id,
    name,
    baseRent: 3000,
    workSpaceId: 'ws-1',
    roomTypeId: 0,
    status: 'OCCUPIED' as const,
});

describe('BillingCycleOrchestrator', () => {
    let billingCycleRepo: IBillingCycleRepository;
    let roomRepo: IRoomRepository;
    let meterReadingRepo: IMeterReadingRepository;
    let slipRepo: ISlipRepository;
    let storageRepo: ISlipStorageRepository;
    let orchestrator: BillingCycleOrchestrator;

    beforeEach(() => {
        billingCycleRepo = makeBillingCycleRepo();
        roomRepo = makeRoomRepo();
        meterReadingRepo = makeMeterReadingRepo();
        slipRepo = makeSlipRepo();
        storageRepo = makeStorageRepo();
        // default: no slips anywhere — existing tests that don't care about slips stay unaffected
        vi.mocked(slipRepo.findLatestByInvoiceIds).mockResolvedValue([]);
        vi.mocked(storageRepo.createSignedUrls).mockResolvedValue([]);
        orchestrator = new BillingCycleOrchestrator(billingCycleRepo, roomRepo, meterReadingRepo, slipRepo, storageRepo);
    });

    describe('business rules', () => {
        it('includes meter readings for rooms even when no BillingCycle exists yet for the month', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(null);
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([
                {
                    roomId: 'room-1',
                    type: 'WATER',
                    prevReading: 10,
                    currReading: 25,
                    unitPrice: 18,
                    totalAmount: 270,
                    cycleMonth: 6,
                    cycleYear: 2026,
                    reason: 'บันทึกประจำเดือน',
                    referenceId: null,
                },
            ]);

            const result = await orchestrator.execute(makeRequest());

            expect(result.invoice[0].meter).toEqual([
                {id: undefined, type: 'WATER', previousMeter: 10, currentMeter: 25, unitPrice: 18, totalAmount: 270},
            ]);
        });

        it('calls meterReadingRepository.findByCycle even when no BillingCycle exists yet', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(null);
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);

            await orchestrator.execute(makeRequest());

            expect(meterReadingRepo.findByCycle).toHaveBeenCalledTimes(1);
        });

        it('still attaches meter readings and invoice data together when a BillingCycle already exists', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(BillingCycleEntity.create({
                id: 'cycle-1',
                startDate: new Date('2026-06-01'),
                endDate: new Date('2026-07-01'),
                dueDate: new Date('2026-07-05'),
                cycleMonth: 6,
                cycleYear: 2026,
                status: 'DRAFT',
                totalAmount: 3200,
                invoices: [
                    {id: 'invoice-1', roomId: 'room-1', grandTotal: 3200, status: 'DRAFT', items: []},
                ],
            }));
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([
                {
                    roomId: 'room-1',
                    type: 'ELECTRIC',
                    prevReading: 100,
                    currReading: 150,
                    unitPrice: 8,
                    totalAmount: 400,
                    cycleMonth: 6,
                    cycleYear: 2026,
                    reason: 'บันทึกประจำเดือน',
                    referenceId: null,
                },
            ]);

            const result = await orchestrator.execute(makeRequest());

            expect(result.invoice[0]).toMatchObject({
                id: 'invoice-1',
                status: 'DRAFT',
                grandTotal: 3200,
                meter: [{type: 'ELECTRIC', previousMeter: 100, currentMeter: 150, totalAmount: 400}],
            });
        });

        // ใบแจ้งหนี้ผู้เช่าจับคู่เลขที่บิลอ้าง (sourceId) และแสดงราคา/หน่วย + วันที่ออก — docs/feature/billing/tenant-print-invoice.md
        it('returns the reading id and unit price on each meter row and the invoice createdAt', async () => {
            const createdAt = new Date('2026-06-02T03:00:00.000Z');
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(BillingCycleEntity.create({
                id: 'cycle-1',
                startDate: new Date('2026-06-01'),
                endDate: new Date('2026-07-01'),
                dueDate: new Date('2026-07-05'),
                cycleMonth: 6,
                cycleYear: 2026,
                status: 'PUBLISHED',
                totalAmount: 1938,
                invoices: [
                    {id: 'invoice-1', roomId: 'room-1', grandTotal: 1938, status: 'PUBLISHED', items: [], createdAt},
                ],
            }));
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([
                {
                    id: 'mr-1',
                    roomId: 'room-1',
                    type: 'ELECTRIC',
                    prevReading: 1000,
                    currReading: 1412,
                    unitPrice: 4.7048,
                    totalAmount: 1938.38,
                    cycleMonth: 6,
                    cycleYear: 2026,
                    reason: 'บันทึกประจำเดือน',
                    referenceId: null,
                },
            ]);

            const result = await orchestrator.execute(makeRequest());

            expect(result.invoice[0].createdAt).toEqual(createdAt);
            expect(result.invoice[0].meter).toEqual([
                {id: 'mr-1', type: 'ELECTRIC', previousMeter: 1000, currentMeter: 1412, unitPrice: 4.7048, totalAmount: 1938.38},
            ]);
        });

        it('returns cycle-level fields (id, status, totalAmount, dates) from the existing BillingCycle when it exists', async () => {
            const startDate = new Date('2026-06-01');
            const endDate = new Date('2026-07-01');
            const dueDate = new Date('2026-07-05');
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(BillingCycleEntity.create({
                id: 'cycle-1',
                startDate,
                endDate,
                dueDate,
                cycleMonth: 6,
                cycleYear: 2026,
                status: 'PUBLISHED',
                totalAmount: 3200,
                invoices: [],
            }));
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);

            const result = await orchestrator.execute(makeRequest());

            expect(result).toMatchObject({
                id: 'cycle-1',
                status: 'PUBLISHED',
                totalAmount: 3200,
                startDate,
                endDate,
                dueDate,
                cycleMonth: 6,
                cycleYear: 2026,
            });
        });

        it('returns meter: [] for a room with no meter readings recorded, without throwing', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(null);
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);

            const result = await orchestrator.execute(makeRequest());

            expect(result.invoice[0].meter).toEqual([]);
        });
    });

    describe('wiring', () => {
        it('calls findByCycle with all occupied room ids and the requested cycleMonth/cycleYear regardless of cycle existence', async () => {
            const rooms = [makeRoom('room-1', 'A101'), makeRoom('room-2', 'A102')];

            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(null);
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce(rooms);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);
            await orchestrator.execute(makeRequest());
            const firstCallArgs = vi.mocked(meterReadingRepo.findByCycle).mock.calls[0];

            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(BillingCycleEntity.create({
                id: 'cycle-1',
                startDate: new Date('2026-06-01'),
                endDate: new Date('2026-07-01'),
                dueDate: new Date('2026-07-05'),
                cycleMonth: 6,
                cycleYear: 2026,
                status: 'DRAFT',
                totalAmount: 0,
                invoices: [],
            }));
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce(rooms);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);
            await orchestrator.execute(makeRequest());
            const secondCallArgs = vi.mocked(meterReadingRepo.findByCycle).mock.calls[1];

            expect(firstCallArgs).toEqual(['ws-1', ['room-1', 'room-2'], 6, 2026]);
            expect(secondCallArgs).toEqual(['ws-1', ['room-1', 'room-2'], 6, 2026]);
        });

        it('calls findOccupiedByIds and findByMonth in parallel (Promise.all), not sequentially', async () => {
            const callOrder: string[] = [];
            vi.mocked(billingCycleRepo.findByMonth).mockImplementationOnce(async () => {
                callOrder.push('findByMonth-start');
                await new Promise((resolve) => setTimeout(resolve, 10));
                callOrder.push('findByMonth-end');
                return null;
            });
            vi.mocked(roomRepo.findOccupiedByIds).mockImplementationOnce(async () => {
                callOrder.push('findOccupiedByIds-start');
                return [];
            });
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);

            await orchestrator.execute(makeRequest());

            // ถ้าเป็น sequential, 'findOccupiedByIds-start' จะโผล่หลัง 'findByMonth-end' เสมอ — parallel
            // (Promise.all) ทำให้มันเริ่มก่อนที่ findByMonth จะ resolve
            const findOccupiedIndex = callOrder.indexOf('findOccupiedByIds-start');
            const findByMonthEndIndex = callOrder.indexOf('findByMonth-end');
            expect(findOccupiedIndex).toBeLessThan(findByMonthEndIndex);
        });

        it('maps rooms with no matching invoice to id: undefined, status: undefined, grandTotal: 0 (unbilled row shape)', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(BillingCycleEntity.create({
                id: 'cycle-1',
                startDate: new Date('2026-06-01'),
                endDate: new Date('2026-07-01'),
                dueDate: new Date('2026-07-05'),
                cycleMonth: 6,
                cycleYear: 2026,
                status: 'DRAFT',
                totalAmount: 0,
                invoices: [],
            }));
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);

            const result = await orchestrator.execute(makeRequest());

            expect(result.invoice[0]).toMatchObject({
                id: undefined,
                roomId: 'room-1',
                roomName: 'A101',
                grandTotal: 0,
                roomStatus: 'OCCUPIED',
                status: undefined,
                invoiceItems: [],
            });
        });
    });

    describe('slip attachment (docs/fix/billing/report-missing-payment-slip.md)', () => {
        const cycleWithOneInvoice = () => BillingCycleEntity.create({
            id: 'cycle-1',
            startDate: new Date('2026-09-01'),
            endDate: new Date('2026-10-01'),
            dueDate: new Date('2026-10-05'),
            cycleMonth: 9,
            cycleYear: 2026,
            status: 'PAID',
            totalAmount: 3200,
            invoices: [
                {id: 'invoice-1', roomId: 'room-1', grandTotal: 3200, status: 'PAID', items: []},
            ],
        });

        // Rule A — an invoice with a slip on record gets that slip's signed URL/amount/paymentDate back
        it('attaches the latest slip (with signed URL) to the invoice it belongs to', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWithOneInvoice());
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);
            vi.mocked(slipRepo.findLatestByInvoiceIds).mockResolvedValueOnce([
                makeSlip({id: 'slip-1', invoiceId: 'invoice-1', amount: 3200, note: 'โอนผ่านพร้อมเพย์'}),
            ]);
            vi.mocked(storageRepo.createSignedUrls).mockResolvedValueOnce([
                {path: 'payments/ws-1/invoice-1/latest.png', signedUrl: 'https://signed.example/invoice-1'},
            ]);

            const result = await orchestrator.execute(makeRequest({cycleMonth: 9, cycleYear: 2026}));

            expect(result.invoice[0].slip).toMatchObject({
                id: 'slip-1',
                slipUrl: 'https://signed.example/invoice-1',
                amount: 3200,
                note: 'โอนผ่านพร้อมเพย์',
            });
        });

        // storage-path-ownership Rule E — สลิปที่ path ไม่อยู่ใน namespace ของ workspace นี้ไม่ถูก sign (slip: null)
        it('drops the slip of an invoice whose stored path is outside the workspace scope', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWithOneInvoice());
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);
            vi.mocked(slipRepo.findLatestByInvoiceIds).mockResolvedValueOnce([
                makeSlip({id: 'slip-1', invoiceId: 'invoice-1', slipUrl: 'payments/ws-OTHER/x.png'}),
            ]);

            const result = await orchestrator.execute(makeRequest({cycleMonth: 9, cycleYear: 2026}));

            expect(storageRepo.createSignedUrls).not.toHaveBeenCalled();
            expect(result.invoice[0].slip).toBeNull();
        });

        // Rule C — no slip recorded for the invoice → slip: null, no throw
        it('returns slip: null for an invoice with no slip recorded', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWithOneInvoice());
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);
            vi.mocked(slipRepo.findLatestByInvoiceIds).mockResolvedValueOnce([]);

            const result = await orchestrator.execute(makeRequest({cycleMonth: 9, cycleYear: 2026}));

            expect(result.invoice[0].slip).toBeNull();
        });

        // Rule D — a room with no invoice yet must not have its (non-existent) id sent into the slip lookup
        it('does not include ids of rooms with no invoice when fetching slips', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWithOneInvoice());
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([
                makeRoom('room-1', 'A101'), // has invoice-1
                makeRoom('room-2', 'A102'), // no invoice yet
            ]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);

            await orchestrator.execute(makeRequest({cycleMonth: 9, cycleYear: 2026}));

            expect(slipRepo.findLatestByInvoiceIds).toHaveBeenCalledWith(['invoice-1'], 'ws-1');
        });

        it('gives roomStatus/undefined-id rows slip: undefined, not null (unbilled row shape, distinct from "billed but unpaid")', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWithOneInvoice());
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([
                makeRoom('room-1', 'A101'),
                makeRoom('room-2', 'A102'),
            ]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);

            const result = await orchestrator.execute(makeRequest({cycleMonth: 9, cycleYear: 2026}));

            const unbilledRow = result.invoice.find(r => r.roomId === 'room-2');
            expect(unbilledRow?.slip).toBeUndefined();
        });

        // Rule F — a per-path signing failure degrades that invoice's slip to null, without throwing or
        // affecting any other invoice in the same batch
        it('sets slip: null for an invoice whose signed URL failed to generate, without throwing', async () => {
            const cycle = BillingCycleEntity.create({
                id: 'cycle-1',
                startDate: new Date('2026-09-01'),
                endDate: new Date('2026-10-01'),
                dueDate: new Date('2026-10-05'),
                cycleMonth: 9,
                cycleYear: 2026,
                status: 'PAID',
                totalAmount: 6400,
                invoices: [
                    {id: 'invoice-1', roomId: 'room-1', grandTotal: 3200, status: 'PAID', items: []},
                    {id: 'invoice-2', roomId: 'room-2', grandTotal: 3200, status: 'PAID', items: []},
                ],
            });
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycle);
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([
                makeRoom('room-1', 'A101'),
                makeRoom('room-2', 'A102'),
            ]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);
            vi.mocked(slipRepo.findLatestByInvoiceIds).mockResolvedValueOnce([
                makeSlip({id: 'slip-1', invoiceId: 'invoice-1', slipUrl: 'payments/ws-1/invoice-1/a.png'}),
                makeSlip({id: 'slip-2', invoiceId: 'invoice-2', slipUrl: 'payments/ws-1/invoice-2/b.png'}),
            ]);
            vi.mocked(storageRepo.createSignedUrls).mockResolvedValueOnce([
                {path: 'payments/ws-1/invoice-1/a.png', signedUrl: 'https://signed.example/invoice-1'},
                {path: 'payments/ws-1/invoice-2/b.png', signedUrl: null}, // sign failed for this one
            ]);

            const result = await orchestrator.execute(makeRequest({cycleMonth: 9, cycleYear: 2026}));

            const invoice1Row = result.invoice.find(r => r.roomId === 'room-1');
            const invoice2Row = result.invoice.find(r => r.roomId === 'room-2');
            expect(invoice1Row?.slip).toMatchObject({slipUrl: 'https://signed.example/invoice-1'});
            expect(invoice2Row?.slip).toBeNull();
        });

        // Rule G — correlate by path, not by array order/index (no guarantee results come back in input order)
        it('correlates signed URLs back to invoices by path, even when results come back out of input order', async () => {
            const cycle = BillingCycleEntity.create({
                id: 'cycle-1',
                startDate: new Date('2026-09-01'),
                endDate: new Date('2026-10-01'),
                dueDate: new Date('2026-10-05'),
                cycleMonth: 9,
                cycleYear: 2026,
                status: 'PAID',
                totalAmount: 6400,
                invoices: [
                    {id: 'invoice-1', roomId: 'room-1', grandTotal: 3200, status: 'PAID', items: []},
                    {id: 'invoice-2', roomId: 'room-2', grandTotal: 3200, status: 'PAID', items: []},
                ],
            });
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycle);
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([
                makeRoom('room-1', 'A101'),
                makeRoom('room-2', 'A102'),
            ]);
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);
            vi.mocked(slipRepo.findLatestByInvoiceIds).mockResolvedValueOnce([
                makeSlip({id: 'slip-1', invoiceId: 'invoice-1', slipUrl: 'payments/ws-1/invoice-1/a.png'}),
                makeSlip({id: 'slip-2', invoiceId: 'invoice-2', slipUrl: 'payments/ws-1/invoice-2/b.png'}),
            ]);
            // deliberately reversed order vs. the slips array above
            vi.mocked(storageRepo.createSignedUrls).mockResolvedValueOnce([
                {path: 'payments/ws-1/invoice-2/b.png', signedUrl: 'https://signed.example/invoice-2'},
                {path: 'payments/ws-1/invoice-1/a.png', signedUrl: 'https://signed.example/invoice-1'},
            ]);

            const result = await orchestrator.execute(makeRequest({cycleMonth: 9, cycleYear: 2026}));

            const invoice1Row = result.invoice.find(r => r.roomId === 'room-1');
            const invoice2Row = result.invoice.find(r => r.roomId === 'room-2');
            expect(invoice1Row?.slip).toMatchObject({slipUrl: 'https://signed.example/invoice-1'});
            expect(invoice2Row?.slip).toMatchObject({slipUrl: 'https://signed.example/invoice-2'});
        });

        describe('wiring', () => {
            it('calls storageRepository.createSignedUrls exactly once with bucket "slips" and expiresIn 3600, batching all slip paths', async () => {
                const cycle = BillingCycleEntity.create({
                    id: 'cycle-1',
                    startDate: new Date('2026-09-01'),
                    endDate: new Date('2026-10-01'),
                    dueDate: new Date('2026-10-05'),
                    cycleMonth: 9,
                    cycleYear: 2026,
                    status: 'PAID',
                    totalAmount: 6400,
                    invoices: [
                        {id: 'invoice-1', roomId: 'room-1', grandTotal: 3200, status: 'PAID', items: []},
                        {id: 'invoice-2', roomId: 'room-2', grandTotal: 3200, status: 'PAID', items: []},
                    ],
                });
                vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycle);
                vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([
                    makeRoom('room-1', 'A101'),
                    makeRoom('room-2', 'A102'),
                ]);
                vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);
                vi.mocked(slipRepo.findLatestByInvoiceIds).mockResolvedValueOnce([
                    makeSlip({id: 'slip-1', invoiceId: 'invoice-1', slipUrl: 'payments/ws-1/invoice-1/a.png'}),
                    makeSlip({id: 'slip-2', invoiceId: 'invoice-2', slipUrl: 'payments/ws-1/invoice-2/b.png'}),
                ]);
                vi.mocked(storageRepo.createSignedUrls).mockResolvedValueOnce([
                    {path: 'payments/ws-1/invoice-1/a.png', signedUrl: 'https://signed.example/invoice-1'},
                    {path: 'payments/ws-1/invoice-2/b.png', signedUrl: 'https://signed.example/invoice-2'},
                ]);

                await orchestrator.execute(makeRequest({cycleMonth: 9, cycleYear: 2026}));

                expect(storageRepo.createSignedUrls).toHaveBeenCalledTimes(1);
                expect(storageRepo.createSignedUrls).toHaveBeenCalledWith(
                    ['payments/ws-1/invoice-1/a.png', 'payments/ws-1/invoice-2/b.png'],
                    'slips',
                    3600,
                );
            });

            it('does not call storageRepository.createSignedUrls when there are no slips', async () => {
                vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWithOneInvoice());
                vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
                vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);
                vi.mocked(slipRepo.findLatestByInvoiceIds).mockResolvedValueOnce([]);

                await orchestrator.execute(makeRequest({cycleMonth: 9, cycleYear: 2026}));

                expect(storageRepo.createSignedUrls).not.toHaveBeenCalled();
            });

            it('does not call slipRepository.findLatestByInvoiceIds when no room has an invoice', async () => {
                vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(null);
                vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValueOnce([makeRoom('room-1', 'A101')]);
                vi.mocked(meterReadingRepo.findByCycle).mockResolvedValueOnce([]);

                await orchestrator.execute(makeRequest());

                expect(slipRepo.findLatestByInvoiceIds).not.toHaveBeenCalled();
            });
        });
    });

    // release v0.10.0 ข้อ 7 (AL-33) — รอบที่มีอยู่แล้วแสดงทุกห้องที่มีบิลในรอบ แม้ห้องว่าง/ถูกลบแล้ว
    // docs/fix/billing/past-month-rooms-with-bills.md
    describe('past month rooms with bills (AL-33)', () => {
        const cycleWith = (invoices: {id: string; roomId: string; grandTotal: number; status: 'DRAFT' | 'PUBLISHED' | 'PAID'}[]) =>
            BillingCycleEntity.create({
                id: 'cycle-1',
                startDate: new Date('2026-06-01'),
                endDate: new Date('2026-06-30'),
                dueDate: new Date('2026-07-05'),
                cycleMonth: 6,
                cycleYear: 2026,
                status: 'PUBLISHED',
                totalAmount: invoices.reduce((sum, inv) => sum + inv.grandTotal, 0),
                invoices: invoices.map((inv) => ({...inv, items: []})),
            });

        beforeEach(() => {
            vi.mocked(meterReadingRepo.findByCycle).mockResolvedValue([]);
            // room-1 มีผู้เช่า · room-2 ผู้เช่าย้ายออก (ห้องยังอยู่ ว่าง) · room-3 ถูกลบห้องแล้ว · room-4 มีผู้เช่า ยังไม่ออกบิล
            vi.mocked(roomRepo.findOccupiedByIds).mockResolvedValue([makeRoom('room-1', 'A101'), makeRoom('room-4', 'A104')]);
            vi.mocked(roomRepo.findNamesByIds).mockImplementation(async (ids) =>
                [{id: 'room-2', name: 'A102'}, {id: 'room-3', name: 'A103'}].filter((r) => ids.includes(r.id)));
            vi.mocked(roomRepo.findLiveRentsByWorkSpaceId).mockImplementation(async (_ws, ids) =>
                [{id: 'room-1', baseRent: 3000}, {id: 'room-2', baseRent: 3500}, {id: 'room-4', baseRent: 3000}]
                    .filter((r) => !ids || ids.includes(r.id)));
        });

        it("Rule A: a moved-out tenant's unpaid bill is listed, labelled vacant, with its invoice id so it can be paid", async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWith([
                {id: 'inv-1', roomId: 'room-1', grandTotal: 4000, status: 'PAID'},
                {id: 'inv-2', roomId: 'room-2', grandTotal: 4500, status: 'PUBLISHED'},
            ]));

            const result = await orchestrator.execute(makeRequest());

            const moved = result.invoice.find((row) => row.roomId === 'room-2');
            expect(moved).toMatchObject({
                id: 'inv-2', roomName: 'A102', baseRent: 3500, grandTotal: 4500, status: 'PUBLISHED', roomState: 'VACANT', slip: null,
            });
            expect(result.invoice.find((row) => row.roomId === 'room-1')?.roomState).toBeUndefined();
        });

        it("Rule B: a deleted room's bill is still listed and labelled deleted", async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWith([
                {id: 'inv-1', roomId: 'room-1', grandTotal: 4000, status: 'PAID'},
                {id: 'inv-3', roomId: 'room-3', grandTotal: 3800, status: 'PAID'},
            ]));

            const result = await orchestrator.execute(makeRequest());

            expect(result.invoice.find((row) => row.roomId === 'room-3')).toMatchObject({
                id: 'inv-3', roomName: 'A103', grandTotal: 3800, status: 'PAID', roomState: 'DELETED',
            });
        });

        it("Rule C: every bill of the cycle is listed exactly once, so the rows add up to the cycle's stored total", async () => {
            const cycle = cycleWith([
                {id: 'inv-1', roomId: 'room-1', grandTotal: 4000, status: 'PAID'},
                {id: 'inv-2', roomId: 'room-2', grandTotal: 4500, status: 'PUBLISHED'},
                {id: 'inv-3', roomId: 'room-3', grandTotal: 3800, status: 'PAID'},
            ]);
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycle);

            const result = await orchestrator.execute(makeRequest());

            const billed = result.invoice.filter((row) => row.id);
            expect(billed.map((row) => row.id).sort()).toEqual(['inv-1', 'inv-2', 'inv-3']);
            expect(billed.reduce((sum, row) => sum + row.grandTotal, 0)).toBe(result.totalAmount);
            expect(result.totalAmount).toBe(12300);
        });

        it('Rule D: occupied rooms come first (with or without a bill), then billed rooms that are no longer occupied', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWith([
                {id: 'inv-3', roomId: 'room-3', grandTotal: 3800, status: 'PAID'},
                {id: 'inv-1', roomId: 'room-1', grandTotal: 4000, status: 'PAID'},
            ]));

            const result = await orchestrator.execute(makeRequest());

            expect(result.invoice.map((row) => row.roomId)).toEqual(['room-1', 'room-4', 'room-3']);
            expect(result.invoice.find((row) => row.roomId === 'room-4')).toMatchObject({id: undefined, roomStatus: 'OCCUPIED'});
        });

        it('Rule D: reads meter readings for the rooms with bills too, not only occupied rooms', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWith([
                {id: 'inv-2', roomId: 'room-2', grandTotal: 4500, status: 'PUBLISHED'},
            ]));

            await orchestrator.execute(makeRequest());

            expect(vi.mocked(meterReadingRepo.findByCycle).mock.calls[0][1].sort()).toEqual(['room-1', 'room-2', 'room-4']);
        });

        it('only looks up names when a billed room is not occupied now', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(cycleWith([
                {id: 'inv-1', roomId: 'room-1', grandTotal: 4000, status: 'PAID'},
            ]));

            await orchestrator.execute(makeRequest());

            expect(roomRepo.findNamesByIds).not.toHaveBeenCalled();
            expect(roomRepo.findLiveRentsByWorkSpaceId).not.toHaveBeenCalled();
        });

        it('a month without a bill run lists occupied rooms only (unchanged)', async () => {
            vi.mocked(billingCycleRepo.findByMonth).mockResolvedValueOnce(null);

            const result = await orchestrator.execute(makeRequest());

            expect(result.invoice.map((row) => row.roomId)).toEqual(['room-1', 'room-4']);
            expect(roomRepo.findNamesByIds).not.toHaveBeenCalled();
        });
    });
});
