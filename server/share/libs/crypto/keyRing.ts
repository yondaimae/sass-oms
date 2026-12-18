// key ring ของการเข้ารหัส PII — ใช้ทั้ง piiCipher (ตอนเข้ารหัส/ถอดรหัส) และ env.schema (ตรวจตอน build/เริ่มแอป) ให้กติกาเดียวกัน
// k1 = PROFILE_PII_ENCRYPTION_KEY เสมอ (ราก hash ทุกตัว + ถอด v1 — ห้ามลบ), key เพิ่มตอน rotate อยู่ใน PII_ENCRYPTION_KEYS
// ("k2:<base64>,k3:<base64>"), PII_ENCRYPTION_KEY_ID เลือก key ที่ใช้เข้ารหัส (default k1)
// ข้อผิดพลาดบอกแค่ชนิดปัญหา/ลำดับ entry — ไม่คืนค่า key ดู docs/fix/security/encrypt-remaining-pii-f5.md
export const ROOT_KEY_ID = 'k1';
export const KEY_LENGTH = 32;
const KEY_ID = /^[a-z0-9]{1,16}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export type KeyRingProblem = 'malformedEntry' | 'reservedId' | 'duplicateId' | 'invalidKey';
export type KeyRingParse = { ok: true; keys: Map<string, Buffer> } | { ok: false; problem: KeyRingProblem; entry: number };

export function decodeKey(value: string | undefined): Buffer | null {
    if (!value || !BASE64.test(value)) return null;
    const key = Buffer.from(value, 'base64');
    return key.length === KEY_LENGTH ? key : null;
}

export function parseKeyRingEntries(raw: string | undefined): KeyRingParse {
    const keys = new Map<string, Buffer>();
    const entries = (raw ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);
    for (const [index, entry] of entries.entries()) {
        const separator = entry.indexOf(':');
        const id = separator > 0 ? entry.slice(0, separator) : '';
        if (!KEY_ID.test(id)) return {ok: false, problem: 'malformedEntry', entry: index + 1};
        if (id === ROOT_KEY_ID) return {ok: false, problem: 'reservedId', entry: index + 1};
        if (keys.has(id)) return {ok: false, problem: 'duplicateId', entry: index + 1};
        const key = decodeKey(entry.slice(separator + 1));
        if (!key) return {ok: false, problem: 'invalidKey', entry: index + 1};
        keys.set(id, key);
    }
    return {ok: true, keys};
}

export function currentKeyId(raw: string | undefined): string {
    return raw?.trim() || ROOT_KEY_ID;
}
