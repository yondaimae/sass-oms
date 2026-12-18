import {describe, expect, it} from 'vitest';
import {buildErrorMeta} from './errorMeta';
import {MemberShipNotFound, NoWorkspaceMembershipError, NotSignedInError} from '@/server/auth/domain/errors/auth.error';

// อีเมลสรุป error แยก "ที่คาดไว้แล้ว" ด้วย isExpected — ดู docs/fix/logger/digest-noise-not-signed-in-and-e2e-payment.md
describe('buildErrorMeta', () => {
    it('Rule C: classifies not-signed-in as expected', () => {
        expect(buildErrorMeta(new NotSignedInError())).toMatchObject({isExpected: true, code: 'error.auth.notSignedIn', type: 'domain'});
    });

    // docs/fix/auth/removed-member-signin.md — ผู้ใช้ที่ถูกลบออกจากหอพักเป็นสถานการณ์ปกติ ไม่ใช่ bug
    it('Rule C: classifies a missing membership as expected', () => {
        expect(buildErrorMeta(new MemberShipNotFound())).toMatchObject({isExpected: true, code: 'error.auth.memberShipNotFound', type: 'domain'});
    });

    it('Rule C: classifies a sign-in without any workspace as expected', () => {
        expect(buildErrorMeta(new NoWorkspaceMembershipError())).toMatchObject({isExpected: true, code: 'error.auth.noWorkspaceMembership', type: 'domain'});
    });

    it('classifies a plain Error as unexpected', () => {
        expect(buildErrorMeta(new Error('Profile not found'))).toMatchObject({isExpected: false, type: 'unexpected'});
    });
});
