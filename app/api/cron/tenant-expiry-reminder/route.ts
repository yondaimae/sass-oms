import {cronRoute} from "@/server/share/libs/cronRoute";
import {tenantExpiryReminderContainer} from "@/server/tenant/di/tenantExpiryReminder.container";

// อีเมลเตือนแผน/ทดลองใช้ใกล้หมดอายุ — container cron เรียกวันละครั้ง (deploy/cron/crontab) ดู
// docs/feature/tenant/plan-expiry-reminder-email.md
export const dynamic = 'force-dynamic';

export const GET = cronRoute((now, traceId, audit) =>
    tenantExpiryReminderContainer().tenantExpiryReminderRunUseCase.handle({now}, traceId, audit));
