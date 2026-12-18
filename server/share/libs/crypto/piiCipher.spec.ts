import {describe, it, expect, beforeEach, afterEach} from 'vitest';
import {createCipheriv, createDecipheriv, createHmac, randomBytes} from 'crypto';
import {encryptPII, decryptPII, isEncryptedPII} from './piiCipher';
import {hashAttemptKey, hashEmailForLog} from './logHash';
import {
    PiiCiphertextInvalidError,
    PiiDecryptionFailedError,
    PiiEncryptionKeyInvalidError,
    PiiEncryptionKeyMissingError,
    PiiEncryptionKeyUnknownError,
} from '@/server/share/domain/errors/domain.error';

// ดู docs/feature/users/encrypt-sensitive-profile-data.md (v1) และ docs/fix/security/encrypt-remaining-pii-f5.md (v2 + key ring)
const ENV_KEYS = ['PROFILE_PII_ENCRYPTION_KEY', 'PII_ENCRYPTION_KEYS', 'PII_ENCRYPTION_KEY_ID'] as const;
const original = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const newKey = () => randomBytes(32).toString('base64');

// รูปแบบเดิมก่อน F5 (Profile ที่เข้ารหัสไว้แล้ว) — สร้างตรงนี้แทนการเรียกโค้ดเก่า
const encryptV1 = (plain: string, keyB64: string) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(keyB64, 'base64'), iv);
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
};

const canDecryptWith = (cipherText: string, key: Buffer) => {
    const [, , iv, tag, data] = cipherText.split('.');
    try {
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
        decipher.setAuthTag(Buffer.from(tag, 'base64'));
        Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]);
        return true;
    } catch {
        return false;
    }
};

