// Owned entirely by the auth domain (not a Cross-Domain DI contract) — same reasoning as
// passwordResetAttempt.repository.ts: lives in domain/repositories/, table sits in the "logger" Postgres
// schema for the same reason (operational metadata, no "auth" Postgres schema exists).
export interface IPasswordResetTokenRepository {
    create(userId: string, tokenHash: string, expiresAt: Date): Promise<void>;

    // ตั้ง usedAt แบบมีเงื่อนไขใน statement เดียว — คืน userId เฉพาะ request ที่ claim สำเร็จ (ยิงพร้อมกันได้ null) ดู
    // docs/fix/security/audit-small-items.md (S4)
    claim(tokenHash: string): Promise<{ userId: string } | null>;

    // คืน token ที่ claim ไว้ให้ใช้ซ้ำได้ (เปลี่ยนรหัสไม่สำเร็จ เช่น same_password)
    release(tokenHash: string): Promise<void>;

    // retention (B6) — ลบ token ที่หมดอายุก่อน cutoff (ใช้แล้วหรือไม่ก็ตาม) คืนจำนวนที่ลบ
    deleteExpiredBefore(cutoff: Date): Promise<number>;
}
