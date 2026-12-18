import {describe, it, expect} from 'vitest';
import {AuthRateLimitPolicy} from './authRateLimit.service';

describe('AuthRateLimitPolicy', () => {
    const policy = new AuthRateLimitPolicy();

    describe('key normalization', () => {
        it('shares one counter for A@x.com and " a@x.com " (email is trimmed and lower-cased)', () => {
            const a = policy.signUpLimits({email: 'A@X.com', ip: '1.1.1.1'});
            const b = policy.signUpLimits({email: ' a@x.com ', ip: '1.1.1.1'});
            expect(a).toEqual(b);
        });

        it('trims the ip so " 1.1.1.1" and "1.1.1.1" share one counter', () => {
            const a = policy.signInLimits({email: 'a@x.com', ip: ' 1.1.1.1'});
            const b = policy.signInLimits({email: 'a@x.com', ip: '1.1.1.1'});
            expect(a).toEqual(b);
        });
    });

    describe('sign-up limits (Rule A, B, C)', () => {
        const limits = policy.signUpLimits({email: 'a@x.com', ip: '1.1.1.1'});

        it('Rule A: allows 5 sign-up attempts per hour per IP', () => {
            expect(limits).toContainEqual({scope: 'SIGN_UP', key: 'ip:1.1.1.1', max: 5, windowMinutes: 60});
        });

        it('Rule B: allows 3 sign-up attempts per hour per email', () => {
            expect(limits).toContainEqual({scope: 'SIGN_UP', key: 'email:a@x.com', max: 3, windowMinutes: 60});
        });

        it('Rule C: allows 3 successful trials per 24h per IP', () => {
            expect(limits).toContainEqual({scope: 'SIGN_UP_SUCCESS', key: 'ip:1.1.1.1', max: 3, windowMinutes: 24 * 60});
        });

        it('Rule J: keeps the per-email limit and drops IP limits when the IP is unknown', () => {
            const noIp = policy.signUpLimits({email: 'a@x.com', ip: undefined});
            expect(noIp).toEqual([{scope: 'SIGN_UP', key: 'email:a@x.com', max: 3, windowMinutes: 60}]);
        });

        it('records attempts only for the SIGN_UP scope, never SIGN_UP_SUCCESS', () => {
            const keys = policy.signUpAttemptKeys({email: 'a@x.com', ip: '1.1.1.1'});
            expect(keys).toEqual([
                {scope: 'SIGN_UP', key: 'ip:1.1.1.1'},
                {scope: 'SIGN_UP', key: 'email:a@x.com'},
            ]);
        });

        it('records a successful trial against the IP only, and nothing when the IP is unknown', () => {
            expect(policy.signUpSuccessKeys({ip: '1.1.1.1'})).toEqual([{scope: 'SIGN_UP_SUCCESS', key: 'ip:1.1.1.1'}]);
            expect(policy.signUpSuccessKeys({ip: undefined})).toEqual([]);
        });
    });

    // S3 — docs/fix/security/audit-small-items.md
    describe('password-change limit', () => {
        it('Rule A: allows 5 wrong current passwords per 15 minutes per account', () => {
            expect(policy.passwordChangeLimit(' A@X.com ')).toEqual({
                scope: 'PASSWORD_CHANGE_FAIL', key: 'email:a@x.com', max: 5, windowMinutes: 15,
            });
        });
    });

    describe('sign-in limits (Rule D, E)', () => {
        it('Rule D: allows 5 failures per 15 minutes per (email + IP) pair', () => {
            const limits = policy.signInLimits({email: 'a@x.com', ip: '1.1.1.1'});
            expect(limits).toContainEqual({
                scope: 'SIGN_IN_FAIL', key: 'email+ip:a@x.com|1.1.1.1', max: 5, windowMinutes: 15,
            });
        });

        it('Rule E: allows 20 failures per 15 minutes per IP', () => {
            const limits = policy.signInLimits({email: 'a@x.com', ip: '1.1.1.1'});
            expect(limits).toContainEqual({scope: 'SIGN_IN_FAIL', key: 'ip:1.1.1.1', max: 20, windowMinutes: 15});
        });

        it('never keys the tight limit on the email alone when the IP is known (no lockout-DoS on the victim)', () => {
            const limits = policy.signInLimits({email: 'a@x.com', ip: '1.1.1.1'});
            expect(limits.some(l => l.key === 'email:a@x.com')).toBe(false);
        });

        it('Rule J: falls back to a per-email key when the IP is unknown', () => {
            const limits = policy.signInLimits({email: 'a@x.com', ip: undefined});
            expect(limits).toEqual([{scope: 'SIGN_IN_FAIL', key: 'email:a@x.com', max: 5, windowMinutes: 15}]);
        });

        it('Rule G: the key cleared on success is the (email + IP) pair only, never the IP counter', () => {
            expect(policy.signInClearKey({email: 'a@x.com', ip: '1.1.1.1'}))
                .toEqual({scope: 'SIGN_IN_FAIL', key: 'email+ip:a@x.com|1.1.1.1'});
        });

        it('Rule G: clears the per-email fallback key when the IP is unknown', () => {
            expect(policy.signInClearKey({email: 'a@x.com', ip: undefined}))
                .toEqual({scope: 'SIGN_IN_FAIL', key: 'email:a@x.com'});
        });
    });

    describe('isExceeded', () => {
        const limits = [
            {scope: 'SIGN_IN_FAIL' as const, key: 'a', max: 5, windowMinutes: 15},
            {scope: 'SIGN_IN_FAIL' as const, key: 'b', max: 20, windowMinutes: 15},
        ];

        it('is false while every counter is below its max', () => {
            expect(policy.isExceeded(limits, [4, 19])).toBe(false);
        });

        it('is true as soon as any counter reaches its max', () => {
            expect(policy.isExceeded(limits, [5, 0])).toBe(true);
            expect(policy.isExceeded(limits, [0, 20])).toBe(true);
        });
    });
});
