import {cronRoute} from "@/server/share/libs/cronRoute";
import {errorDigestContainer} from "@/server/logger/di/errorDigest.container";

// อีเมลสรุป error ที่ระบบไม่ได้จัดการ 24 ชม. ล่าสุด — container cron เรียกวันละครั้ง ดู docs/feature/logger/error-digest-email.md
export const dynamic = 'force-dynamic';

export const GET = cronRoute((now, traceId, audit) =>
    errorDigestContainer().errorDigestRunUseCase.handle({now}, traceId, audit));
