export type AuthAttemptScope = 'SIGN_UP' | 'SIGN_UP_SUCCESS' | 'SIGN_IN_FAIL' | 'VERIFY_RESEND' | 'PASSWORD_CHANGE_FAIL';

export interface AuthAttemptKey {
    scope: AuthAttemptScope;
    key: string;
}

export interface AuthRateLimit extends AuthAttemptKey {
    max: number;
    windowMinutes: number;
}

// ตารางค่า limit ทั้งหมดของ sign-up/sign-in อยู่ที่นี่ที่เดียว — ดู docs/feature/auth/auth-rate-limiting.md
// (Rule A–E) สำหรับเหตุผลของแต่ละค่า
const SIGN_UP_PER_IP = {max: 5, windowMinutes: 60};                 // Rule A
const SIGN_UP_PER_EMAIL = {max: 3, windowMinutes: 60};              // Rule B
const SIGN_UP_SUCCESS_PER_IP = {max: 3, windowMinutes: 24 * 60};    // Rule C
const SIGN_IN_FAIL_PER_PAIR = {max: 5, windowMinutes: 15};          // Rule D
const SIGN_IN_FAIL_PER_IP = {max: 20, windowMinutes: 15};           // Rule E
// C1 — ส่งอีเมลยืนยันซ้ำ (docs/feature/auth/email-confirmation-and-trial-block.md Rule C)
const VERIFY_RESEND_PER_EMAIL = {max: 3, windowMinutes: 60};
const VERIFY_RESEND_PER_IP = {max: 10, windowMinutes: 60};
// S3 — ยืนยันรหัสเดิมในหน้าเปลี่ยนรหัส ต่อบัญชี (ผู้ยิงถือ session ของบัญชีนั้นอยู่แล้ว) ดู docs/fix/security/audit-small-items.md
const PASSWORD_CHANGE_FAIL_PER_ACCOUNT = {max: 5, windowMinutes: 15};

// window ที่ยาวที่สุด — job ลบ AuthAttempt ต้องเก็บนานกว่านี้เสมอ (B6 docs/feature/logger/b6-data-retention.md)
export const LONGEST_RATE_LIMIT_WINDOW_MINUTES = Math.max(
    ...[SIGN_UP_PER_IP, SIGN_UP_PER_EMAIL, SIGN_UP_SUCCESS_PER_IP, SIGN_IN_FAIL_PER_PAIR, SIGN_IN_FAIL_PER_IP, VERIFY_RESEND_PER_EMAIL, VERIFY_RESEND_PER_IP, PASSWORD_CHANGE_FAIL_PER_ACCOUNT].map((limit) => limit.windowMinutes),
);

interface Actor {
    email: string;
    ip?: string;
}

export class AuthRateLimitPolicy {
    // Rule A, B, C — ถ้าไม่รู้ IP (Rule J) ตัด limit ที่ผูกกับ IP ออก แต่ยังคง limit ต่ออีเมล
    signUpLimits({email, ip}: Actor): AuthRateLimit[] {
        const e = this.normalizeEmail(email);
        const i = this.normalizeIp(ip);
        return [
            ...(i ? [{scope: 'SIGN_UP' as const, key: this.ipKey(i), ...SIGN_UP_PER_IP}] : []),
            {scope: 'SIGN_UP', key: this.emailKey(e), ...SIGN_UP_PER_EMAIL},
            ...(i ? [{scope: 'SIGN_UP_SUCCESS' as const, key: this.ipKey(i), ...SIGN_UP_SUCCESS_PER_IP}] : []),
        ];
    }

    // attempt ที่นับทุกครั้งที่ sign-up ผ่านด่าน limit (สำเร็จหรือไม่ก็ตาม)
    signUpAttemptKeys(actor: Actor): AuthAttemptKey[] {
        return this.signUpLimits(actor)
            .filter(l => l.scope === 'SIGN_UP')
            .map(({scope, key}) => ({scope, key}));
    }

    // trial ที่สร้างสำเร็จ นับต่อ IP เท่านั้น
    signUpSuccessKeys({ip}: { ip?: string }): AuthAttemptKey[] {
        const i = this.normalizeIp(ip);
        return i ? [{scope: 'SIGN_UP_SUCCESS', key: this.ipKey(i)}] : [];
    }

    // Rule D, E — Rule D ผูกกับคู่ (email + IP) ไม่ใช่ email เดี่ยว เพื่อกัน lockout-DoS ต่อเหยื่อ
    signInLimits({email, ip}: Actor): AuthRateLimit[] {
        const e = this.normalizeEmail(email);
        const i = this.normalizeIp(ip);
        if (!i) return [{scope: 'SIGN_IN_FAIL', key: this.emailKey(e), ...SIGN_IN_FAIL_PER_PAIR}];
        return [
            {scope: 'SIGN_IN_FAIL', key: this.pairKey(e, i), ...SIGN_IN_FAIL_PER_PAIR},
            {scope: 'SIGN_IN_FAIL', key: this.ipKey(i), ...SIGN_IN_FAIL_PER_IP},
        ];
    }

    // Rule G — ล้างเฉพาะ key ของคู่ (หรือ email เมื่อไม่รู้ IP) ห้ามล้าง counter ของ IP
    signInClearKey({email, ip}: Actor): AuthAttemptKey {
        const e = this.normalizeEmail(email);
        const i = this.normalizeIp(ip);
        return {scope: 'SIGN_IN_FAIL', key: i ? this.pairKey(e, i) : this.emailKey(e)};
    }

    // C1 — ส่งอีเมลยืนยันซ้ำ: ต่ออีเมล (กันยิงใส่กล่องคนอื่น) + ต่อ IP (กันไล่ยิงหลายอีเมล)
    verifyResendLimits({email, ip}: Actor): AuthRateLimit[] {
        const e = this.normalizeEmail(email);
        const i = this.normalizeIp(ip);
        return [
            {scope: 'VERIFY_RESEND', key: this.emailKey(e), ...VERIFY_RESEND_PER_EMAIL},
            ...(i ? [{scope: 'VERIFY_RESEND' as const, key: this.ipKey(i), ...VERIFY_RESEND_PER_IP}] : []),
        ];
    }

    // S3 — ไม่ผูก IP: ล็อกต่อบัญชีไม่ทำให้เหยื่อโดน lockout-DoS เพราะต้อง login เป็นเหยื่ออยู่แล้วถึงจะยิงได้
    passwordChangeLimit(email: string): AuthRateLimit {
        return {scope: 'PASSWORD_CHANGE_FAIL', key: this.emailKey(this.normalizeEmail(email)), ...PASSWORD_CHANGE_FAIL_PER_ACCOUNT};
    }

    normalizedEmail(email: string): string {
        return this.normalizeEmail(email);
    }

    isExceeded(limits: AuthRateLimit[], counts: number[]): boolean {
        return limits.some((limit, index) => (counts[index] ?? 0) >= limit.max);
    }

    private normalizeEmail(email: string): string {
        return email.trim().toLowerCase();
    }

    private normalizeIp(ip?: string): string | undefined {
        const trimmed = ip?.trim();
        return trimmed ? trimmed : undefined;
    }

    private ipKey(ip: string): string {
        return `ip:${ip}`;
    }

    private emailKey(email: string): string {
        return `email:${email}`;
    }

    private pairKey(email: string, ip: string): string {
        return `email+ip:${email}|${ip}`;
    }
}