describe('piiCipher', () => {
    let rootKey: string;

    beforeEach(() => {
        rootKey = newKey();
        process.env.PROFILE_PII_ENCRYPTION_KEY = rootKey;
        delete process.env.PII_ENCRYPTION_KEYS;
        delete process.env.PII_ENCRYPTION_KEY_ID;
    });
    afterEach(() => {
        for (const k of ENV_KEYS) {
            if (original[k] === undefined) delete process.env[k];
            else process.env[k] = original[k];
        }
    });

    describe('Rule A — encrypts with a key id', () => {
        it('encrypts as v2 tagged with the current key id and round-trips', () => {
            const cipherText = encryptPII('Somchai');
            expect(cipherText.startsWith('v2.k1.')).toBe(true);
            expect(cipherText).not.toContain('Somchai');
            expect(decryptPII(cipherText)).toBe('Somchai');
        });

        it('uses a fresh IV so the same value encrypts differently each time', () => {
            expect(encryptPII('Somchai')).not.toBe(encryptPII('Somchai'));
        });

        it('round-trips Thai text and an empty string', () => {
            expect(decryptPII(encryptPII('123/4 ถนนสุขุมวิท'))).toBe('123/4 ถนนสุขุมวิท');
            expect(decryptPII(encryptPII(''))).toBe('');
        });
    });

    describe('Rule B — existing Profile ciphertext stays readable', () => {
        it('decrypts a v1 ciphertext produced by the previous format', () => {
            const legacy = encryptV1('Somchai', rootKey);
            expect(isEncryptedPII(legacy)).toBe(true);
            expect(decryptPII(legacy)).toBe('Somchai');
        });

        it('still decrypts v1 after the current encryption key changes', () => {
            const legacy = encryptV1('Somchai', rootKey);
            process.env.PII_ENCRYPTION_KEYS = `k2:${newKey()}`;
            process.env.PII_ENCRYPTION_KEY_ID = 'k2';
            expect(decryptPII(legacy)).toBe('Somchai');
        });
    });

    describe('Rule C — key ring', () => {
        it('encrypts with the current key id and decrypts values written with an older key', () => {
            const underK1 = encryptPII('Somchai');
            process.env.PII_ENCRYPTION_KEYS = `k2:${newKey()},k3:${newKey()}`;
            process.env.PII_ENCRYPTION_KEY_ID = 'k3';
            const underK3 = encryptPII('Somsri');
            expect(underK3.startsWith('v2.k3.')).toBe(true);
            expect(decryptPII(underK1)).toBe('Somchai');
            expect(decryptPII(underK3)).toBe('Somsri');
        });

        it('fails with an unknown-key error that never contains a key value', () => {
            const k2 = newKey();
            process.env.PII_ENCRYPTION_KEYS = `k2:${k2}`;
            process.env.PII_ENCRYPTION_KEY_ID = 'k2';
            const cipherText = encryptPII('Somchai');
            delete process.env.PII_ENCRYPTION_KEYS;
            delete process.env.PII_ENCRYPTION_KEY_ID;
            try {
                decryptPII(cipherText);
                expect.unreachable();
            } catch (error) {
                expect(error).toBeInstanceOf(PiiEncryptionKeyUnknownError);
                const printed = `${(error as Error).message} ${(error as Error).stack}`;
                expect(printed).not.toContain(k2);
                expect(printed).not.toContain(rootKey);
            }
        });

        it('fails when the current key id is not in the ring', () => {
            process.env.PII_ENCRYPTION_KEY_ID = 'k9';
            expect(() => encryptPII('Somchai')).toThrow(PiiEncryptionKeyUnknownError);
        });

        it('rejects a malformed ring entry or an attempt to redefine k1', () => {
            process.env.PII_ENCRYPTION_KEYS = 'k2:too-short';
            expect(() => encryptPII('Somchai')).toThrow(PiiEncryptionKeyInvalidError);
            process.env.PII_ENCRYPTION_KEYS = `k1:${newKey()}`;
            expect(() => encryptPII('Somchai')).toThrow(PiiEncryptionKeyInvalidError);
        });

        it('fails when the ciphertext was tampered with or the key id swapped', () => {
            process.env.PII_ENCRYPTION_KEYS = `k2:${newKey()}`;
            const cipherText = encryptPII('Somchai');
            const [version, keyId, iv, tag] = cipherText.split('.');
            const tampered = [version, keyId, iv, tag, Buffer.from('tampered-data').toString('base64')].join('.');
            expect(() => decryptPII(tampered)).toThrow(PiiDecryptionFailedError);
            expect(() => decryptPII(cipherText.replace('v2.k1.', 'v2.k2.'))).toThrow(PiiDecryptionFailedError);
        });

        it('fails when decrypting with a different root key than the one used to encrypt', () => {
            const cipherText = encryptPII('Somchai');
            process.env.PROFILE_PII_ENCRYPTION_KEY = newKey();
            expect(() => decryptPII(cipherText)).toThrow(PiiDecryptionFailedError);
        });
    });

    describe('Rule D — encryption keys are separate from hash keys', () => {
        it('does not use the raw root key or a hash subkey as the v2 encryption key', () => {
            const cipherText = encryptPII('Somchai');
            const raw = Buffer.from(rootKey, 'base64');
            expect(canDecryptWith(cipherText, raw)).toBe(false);
            for (const purpose of ['log-email-hash:v1', 'log-secret-ref:v1', 'trial-claim:v1', 'auth-attempt-key:v1']) {
                expect(canDecryptWith(cipherText, createHmac('sha256', raw).update(purpose).digest())).toBe(false);
            }
        });

        it('keeps email and attempt hashes unchanged when the encryption key rotates', () => {
            const emailHash = hashEmailForLog('owner@example.com');
            const attemptHash = hashAttemptKey('email:owner@example.com');
            process.env.PII_ENCRYPTION_KEYS = `k2:${newKey()}`;
            process.env.PII_ENCRYPTION_KEY_ID = 'k2';
            expect(encryptPII('x').startsWith('v2.k2.')).toBe(true);
            expect(hashEmailForLog('owner@example.com')).toBe(emailHash);
            expect(hashAttemptKey('email:owner@example.com')).toBe(attemptHash);
        });
    });

    describe('format detection', () => {
        it('recognises v1 and v2 ciphertext but not plaintext that merely starts with a version', () => {
            expect(isEncryptedPII(encryptPII('Somchai'))).toBe(true);
            expect(isEncryptedPII(encryptV1('Somchai', rootKey))).toBe(true);
            expect(isEncryptedPII('Somchai')).toBe(false);
            expect(isEncryptedPII('v2.k1.not.real')).toBe(false);
            expect(isEncryptedPII('v1. Soi 3')).toBe(false);
            expect(isEncryptedPII('00020101021129370016A000000677010111011300668123456785802TH530376463045D82')).toBe(false);
        });
    });

    describe('configuration errors', () => {
        it('throws PiiEncryptionKeyMissingError when the root key is missing', () => {
            delete process.env.PROFILE_PII_ENCRYPTION_KEY;
            expect(() => encryptPII('Somchai')).toThrow(PiiEncryptionKeyMissingError);
        });

        it('throws PiiEncryptionKeyInvalidError when the root key does not decode to 32 bytes', () => {
            process.env.PROFILE_PII_ENCRYPTION_KEY = Buffer.from('too-short-key').toString('base64');
            expect(() => encryptPII('Somchai')).toThrow(PiiEncryptionKeyInvalidError);
        });

        it('throws PiiCiphertextInvalidError (error.common.piiCiphertextInvalid) when the format is malformed', () => {
            expect(() => decryptPII('not-a-valid-ciphertext')).toThrow(PiiCiphertextInvalidError);
        });
    });
});
