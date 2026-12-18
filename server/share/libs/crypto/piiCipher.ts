import {createCipheriv, createDecipheriv, hkdfSync, randomBytes} from "crypto";
import {
    PiiCiphertextInvalidError,
    PiiDecryptionFailedError,
    PiiEncryptionKeyInvalidError,
    PiiEncryptionKeyMissingError,
    PiiEncryptionKeyUnknownError,
} from "@/server/share/domain/errors/domain.error";
import {currentKeyId, decodeKey, KEY_LENGTH, parseKeyRingEntries, ROOT_KEY_ID} from "./keyRing";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
// HKDF info ของ key เข้ารหัส v2 — ต่างจาก purpose ของ hash ทุกตัว (logHash/derivedKey ใช้ HMAC(root, purpose)) จึงไม่มี key ซ้ำกัน
const V2_KEY_INFO = "pii-encrypt:v2";

// v1.<iv>.<tag>.<ct>         — ก่อน F5 (Profile) AES key = PROFILE_PII_ENCRYPTION_KEY ดิบ — อ่านอย่างเดียว
// v2.<keyId>.<iv>.<tag>.<ct> — AES key = HKDF(ring[keyId], V2_KEY_INFO) — ดู docs/fix/security/encrypt-remaining-pii-f5.md
// iv 12 bytes = base64 16 ตัว, tag 16 bytes = base64 24 ตัว — เช็ครูปแบบเต็มเพื่อไม่เข้าใจ plaintext ที่บังเอิญขึ้นต้น "v1." ว่าเป็น ciphertext
const B64 = "[A-Za-z0-9+/]*={0,2}";
const IV_TAG = "[A-Za-z0-9+/]{16}\\.[A-Za-z0-9+/]{22}==";
const V1_FORMAT = new RegExp(`^v1\\.${IV_TAG}\\.${B64}$`);
const V2_FORMAT = new RegExp(`^v2\\.[a-z0-9]{1,16}\\.${IV_TAG}\\.${B64}$`);

function rootKey(): Buffer {
    const raw = process.env.PROFILE_PII_ENCRYPTION_KEY;
    if (!raw) throw new PiiEncryptionKeyMissingError();
    const key = decodeKey(raw);
    if (!key) throw new PiiEncryptionKeyInvalidError();
    return key;
}

// อ่าน env ทุกครั้ง (ราคาถูก) — ไม่ cache เพื่อให้ test/rotate เปลี่ยน env แล้วมีผลทันที
function ringKey(keyId: string): Buffer {
    const root = rootKey();
    const parsed = parseKeyRingEntries(process.env.PII_ENCRYPTION_KEYS);
    if (!parsed.ok) throw new PiiEncryptionKeyInvalidError();
    const material = keyId === ROOT_KEY_ID ? root : parsed.keys.get(keyId);
    if (!material) throw new PiiEncryptionKeyUnknownError();
    return Buffer.from(hkdfSync("sha256", material, Buffer.alloc(0), V2_KEY_INFO, KEY_LENGTH));
}

/**
 * เข้ารหัส PII แบบ AES-256-GCM ด้วย key ปัจจุบันของ ring, IV สุ่มใหม่ทุกครั้ง (randomized encryption)
 * รูปแบบผลลัพธ์: "v2.<keyId>.<ivB64>.<tagB64>.<ciphertextB64>"
 */
export function encryptPII(plainText: string): string {
    const keyId = currentKeyId(process.env.PII_ENCRYPTION_KEY_ID);
    const key = ringKey(keyId);
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    const ciphertext = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return ["v2", keyId, iv.toString("base64"), tag.toString("base64"), ciphertext.toString("base64")].join(".");
}

// ถอดได้ทั้ง v1 (key ดิบ) และ v2 (key ใดก็ได้ใน ring) — key ผิด/ข้อมูลถูกแก้ → throw เสมอ (ห้ามคืนค่าเงียบๆ)
export function decryptPII(cipherText: string): string {
    let key: Buffer;
    let ivB64: string, tagB64: string, dataB64: string;
    if (V2_FORMAT.test(cipherText)) {
        const [, keyId, iv, tag, data] = cipherText.split(".");
        key = ringKey(keyId);
        [ivB64, tagB64, dataB64] = [iv, tag, data];
    } else if (V1_FORMAT.test(cipherText)) {
        const [, iv, tag, data] = cipherText.split(".");
        key = rootKey();
        [ivB64, tagB64, dataB64] = [iv, tag, data];
    } else {
        throw new PiiCiphertextInvalidError();
    }
    try {
        const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, "base64"));
        decipher.setAuthTag(Buffer.from(tagB64, "base64"));
        const plaintext = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
        return plaintext.toString("utf8");
    } catch {
        throw new PiiDecryptionFailedError();
    }
}

// ตรงรูปแบบ ciphertext ทั้งก้อน (v1 หรือ v2) — ใช้ตัดสินว่าข้าม/เข้ารหัสใน backfill และว่าจะถอดหรือคืนค่าเดิมใน readPII
export function isEncryptedPII(value: string): boolean {
    return typeof value === "string" && (V2_FORMAT.test(value) || V1_FORMAT.test(value));
}
