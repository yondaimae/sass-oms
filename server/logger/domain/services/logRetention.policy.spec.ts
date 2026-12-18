import {describe, it, expect} from 'vitest';
import {AUDIT_LOG_RETENTION_DAYS, cutoffOf, ERROR_LOG_RETENTION_DAYS} from './logRetention.policy';

// B6 — docs/feature/logger/b6-data-retention.md
describe('log retention policy', () => {
    it('Rule F: keeps audit logs for at least 90 days (Computer Crime Act s.26 traffic data floor)', () => {
        expect(AUDIT_LOG_RETENTION_DAYS).toBeGreaterThanOrEqual(90);
    });

    it('keeps audit logs for a year and error logs for 90 days', () => {
        expect(AUDIT_LOG_RETENTION_DAYS).toBe(365);
        expect(ERROR_LOG_RETENTION_DAYS).toBe(90);
    });

    it('computes the cutoff as exactly N days before now', () => {
        const now = new Date('2026-10-05T20:00:00.000Z');
        expect(cutoffOf(now, 90)).toEqual(new Date('2026-07-07T20:00:00.000Z'));
    });
});
