// C2 — จบ Free Trial ของ tenant ที่ workspace นี้อยู่ เฉพาะที่ยัง TRIALING (status = EXPIRED, trialEndsAt = now) คืน true ถ้าเปลี่ยนจริง
// ดู docs/feature/auth/email-confirmation-and-trial-block.md
export interface ITenantTrialRepository {
    endTrialByWorkSpaceId(workSpaceId: string, now: Date): Promise<boolean>;
}
