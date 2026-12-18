import {describe, it, expect} from 'vitest';
import {AUTH_ATTEMPT_RETENTION_HOURS, RESET_TOKEN_GRACE_HOURS} from './authRetention.policy';
import {LONGEST_RATE_LIMIT_WINDOW_MINUTES} from './authRateLimit.service';
import {RESET_ATTEMPT_WINDOW_MINUTES} from '@/server/auth/applications/forgot-password/forgotPassword.orchestrator';

// B6 — docs/feature/logger/b6-data-retention.md
describe('auth retention policy', () => {
    it('Rule C: keeps attempts longer than the longest rate-limit window', () => {
        expect(AUTH_ATTEMPT_RETENTION_HOURS * 60).toBeGreaterThan(LONGEST_RATE_LIMIT_WINDOW_MINUTES);
        expect(AUTH_ATTEMPT_RETENTION_HOURS * 60).toBeGreaterThan(RESET_ATTEMPT_WINDOW_MINUTES);
    });

    it('Rule G: does not keep emails of attempts much past their purpose (48 hours)', () => {
        expect(AUTH_ATTEMPT_RETENTION_HOURS).toBe(48);
    });

    it('keeps expired reset tokens for one more day before deleting them', () => {
        expect(RESET_TOKEN_GRACE_HOURS).toBe(24);
    });
});
