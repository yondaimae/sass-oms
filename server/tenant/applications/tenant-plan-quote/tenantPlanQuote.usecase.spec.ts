import {describe, it, expect, vi} from 'vitest';
import {TenantPlanQuoteUseCase} from './tenantPlanQuote.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('TenantPlanQuoteUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({planId: 'Basic', planName: 'Basic', price: 100, quote: {allowed: true}});
        const useCase = new TenantPlanQuoteUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'});
        expect(result).toMatchObject({planId: 'Basic'});
        expect(mockOrchestrator.execute).toHaveBeenCalledWith({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantPlanQuoteUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic'})).rejects.toThrow('db error');
    });
});
