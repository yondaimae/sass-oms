import {cronRoute} from "@/server/share/libs/cronRoute";
import {authRetentionContainer} from "@/server/auth/di/authRetention.container";

// ลบ AuthAttempt/PasswordResetAttempt (48 ชม.) และ PasswordResetToken ที่หมดอายุเกิน 1 วัน — container cron เรียกวันละครั้ง
// ดู docs/feature/logger/b6-data-retention.md
export const dynamic = 'force-dynamic';

export const GET = cronRoute((now, traceId, audit) =>
    authRetentionContainer().authRetentionRunUseCase.handle({now}, traceId, audit));
