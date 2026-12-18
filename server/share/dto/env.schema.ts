import {z} from 'zod';
import {currentKeyId, parseKeyRingEntries, ROOT_KEY_ID} from '../libs/crypto/keyRing';

// ข้อความ error ของ field ลับห้ามพิมพ์ค่า — zod 3 ไม่ใส่ค่าที่ได้รับใน issue ของ refine/regex อยู่แล้ว ดู env.schema.spec.ts
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    NEXT_PUBLIC_BASE_URL: z.string().url(),
    EMAIL_SERVER: z.string().default('smtp.gmail.com'),
    EMAIL_PORT: z.string(),
    EMAIL_ORG: z.string(),
    EMAIL_USER: z.string().email(),
    EMAIL_PASSWORD: z.string(),
    BASE_URL: z.string().default('http://localhost:3000'),
    BASE_UPLOAD_DIR: z.string().default('uploads'),
    SITE_NAME: z.string().default('CodeNormal'),
    NEXT_PUBLIC_SUPABASE_URL: z.string(),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string(),
    SUPABASE_SERVICE_ROLE_KEY: z.string(),
    // B3 — ตรวจตอน build/เริ่มแอป แทนที่จะพังตอนผู้ใช้คนแรกเข้ามา ดู docs/fix/security/b1-b3-hardening.md
    // ไม่ใช้ z.string().url(): รหัสผ่านที่มี @ โดยไม่ escape ทำให้ URL parser ปฏิเสธทั้งที่ Prisma ใช้ได้
    DATABASE_URL: z.string().refine(
        (value) => value.startsWith('postgres://') || value.startsWith('postgresql://'),
        {message: 'DATABASE_URL must start with postgres:// or postgresql://'},
    ),
    // ต้องตรงกับที่ piiCipher.getKey() ใช้: base64 ที่ถอดได้ 32 bytes (AES-256-GCM)
    PROFILE_PII_ENCRYPTION_KEY: z.string().refine(
        (value) => BASE64.test(value) && Buffer.from(value, 'base64').length === 32,
        {message: 'PROFILE_PII_ENCRYPTION_KEY must be base64 that decodes to 32 bytes'},
    ),
    // F5 — key ring (optional): key เพิ่มตอน rotate "k2:<base64>,k3:<base64>" + id ที่ใช้เข้ารหัส (default k1 = PROFILE_PII_ENCRYPTION_KEY)
    // ข้อความบอกแค่ลำดับ entry/ชนิดปัญหา ไม่พิมพ์ค่า ดู docs/fix/security/encrypt-remaining-pii-f5.md
    PII_ENCRYPTION_KEYS: z.string().optional(),
    PII_ENCRYPTION_KEY_ID: z.string().optional(),
    // B5 — secret ของ endpoint job ตามเวลา (/api/cron/*) — container cron ส่งใน Authorization ดู docs/feature/tenant/plan-expiry-reminder-email.md
    CRON_SECRET: z.string().min(32, {message: 'CRON_SECRET must be at least 32 characters'}),
}).superRefine((env, ctx) => {
    const ring = parseKeyRingEntries(env.PII_ENCRYPTION_KEYS);
    if (!ring.ok) {
        ctx.addIssue({
            code: 'custom',
            path: ['PII_ENCRYPTION_KEYS'],
            message: `PII_ENCRYPTION_KEYS entry ${ring.entry} is invalid (${ring.problem}) — expected "<id>:<base64 of 32 bytes>", ids [a-z0-9], not ${ROOT_KEY_ID}`,
        });
        return;
    }
    const current = currentKeyId(env.PII_ENCRYPTION_KEY_ID);
    if (current !== ROOT_KEY_ID && !ring.keys.has(current)) {
        ctx.addIssue({code: 'custom', path: ['PII_ENCRYPTION_KEY_ID'], message: 'PII_ENCRYPTION_KEY_ID must be k1 or an id listed in PII_ENCRYPTION_KEYS'});
    }
});
