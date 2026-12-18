import {describe, it, expect} from 'vitest';
import {z} from 'zod';
import {EmailEntity} from './email.entity';
import {InvalidEmailError} from '@/server/share/email/domain/errors/email.error';

const make = (to: string) => EmailEntity.create({to: [to], fromName: 'Dorm', fromEmail: 'no-reply@codenormal.com', subject: 's', content: 'c'});

// ที่อยู่ที่ฟอร์มเพิ่มผู้ใช้/ลืมรหัสผ่านรับเข้ามาได้ (z.email ใน DTO) — docs/fix/users/invite-plus-address-email-invalid.md
const ACCEPTED_BY_FORMS = [
    'staff.demo+1794810215687@example.com',
    'name+tag@gmail.com',
    'owner@dorm.online',
    'a@b.company',
    'somchai.jaidee@mail.co.th',
];
const NOT_AN_ADDRESS = [
    'no-at-sign.example.com',
    'two words@example.com',
    'line\nbreak@example.com',
    'a@example.com,b@example.com',
    '',
];

describe('EmailEntity — which recipient addresses can be emailed', () => {
    it('Rule A: accepts every address the invite form accepts — plus addressing and long TLDs', () => {
        for (const address of ACCEPTED_BY_FORMS) {
            expect(() => make(address), address).not.toThrow();
        }
    });

    it('Rule B: still rejects strings that are not a single email address', () => {
        for (const address of NOT_AN_ADDRESS) {
            expect(() => make(address), JSON.stringify(address)).toThrow(InvalidEmailError);
        }
    });

    it('Rule C: agrees with the DTO validator on every sample', () => {
        for (const address of [...ACCEPTED_BY_FORMS, ...NOT_AN_ADDRESS]) {
            const dtoAccepts = z.email().safeParse(address).success;
            let entityAccepts = true;
            try { make(address); } catch { entityAccepts = false; }
            expect(entityAccepts, JSON.stringify(address)).toBe(dtoAccepts);
        }
    });
});
