import {describe, it, expect, vi} from 'vitest';
import {TenantUserLimitCheckUseCase} from './tenantUserLimitCheck.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('TenantUserLimitCheckUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({allowed: true});
        const useCase = new TenantUserLimitCheckUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1});
        expect(result).toEqual({allowed: true});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantUserLimitCheckUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({workSpaceId: 'ws-1', currentCount: 0, requestedCount: 1}))
            .rejects.toThrow('db error');
    });
});
