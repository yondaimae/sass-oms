import {describe, it, expect, vi} from 'vitest';
import {TenantPlanUpdateUseCase} from './tenantPlanUpdate.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('TenantPlanUpdateUseCase', () => {
    it('returns the tenant id from the orchestrator on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce('tenant-1');
        const useCase = new TenantPlanUpdateUseCase(mockOrchestrator as any, mockLogger);
        const id = await useCase.handle({tenantId: 'tenant-1', planId: 'Starter'});
        expect(id).toBe('tenant-1');
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantPlanUpdateUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({tenantId: 'tenant-1', planId: 'Starter'}))
            .rejects.toThrow('db error');
    });
});
