// Owned entirely by the auth domain (not a Cross-Domain DI contract — no other domain implements or calls
// this) — lives in domain/repositories/ like auth.repository.ts, not domain/contracts/. The backing
// PasswordResetAttempt table physically sits in the "logger" Postgres schema alongside AuditLog/ErrorLog
// (operational/monitoring data with no FK relations) only because there is no "auth" Postgres schema to put
// it in — Supabase manages real auth users in its own separate auth schema outside this Prisma project.
export interface IPasswordResetAttemptRepository {
    countRecentAttempts(email: string, windowMinutes: number): Promise<number>;

    recordAttempt(email: string): Promise<void>;

    // retention (B6) — ลบ attempt (มีอีเมล) ที่เก่ากว่า cutoff คืนจำนวนที่ลบ
    deleteOlderThan(cutoff: Date): Promise<number>;
}
