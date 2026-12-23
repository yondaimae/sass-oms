import {describe, it, expect, vi} from 'vitest';
import {OrderDoneUseCase} from './orderDone.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});

describe('OrderDoneUseCase (B6)', () => {
    it('writes an AuditLog entry with the order id on success', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce(undefined)};
        await new OrderDoneUseCase(orchestrator as never, logger as never).handle({id: 'o-1', workSpaceId: 'ws-1'}, 'trace-1');
        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({traceId: 'trace-1', entityId: 'o-1', action: 'OrderDone'}));
    });

    it('writes a failure to AuditLog and re-throws', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new OrderDoneUseCase(orchestrator as never, logger as never).handle({id: 'o-1', workSpaceId: 'ws-1'}, 'trace-1'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
