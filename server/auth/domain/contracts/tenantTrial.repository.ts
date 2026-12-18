// contract ของ auth domain — จบ Free Trial ของ tenant ที่ workspace นี้อยู่ (เฉพาะที่ยัง TRIALING) ใช้เมื่อ alias ของกล่องจดหมายเดียวกัน
// ยืนยันอีเมลไปก่อนแล้ว (C2) — implement โดย TenantExpiryPublicService ดู docs/feature/auth/email-confirmation-and-trial-block.md
export interface ITenantTrialRepository {
    endTrialIfTrialing(workSpaceId: string): Promise<{ ended: boolean }>;
}
