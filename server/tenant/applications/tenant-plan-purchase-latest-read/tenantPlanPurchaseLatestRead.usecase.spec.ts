import {describe, it, expect, vi} from 'vitest';
import {TenantPlanPurchaseLatestReadUseCase} from './tenantPlanPurchaseLatestRead.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('TenantPlanPurchaseLatestReadUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({ok: true});
        const useCase = new TenantPlanPurchaseLatestReadUseCase(mockOrchestrator as any, mockLogger);
        expect(await useCase.handle('x' as never)).toEqual({ok: true});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantPlanPurchaseLatestReadUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle('x' as never)).rejects.toThrow('db error');
    });
});
