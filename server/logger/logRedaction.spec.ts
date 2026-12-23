import {describe, it, expect} from 'vitest';
import {redactForLog} from './logRedaction';
import {REDACTED} from '../share/libs/crypto/logHash';

// APP-19 — ด่านสำรอง: key ใดก็ตามที่มีคำว่า password ต้องไม่หลุดลง log (docs/feature/launch/phase1-sales-launch.md § 6)
describe('redactForLog — password-like keys', () => {
    it('Rule C: redacts any key ending with password, case-insensitive', () => {
        const out = redactForLog({
            password: 'a', confirmPassword: 'b', newPassword: 'c', CURRENT_PASSWORD: 'd',
            nested: [{oldPassword: 'e'}],
        });

        expect(out).toEqual({
            password: REDACTED, confirmPassword: REDACTED, newPassword: REDACTED, CURRENT_PASSWORD: REDACTED,
            nested: [{oldPassword: REDACTED}],
        });
    });

    it('keeps counts whose key only starts with password, and unrelated keys such as name', () => {
        expect(redactForLog({name: 'A101', passwordResetAttempt: 2, passwordResetToken: 1}))
            .toEqual({name: 'A101', passwordResetAttempt: 2, passwordResetToken: 1});
    });
});

// F6 — token/ความลับต้องไม่หลุดลง log (AuditLog, ErrorLog, stdout) ดู docs/fix/security/session-cookie-axios-token-log.md
describe('redactForLog — token and secret keys', () => {
    it('Rule F: redacts string values of token, tokenHash, secret, signedUrl, apiKey, authorization and cookie keys at any depth, case-insensitive', () => {
        const out = redactForLog({
            tokenHash: 'th', token: 't', refreshToken: 'r', ACCESS_TOKEN: 'a', clientSecret: 's', signedUrl: 'u', slipSignedUrl: 'u2',
            apiKey: 'k', Authorization: 'Bearer x', cookie: 'sb=1',
            nested: [{resetToken: 'n'}],
        });

        expect(out).toEqual({
            tokenHash: REDACTED, token: REDACTED, refreshToken: REDACTED, ACCESS_TOKEN: REDACTED, clientSecret: REDACTED, signedUrl: REDACTED,
            slipSignedUrl: REDACTED, apiKey: REDACTED, Authorization: REDACTED, cookie: REDACTED,
            nested: [{resetToken: REDACTED}],
        });
    });

    it('Rule F: keeps numeric counters such as passwordResetToken: 1 and non-secret ids', () => {
        expect(redactForLog({passwordResetToken: 1, tokenRef: 'sr1:abc', slipPath: 'payments/ws-1/a.png'}))
            .toEqual({passwordResetToken: 1, tokenRef: 'sr1:abc', slipPath: 'payments/ws-1/a.png'});
    });
});

// F5 — ข้อมูลบัญชี/QR/ที่อยู่ที่เข้ารหัสใน DB ต้องไม่มีสำเนา plaintext ใน log ดู docs/fix/security/encrypt-remaining-pii-f5.md
describe('redactForLog — payment account and address keys', () => {
    it('Rule I: redacts account name, account number, PromptPay id, QR payload and address at any depth', () => {
        const out = redactForLog({
            accountName: 'Somchai', accountNumber: '123-4-56789-0', promptPayId: '0812345678',
            qrPayload: '000201010211', address: '99 Soi 3', mobile: '0891234567',
            after: {props: {accountNumber: '123', address: null}}, bankName: 'KBank', label: 'Owner',
        });
        expect(out).toEqual({
            accountName: REDACTED, accountNumber: REDACTED, promptPayId: REDACTED, qrPayload: REDACTED, address: REDACTED, mobile: REDACTED,
            after: {props: {accountNumber: REDACTED, address: null}}, bankName: 'KBank', label: 'Owner',
        });
    });

    it('Rule I: does not redact ipAddress or other keys that merely contain "address"', () => {
        expect(redactForLog({ipAddress: '203.0.113.7', addressLine: 'x'})).toEqual({ipAddress: '203.0.113.7', addressLine: 'x'});
    });
});

// B4 — ชื่อลูกค้าของออเดอร์เข้ารหัสใน DB (docs/feature/bakery/B4-order-entry.md Rule H) — ห้ามมีสำเนา plaintext ใน log
describe('redactForLog — order customer name', () => {
    it('Rule H: redacts customerName at any depth, case-insensitive', () => {
        expect(redactForLog({customerName: 'คุณแอน', input: {CustomerName: 'คุณบี', channel: 'LINE'}}))
            .toEqual({customerName: REDACTED, input: {CustomerName: REDACTED, channel: 'LINE'}});
    });
});

// B4c — หมายเหตุของออเดอร์เข้ารหัสใน DB (อาจมีเบอร์/ที่อยู่) — ปิดเฉพาะ object ที่เป็นออเดอร์ ไม่ปิด note ของ domain อื่น
describe('redactForLog — order note', () => {
    it('B4c: redacts note next to customerName at any depth, keeps null', () => {
        expect(redactForLog({input: {customerName: 'คุณแอน', note: 'โทร 0812345678'}, after: [{customerName: 'x', note: null}]}))
            .toEqual({input: {customerName: REDACTED, note: REDACTED}, after: [{customerName: REDACTED, note: null}]});
    });

    it('B4c: keeps a note of another domain (plan purchase slip note stays visible in audit)', () => {
        expect(redactForLog({purchaseId: 'p-1', note: 'โอนจากบัญชีบริษัท'})).toEqual({purchaseId: 'p-1', note: 'โอนจากบัญชีบริษัท'});
    });
});
