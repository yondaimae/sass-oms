import {describe, it, expect, vi} from 'vitest';
import {ProfileCreateUseCase} from './profileCreate.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const makeOrchestrator = () => ({execute: vi.fn()});
const COMMAND = {id: 'p1', email: 'a@x.com', firstName: 'Somchai', lastName: 'Jaidee'};

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('ProfileCreateUseCase', () => {
    it('Rule D: writes an AuditLog entry on success', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockResolvedValueOnce({id: 'p1', fullName: 'Somchai Jaidee'});

        const result = await new ProfileCreateUseCase(orchestrator as never, logger as never)
            .handle(COMMAND, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua'});

        expect(result).toEqual({id: 'p1', fullName: 'Somchai Jaidee'});
        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({traceId: 'trace-1'}));
    });

    it('re-throws error from orchestrator', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockRejectedValueOnce(new Error('db error'));

        await expect(new ProfileCreateUseCase(orchestrator as never, logger as never).handle(COMMAND))
            .rejects.toThrow('db error');
    });

    it('Rule D: never writes profile names to AuditLog (names are encrypted at rest)', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockResolvedValueOnce({id: 'p1', fullName: 'Somchai Jaidee'});

        await new ProfileCreateUseCase(orchestrator as never, logger as never).handle(COMMAND, 'trace-1');

        const logged = JSON.stringify([...logger.info.mock.calls, ...logger.debug.mock.calls]);
        expect(logged).not.toContain('Somchai');
        expect(logged).not.toContain('Jaidee');
    });
});
