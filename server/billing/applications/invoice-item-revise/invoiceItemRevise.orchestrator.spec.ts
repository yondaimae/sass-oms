import {describe, it, expect, vi, beforeEach} from 'vitest';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {InvoiceRoomDeletedError} from '@/server/billing/domain/errors/billing.error';
import {InvoiceItemReviseOrchestrator} from './invoiceItemRevise.orchestrator';
import {IInvoiceRepository} from '@/server/billing/domain/repositories/invoice.repository';
import {InvoiceEntity, InvoiceProps} from '@/server/billing/domain/entities/invoice.entity';
import {IInvoiceItemReviseStrategy, InvoiceItemReviseResult} from './strategies/invoiceItemRevise.strategy';
import {
    InvoiceItemNotFoundError,
    InvoiceDraftRevisionNotAllowedError,
    InvoiceItemReviseUnsupportedCategoryError,
    InvoiceNotFoundError,
    InvoiceRevisionLockedError,
} from '@/server/billing/domain/errors/billing.error';
import {InvoiceItemReviseCommand} from '@/server/billing/applications/dto/invoiceItemRevise.dto';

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

const DEFAULT_CYCLE_INFO = {cycleMonth: '2025-06'};

const makeInvoice = (overrides: Partial<InvoiceProps> = {}): InvoiceEntity => InvoiceEntity.create({
    id: 'invoice-1',
    billingCycleId: 'cycle-1',
    roomId: 'room-1',
    grandTotal: 540,
    status: 'PUBLISHED',
    items: [
        {
            id: 'item-1',
            invoiceId: 'invoice-1',
            name: 'ค่าน้ำประปา',
            amount: 540,
            category: 'UTILITY',
            sourceId: 'meter-record-1',
            isActive: true,
            reason: 'บันทึกประจำเดือน',
            referenceId: null,
            actorId: 'actor-1',
        },
    ],
    ...overrides,
});

const makeStrategy = (result: InvoiceItemReviseResult): IInvoiceItemReviseStrategy => ({
    revise: vi.fn().mockResolvedValue(result),
});

const makeCommand = (overrides: Partial<InvoiceItemReviseCommand> = {}): InvoiceItemReviseCommand => ({
    invoiceId: 'invoice-1',
    reason: 'มิเตอร์อ่านผิด',
    items: [{op: 'update', invoiceItemId: 'item-1', input: {newPrevReading: 10, newCurrReading: 50}}],
    ...overrides,
});

