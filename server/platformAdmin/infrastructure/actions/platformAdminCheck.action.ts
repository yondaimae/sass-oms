'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getPlatformAdminContext} from "@/server/share/libs/adminActionContext";
import {ResponseError} from "@/server/share/dto/share.dto";

// ใช้โดย app/(admin)/admin/layout.tsx เพื่อตัดสินว่าจะ render หน้า admin หรือ 404 — action ของ admin แต่ละตัวยัง guard เองอีกชั้น
export const platformAdminCheckAction = async () => {
    return withTrace(
        async (traceId): Promise<{ ok: true } | ResponseError> => {
            await getPlatformAdminContext(traceId);
            return {ok: true};
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
