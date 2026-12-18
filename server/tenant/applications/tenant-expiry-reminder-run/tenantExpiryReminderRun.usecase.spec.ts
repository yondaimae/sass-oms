import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantExpiryReminderRunUseCase} from './tenantExpiryReminderRun.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const error = vi.fn();
const mockLogger = {info, error, warn: vi.fn(), debug: vi.fn()} as unknown as WinstonLogger;
const NOW = new Date('2026-10-10T02:00:00.000Z');

describe('TenantExpiryReminderRunUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('records one audit row per run with counts only', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({evaluated: 3, due: 2, claimed: 1});
        const useCase = new TenantExpiryReminderRunUseCase(mockOrchestrator as any, mockLogger);

        const result = await useCase.handle({now: NOW}, 'trace-1', {ip: 'system', userAgent: 'cron'});

        expect(result).toEqual({evaluated: 3, due: 2, claimed: 1});
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(NOW);
        expect(info).toHaveBeenCalledTimes(1);
        expect(info.mock.calls[0][1]).toMatchObject({
            action: 'TenantExpiryReminderRun', entityType: 'TenantExpiryReminder', ip: 'system', userAgent: 'cron',
            result: {evaluated: 3, due: 2, claimed: 1},
        });
    });

    it('re-throws error from orchestrator and records the failure', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new TenantExpiryReminderRunUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({now: NOW})).rejects.toThrow('db error');
        expect(info).toHaveBeenCalled(); // logAuditFail → AuditLog
        expect(error).toHaveBeenCalled();
    });
});