describe('InvoiceItemReviseOrchestrator', () => {
    let invoiceRepo: IInvoiceRepository;

    beforeEach(() => {
        invoiceRepo = makeInvoiceRepo();
    });

    it('throws InvoiceNotFoundError when the invoice does not exist', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(null);
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: makeStrategy({mode: 'computed', amount: 720})}, makeBillingRoomRepo());
        await expect(orchestrator.execute(makeCommand(), 'ws-1', 'actor-1')).rejects.toBeInstanceOf(InvoiceNotFoundError);
    });

    // ก่อนเผยแพร่แก้ที่ต้นทางแล้วสร้างบิลใหม่ หลังเผยแพร่แก้ที่บิล — บิลร่างต้องเท่ากับการคำนวณใหม่จากต้นทางเสมอ
    // docs/fix/billing/draft-removals-and-charge-month.md Rule A1
    it('Rule A1-1: refuses Edit Invoice on a draft bill and touches no source', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice({status: 'DRAFT'}));
        const strategy = {...makeStrategy({mode: 'computed', amount: 720}), deactivateSource: vi.fn(), create: vi.fn()};
        const roomRepo = makeBillingRoomRepo();
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: strategy}, roomRepo);

        await expect(orchestrator.execute(makeCommand({items: [
            {op: 'update', invoiceItemId: 'item-1', input: {newPrevReading: 10, newCurrReading: 50}},
            {op: 'delete', invoiceItemId: 'item-1'},
            {op: 'create', category: 'UTILITY', input: {type: 'ELECTRIC', prevReading: 10, currReading: 50, unitPrice: 8}},
        ]}), 'ws-1', 'actor-1', DEFAULT_CYCLE_INFO)).rejects.toBeInstanceOf(InvoiceDraftRevisionNotAllowedError);

        expect(strategy.revise).not.toHaveBeenCalled();
        expect(strategy.deactivateSource).not.toHaveBeenCalled();
        expect(strategy.create).not.toHaveBeenCalled();
        expect(invoiceRepo.reviseItems).not.toHaveBeenCalled();
    });

    it('Rule A1-2: still allows Edit Invoice on a published bill', async () => {
        const updated = makeInvoice({grandTotal: 720});
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice({status: 'PUBLISHED'}));
        vi.mocked(invoiceRepo.reviseItems).mockResolvedValueOnce(updated);
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: makeStrategy({mode: 'computed', amount: 720})}, makeBillingRoomRepo());
        const result = await orchestrator.execute(makeCommand(), 'ws-1', 'actor-1');
        expect(result).toBe(updated);
    });

    it('throws InvoiceRevisionLockedError when the invoice is PAID', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice({status: 'PAID'}));
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: makeStrategy({mode: 'computed', amount: 720})}, makeBillingRoomRepo());
        await expect(orchestrator.execute(makeCommand(), 'ws-1', 'actor-1')).rejects.toBeInstanceOf(InvoiceRevisionLockedError);
    });

    it('throws InvoiceItemNotFoundError when no active item matches invoiceItemId (op: update)', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: makeStrategy({mode: 'computed', amount: 720})}, makeBillingRoomRepo());
        await expect(orchestrator.execute(makeCommand({items: [{op: 'update', invoiceItemId: 'missing', input: {newPrevReading: 10, newCurrReading: 50}}]}), 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(InvoiceItemNotFoundError);
    });

    it('throws InvoiceItemNotFoundError when the matching item is not active', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice({
            items: [{
                id: 'item-1', invoiceId: 'invoice-1', name: 'ค่าน้ำประปา', amount: 540, category: 'UTILITY',
                sourceId: 'meter-record-1', isActive: false, reason: 'แก้ไขข้อมูล', referenceId: null, actorId: 'actor-1',
            }],
        }));
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: makeStrategy({mode: 'computed', amount: 720})}, makeBillingRoomRepo());
        await expect(orchestrator.execute(makeCommand(), 'ws-1', 'actor-1')).rejects.toBeInstanceOf(InvoiceItemNotFoundError);
    });

    it('throws InvoiceItemReviseUnsupportedCategoryError when no strategy is registered for the category', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {}, makeBillingRoomRepo());
        await expect(orchestrator.execute(makeCommand(), 'ws-1', 'actor-1'))
            .rejects.toBeInstanceOf(InvoiceItemReviseUnsupportedCategoryError);
    });

    it('throws when a strategy returns mode: delegated (not supported in batch yet)', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
        const strategy = makeStrategy({mode: 'delegated'});
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: strategy}, makeBillingRoomRepo());
        await expect(orchestrator.execute(makeCommand(), 'ws-1', 'actor-1')).rejects.toThrow('mode: delegated is not supported in batch invoice item revise yet');
        expect(invoiceRepo.reviseItems).not.toHaveBeenCalled();
    });

    it('calls reviseItems once with update results collected from every item in the batch', async () => {
        const updated = makeInvoice({grandTotal: 999});
        const invoiceWithTwoItems = makeInvoice({
            items: [
                {
                    id: 'item-1', invoiceId: 'invoice-1', name: 'ค่าน้ำประปา', amount: 540, category: 'UTILITY',
                    sourceId: 'meter-record-1', isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null, actorId: 'actor-1',
                },
                {
                    id: 'item-2', invoiceId: 'invoice-1', name: 'ค่าไฟฟ้า', amount: 300, category: 'UTILITY',
                    sourceId: 'meter-record-2', isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null, actorId: 'actor-1',
                },
            ],
        });
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(invoiceWithTwoItems);
        vi.mocked(invoiceRepo.reviseItems).mockResolvedValueOnce(updated);
        const strategy: IInvoiceItemReviseStrategy = {
            revise: vi.fn()
                .mockResolvedValueOnce({mode: 'computed', amount: 720, sourceId: 'meter-record-3'})
                .mockResolvedValueOnce({mode: 'computed', amount: 450, sourceId: 'meter-record-4'}),
        };
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: strategy}, makeBillingRoomRepo());
        const result = await orchestrator.execute(makeCommand({
            reason: 'ปรับยอดตามจริง',
            items: [
                {op: 'update', invoiceItemId: 'item-1', input: {newPrevReading: 10, newCurrReading: 50}},
                {op: 'update', invoiceItemId: 'item-2', input: {newPrevReading: 20, newCurrReading: 60}},
            ],
        }), 'ws-1', 'actor-1');
        expect(result).toBe(updated);
        expect(invoiceRepo.reviseItems).toHaveBeenCalledWith(
            'invoice-1',
            {
                updates: [
                    {itemId: 'item-1', name: 'ค่าน้ำประปา', category: 'UTILITY', amount: 720, sourceId: 'meter-record-3'},
                    {itemId: 'item-2', name: 'ค่าไฟฟ้า', category: 'UTILITY', amount: 450, sourceId: 'meter-record-4'},
                ],
                deletes: [],
                creates: [],
            },
            'ปรับยอดตามจริง',
            'actor-1',
            'ws-1',
        );
    });

    it('throws InvoiceNotFoundError when reviseItems returns null', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
        vi.mocked(invoiceRepo.reviseItems).mockResolvedValueOnce(null);
        const strategy = makeStrategy({mode: 'computed', amount: 999});
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: strategy}, makeBillingRoomRepo());
        await expect(orchestrator.execute(makeCommand(), 'ws-1', 'actor-1')).rejects.toBeInstanceOf(InvoiceNotFoundError);
    });

    it('passes the loaded item, item input, and context to the strategy', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
        vi.mocked(invoiceRepo.reviseItems).mockResolvedValueOnce(makeInvoice());
        const strategy = makeStrategy({mode: 'computed', amount: 720});
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: strategy}, makeBillingRoomRepo());
        const input = {newPrevReading: 5, newCurrReading: 25};
        await orchestrator.execute(makeCommand({items: [{op: 'update', invoiceItemId: 'item-1', input}]}), 'ws-1', 'actor-2');
        expect(strategy.revise).toHaveBeenCalledWith(
            expect.objectContaining({id: 'item-1', category: 'UTILITY'}),
            input,
            {workSpaceId: 'ws-1', actorId: 'actor-2'},
        );
    });

    describe('op: delete', () => {
        it('throws InvoiceItemNotFoundError when no active item matches invoiceItemId', async () => {
            vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
            const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {}, makeBillingRoomRepo());
            await expect(orchestrator.execute(makeCommand({items: [{op: 'delete', invoiceItemId: 'missing'}]}), 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(InvoiceItemNotFoundError);
        });

        it('calls deactivateSource on the strategy when the item has a sourceId, then reviseItems with the deleted itemId', async () => {
            const updated = makeInvoice();
            vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice({
                items: [{
                    id: 'item-1', invoiceId: 'invoice-1', name: 'ส่วนลด', amount: -100, category: 'ADJUSTMENT',
                    sourceId: 'adj-1', isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null, actorId: 'actor-1',
                }],
            }));
            vi.mocked(invoiceRepo.reviseItems).mockResolvedValueOnce(updated);
            const deactivateSource = vi.fn();
            const strategy: IInvoiceItemReviseStrategy = {revise: vi.fn(), deactivateSource};
            const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {ADJUSTMENT: strategy}, makeBillingRoomRepo());

            const result = await orchestrator.execute(makeCommand({items: [{op: 'delete', invoiceItemId: 'item-1'}]}), 'ws-1', 'actor-1');

            expect(result).toBe(updated);
            expect(deactivateSource).toHaveBeenCalledWith('adj-1', {workSpaceId: 'ws-1', actorId: 'actor-1'}, undefined);
            expect(invoiceRepo.reviseItems).toHaveBeenCalledWith(
                'invoice-1',
                {updates: [], deletes: [{itemId: 'item-1'}], creates: []},
                'มิเตอร์อ่านผิด',
                'actor-1',
                'ws-1',
            );
        });

        it('does not throw when the strategy has no deactivateSource implemented', async () => {
            const updated = makeInvoice();
            vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
            vi.mocked(invoiceRepo.reviseItems).mockResolvedValueOnce(updated);
            const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: {revise: vi.fn()}}, makeBillingRoomRepo());
            const result = await orchestrator.execute(makeCommand({items: [{op: 'delete', invoiceItemId: 'item-1'}]}), 'ws-1', 'actor-1');
            expect(result).toBe(updated);
        });
    });

    describe('op: create', () => {
        it('throws InvoiceRevisionLockedError when op: create is attempted on a PAID invoice (not only op: update)', async () => {
            vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice({status: 'PAID'}));
            const create = vi.fn();
            const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: {revise: vi.fn(), create}}, makeBillingRoomRepo());
            await expect(orchestrator.execute(makeCommand({
                items: [{op: 'create', category: 'UTILITY', input: {type: 'ELECTRIC', prevReading: 10, currReading: 50, unitPrice: 8}}],
            }), 'ws-1', 'actor-1')).rejects.toBeInstanceOf(InvoiceRevisionLockedError);
            expect(create).not.toHaveBeenCalled();
            expect(invoiceRepo.reviseItems).not.toHaveBeenCalled();
        });

        it('throws InvoiceItemReviseUnsupportedCategoryError when the strategy has no create()', async () => {
            vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
            const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {ADJUSTMENT: {revise: vi.fn()}}, makeBillingRoomRepo());
            await expect(orchestrator.execute(makeCommand({items: [{op: 'create', category: 'ADJUSTMENT', input: {name: 'ค่าปรับ', amount: 100, type: 'SURCHARGE'}}]}), 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(InvoiceItemReviseUnsupportedCategoryError);
        });

        it('passes the pre-resolved cycleInfo through to strategy.create() (not fetched inside execute())', async () => {
            const updated = makeInvoice();
            vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
            vi.mocked(invoiceRepo.reviseItems).mockResolvedValueOnce(updated);
            const create = vi.fn().mockResolvedValue({name: 'ค่าปรับ', amount: 100, sourceId: 'adj-new-1'});
            const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {ADJUSTMENT: {revise: vi.fn(), create}}, makeBillingRoomRepo());

            const result = await orchestrator.execute(makeCommand({
                items: [{op: 'create', category: 'ADJUSTMENT', input: {name: 'ค่าปรับ', amount: 100, type: 'SURCHARGE'}}],
            }), 'ws-1', 'actor-1', DEFAULT_CYCLE_INFO);

            expect(result).toBe(updated);
            expect(create).toHaveBeenCalledWith('room-1', {name: 'ค่าปรับ', amount: 100, type: 'SURCHARGE'}, {
                workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2025-06',
            });
            expect(invoiceRepo.reviseItems).toHaveBeenCalledWith(
                'invoice-1',
                {updates: [], deletes: [], creates: [{name: 'ค่าปรับ', category: 'ADJUSTMENT', amount: 100, sourceId: 'adj-new-1'}]},
                'มิเตอร์อ่านผิด',
                'actor-1',
                'ws-1',
            );
        });

        it('passes cycleInfo.cycleMonth through for a different category unchanged', async () => {
            vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
            vi.mocked(invoiceRepo.reviseItems).mockResolvedValueOnce(makeInvoice());
            const create = vi.fn().mockResolvedValue({name: 'ค่าทำความสะอาด', amount: 200, sourceId: 'charge-new-1'});
            const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {SPECIAL_CHARGE: {revise: vi.fn(), create}}, makeBillingRoomRepo());

            await orchestrator.execute(makeCommand({
                items: [{op: 'create', category: 'SPECIAL_CHARGE', input: {description: 'ค่าทำความสะอาด', amount: 200}}],
            }), 'ws-1', 'actor-1', {cycleMonth: '2025-06'});

            expect(create).toHaveBeenCalledWith('room-1', {description: 'ค่าทำความสะอาด', amount: 200}, {
                workSpaceId: 'ws-1', actorId: 'actor-1', cycleMonth: '2025-06',
            });
        });

        it('throws InvoiceNotFoundError when op: create is requested but cycleInfo is null', async () => {
            vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
            const create = vi.fn();
            const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {ADJUSTMENT: {revise: vi.fn(), create}}, makeBillingRoomRepo());

            await expect(orchestrator.execute(makeCommand({
                items: [{op: 'create', category: 'ADJUSTMENT', input: {name: 'ค่าปรับ', amount: 100, type: 'SURCHARGE'}}],
            }), 'ws-1', 'actor-1', null)).rejects.toBeInstanceOf(InvoiceNotFoundError);
            expect(create).not.toHaveBeenCalled();
            expect(invoiceRepo.reviseItems).not.toHaveBeenCalled();
        });
    });

    describe('SPECIAL_CHARGE category (op: delete)', () => {
        it('calls deactivateSource on the strategy with intent: undefined when no intent given (waive)', async () => {
            const updated = makeInvoice();
            vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice({
                items: [{
                    id: 'item-1', invoiceId: 'invoice-1', name: 'ค่าทำกุญแจหาย', amount: 300, category: 'SPECIAL_CHARGE',
                    sourceId: 'charge-1', isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null, actorId: 'actor-1',
                }],
            }));
            vi.mocked(invoiceRepo.reviseItems).mockResolvedValueOnce(updated);
            const deactivateSource = vi.fn();
            const strategy: IInvoiceItemReviseStrategy = {revise: vi.fn(), deactivateSource};
            const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {SPECIAL_CHARGE: strategy}, makeBillingRoomRepo());

            const result = await orchestrator.execute(makeCommand({items: [{op: 'delete', invoiceItemId: 'item-1'}]}), 'ws-1', 'actor-1');

            expect(result).toBe(updated);
            expect(deactivateSource).toHaveBeenCalledWith('charge-1', {workSpaceId: 'ws-1', actorId: 'actor-1'}, undefined);
        });

        it('passes intent: defer through to the strategy', async () => {
            const updated = makeInvoice();
            vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice({
                items: [{
                    id: 'item-1', invoiceId: 'invoice-1', name: 'ค่าทำกุญแจหาย', amount: 300, category: 'SPECIAL_CHARGE',
                    sourceId: 'charge-1', isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null, actorId: 'actor-1',
                }],
            }));
            vi.mocked(invoiceRepo.reviseItems).mockResolvedValueOnce(updated);
            const deactivateSource = vi.fn();
            const strategy: IInvoiceItemReviseStrategy = {revise: vi.fn(), deactivateSource};
            const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {SPECIAL_CHARGE: strategy}, makeBillingRoomRepo());

            await orchestrator.execute(makeCommand({items: [{op: 'delete', invoiceItemId: 'item-1', intent: 'defer'}]}), 'ws-1', 'actor-1');

            expect(deactivateSource).toHaveBeenCalledWith('charge-1', {workSpaceId: 'ws-1', actorId: 'actor-1'}, 'defer');
        });
    });

    // phase 5b — ผู้ใช้ยืนยัน: แก้บิลของห้องที่ถูกลบไม่ได้ ทุกประเภทเหมือนกัน เช็คครั้งเดียวที่นี่แทนการ join room ในแต่ละ repository
    // (docs/fix/architecture/phase5b-billing-room-boundary.md)
    it('Rule F: rejects revising, removing or adding items on an invoice whose room was deleted', async () => {
        vi.mocked(invoiceRepo.findById).mockResolvedValueOnce(makeInvoice());
        const strategy = {...makeStrategy({mode: 'computed', amount: 720}), deactivateSource: vi.fn(), create: vi.fn()};
        const roomRepo = makeBillingRoomRepo();
        vi.mocked(roomRepo.findExistByIds).mockResolvedValueOnce([]);
        const orchestrator = new InvoiceItemReviseOrchestrator(invoiceRepo, {UTILITY: strategy}, roomRepo);

        await expect(orchestrator.execute(makeCommand({items: [
            {op: 'update', invoiceItemId: 'item-1', input: {newPrevReading: 10, newCurrReading: 50}},
            {op: 'delete', invoiceItemId: 'item-1'},
            {op: 'create', category: 'UTILITY', input: {type: 'ELECTRIC', prevReading: 10, currReading: 50, unitPrice: 8}},
        ]}), 'ws-1', 'actor-1', DEFAULT_CYCLE_INFO)).rejects.toBeInstanceOf(InvoiceRoomDeletedError);

        expect(roomRepo.findExistByIds).toHaveBeenCalledWith(['room-1'], 'ws-1');
        expect(strategy.revise).not.toHaveBeenCalled();
        expect(strategy.deactivateSource).not.toHaveBeenCalled();
        expect(strategy.create).not.toHaveBeenCalled();
        expect(invoiceRepo.reviseItems).not.toHaveBeenCalled();
    });
});

