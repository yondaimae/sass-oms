import {describe, it, expect, vi, beforeEach} from 'vitest';
import {LogRetentionRunUseCase} from './logRetentionRun.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const error = vi.fn();
const mockLogger = {info, error, warn: vi.fn(), debug: vi.fn()} as unknown as WinstonLogger;
const NOW = new Date('2026-10-05T20:00:00.000Z');
const RESULT = {auditLog: {deleted: 120, more: false}, errorLog: {deleted: 3, more: false}};

// B6 — docs/feature/logger/b6-data-retention.md
describe('LogRetentionRunUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('records one audit row per run with the counts it deleted', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(RESULT);
        const result = await new LogRetentionRunUseCase(mockOrchestrator as any, mockLogger)
            .handle({now: NOW}, 'trace-1', {ip: 'system', userAgent: 'cron'});

        expect(result).toEqual(RESULT);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(NOW);
        expect(info).toHaveBeenCalledTimes(1);
        expect(info.mock.calls[0][1]).toMatchObject({
            action: 'LogRetentionRun', domain: 'logger', entityType: 'AuditLog', ip: 'system', userAgent: 'cron', result: RESULT,
        });
    });

    it('re-throws error from orchestrator and records the failure', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        await expect(new LogRetentionRunUseCase(mockOrchestrator as any, mockLogger).handle({now: NOW})).rejects.toThrow('db error');
        expect(info).toHaveBeenCalled();
        expect(error).toHaveBeenCalled();
    });
});
