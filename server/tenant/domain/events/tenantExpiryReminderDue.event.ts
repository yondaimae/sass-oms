import {DomainEvent} from "@/server/share/events/domain/domainEvent";
import {ExpiryReminderStage} from "@/server/tenant/domain/services/tenantStatusEvaluation.service";

export const TENANT_EXPIRY_REMINDER_DUE_EVENT = 'tenant.expiryReminder.due';

// job เตือนหมดอายุจองแถวกันซ้ำสำเร็จแล้ว — ใช้แจ้ง OWNER ของ tenant (B5) ดู docs/feature/tenant/plan-expiry-reminder-email.md
// ไม่มีชื่อ tenant (เป็น placeholder "Default" — handler อื่นก็ไม่ใส่ในอีเมล)
export class TenantExpiryReminderDueEvent extends DomainEvent {
    readonly eventName = TENANT_EXPIRY_REMINDER_DUE_EVENT;

    constructor(
        readonly tenantId: string,
        readonly planName: string,
        readonly stage: ExpiryReminderStage,
        readonly periodEnd: Date,
        readonly daysLeft: number,
        readonly isTrial: boolean,
    ) {
        super();
    }
}
