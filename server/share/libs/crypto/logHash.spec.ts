import {describe, it, expect, beforeEach, afterEach} from 'vitest';
import {createHash, randomBytes} from 'crypto';
import {fingerprintSecretForLog, hashAttemptKey, hashEmailForLog, REDACTED} from './logHash';

// อีเมลห้ามลง log เป็น plaintext — ใช้ hash แบบมี key แทน ดู docs/fix/logger/pii-in-logs.md
describe('hashEmailForLog', () => {
    const original = process.env.PROFILE_PII_ENCRYPTION_KEY;
    beforeEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    });
    afterEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = original;
    });

    it('Rule B: gives the same hash for the same email regardless of case and spaces', () => {
        expect(hashEmailForLog('  Owner@Example.com ')).toBe(hashEmailForLog('owner@example.com'));
    });

    it('Rule B: gives different hashes for different emails', () => {
        expect(hashEmailForLog('a@example.com')).not.toBe(hashEmailForLog('b@example.com'));
    });

    it('Rule B: is keyed — not a plain SHA-256 of the email, and changes with the key', () => {
        const hash = hashEmailForLog('a@example.com');
        const plain = createHash('sha256').update('a@example.com').digest('hex');
        expect(hash).not.toContain(plain.slice(0, 16));

        process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
        expect(hashEmailForLog('a@example.com')).not.toBe(hash);
    });

    it('Rule B: does not contain the email and has a recognisable versioned shape', () => {
        const hash = hashEmailForLog('owner@example.com');
        expect(hash).toMatch(/^eh1:[0-9a-f]{16}$/);
        expect(hash).not.toContain('owner');
    });

    it('Rule D: returns a redacted marker instead of throwing when the key is missing or invalid', () => {
        delete process.env.PROFILE_PII_ENCRYPTION_KEY;
        expect(hashEmailForLog('a@example.com')).toBe('[redacted]');
        process.env.PROFILE_PII_ENCRYPTION_KEY = 'too-short';
        expect(hashEmailForLog('a@example.com')).toBe('[redacted]');
    });
});

// F6 — ค่าลับ (เช่น token ยืนยันอีเมล) ลง log ได้แค่ fingerprint แบบมี key ดู docs/fix/security/session-cookie-axios-token-log.md
describe('fingerprintSecretForLog', () => {
    const original = process.env.PROFILE_PII_ENCRYPTION_KEY;
    beforeEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    });
    afterEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = original;
    });

    it('Rule E: gives a short versioned fingerprint that never contains the secret', () => {
        const secret = 'pkce_0123456789abcdef0123456789abcdef';
        const ref = fingerprintSecretForLog(secret);
        expect(ref).toMatch(/^sr1:[0-9a-f]{12}$/);
        expect(ref).not.toContain(secret.slice(5, 17));
    });

    it('Rule E: the same secret gives the same fingerprint, a different secret another', () => {
        expect(fingerprintSecretForLog('link-a')).toBe(fingerprintSecretForLog('link-a'));
        expect(fingerprintSecretForLog('link-a')).not.toBe(fingerprintSecretForLog('link-b'));
    });

    it('Rule E: is keyed — not a plain hash, and differs from the email hash of the same value', () => {
        const plain = createHash('sha256').update('link-a').digest('hex').slice(0, 12);
        expect(fingerprintSecretForLog('link-a')).not.toBe(`sr1:${plain}`);
        expect(fingerprintSecretForLog('link-a').slice(4)).not.toBe(hashEmailForLog('link-a').slice(4, 16));
    });

    it('returns [redacted] instead of throwing when the key is missing', () => {
        delete process.env.PROFILE_PII_ENCRYPTION_KEY;
        expect(fingerprintSecretForLog('link-a')).toBe(REDACTED);
    });
});

// F5 — key ของตาราง AuthAttempt/PasswordResetAttempt เก็บเป็น HMAC แทนอีเมล/IP ดู docs/fix/security/encrypt-remaining-pii-f5.md
describe('hashAttemptKey', () => {
    const original = process.env.PROFILE_PII_ENCRYPTION_KEY;
    beforeEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    });
    afterEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = original;
    });

    it('Rule F: gives a full-length versioned hash that fits the attempt columns and hides the value', () => {
        const hash = hashAttemptKey('email+ip:owner@example.com|203.0.113.7');
        expect(hash).toMatch(/^ak1:[0-9a-f]{64}$/);
        expect(hash.length).toBeLessThanOrEqual(255);
        expect(hash).not.toContain('owner');
        expect(hash).not.toContain('203.0.113.7');
    });

    it('Rule F: is deterministic so equality lookups still work, and different values differ', () => {
        expect(hashAttemptKey('ip:203.0.113.7')).toBe(hashAttemptKey('ip:203.0.113.7'));
        expect(hashAttemptKey('ip:203.0.113.7')).not.toBe(hashAttemptKey('ip:203.0.113.8'));
    });

    it('is keyed and separate from the log email hash', () => {
        const plain = createHash('sha256').update('email:a@example.com').digest('hex');
        expect(hashAttemptKey('email:a@example.com')).not.toBe(`ak1:${plain}`);
        expect(hashAttemptKey('a@example.com').slice(4, 20)).not.toBe(hashEmailForLog('a@example.com').slice(4));
    });

    it('throws instead of silently storing an unkeyed value when the key is unusable', () => {
        delete process.env.PROFILE_PII_ENCRYPTION_KEY;
        expect(() => hashAttemptKey('ip:203.0.113.7')).toThrow();
    });
});
