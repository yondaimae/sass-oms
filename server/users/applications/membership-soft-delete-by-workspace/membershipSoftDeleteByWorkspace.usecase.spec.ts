import {describe, it, expect, vi} from 'vitest';
import {MembershipSoftDeleteByWorkspaceUseCase} from './membershipSoftDeleteByWorkspace.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});

describe('MembershipSoftDeleteByWorkspaceUseCase', () => {
    it('writes an AuditLog entry on success', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce({ok: true})};
        await new MembershipSoftDeleteByWorkspaceUseCase(orchestrator as never, logger as never).handle({} as never, 'trace-1');
        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({traceId: 'trace-1'}));
    });

    it('writes a failure to AuditLog and re-throws', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new MembershipSoftDeleteByWorkspaceUseCase(orchestrator as never, logger as never).handle({} as never, 'trace-1'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
