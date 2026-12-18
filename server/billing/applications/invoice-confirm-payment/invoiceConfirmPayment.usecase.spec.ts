import {describe, it, expect, vi} from 'vitest';
import {InvoiceConfirmPaymentUseCase} from './invoiceConfirmPayment.usecase';
import {IUnitOfWorkFactory} from '@/server/share/domain/unitOfWork/unit-of-work.factory.interface';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const tx = {tx: true};
const makeUnitOfWorkFactory = () => {
    const runInTransaction = vi.fn((fn: (t: unknown) => unknown) => fn(tx));
    const factory: IUnitOfWorkFactory = {create: vi.fn().mockReturnValue({runInTransaction})};
    return {factory, runInTransaction};
};
const command = {
    invoiceId: 'inv-1',
    workSpaceId: 'ws-1',
    amount: 5000,
    paymentDate: new Date('2026-12-01'),
    slipPath: 'payments/ws-1/slip.jpg',
};

// docs/fix/billing/confirm-payment-full-amount.md Rule B
describe('InvoiceConfirmPaymentUseCase', () => {
    it('Rule B: runs the whole confirmation inside one transaction', async () => {
        const {factory, runInTransaction} = makeUnitOfWorkFactory();
        const orchestrator = {execute: vi.fn().mockResolvedValue({invoiceId: 'inv-1', slipId: 'slip-1', amount: 5000})};
        const orchestratorFactory = vi.fn().mockReturnValue(orchestrator);

        const result = await new InvoiceConfirmPaymentUseCase(factory, orchestratorFactory, makeLogger() as never)
            .handle(command, 'owner-1', 'trace-1');

        expect(runInTransaction).toHaveBeenCalledTimes(1);
        expect(orchestratorFactory).toHaveBeenCalledWith(tx);
        expect(orchestrator.execute).toHaveBeenCalledWith(command, 'owner-1');
        expect(result).toEqual({invoiceId: 'inv-1', slipId: 'slip-1', amount: 5000});
    });

    it('writes an AuditLog entry for the bill with the slip id and amount', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValue({invoiceId: 'inv-1', slipId: 'slip-1', amount: 5000})};

        await new InvoiceConfirmPaymentUseCase(makeUnitOfWorkFactory().factory, () => orchestrator as never, logger as never)
            .handle(command, 'owner-1', 'trace-1', {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'});

        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
            traceId: 'trace-1',
            action: 'InvoiceConfirmPayment',
            entityType: 'Invoice',
            entityId: 'inv-1',
            after: {status: 'PAID', slipId: 'slip-1', amount: 5000},
        }));
    });

    it('writes a failure to AuditLog and re-throws', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValue(new Error('db error'))};

        await expect(new InvoiceConfirmPaymentUseCase(makeUnitOfWorkFactory().factory, () => orchestrator as never, logger as never)
            .handle(command, 'owner-1', 'trace-1')).rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({action: 'InvoiceConfirmPayment', entityId: 'inv-1'}));
    });
});
