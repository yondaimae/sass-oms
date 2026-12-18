import {describe, it, expect, vi} from 'vitest';
import {TenantSummaryReadUseCase} from './tenantSummaryRead.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('TenantSummaryReadUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({planId: 'Basic'});
        const useCase = new TenantSummaryReadUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle('ws-1');
        expect(result).toEqual({planId: 'Basic'});
        expect(mockOrchestrator.execute).toHaveBeenCalledWith('ws-1');
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantSummaryReadUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle('ws-1')).rejects.toThrow('db error');
    });
});
