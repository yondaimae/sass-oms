import {describe, it, expect, beforeEach, afterEach, vi} from 'vitest';
import {randomBytes} from 'crypto';

const warn = vi.hoisted(() => vi.fn());
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({
    WinstonLogger: class {
        warn = warn;
    },
}));

import {readPII, writePII, PII_PLAINTEXT_READ_EVENT} from './piiField';
import {encryptPII, isEncryptedPII} from './piiCipher';
import {PiiDecryptionFailedError} from '@/server/share/domain/errors/domain.error';

// field ที่เข้ารหัสของ F5 — อ่านแบบผ่อนปรน (D1) ดู docs/fix/security/encrypt-remaining-pii-f5.md
const REF = {table: 'PaymentMethod', field: 'accountNumber'};
const originalKey = process.env.PROFILE_PII_ENCRYPTION_KEY;

describe('piiField', () => {
    beforeEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
        warn.mockClear();
    });
    afterEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = originalKey;
    });

    describe('writePII', () => {
        it('encrypts a value', () => {
            const stored = writePII('123-4-56789-0');
            expect(stored).not.toBeNull();
            expect(isEncryptedPII(stored as string)).toBe(true);
        });

        it('Rule E: keeps empty optional fields as null rather than encrypting them', () => {
            expect(writePII(null)).toBeNull();
            expect(writePII(undefined)).toBeNull();
            expect(writePII('')).toBeNull();
        });
    });

    describe('readPII', () => {
        it('decrypts ciphertext without warning', () => {
            expect(readPII(encryptPII('123-4-56789-0'), REF)).toBe('123-4-56789-0');
            expect(readPII(null, REF)).toBeNull();
            expect(warn).not.toHaveBeenCalled();
        });

        it('Rule G: returns a legacy plaintext value unchanged', () => {
            expect(readPII('123-4-56789-0', REF)).toBe('123-4-56789-0');
        });

        it('Rule G: warns with the table and field only — never the value — when it reads plaintext', () => {
            readPII('123-4-56789-0', REF);
            expect(warn).toHaveBeenCalledTimes(1);
            const [message, context] = warn.mock.calls[0];
            expect(context).toEqual({event: PII_PLAINTEXT_READ_EVENT, table: 'PaymentMethod', field: 'accountNumber'});
            expect(JSON.stringify([message, context])).not.toContain('56789');
        });

        it('Rule G: still throws on a value that looks like ciphertext but fails to decrypt', () => {
            const cipherText = encryptPII('123-4-56789-0');
            process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
            expect(() => readPII(cipherText, REF)).toThrow(PiiDecryptionFailedError);
        });
    });
});
