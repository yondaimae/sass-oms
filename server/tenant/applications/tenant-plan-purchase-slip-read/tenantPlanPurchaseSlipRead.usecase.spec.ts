import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanPurchaseSlipReadUseCase} from './tenantPlanPurchaseSlipRead.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;
const command = {workSpaceId: 'ws-1', purchaseId: 'p-1'};

describe('TenantPlanPurchaseSlipReadUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({ok: true});
        const useCase = new TenantPlanPurchaseSlipReadUseCase(mockOrchestrator as never, mockLogger);
        expect(await useCase.handle(command, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'})).toEqual({ok: true});
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command);
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantPlanPurchaseSlipReadUseCase(mockOrchestrator as never, mockLogger);
        await expect(useCase.handle(command)).rejects.toThrow('db error');
    });
});

describe('TenantPlanPurchaseSlipReadUseCase audit', () => {
    it('never writes the signed url into the audit log', async () => {
        const secret = 'https://signed/secret-token';
        mockOrchestrator.execute.mockResolvedValueOnce({signedUrl: secret});
        const useCase = new TenantPlanPurchaseSlipReadUseCase(mockOrchestrator as never, mockLogger);

        await useCase.handle(command, 'trace-1');

        const logged = JSON.stringify([
            vi.mocked(mockLogger.info).mock.calls, vi.mocked(mockLogger.warn).mock.calls, vi.mocked(mockLogger.error).mock.calls,
        ]);
        expect(logged).not.toContain(secret);
        expect(logged).toContain('TenantPlanPurchaseSlipRead');
    });
});
