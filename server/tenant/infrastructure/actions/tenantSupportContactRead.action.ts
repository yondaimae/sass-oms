'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {SupportContact} from "@/server/tenant/applications/tenant-support-contact-read/tenantSupportContactRead.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";

// ลิงก์ LINE OA ของเจ้าหน้าที่ — ไม่ gate ด้วย permission (ทุก role ถามเจ้าหน้าที่ได้) แค่ต้อง sign in; คืนแค่ลิงก์ ไม่มีข้อมูลบัญชี
export const tenantSupportContactReadAction = async () => {
    return withTrace(
        async (traceId): Promise<SupportContact | ResponseError> => {
            const {ip, userAgent, actorId} = await getAuthorizedActionContext(traceId);
            const {tenantSupportContactReadUseCase} = tenantContainer();
            return await tenantSupportContactReadUseCase.handle(traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
