import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanPurchaseApproveUseCase} from './tenantPlanPurchaseApprove.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const mockLogger = {info, error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

const result = {
    purchase: {
        id: 'purchase-1', tenantId: 'tenant-1', tenantName: 'หอพักสุขใจ', workSpaceId: 'ws-1',
        workSpaceNames: ['อาคาร A'], planId: 'Basic', planName: 'Basic', amount: 100,
    },
    currentPeriodEnd: new Date('2026-10-24T00:00:00.000Z'),
    receiptNo: 'RC000007',
};

describe('TenantPlanPurchaseApproveUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule L: records tenant and workspace in the audit metadata of an approval (admin has no workspace of their own)', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(result);
        const useCase = new TenantPlanPurchaseApproveUseCase(mockOrchestrator as any, mockLogger);

        await useCase.handle({purchaseId: 'purchase-1', reviewerId: 'admin-1'}, 'trace-1', {actorId: 'admin-1', ip: '1.1.1.1', userAgent: 'ua'});

        expect(info.mock.calls[0][1]).toMatchObject({
            action: 'TenantPlanPurchaseApprove', entityType: 'TenantPlanPurchase', entityId: 'purchase-1', actorId: 'admin-1',
            metadata: {
                tenantId: 'tenant-1', tenantName: 'หอพักสุขใจ', workSpaceId: 'ws-1', workSpaceNames: ['อาคาร A'],
                purchaseId: 'purchase-1', planId: 'Basic', amount: 100, decision: 'APPROVED',
            },
        });
    });

    it('re-throws the error and audits the failure', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('not pending'));
        const useCase = new TenantPlanPurchaseApproveUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({purchaseId: 'purchase-1', reviewerId: 'admin-1'})).rejects.toThrow('not pending');
        expect(info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
            action: 'TenantPlanPurchaseApprove', metadata: expect.objectContaining({status: 'FAIL'}),
        }));
    });

    it('Rule D: records the receipt number issued with the approval in the audit entry', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(result);
        const useCase = new TenantPlanPurchaseApproveUseCase(mockOrchestrator as any, mockLogger);

        await useCase.handle({purchaseId: 'purchase-1', reviewerId: 'admin-1'}, 'trace-1', {actorId: 'admin-1'});

        expect(info.mock.calls[0][1]).toMatchObject({
            after: {status: 'APPROVED', receiptNo: 'RC000007'},
            metadata: {receiptNo: 'RC000007'},
        });
    });
});
