import {describe, it, expect, vi} from 'vitest';
import {WorkSpaceCreateDefaultUseCase} from './workSpaceCreateDefault.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const makeOrchestrator = () => ({execute: vi.fn()});
const COMMAND = {name: 'Default', description: 'Default', tenantId: 't1'};

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('WorkSpaceCreateDefaultUseCase', () => {
    it('Rule D: writes an AuditLog entry on success', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockResolvedValueOnce({id: 'ws-1'});

        const result = await new WorkSpaceCreateDefaultUseCase(orchestrator as never, logger as never)
            .handle(COMMAND, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua'});

        expect(result).toEqual({id: 'ws-1'});
        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({traceId: 'trace-1'}));
    });

    it('re-throws error from orchestrator', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockRejectedValueOnce(new Error('db error'));

        await expect(new WorkSpaceCreateDefaultUseCase(orchestrator as never, logger as never).handle(COMMAND))
            .rejects.toThrow('db error');
    });
});
