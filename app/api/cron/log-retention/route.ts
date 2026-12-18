import {cronRoute} from "@/server/share/libs/cronRoute";
import {logRetentionContainer} from "@/server/logger/di/logRetention.container";

// ลบ AuditLog (365 วัน) / ErrorLog (90 วัน) ที่เกินอายุ — container cron เรียกวันละครั้ง (deploy/cron/crontab) ดู
// docs/feature/logger/b6-data-retention.md
export const dynamic = 'force-dynamic';

export const GET = cronRoute((now, traceId, audit) =>
    logRetentionContainer().logRetentionRunUseCase.handle({now}, traceId, audit));
