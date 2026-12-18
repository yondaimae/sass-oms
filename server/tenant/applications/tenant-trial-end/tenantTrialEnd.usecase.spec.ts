import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantTrialEndUseCase} from './tenantTrialEnd.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const error = vi.fn();
const mockLogger = {info, error, warn: vi.fn(), debug: vi.fn()} as unknown as WinstonLogger;

// C2 — docs/feature/auth/email-confirmation-and-trial-block.md
describe('TenantTrialEndUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('records the trial end in the audit log', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({ended: true});
        const result = await new TenantTrialEndUseCase(mockOrchestrator as any, mockLogger)
            .handle({workSpaceId: 'ws-1'}, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua', actorId: 'user-2'});
        expect(result).toEqual({ended: true});
        expect(info.mock.calls[0][1]).toMatchObject({
            action: 'TenantTrialEnd', domain: 'tenant', entityType: 'WorkSpaces', entityId: 'ws-1', result: {ended: true},
        });
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        await expect(new TenantTrialEndUseCase(mockOrchestrator as any, mockLogger).handle({workSpaceId: 'ws-1'})).rejects.toThrow('db error');
        expect(error).toHaveBeenCalled();
    });
});
