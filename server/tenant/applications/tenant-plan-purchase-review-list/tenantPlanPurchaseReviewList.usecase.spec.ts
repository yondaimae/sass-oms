import {describe, it, expect, vi} from 'vitest';
import {TenantPlanPurchaseReviewListUseCase} from './tenantPlanPurchaseReviewList.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
// read สำเร็จ log ที่ debug (ไม่ลง AuditLog) — PII/URL ต้องไม่หลุดใน debug log ด้วย (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
const debug = vi.fn();
const mockLogger = {info, debug, error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('TenantPlanPurchaseReviewListUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({items: [{id: 'p-1', slipSignedUrl: 'https://signed/secret'}], total: 1});
        const useCase = new TenantPlanPurchaseReviewListUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle({status: 'PENDING', skip: 0, take: 20});
        expect(result.total).toBe(1);
    });

    it('never writes the signed slip URLs into the audit log', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({items: [{id: 'p-1', slipSignedUrl: 'https://signed/secret'}], total: 1});
        const useCase = new TenantPlanPurchaseReviewListUseCase(mockOrchestrator as any, mockLogger);
        await useCase.handle({status: 'PENDING', skip: 0, take: 20});
        expect(info).not.toHaveBeenCalled();
        expect(JSON.stringify(debug.mock.calls)).not.toContain('signed/secret');
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantPlanPurchaseReviewListUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({status: 'PENDING', skip: 0, take: 20})).rejects.toThrow('db error');
    });
});
