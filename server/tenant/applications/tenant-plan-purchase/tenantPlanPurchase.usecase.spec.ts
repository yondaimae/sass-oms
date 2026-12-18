import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanPurchaseUseCase} from './tenantPlanPurchase.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const mockLogger = {info, error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

const makeCommand = () => ({
    workSpaceId: 'ws-1', tenantId: 'tenant-1', planId: 'Basic', slipUrl: 'plan-purchases/ws-1/slip-1.png', actorId: 'actor-1',
});

describe('TenantPlanPurchaseUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns the purchase id + tenantId from the orchestrator on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'purchase-1', tenantId: 'tenant-1'});
        const useCase = new TenantPlanPurchaseUseCase(mockOrchestrator as any, mockLogger);
        expect(await useCase.handle(makeCommand())).toEqual({id: 'purchase-1', tenantId: 'tenant-1'});
    });

    it('Rule L: records tenant and workspace in the audit metadata', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'purchase-1', tenantId: 'tenant-1'});
        const useCase = new TenantPlanPurchaseUseCase(mockOrchestrator as any, mockLogger);
        await useCase.handle(makeCommand(), 'trace-1', {actorId: 'actor-1', ip: '1.1.1.1', userAgent: 'ua'});
        expect(info.mock.calls[0][1]).toMatchObject({
            action: 'TenantPlanPurchase', entityId: 'purchase-1',
            metadata: {tenantId: 'tenant-1', workSpaceId: 'ws-1', planId: 'Basic'},
        });
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantPlanPurchaseUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle(makeCommand())).rejects.toThrow('db error');
    });
});
