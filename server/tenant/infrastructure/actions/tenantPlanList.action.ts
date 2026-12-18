'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {TenantPlanSummary} from "@/server/tenant/domain/repositories/tenant.repository";
import {ResponseError} from "@/server/share/dto/share.dto";

export const tenantPlanListAction = async () => {
    return withTrace(
        async (traceId): Promise<TenantPlanSummary[] | ResponseError> => {
            const {ip, userAgent, actorId} = await getAuthorizedActionContext(traceId);
            const {tenantPlanListUseCase} = tenantContainer();
            return await tenantPlanListUseCase.handle(traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
