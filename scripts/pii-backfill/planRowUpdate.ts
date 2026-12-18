import {encryptPII, isEncryptedPII} from "@/server/share/libs/crypto/piiCipher";
import {hashAttemptKey, isHashedAttemptKey, REDACTED} from "@/server/share/libs/crypto/logHash";
import {isEncryptedFieldKey} from "@/server/logger/logRedaction";

// logic ของ scripts/backfill-encrypt-remaining-pii.ts แยกเป็นฟังก์ชัน pure ให้ test ได้ — ทุกตัวคืน "ต้องเปลี่ยนอะไร" (null = ไม่ต้องเปลี่ยน)
// จึงรันซ้ำได้ (idempotent) ดู docs/fix/security/encrypt-remaining-pii-f5.md
type Row = Record<string, unknown>;

const isPlaintext = (value: unknown): value is string => typeof value === "string" && value !== "" && !isEncryptedPII(value);

export function planEncryptFields(row: Row, fields: readonly string[]): Record<string, string> | null {
    const data: Record<string, string> = {};
    for (const field of fields) {
        const value = row[field];
        if (isPlaintext(value)) data[field] = encryptPII(value);
    }
    return Object.keys(data).length > 0 ? data : null;
}

export function countPlaintextFields(row: Row, fields: readonly string[]): Record<string, number> {
    return Object.fromEntries(fields.map((field) => [field, isPlaintext(row[field]) ? 1 : 0]));
}

// AuthAttempt.key — hash ทั้งก้อน (เหมือน AuthAttemptPrismaRepository)
export function planAttemptKey(key: string): string | null {
    return isHashedAttemptKey(key) ? null : hashAttemptKey(key);
}

// PasswordResetAttempt.email — normalise + prefix เหมือน PasswordResetAttemptPrismaRepository.emailKey
export function planResetAttemptEmail(email: string): string | null {
    return isHashedAttemptKey(email) ? null : hashAttemptKey(`email:${email.trim().toLowerCase()}`);
}

const needsRedaction = (key: string, value: unknown) => isEncryptedFieldKey(key) && value !== null && value !== undefined && value !== REDACTED;

// แทนค่าของ key บัญชี/PromptPay/QR/ที่อยู่/มือถือใน JSON ของ AuditLog/ErrorLog ด้วย [redacted] — กติกาเดียวกับ redactForLog
export function redactLogJson(value: unknown): { value: unknown; changed: boolean } {
    if (Array.isArray(value)) {
        let changed = false;
        const out = value.map((item) => {
            const result = redactLogJson(item);
            changed ||= result.changed;
            return result.value;
        });
        return {value: out, changed};
    }
    if (value === null || typeof value !== "object") return {value, changed: false};
    let changed = false;
    const out: Row = {};
    for (const [key, field] of Object.entries(value as Row)) {
        if (needsRedaction(key, field)) {
            out[key] = REDACTED;
            changed = true;
        } else {
            const result = redactLogJson(field);
            changed ||= result.changed;
            out[key] = result.value;
        }
    }
    return {value: out, changed};
}

export function hasUnredactedLogValue(value: unknown): boolean {
    return redactLogJson(value).changed;
}

// exit code ของรอบตรวจท้ายสคริปต์ — รันจริงแล้วยังเหลือ = fail เสมอ, dry-run fail เฉพาะ --expect-none (ใช้ตรวจหลัง apply)
// ดู docs/feature/ops/data-script-runner.md Rule E
export function verificationExitCode({dryRun, expectNone, remaining}: { dryRun: boolean; expectNone: boolean; remaining: number }): 0 | 1 {
    if (remaining === 0) return 0;
    return !dryRun || expectNone ? 1 : 0;
}
