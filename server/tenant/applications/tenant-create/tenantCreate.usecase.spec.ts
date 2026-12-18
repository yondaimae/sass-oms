import {describe, it, expect, vi} from 'vitest';
import {TenantCreateUseCase} from './tenantCreate.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const makeOrchestrator = () => ({execute: vi.fn()});
const COMMAND = {name: 'Default', planId: 'FreeTrial', status: 'TRIALING' as const, trialEndsAt: null};

// C2 — docs/fix/architecture/auth-cross-domain-public-services.md
describe('TenantCreateUseCase', () => {
    it('Rule D: writes an AuditLog entry on success', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockResolvedValueOnce({id: 't1'});

        const result = await new TenantCreateUseCase(orchestrator as never, logger as never)
            .handle(COMMAND, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua'});

        expect(result).toEqual({id: 't1'});
        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({traceId: 'trace-1'}));
    });

    it('re-throws error from orchestrator', async () => {
        const logger = makeLogger();
        const orchestrator = makeOrchestrator();
        orchestrator.execute.mockRejectedValueOnce(new Error('db error'));

        await expect(new TenantCreateUseCase(orchestrator as never, logger as never).handle(COMMAND))
            .rejects.toThrow('db error');
    });
});
