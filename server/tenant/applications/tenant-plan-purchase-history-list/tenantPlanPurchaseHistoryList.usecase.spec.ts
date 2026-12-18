import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanPurchaseHistoryListUseCase} from './tenantPlanPurchaseHistoryList.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;
const command = {workSpaceId: 'ws-1', skip: 0, take: 10};

describe('TenantPlanPurchaseHistoryListUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({ok: true});
        const useCase = new TenantPlanPurchaseHistoryListUseCase(mockOrchestrator as never, mockLogger);
        expect(await useCase.handle(command, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'})).toEqual({ok: true});
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command);
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantPlanPurchaseHistoryListUseCase(mockOrchestrator as never, mockLogger);
        await expect(useCase.handle(command)).rejects.toThrow('db error');
    });
});
