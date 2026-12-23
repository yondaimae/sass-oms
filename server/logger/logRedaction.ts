import {hashEmailForLog, REDACTED} from "../share/libs/crypto/logHash";

// field ที่เป็น PII/secret — เทียบชื่อ key แบบไม่สนตัวพิมพ์ ดู docs/fix/logger/pii-in-logs.md
const HASHED_KEYS = new Set(["email"]);
// fullName ใช่ แต่ name เฉยๆ ไม่ใช่ — ชื่อห้อง/หอพัก/รายการบิลใช้ key name และไม่ใช่ข้อมูลส่วนบุคคล
const REDACTED_KEYS = new Set(["firstname", "lastname", "fullname", "phone"]);
// F5 — field ที่เข้ารหัสใน DB (บัญชี/PromptPay/QR/ที่อยู่) ห้ามมีสำเนา plaintext ใน log — เทียบชื่อ key ทั้งคำ (ipAddress ไม่โดน)
// ใช้ทั้งที่นี่, ด่านสำรองใน prisma.winston.ts และ scrub log เก่าใน scripts/backfill-encrypt-remaining-pii.ts
// ดู docs/fix/security/encrypt-remaining-pii-f5.md
// B4 — customerName ของออเดอร์ (docs/feature/bakery/B4-order-entry.md Rule H)
const ENCRYPTED_FIELD_KEYS = new Set(["accountname", "accountnumber", "promptpayid", "qrpayload", "address", "mobile", "customername"]);
export const isEncryptedFieldKey = (key: string): boolean => ENCRYPTED_FIELD_KEYS.has(key.toLowerCase());
// B4c — หมายเหตุของออเดอร์ (อาจมีเบอร์/ที่อยู่) — ไม่ใส่ใน ENCRYPTED_FIELD_KEYS เพราะ key `note` ซ้ำกับหมายเหตุสลิปซื้อแผนของ tenant
// (audit ต้องเห็น) และชุดนั้นถูกใช้ต่อใน prisma.winston.ts + scripts/pii-backfill → ปิดเฉพาะ object ที่มี customerName คู่กัน (command/entity ของออเดอร์)
const isOrderNote = (name: string, owner: Record<string, unknown>) =>
    name === "note" && Object.keys(owner).some((key) => key.toLowerCase() === "customername");
// รหัสผ่านทุกรูปแบบ (password, confirmPassword, newPassword, ...) — เทียบ "ลงท้ายด้วย" ไม่ใช่ "มีคำว่า"
// เพราะ key อย่าง passwordResetAttempt เป็นตัวเลขนับ (auth-retention) ไม่ใช่ความลับ
const isPasswordKey = (name: string) => name.endsWith("password");

// token/ความลับทุกรูปแบบ (token, tokenHash, refreshToken, clientSecret, signedUrl, ...) — redact เฉพาะค่า string เพราะ key อย่าง
// passwordResetToken เป็นตัวเลขนับ (auth-retention) ไม่ใช่ความลับ ใช้ทั้งที่นี่และด่านสำรองใน prisma.winston.ts
// ดู docs/fix/security/session-cookie-axios-token-log.md
const SECRET_KEY_SUFFIXES = ["token", "tokenhash", "secret", "signedurl"];
const SECRET_KEYS = new Set(["apikey", "authorization", "cookie"]);
export const isSecretKey = (key: string): boolean => {
    const name = key.toLowerCase().replace(/[_-]/g, "");
    return SECRET_KEYS.has(name) || SECRET_KEY_SUFFIXES.some((suffix) => name.endsWith(suffix));
};

/**
 * คืนสำเนาของ value ที่ hash อีเมลและปิดชื่อ/เบอร์/รหัสผ่านทุกชั้น — ไม่แก้ object ที่ผู้เรียกส่งมา
 * ใช้ใน logging.helper ก่อนส่งทุก payload ให้ logger (กันกรณี use case ลืม — ด่านแรกยังเป็นการ log id แทนอีเมลใน use case)
 */
export function redactForLog<T>(value: T): T {
    return redact(value, new WeakMap()) as T;
}

function redact(value: unknown, seen: WeakMap<object, unknown>): unknown {
    if (value === null || typeof value !== "object" || value instanceof Date) return value;
    if (seen.has(value)) return seen.get(value);
    if (Array.isArray(value)) {
        const copy: unknown[] = [];
        seen.set(value, copy);
        value.forEach((item) => copy.push(redact(item, seen)));
        return copy;
    }
    const copy: Record<string, unknown> = {};
    seen.set(value, copy);
    for (const [key, field] of Object.entries(value as Record<string, unknown>)) {
        const name = key.toLowerCase();
        if (HASHED_KEYS.has(name) && typeof field === "string") copy[key] = hashEmailForLog(field);
        else if ((REDACTED_KEYS.has(name) || isPasswordKey(name) || isEncryptedFieldKey(name) || isOrderNote(name, value as Record<string, unknown>)) && field !== null && field !== undefined) copy[key] = REDACTED;
        else if (isSecretKey(name) && typeof field === "string") copy[key] = REDACTED;
        else copy[key] = redact(field, seen);
    }
    return copy;
}
