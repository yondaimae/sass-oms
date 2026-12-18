import {describe, it, expect, vi} from 'vitest';
import {BillingCycleAuditReportUseCase} from './billingCycleAuditReport.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';
import {BillingCycleAuditReportCommand} from '@/server/billing/applications/dto/billingCycleAuditReport.dto';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

const COMMAND: BillingCycleAuditReportCommand = {workSpaceId: 'ws-1', month: 7, year: 2026};

describe('BillingCycleAuditReportUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        const response = {cycle: null, events: []};
        mockOrchestrator.execute.mockResolvedValueOnce(response);
        const useCase = new BillingCycleAuditReportUseCase(mockOrchestrator as any, mockLogger);

        const result = await useCase.handle(COMMAND);

        expect(result).toBe(response);
    });

    it('re-throws and logs when the orchestrator fails', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new BillingCycleAuditReportUseCase(mockOrchestrator as any, mockLogger);

        await expect(useCase.handle(COMMAND)).rejects.toThrow('db error');
        expect(mockLogger.error).toHaveBeenCalled();
    });
});
