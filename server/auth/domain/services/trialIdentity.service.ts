import {createHmac} from "crypto";

const GMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com']);

// C2 — ตัวตนของ "กล่องจดหมาย" สำหรับสิทธิ์ Free Trial: alias ของกล่องเดียวกันได้ key เดียวกัน, เก็บเป็น HMAC (ไม่มีอีเมลดิบ
// เดาแล้ว hash เทียบไม่ได้ถ้าไม่มี key) ดู docs/feature/auth/email-confirmation-and-trial-block.md
export class TrialIdentityService {
    constructor(private readonly secret: Buffer) {
        if (secret.length !== 32) throw new Error('TrialIdentityService needs a 32-byte key');
    }

    // trim + lowercase, ตัด +tag ทุกโดเมน, Gmail ตัดจุดใน local-part และ googlemail.com → gmail.com — โดเมนอื่นจุดยังมีความหมาย
    keyOf(email: string): string {
        const normalized = email.trim().toLowerCase();
        const at = normalized.lastIndexOf('@');
        if (at < 0) return normalized;
        let local = normalized.slice(0, at).split('+')[0];
        let domain = normalized.slice(at + 1);
        if (GMAIL_DOMAINS.has(domain)) {
            local = local.replace(/\./g, '');
            domain = 'gmail.com';
        }
        return `${local}@${domain}`;
    }

    hashOf(email: string): string {
        return createHmac('sha256', this.secret).update(this.keyOf(email)).digest('hex');
    }
}
