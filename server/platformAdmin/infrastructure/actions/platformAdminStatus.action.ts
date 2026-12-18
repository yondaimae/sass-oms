'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {resolvePlatformAdminStatus} from "@/server/share/libs/adminActionContext";
import {ResponseError} from "@/server/share/dto/share.dto";

// ให้ UI ถามว่าผู้ใช้ที่ login อยู่เป็น platform admin ไหม (เช่น หน้าแรกส่ง admin ไป /admin) — ตอบ boolean ไม่ throw
// เป็นแค่การนำทาง ไม่ใช่การอนุญาต: หน้า/action ของ admin ยัง guard เองทุกตัวด้วย getPlatformAdminContext
export const platformAdminStatusAction = async () => {
    return withTrace(
        async (traceId): Promise<{ isPlatformAdmin: boolean } | ResponseError> => {
            return {isPlatformAdmin: await resolvePlatformAdminStatus(traceId)};
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
