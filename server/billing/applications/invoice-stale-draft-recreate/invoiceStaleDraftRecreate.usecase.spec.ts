import {describe, it, expect, vi} from 'vitest';
import {InvoiceStaleDraftRecreateUseCase} from './invoiceStaleDraftRecreate.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const command = {workSpaceId: 'ws-1', cycleMonth: 10, cycleYear: 2026};

describe('InvoiceStaleDraftRecreateUseCase', () => {
    it('writes an AuditLog entry on success, passing the actor to the orchestrator', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce({recreatedCount: 2})};

        await new InvoiceStaleDraftRecreateUseCase(orchestrator as never, logger as never).handle(command, 'owner-1', 'trace-1');

        expect(orchestrator.execute).toHaveBeenCalledWith(command, 'owner-1');
        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({traceId: 'trace-1'}));
    });

    it('writes a failure to AuditLog and re-throws', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};

        await expect(new InvoiceStaleDraftRecreateUseCase(orchestrator as never, logger as never).handle(command, 'owner-1', 'trace-1'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
