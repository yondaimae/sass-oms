import {describe, it, expect} from 'vitest';
import {z} from 'zod';
import {signUpEmailSchema} from '@/server/auth/applications/dto/signup.dto';
import {userInviteSchema} from '@/server/users/applications/dto/userManagement.dto';
import {EmailSchema} from '@/server/share/zod/schema';
import {EmailEntity} from '@/server/share/email/domain/entities/email.entity';

// อีเมลมีกติกาเดียวทั้งระบบ = z.email() — ทุกจุดที่รับอีเมลเข้าและจุดที่ส่งอีเมลออกต้องตัดสินตรงกัน
// (เคยไม่ตรง: เพิ่มผู้ใช้ด้วย name+tag@… สำเร็จครึ่งทาง) ดู docs/fix/users/invite-plus-address-email-invalid.md
const SAMPLES = [
    'staff.demo+1794810215687@example.com', 'name+tag@gmail.com', 'owner@dorm.online', 'a@b.company',
    'somchai.jaidee@mail.co.th', 'UPPER@Example.COM',
    'no-at-sign.example.com', 'two words@example.com', 'line\nbreak@example.com', 'a@example.com,b@example.com',
    'a@b', 'a..b@example.com', '.a@example.com',
];

const accepts = (fn: () => unknown) => { try { fn(); return true; } catch { return false; } };

const CHECKS: Record<string, (email: string) => boolean> = {
    'signup form (signUpEmailSchema.email)': (e) => signUpEmailSchema.shape.email.safeParse(e).success,
    'add-user form (userInviteSchema.email)': (e) => userInviteSchema.shape.email.safeParse(e).success,
    'forgot-password / resend verification (EmailSchema)': (e) => EmailSchema.safeParse(e).success,
    'outgoing email (EmailEntity)': (e) => accepts(() => EmailEntity.create({to: [e], fromName: 'x', fromEmail: 'no-reply@codenormal.com', subject: 's', content: 'c'})),
};

describe('one email rule across the app', () => {
    it.each(Object.keys(CHECKS))('Rule A: %s decides exactly like z.email()', (name) => {
        for (const email of SAMPLES) {
            expect(CHECKS[name](email), JSON.stringify(email)).toBe(z.email().safeParse(email).success);
        }
    });
});
