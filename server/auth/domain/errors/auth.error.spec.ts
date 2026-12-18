import {describe, it, expect} from 'vitest';
import {mapErrorToResponse} from '@/server/share/libs/error-mapper';
import {NoWorkspaceMembershipError, TooManyAuthAttemptsError} from './auth.error';
import {MessageKeyMap} from '@/messages';

// ย้ายมาจาก server/share/libs/error-mapper.spec.ts — share import auth ไม่ได้ (docs/fix/architecture/ddd-boundaries-lint-gaps.md)
describe('mapErrorToResponse with auth errors', () => {
    it('maps TooManyAuthAttemptsError to a 429 response with its i18n code and the traceId', () => {
        const res = mapErrorToResponse(new TooManyAuthAttemptsError(), 'trace-1');
        expect(res).toMatchObject({
            success: false,
            code: 'error.auth.tooManyAttempts',
            statusCode: 429,
            traceId: 'trace-1',
        });
    });

    // docs/fix/auth/removed-member-signin.md
    it('maps NoWorkspaceMembershipError to a 403 response with its i18n code', () => {
        const res = mapErrorToResponse(new NoWorkspaceMembershipError(), 'trace-1');
        expect(res).toMatchObject({success: false, code: 'error.auth.noWorkspaceMembership', statusCode: 403, traceId: 'trace-1'});
    });

    it('has a message key for NoWorkspaceMembershipError', () => {
        expect(MessageKeyMap.error.noWorkspaceMembership).toBe('error.auth.noWorkspaceMembership');
    });
});
