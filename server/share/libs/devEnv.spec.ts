import {describe, it, expect, afterEach, vi} from 'vitest';
import {isBillingCycleLockBypassed} from './devEnv';

describe('isBillingCycleLockBypassed', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('returns true when NODE_ENV is development', () => {
        vi.stubEnv('NODE_ENV', 'development');
        expect(isBillingCycleLockBypassed()).toBe(true);
    });

    it('returns false when NODE_ENV is production', () => {
        vi.stubEnv('NODE_ENV', 'production');
        expect(isBillingCycleLockBypassed()).toBe(false);
    });

    it('returns false when NODE_ENV is test', () => {
        vi.stubEnv('NODE_ENV', 'test');
        expect(isBillingCycleLockBypassed()).toBe(false);
    });
});
