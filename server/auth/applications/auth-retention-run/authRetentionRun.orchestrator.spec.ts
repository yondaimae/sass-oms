import {describe, it, expect, vi} from 'vitest';
import {AuthRetentionRunOrchestrator} from './authRetentionRun.orchestrator';
import {AUTH_ATTEMPT_RETENTION_HOURS, RESET_TOKEN_GRACE_HOURS} from '@/server/auth/domain/services/authRetention.policy';

// B6 — docs/feature/logger/b6-data-retention.md
const NOW = new Date('2026-10-05T20:15:00.000Z');
const hoursBefore = (h: number) => new Date(NOW.getTime() - h * 60 * 60 * 1000);

describe('AuthRetentionRunOrchestrator', () => {
    it('deletes attempts older than 48 hours and tokens expired more than a day ago, and reports the counts', async () => {
        const authAttempts = {deleteOlderThan: vi.fn().mockResolvedValue(7)};
        const resetAttempts = {deleteOlderThan: vi.fn().mockResolvedValue(2)};
        const resetTokens = {deleteExpiredBefore: vi.fn().mockResolvedValue(1)};

        const result = await new AuthRetentionRunOrchestrator(authAttempts, resetAttempts, resetTokens).execute(NOW);

        expect(authAttempts.deleteOlderThan).toHaveBeenCalledWith(hoursBefore(AUTH_ATTEMPT_RETENTION_HOURS));
        expect(resetAttempts.deleteOlderThan).toHaveBeenCalledWith(hoursBefore(AUTH_ATTEMPT_RETENTION_HOURS));
        expect(resetTokens.deleteExpiredBefore).toHaveBeenCalledWith(hoursBefore(RESET_TOKEN_GRACE_HOURS));
        expect(result).toEqual({authAttempt: 7, passwordResetAttempt: 2, passwordResetToken: 1});
    });
});
