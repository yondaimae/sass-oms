import {describe, it, expect} from 'vitest';
import {randomBytes} from 'crypto';
import {envSchema} from './env.schema';

// B3 — deploy ที่ env สำคัญหาย/ผิดต้องล้มตั้งแต่ build/เริ่มแอป ไม่ใช่ตอนผู้ใช้คนแรกเข้ามา ดู docs/fix/security/b1-b3-hardening.md
const KEY = randomBytes(32).toString('base64');
const validEnv = {
    NEXT_PUBLIC_BASE_URL: 'https://dorm.example.com',
    EMAIL_PORT: '465',
    EMAIL_ORG: 'CodeNormal',
    EMAIL_USER: 'noreply@example.com',
    EMAIL_PASSWORD: 'secret',
    NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'pk',
    SUPABASE_SERVICE_ROLE_KEY: 'sk',
    DATABASE_URL: 'postgresql://postgres.ref:pw@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres',
    PROFILE_PII_ENCRYPTION_KEY: KEY,
    CRON_SECRET: randomBytes(36).toString('base64'),
};
const failedPaths = (env: Record<string, unknown>) => {
    const result = envSchema.safeParse(env);
    return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
};

describe('envSchema', () => {
    it('accepts a complete production env', () => {
        expect(failedPaths(validEnv)).toEqual([]);
    });

    it('Rule F: rejects a missing or wrong-length PII encryption key', () => {
        const {PROFILE_PII_ENCRYPTION_KEY: _, ...missing} = validEnv;
        expect(failedPaths(missing)).toEqual(['PROFILE_PII_ENCRYPTION_KEY']);
        expect(failedPaths({...validEnv, PROFILE_PII_ENCRYPTION_KEY: randomBytes(16).toString('base64')})).toEqual(['PROFILE_PII_ENCRYPTION_KEY']);
        expect(failedPaths({...validEnv, PROFILE_PII_ENCRYPTION_KEY: 'not base64 at all!'})).toEqual(['PROFILE_PII_ENCRYPTION_KEY']);
    });

    it('Rule F: rejects a missing database URL or one that is not Postgres', () => {
        const {DATABASE_URL: _, ...missing} = validEnv;
        expect(failedPaths(missing)).toEqual(['DATABASE_URL']);
        expect(failedPaths({...validEnv, DATABASE_URL: 'mysql://u:p@host/db'})).toEqual(['DATABASE_URL']);
        expect(failedPaths({...validEnv, DATABASE_URL: '"postgresql://u:p@host/db"'})).toEqual(['DATABASE_URL']);
    });

    it('Rule F: accepts a database password containing @', () => {
        expect(failedPaths({...validEnv, DATABASE_URL: 'postgres://postgres.ref:p@ss@w0rd@host:5432/postgres'})).toEqual([]);
    });

    it('Rule F: never prints the key or the database URL in the error', () => {
        const badKey = randomBytes(16).toString('base64');
        const badUrl = 'mysql://user:hunter2-password@host/db';
        const result = envSchema.safeParse({...validEnv, PROFILE_PII_ENCRYPTION_KEY: badKey, DATABASE_URL: badUrl});
        expect(result.success).toBe(false);
        const printed = JSON.stringify(result.error?.issues) + String(result.error?.message);
        expect(printed).not.toContain(badKey);
        expect(printed).not.toContain('hunter2');
    });

    // F5 — key ring ของการเข้ารหัส PII ดู docs/fix/security/encrypt-remaining-pii-f5.md
    it('accepts no key ring, and a valid ring with a current key id', () => {
        const ring = `k2:${randomBytes(32).toString('base64')},k3:${randomBytes(32).toString('base64')}`;
        expect(failedPaths({...validEnv, PII_ENCRYPTION_KEYS: ring, PII_ENCRYPTION_KEY_ID: 'k3'})).toEqual([]);
        expect(failedPaths({...validEnv, PII_ENCRYPTION_KEY_ID: 'k1'})).toEqual([]);
    });

    it('rejects a key ring with a bad entry, a redefined k1 or a duplicate id', () => {
        const good = randomBytes(32).toString('base64');
        for (const ring of ['k2:short', `K2:${good}`, `k1:${good}`, `k2:${good},k2:${good}`, good]) {
            expect(failedPaths({...validEnv, PII_ENCRYPTION_KEYS: ring})).toEqual(['PII_ENCRYPTION_KEYS']);
        }
    });

    it('rejects a current key id that is not in the ring', () => {
        expect(failedPaths({...validEnv, PII_ENCRYPTION_KEY_ID: 'k2'})).toEqual(['PII_ENCRYPTION_KEY_ID']);
    });

    it('never prints a key from the ring in the error', () => {
        const leaked = randomBytes(16).toString('base64');
        const result = envSchema.safeParse({...validEnv, PII_ENCRYPTION_KEYS: `k2:${leaked}`});
        expect(result.success).toBe(false);
        expect(JSON.stringify(result.error?.issues) + String(result.error?.message)).not.toContain(leaked);
    });

    // B5 — endpoint ของ job ตามเวลา docs/feature/tenant/plan-expiry-reminder-email.md
    it('rejects a missing or short cron secret', () => {
        const {CRON_SECRET: _, ...missing} = validEnv;
        expect(failedPaths(missing)).toEqual(['CRON_SECRET']);
        expect(failedPaths({...validEnv, CRON_SECRET: 'short-secret'})).toEqual(['CRON_SECRET']);
    });
});
