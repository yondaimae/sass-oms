import {createHmac} from "crypto";

const KEY_LENGTH = 32;

// key ย่อยต่อจุดประสงค์จาก PROFILE_PII_ENCRYPTION_KEY (HMAC(key, purpose)) — แยกจากการเข้ารหัส PII เหมือน logHash
// throw ถ้า key ใช้ไม่ได้ (envSchema ตรวจตอน build/เริ่มแอปแล้ว — มาถึงตรงนี้ได้แปลว่า config พัง) ต่างจาก hashEmailForLog ที่ log ห้ามล้ม
export function deriveKeyFromPiiKey(purpose: string): Buffer {
    const key = Buffer.from(process.env.PROFILE_PII_ENCRYPTION_KEY ?? '', 'base64');
    if (key.length !== KEY_LENGTH) throw new Error('PROFILE_PII_ENCRYPTION_KEY must be base64 that decodes to 32 bytes');
    return createHmac('sha256', key).update(purpose).digest();
}
