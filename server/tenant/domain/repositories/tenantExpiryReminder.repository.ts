import {TenantStatusValue} from "@/server/tenant/domain/entities/tenant.entity";
import {ExpiryReminderStage} from "@/server/tenant/domain/services/tenantStatusEvaluation.service";

export interface ExpiryReminderCandidate {
    tenantId: string;
    planName: string;
    status: TenantStatusValue;
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
}

export interface ExpiryReminderKey {
    tenantId: string;
    stage: ExpiryReminderStage;
    periodEnd: Date;
}

// อีเมลเตือนหมดอายุ (B5) ดู docs/feature/tenant/plan-expiry-reminder-email.md
export interface ITenantExpiryReminderRepository {
    // tenant ที่ไม่ถูกลบ และ (TRIALING ที่ trialEndsAt อยู่ใน [from, to]) หรือ (ACTIVE/PAST_DUE ที่ currentPeriodEnd อยู่ใน [from, to])
    findCandidates(from: Date, to: Date): Promise<ExpiryReminderCandidate[]>;

    // จองแถวกันส่งซ้ำ (unique tenantId+stage+periodEnd) ในคำสั่งเดียว — คืนเฉพาะ key ที่จองได้ใหม่ในครั้งนี้
    claim(keys: ExpiryReminderKey[]): Promise<ExpiryReminderKey[]>;
}
