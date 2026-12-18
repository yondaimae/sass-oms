'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {PlanPurchaseLatest} from "@/server/tenant/domain/repositories/tenant.repository";
import {ResponseError} from "@/server/share/dto/share.dto";

// อ่านอย่างเดียว ไม่ต้อง permission (ทุก role ในหน้า /settings/plan เห็นสถานะได้ เหมือน tenantSummaryReadAction)
export const tenantPlanPurchaseLatestReadAction = async () => {
    return withTrace(
        async (traceId): Promise<PlanPurchaseLatest | null | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const {tenantPlanPurchaseLatestReadUseCase} = tenantContainer();
            return await tenantPlanPurchaseLatestReadUseCase.handle(workSpaceId, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
