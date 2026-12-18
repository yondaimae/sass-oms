import {describe, it, expect, vi} from 'vitest';
import {TenantPlanListUseCase} from './tenantPlanList.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('TenantPlanListUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([{id: 'Basic', name: 'Basic', price: 100, billingPeriodDays: 30}]);
        const useCase = new TenantPlanListUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle();
        expect(result).toEqual([{id: 'Basic', name: 'Basic', price: 100, billingPeriodDays: 30}]);
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantPlanListUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle()).rejects.toThrow('db error');
    });
});
