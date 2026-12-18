import {randomBytes} from 'node:crypto';
import {unstable_rethrow} from 'next/navigation';
import {traceStore} from './traceContext';

// ใช้ใน server action และ cron route เท่านั้น (ทำงานใน runtime ของ Next) — โค้ดอื่น import จาก traceContext.ts
// re-export ไว้ให้ action เดิมที่ import จากไฟล์นี้ใช้ต่อได้
export {traceStore, setAuditContext, getAuditContext} from './traceContext';
export type {TraceContext} from './traceContext';

/**
 * Wrapper สำหรับหุ้ม Server Actions ทั้งหมด
 */
export async function withTrace<T>(
    action: (traceId: string) => Promise<T>,
    onError: (error: unknown, traceId: string) => T
): Promise<T> {
    const traceId = randomBytes(6).toString('hex');
    return traceStore.run({traceId}, async () => {
        try {
            return await action(traceId);
        } catch (error) {
            // สัญญาณควบคุมของ Next (redirect/notFound/การ render แบบ dynamic ตอน build) ต้องผ่านไปถึง Next — ไม่ใช่ error ของแอป
            // ดู docs/fix/security/g6-unexpected-error-message.md
            unstable_rethrow(error);
            return onError(error, traceId);
        }
    });
}
