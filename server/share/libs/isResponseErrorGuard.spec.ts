import {describe, it, expect} from 'vitest';
import {isResponseError} from './isResponseErrorGuard';

describe('isResponseError', () => {
    it('returns false for undefined (void success returned by a mutation action with no explicit return)', () => {
        expect(isResponseError(undefined)).toBe(false);
    });

    it('returns false for null', () => {
        expect(isResponseError(null)).toBe(false);
    });

    it('returns false when success is true', () => {
        expect(isResponseError({success: true})).toBe(false);
    });

    it('returns false when success is not present on the response (data-returning action)', () => {
        expect(isResponseError({id: 'room-1', name: 'A101'})).toBe(false);
    });

    it('returns true when success is false', () => {
        expect(isResponseError({
            success: false,
            code: 'VALIDATION_ERROR',
            statusCode: 400,
            message: 'error',
        })).toBe(true);
    });
});
