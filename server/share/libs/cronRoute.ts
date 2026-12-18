import {createHash, timingSafeEqual} from 'node:crypto';
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {getAuditContext, setAuditContext, withTrace} from "@/server/share/libs/withTrace";

type CronJob = (now: Date, traceId: string, audit: AuditContext | undefined) => Promise<object>;

// hash ก่อนเทียบ — timingSafeEqual ต้องการ buffer ยาวเท่ากัน และไม่ให้ความยาวของ secret รั่วผ่านเวลาที่ใช้
const digest = (value: string) => createHash('sha256').update(value).digest();

const isAuthorized = (request: Request): boolean => {
    const secret = process.env.CRON_SECRET;
    if (!secret) return false;
    const header = request.headers.get('authorization') ?? '';
    return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
};

// GET handler ของ job ตามเวลา (app/api/cron/<job>/route.ts) — เรียกจาก container `cron` ผ่าน network ภายในของ compose เท่านั้น
// (Caddy ตอบ 404 ให้ /api/cron/* จากภายนอก) ไม่ใช่ server action เพราะไม่มี session — ใช้ร่วมกับ job อื่น (B6)
// ดู docs/feature/tenant/plan-expiry-reminder-email.md
export const cronRoute = (job: CronJob) => async (request: Request): Promise<Response> => {
    if (!isAuthorized(request)) {
        return Response.json({code: 'UNAUTHORIZED'}, {status: 401});
    }
    return withTrace(
        async (traceId) => {
            setAuditContext({ip: 'system', userAgent: 'cron'});
            const result = await job(new Date(), traceId, getAuditContext().audit);
            return Response.json(result);
        },
        // usecase log ข้อผิดพลาดไว้แล้ว — response ไม่ส่งรายละเอียดออกไป
        (_error, traceId) => Response.json({code: 'JOB_FAILED', traceId}, {status: 500}),
    );
};
