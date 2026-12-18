import {describe, it, expect, vi} from 'vitest';
import {InvoiceMarkPaidUseCase} from './invoiceMarkPaid.usecase';
import {IUnitOfWorkFactory} from '@/server/share/domain/unitOfWork/unit-of-work.factory.interface';
import {InvoiceEntity} from '@/server/billing/domain/entities/invoice.entity';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const tx = {tx: true};

// markPaid ไม่เปิด $transaction เองแล้ว — use case เปิดให้ (บิล + event + ปิดรอบ ไปด้วยกัน) docs/fix/billing/confirm-payment-full-amount.md
describe('InvoiceMarkPaidUseCase', () => {
    it('runs the orchestrator inside one transaction', async () => {
        const runInTransaction = vi.fn((fn: (t: unknown) => unknown) => fn(tx));
        const factory: IUnitOfWorkFactory = {create: vi.fn().mockReturnValue({runInTransaction})};
        const paid = InvoiceEntity.create({id: 'inv-1', billingCycleId: 'cycle-1', roomId: 'room-1', grandTotal: 5000, status: 'PAID'});
        const orchestrator = {execute: vi.fn().mockResolvedValue(paid)};
        const orchestratorFactory = vi.fn().mockReturnValue(orchestrator);

        await new InvoiceMarkPaidUseCase(factory, orchestratorFactory, makeLogger() as never).handle('inv-1', 'ws-1', 'actor-1', 'trace-1');

        expect(runInTransaction).toHaveBeenCalledTimes(1);
        expect(orchestratorFactory).toHaveBeenCalledWith(tx);
        expect(orchestrator.execute).toHaveBeenCalledWith('inv-1', 'ws-1', 'actor-1');
    });

    it('writes a failure to AuditLog and re-throws', async () => {
        const logger = makeLogger();
        const factory: IUnitOfWorkFactory = {create: vi.fn().mockReturnValue({runInTransaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx))})};
        const orchestrator = {execute: vi.fn().mockRejectedValue(new Error('db error'))};

        await expect(new InvoiceMarkPaidUseCase(factory, () => orchestrator as never, logger as never).handle('inv-1', 'ws-1', 'actor-1'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
