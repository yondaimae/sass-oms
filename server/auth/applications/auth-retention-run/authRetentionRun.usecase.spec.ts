import {describe, it, expect, vi, beforeEach} from 'vitest';
import {AuthRetentionRunUseCase} from './authRetentionRun.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const error = vi.fn();
const mockLogger = {info, error, warn: vi.fn(), debug: vi.fn()} as unknown as WinstonLogger;
const NOW = new Date('2026-10-05T20:00:00.000Z');
const RESULT = {authAttempt: 7, passwordResetAttempt: 2, passwordResetToken: 1};

// B6 — docs/feature/logger/b6-data-retention.md
describe('AuthRetentionRunUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('records one audit row per run with the counts it deleted', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(RESULT);
        const result = await new AuthRetentionRunUseCase(mockOrchestrator as any, mockLogger)
            .handle({now: NOW}, 'trace-1', {ip: 'system', userAgent: 'cron'});

        expect(result).toEqual(RESULT);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(NOW);
        expect(info).toHaveBeenCalledTimes(1);
        expect(info.mock.calls[0][1]).toMatchObject({
            action: 'AuthRetentionRun', domain: 'auth', entityType: 'AuthAttempt', ip: 'system', userAgent: 'cron', result: RESULT,
        });
    });

    it('re-throws error from orchestrator and records the failure', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        await expect(new AuthRetentionRunUseCase(mockOrchestrator as any, mockLogger).handle({now: NOW})).rejects.toThrow('db error');
        expect(info).toHaveBeenCalled();
        expect(error).toHaveBeenCalled();
    });
});
