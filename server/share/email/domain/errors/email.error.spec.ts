import {describe, it, expect, beforeAll} from 'vitest';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {InvalidEmailError} from './email.error';

// docs/fix/users/invite-plus-address-email-invalid.md — ผู้ใช้ต้องเห็นข้อความไทย ไม่ใช่ key ดิบ
describe('InvalidEmailError message', () => {
    beforeAll(async () => {
        if (!i18next.isInitialized) await i18next.init(getOptions());
    });

    it('translates its code to Thai instead of showing the raw key', () => {
        expect(i18next.t(new InvalidEmailError().code)).toBe('อีเมลไม่ถูกต้อง');
    });
});
