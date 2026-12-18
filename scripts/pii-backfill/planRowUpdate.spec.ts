import {describe, it, expect, beforeEach, afterEach} from 'vitest';
import {randomBytes} from 'crypto';
import {decryptPII, encryptPII, isEncryptedPII} from '@/server/share/libs/crypto/piiCipher';
import {hashAttemptKey, REDACTED} from '@/server/share/libs/crypto/logHash';
import {
    countPlaintextFields,
    hasUnredactedLogValue,
    planAttemptKey,
    planEncryptFields,
    planResetAttemptEmail,
    redactLogJson,
    verificationExitCode,
} from './planRowUpdate';

// F5 Rule H — backfill รันซ้ำได้ ข้ามค่าที่ย้ายแล้ว ดู docs/fix/security/encrypt-remaining-pii-f5.md
const originalKey = process.env.PROFILE_PII_ENCRYPTION_KEY;

describe('PII backfill planner', () => {
    beforeEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    });
    afterEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = originalKey;
    });

    describe('planEncryptFields', () => {
        it('Rule H: encrypts only plaintext fields and skips v1/v2 values, nulls and empty strings', () => {
            const already = encryptPII('0811111111');
            const plan = planEncryptFields(
                {accountName: 'Somchai', accountNumber: '111-2-33333-4', promptPayId: already, qrPayload: null, bankName: 'KBank', label: ''},
                ['accountName', 'accountNumber', 'promptPayId', 'qrPayload', 'label'],
            );
            expect(Object.keys(plan ?? {}).sort()).toEqual(['accountName', 'accountNumber']);
            expect(isEncryptedPII(plan!.accountName)).toBe(true);
            expect(decryptPII(plan!.accountNumber)).toBe('111-2-33333-4');
        });

        it('Rule H: plans zero changes for a row already migrated', () => {
            expect(planEncryptFields({address: encryptPII('99 Soi 3'), phone: null}, ['address', 'phone'])).toBeNull();
        });

        it('counts the plaintext fields left for the verification pass', () => {
            expect(countPlaintextFields({address: '99', mobile: encryptPII('08'), phone: null}, ['address', 'mobile', 'phone']))
                .toEqual({address: 1, mobile: 0, phone: 0});
        });
    });

    describe('attempt keys', () => {
        it('Rule H: hashes only attempt keys without the ak1 prefix, the same way the repository does', () => {
            expect(planAttemptKey('email+ip:a@example.com|203.0.113.7')).toBe(hashAttemptKey('email+ip:a@example.com|203.0.113.7'));
            expect(planAttemptKey(hashAttemptKey('ip:203.0.113.7'))).toBeNull();
        });

        it('Rule H: hashes a password reset email normalised like the repository', () => {
            expect(planResetAttemptEmail(' Owner@Example.com')).toBe(hashAttemptKey('email:owner@example.com'));
            expect(planResetAttemptEmail(hashAttemptKey('email:owner@example.com'))).toBeNull();
        });
    });

    describe('log JSON scrub', () => {
        it('Rule H: redacts payment and address keys inside audit JSON at any depth and reports a change', () => {
            const {value, changed} = redactLogJson({
                command: {accountNumber: '111-2-33333-4', label: 'Owner'},
                after: [{qrPayload: '000201', address: '99 Soi 3', mobile: '089123****', ipAddress: '203.0.113.7'}],
            });
            expect(changed).toBe(true);
            expect(value).toEqual({
                command: {accountNumber: REDACTED, label: 'Owner'},
                after: [{qrPayload: REDACTED, address: REDACTED, mobile: REDACTED, ipAddress: '203.0.113.7'}],
            });
        });

        it('Rule H: reports no change for JSON that is already scrubbed or has nothing to scrub', () => {
            expect(redactLogJson({accountNumber: REDACTED, address: null, name: 'A101'}).changed).toBe(false);
            expect(redactLogJson(null).changed).toBe(false);
            expect(redactLogJson('plain string').changed).toBe(false);
        });

        it('detects rows that still carry an unredacted value', () => {
            expect(hasUnredactedLogValue({a: {promptPayId: '08'}})).toBe(true);
            expect(hasUnredactedLogValue({a: {promptPayId: REDACTED}})).toBe(false);
        });
    });

    // docs/feature/ops/data-script-runner.md Rule E — dry-run ซ้ำหลัง apply
    describe('verificationExitCode', () => {
        it('exits non-zero on --expect-none when any plaintext remains', () => {
            expect(verificationExitCode({dryRun: true, expectNone: true, remaining: 1})).toBe(1);
            expect(verificationExitCode({dryRun: true, expectNone: true, remaining: 0})).toBe(0);
        });

        it('keeps a plain dry-run successful even with work left, and fails a real run that left plaintext', () => {
            expect(verificationExitCode({dryRun: true, expectNone: false, remaining: 5})).toBe(0);
            expect(verificationExitCode({dryRun: false, expectNone: false, remaining: 1})).toBe(1);
            expect(verificationExitCode({dryRun: false, expectNone: false, remaining: 0})).toBe(0);
        });
    });
});
