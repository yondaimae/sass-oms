import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanPurchaseRejectUseCase} from './tenantPlanPurchaseReject.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const mockLogger = {info, error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

const result = {
    purchase: {
        id: 'purchase-1', tenantId: 'tenant-1', tenantName: 'หอพักสุขใจ', workSpaceId: 'ws-1',
        workSpaceNames: ['อาคาร A'], planId: 'Basic', planName: 'Basic', amount: 100,
    },
    reason: 'ยอดไม่ตรง',
};

describe('TenantPlanPurchaseRejectUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule L: records tenant, workspace and the reason in the audit metadata of a rejection', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(result);
        const useCase = new TenantPlanPurchaseRejectUseCase(mockOrchestrator as any, mockLogger);

        await useCase.handle({purchaseId: 'purchase-1', reviewerId: 'admin-1', reason: 'ยอดไม่ตรง'}, 'trace-1', {actorId: 'admin-1', ip: '1.1.1.1', userAgent: 'ua'});

        expect(info.mock.calls[0][1]).toMatchObject({
            action: 'TenantPlanPurchaseReject', entityId: 'purchase-1', actorId: 'admin-1',
            metadata: {
                tenantId: 'tenant-1', workSpaceId: 'ws-1', workSpaceNames: ['อาคาร A'], purchaseId: 'purchase-1',
                decision: 'REJECTED', rejectReason: 'ยอดไม่ตรง',
            },
        });
    });

    it('re-throws the error and audits the failure', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('boom'));
        const useCase = new TenantPlanPurchaseRejectUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({purchaseId: 'p', reviewerId: 'a', reason: 'x'})).rejects.toThrow('boom');
        expect(info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({metadata: expect.objectContaining({status: 'FAIL'})}));
    });
});
