import {describe, it, expect, vi} from 'vitest';
import {InvoiceItemReviseUseCase} from './invoiceItemRevise.usecase';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';
import {InvoiceItemReviseCommand} from '@/server/billing/applications/dto/invoiceItemRevise.dto';
import {IUnitOfWorkFactory} from '@/server/share/domain/unitOfWork/unit-of-work.factory.interface';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as any;

const makeUnitOfWorkFactory = (): IUnitOfWorkFactory => ({
    create: vi.fn().mockReturnValue({
        runInTransaction: vi.fn((fn: (tx: unknown) => unknown) => fn({} as never)),
    }),
});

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

const command: InvoiceItemReviseCommand = {
    invoiceId: 'invoice-1',
    reason: 'มิเตอร์อ่านผิด',
    items: [{op: 'update', invoiceItemId: 'item-1', input: {newPrevReading: 10, newCurrReading: 50}}],
};

const createCommand: InvoiceItemReviseCommand = {
    invoiceId: 'invoice-1',
    reason: 'เพิ่มรายการพิเศษ',
    items: [{op: 'create', category: 'SPECIAL_CHARGE', input: {description: 'ค่าทำความสะอาด', amount: 200}}],
};

describe('InvoiceItemReviseUseCase', () => {
    it('returns the invoice as JSON on success', async () => {
        const invoice = InvoiceEntity.create({
            id: 'invoice-1', billingCycleId: 'cycle-1', roomId: 'room-1', grandTotal: 720, status: 'PUBLISHED',
        });
        mockOrchestrator.execute.mockResolvedValueOnce(invoice);
        const unitOfWorkFactory = makeUnitOfWorkFactory();
        const orchestratorFactory = vi.fn().mockReturnValue(mockOrchestrator);
        const useCase = new InvoiceItemReviseUseCase(unitOfWorkFactory, orchestratorFactory as any, mockLogger, makeBillingCycleRepo());
        const result = await useCase.handle(command, 'ws-1', 'actor-1');
        expect(result).toEqual(invoice.toJSON());
        expect(orchestratorFactory).toHaveBeenCalled();
    });

    // BR-56 — ค่าเก่าของบิลก่อนแก้ต้องอยู่ใน AuditLog (ไม่ใช่ before: null) docs/fix/meter/meter-reading-correction.md Rule E
    it('Rule E: logs the invoice items before the revision', async () => {
        const before = InvoiceEntity.create({
            id: 'invoice-1', billingCycleId: 'cycle-1', roomId: 'room-1', grandTotal: 3700, status: 'PUBLISHED',
            items: [
                {id: 'item-1', invoiceId: 'invoice-1', name: 'ค่าไฟฟ้า', amount: 400, category: 'UTILITY', sourceId: 'reading-1', isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null, actorId: 'actor-1'},
                {id: 'item-0', invoiceId: 'invoice-1', name: 'ค่าไฟฟ้า', amount: 300, category: 'UTILITY', sourceId: 'reading-0', isActive: false, reason: 'บันทึกประจำเดือน', referenceId: null, actorId: 'actor-1'},
            ],
        } as never);
        const after = InvoiceEntity.create({id: 'invoice-1', billingCycleId: 'cycle-1', roomId: 'room-1', grandTotal: 3780, status: 'PUBLISHED'});
        mockOrchestrator.execute.mockImplementationOnce(async (_c, _w, _a, _cycle, onLoaded: (invoice: InvoiceEntity) => void) => {
            onLoaded(before);
            return after;
        });
        mockLogger.info.mockClear();
        const useCase = new InvoiceItemReviseUseCase(makeUnitOfWorkFactory(), vi.fn().mockReturnValue(mockOrchestrator) as any, mockLogger, makeBillingCycleRepo());

        await useCase.handle(command, 'ws-1', 'actor-1', 'trace-1');

        const [, payload] = mockLogger.info.mock.calls[0];
        expect(payload.before).toEqual({
            invoiceId: 'invoice-1',
            grandTotal: 3700,
            items: [{id: 'item-1', name: 'ค่าไฟฟ้า', category: 'UTILITY', amount: 400, sourceId: 'reading-1'}],
        });
    });

    it('re-throws the error from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('locked'));
        const unitOfWorkFactory = makeUnitOfWorkFactory();
        const orchestratorFactory = vi.fn().mockReturnValue(mockOrchestrator);
        const useCase = new InvoiceItemReviseUseCase(unitOfWorkFactory, orchestratorFactory as any, mockLogger, makeBillingCycleRepo());
        await expect(useCase.handle(command, 'ws-1', 'actor-1')).rejects.toThrow('locked');
    });

    describe('cycleInfo resolution (Fix 3 — must happen before the transaction opens)', () => {
        it('does not call findCycleInfoByInvoiceId when all ops are update/delete', async () => {
            const invoice = InvoiceEntity.create({id: 'invoice-1', billingCycleId: 'cycle-1', roomId: 'room-1', grandTotal: 720, status: 'PUBLISHED'});
            mockOrchestrator.execute.mockResolvedValueOnce(invoice);
            const billingCycleRepo = makeBillingCycleRepo();
            const useCase = new InvoiceItemReviseUseCase(makeUnitOfWorkFactory(), vi.fn().mockReturnValue(mockOrchestrator) as any, mockLogger, billingCycleRepo);

            await useCase.handle(command, 'ws-1', 'actor-1');

            expect(billingCycleRepo.findCycleInfoByInvoiceId).not.toHaveBeenCalled();
            expect(mockOrchestrator.execute).toHaveBeenCalledWith(command, 'ws-1', 'actor-1', null, expect.any(Function));
        });

        it('resolves cycleInfo via findCycleInfoByInvoiceId when command.items contains an op: create entry, and passes it to orchestrator.execute()', async () => {
            const invoice = InvoiceEntity.create({id: 'invoice-1', billingCycleId: 'cycle-1', roomId: 'room-1', grandTotal: 920, status: 'PUBLISHED'});
            mockOrchestrator.execute.mockResolvedValueOnce(invoice);
            const billingCycleRepo = makeBillingCycleRepo();
            const cycleInfo = {cycleMonth: '2025-06'};
            vi.mocked(billingCycleRepo.findCycleInfoByInvoiceId).mockResolvedValueOnce(cycleInfo);
            const useCase = new InvoiceItemReviseUseCase(makeUnitOfWorkFactory(), vi.fn().mockReturnValue(mockOrchestrator) as any, mockLogger, billingCycleRepo);

            await useCase.handle(createCommand, 'ws-1', 'actor-1');

            expect(billingCycleRepo.findCycleInfoByInvoiceId).toHaveBeenCalledWith('invoice-1', 'ws-1');
            expect(mockOrchestrator.execute).toHaveBeenCalledWith(createCommand, 'ws-1', 'actor-1', cycleInfo, expect.any(Function));
        });
    });
});
