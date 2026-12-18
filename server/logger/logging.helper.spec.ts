import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {randomBytes} from 'crypto';
import {logAuditFail, logAuditSuccess, logError, logReadSuccess} from './logging.helper';
import {hashEmailForLog} from '@/server/share/libs/crypto/logHash';

// sanitizer กลาง — อีเมลถูก hash ชื่อ/เบอร์/รหัสผ่านถูกปิด ไม่ว่า use case จะส่งอะไรมา ดู docs/fix/logger/pii-in-logs.md
const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const PII = {
    email: 'Owner@Example.com',
    firstName: 'Somchai',
    lastName: 'Jaidee',
    fullName: 'Somchai Jaidee',
    phone: '0812345678',
    password: 'secret-pass',
    roleId: 'OWNER',
    nested: {items: [{Email: 'staff@example.com', lastName: 'Deep'}]},
};

describe('logging helpers — PII redaction', () => {
    const original = process.env.PROFILE_PII_ENCRYPTION_KEY;
    beforeEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    });
    afterEach(() => {
        process.env.PROFILE_PII_ENCRYPTION_KEY = original;
    });

    it('Rule A: hashes emails and redacts names, phone and password at any depth of every audit payload field', () => {
        const logger = makeLogger();
        const fields = {input: PII, result: PII, before: PII, after: PII, metadata: PII};

        logAuditSuccess(logger as never, 'm', {action: 'A', entityType: 'User', ...fields});
        logReadSuccess(logger as never, 'm', {action: 'A', entityType: 'User', ...fields});
        logAuditFail(logger as never, 'm', {action: 'A', entityType: 'User', ...fields, error: new Error('x')});

        const logged = JSON.stringify([...logger.info.mock.calls, ...logger.debug.mock.calls]);
        for (const plain of ['Owner@Example.com', 'staff@example.com', 'Somchai', 'Jaidee', 'Deep', '0812345678', 'secret-pass']) {
            expect(logged).not.toContain(plain);
        }
        expect(logged).toContain(hashEmailForLog('owner@example.com'));
        expect(logged).toContain(hashEmailForLog('staff@example.com'));
        expect(logged).toContain('"roleId":"OWNER"');
        expect(logged).toContain('[redacted]');
    });

    it('Rule A: redacts the replay of an error log', () => {
        const logger = makeLogger();
        logError(logger as never, 'm', {action: 'A', error: new Error('x'), replay: {input: PII, domain: 'auth'}});

        const logged = JSON.stringify(logger.error.mock.calls);
        expect(logged).not.toContain('Owner@Example.com');
        expect(logged).not.toContain('Somchai');
        expect(logged).toContain(hashEmailForLog('owner@example.com'));
    });

    it('Rule A: does not change the object the caller passed in', () => {
        const input = {email: 'a@example.com', firstName: 'A'};
        logAuditSuccess(makeLogger() as never, 'm', {action: 'A', entityType: 'User', input});
        expect(input).toEqual({email: 'a@example.com', firstName: 'A'});
    });

    it('keeps dates, nulls and repeated references intact', () => {
        const logger = makeLogger();
        const at = new Date('2026-10-03T00:00:00Z');
        const shared = {roleId: 'USER'};
        logAuditSuccess(logger as never, 'm', {action: 'A', entityType: 'User', after: {at, none: null, a: shared, b: shared}});

        const payload = logger.info.mock.calls[0][1];
        expect(payload.after).toEqual({at, none: null, a: {roleId: 'USER'}, b: {roleId: 'USER'}});
    });
});
