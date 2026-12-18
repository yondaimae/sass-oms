import {describe, it, expect, vi, beforeEach} from 'vitest';
import {LogRetentionRunOrchestrator} from './logRetentionRun.orchestrator';
import {ILogRetentionRepository} from '@/server/logger/domain/repositories/logRetention.repository';
import {
    AUDIT_LOG_RETENTION_DAYS,
    cutoffOf,
    ERROR_LOG_RETENTION_DAYS,
    RETENTION_BATCH_SIZE,
    RETENTION_MAX_BATCHES,
} from '@/server/logger/domain/services/logRetention.policy';

// B6 — docs/feature/logger/b6-data-retention.md
const NOW = new Date('2026-10-05T20:00:00.000Z');

describe('LogRetentionRunOrchestrator', () => {
    let repo: ILogRetentionRepository;

    beforeEach(() => {
        repo = {deleteAuditLogsBatch: vi.fn().mockResolvedValue(0), deleteErrorLogsBatch: vi.fn().mockResolvedValue(0)};
    });

    it('Rule A/B: uses 365 days for audit logs and 90 days for error logs', async () => {
        await new LogRetentionRunOrchestrator(repo).execute(NOW);
        expect(repo.deleteAuditLogsBatch).toHaveBeenCalledWith(cutoffOf(NOW, AUDIT_LOG_RETENTION_DAYS), RETENTION_BATCH_SIZE);
        expect(repo.deleteErrorLogsBatch).toHaveBeenCalledWith(cutoffOf(NOW, ERROR_LOG_RETENTION_DAYS), RETENTION_BATCH_SIZE);
    });

    it('Rule E: repeats batches until a batch comes back short', async () => {
        vi.mocked(repo.deleteAuditLogsBatch)
            .mockResolvedValueOnce(RETENTION_BATCH_SIZE)
            .mockResolvedValueOnce(RETENTION_BATCH_SIZE)
            .mockResolvedValueOnce(12);
        const result = await new LogRetentionRunOrchestrator(repo).execute(NOW);
        expect(repo.deleteAuditLogsBatch).toHaveBeenCalledTimes(3);
        expect(result.auditLog).toEqual({deleted: 2 * RETENTION_BATCH_SIZE + 12, more: false});
    });

    it('Rule E: stops after the max batches and reports that more remain', async () => {
        vi.mocked(repo.deleteErrorLogsBatch).mockResolvedValue(RETENTION_BATCH_SIZE);
        const result = await new LogRetentionRunOrchestrator(repo).execute(NOW);
        expect(repo.deleteErrorLogsBatch).toHaveBeenCalledTimes(RETENTION_MAX_BATCHES);
        expect(result.errorLog).toEqual({deleted: RETENTION_MAX_BATCHES * RETENTION_BATCH_SIZE, more: true});
    });

    it('returns zero for both tables when nothing is old enough', async () => {
        expect(await new LogRetentionRunOrchestrator(repo).execute(NOW)).toEqual({
            auditLog: {deleted: 0, more: false},
            errorLog: {deleted: 0, more: false},
        });
    });
});
