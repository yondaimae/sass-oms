import {createHmac} from "crypto";

const KEY_LENGTH = 32;
// แยกจุดประสงค์ของ key — ค่าเดียวกับ PROFILE_PII_ENCRYPTION_KEY แต่ใช้ derive key สำหรับ hash ใน log เท่านั้น (ไม่ปนกับการเข้ารหัส PII)
const PURPOSE = "log-email-hash:v1";
const VERSION = "eh1";
export const REDACTED = "[redacted]";

// fingerprint ของค่าลับ (เช่น token ยืนยันอีเมล) — key แยก purpose จาก email hash ดู docs/fix/security/session-cookie-axios-token-log.md
const SECRET_PURPOSE = "log-secret-ref:v1";
const SECRET_VERSION = "sr1";

function deriveKey(purpose: string = PURPOSE): Buffer | null {
    const raw = process.env.PROFILE_PII_ENCRYPTION_KEY;
    if (!raw) return null;
    const key = Buffer.from(raw, "base64");
    if (key.length !== KEY_LENGTH) return null;
    return createHmac("sha256", key).update(purpose).digest();
}

/**
 * HMAC-SHA256 ของอีเมล (trim + lowercase) สำหรับใส่ใน log แทนอีเมลจริง — attempt ของบัญชีเดียวกันได้ค่าเดียวกัน
 * แต่ย้อนกลับไม่ได้ถ้าไม่มี key — key ใช้ไม่ได้ → คืน "[redacted]" แทนการ throw เพราะการ log ต้องไม่ทำให้ request ล้ม
 * ดู docs/fix/logger/pii-in-logs.md
 */
export function hashEmailForLog(email: string): string {
    const key = deriveKey();
    if (!key) return REDACTED;
    const digest = createHmac("sha256", key).update(email.trim().toLowerCase()).digest("hex");
    return `${VERSION}:${digest.slice(0, 16)}`;
}

/**
 * fingerprint สั้นแบบมี key ของค่าลับ สำหรับใส่ใน log แทนค่าจริง — attempt หลายครั้งจากลิงก์เดียวกันได้ค่าเดียวกัน แต่เอาไปใช้แทน token
 * ไม่ได้และย้อนกลับไม่ได้ถ้าไม่มี key — key ใช้ไม่ได้ → "[redacted]" (การ log ต้องไม่ทำให้ request ล้ม)
 */
export function fingerprintSecretForLog(secret: string): string {
    const key = deriveKey(SECRET_PURPOSE);
    if (!key) return REDACTED;
    const digest = createHmac("sha256", key).update(secret).digest("hex");
    return `${SECRET_VERSION}:${digest.slice(0, 12)}`;
}

// F5 — key ของตาราง AuthAttempt/PasswordResetAttempt (อีเมล/IP) เก็บเป็น HMAC เต็มความยาว (ใช้เป็น key นับจริง ไม่ตัดสั้นกันชน)
// ราก hash = PROFILE_PII_ENCRYPTION_KEY (k1) ไม่เปลี่ยนตอน rotate key เข้ารหัส — limit ที่นับอยู่ไม่หาย
// key ใช้ไม่ได้ → throw (ต่างจาก hash ของ log) ห้ามเก็บค่าดิบแทน ดู docs/fix/security/encrypt-remaining-pii-f5.md
const ATTEMPT_PURPOSE = "auth-attempt-key:v1";
export const ATTEMPT_HASH_PREFIX = "ak1:";

export function hashAttemptKey(value: string): string {
    const key = deriveKey(ATTEMPT_PURPOSE);
    if (!key) throw new Error("PROFILE_PII_ENCRYPTION_KEY must be base64 that decodes to 32 bytes");
    return `${ATTEMPT_HASH_PREFIX}${createHmac("sha256", key).update(value).digest("hex")}`;
}

export function isHashedAttemptKey(value: string): boolean {
    return /^ak1:[0-9a-f]{64}$/.test(value);
}
