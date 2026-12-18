import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {decryptPII, encryptPII, isEncryptedPII} from "./piiCipher";

// เข้ารหัส/ถอดรหัส field ที่เป็น PII ของ F5 (PaymentMethod, WorkSpaces, PlatformPaymentSetting) ใน repository
// อ่านแบบผ่อนปรน (D1): ค่าที่ไม่ใช่ ciphertext = แถวเดิมที่ยังไม่ backfill → คืนค่าเดิม + warn (มีแค่ตาราง/field ไม่มีค่า) ให้รู้ว่าลืมรัน backfill
// ciphertext ที่ถอดไม่ได้ยัง throw เสมอ — แผนเปลี่ยนเป็น strict หลัง backfill ครบทุก environment (backlog AL-20)
// ดู docs/fix/security/encrypt-remaining-pii-f5.md
export const PII_PLAINTEXT_READ_EVENT = "pii.plaintext_read";

export interface PiiFieldRef {
    table: string;
    field: string;
}

let logger: WinstonLogger | null = null;

export function writePII(value: string | null | undefined): string | null {
    return value ? encryptPII(value) : null;
}

export function readPII(value: string | null, ref: PiiFieldRef): string | null {
    if (value === null || value === "") return value === "" ? null : value;
    if (isEncryptedPII(value)) return decryptPII(value);
    logger ??= new WinstonLogger();
    logger.warn("Read a plaintext value from an encrypted field — run scripts/backfill-encrypt-remaining-pii.ts", {
        event: PII_PLAINTEXT_READ_EVENT,
        table: ref.table,
        field: ref.field,
    });
    return value;
}
