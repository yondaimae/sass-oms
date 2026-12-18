'use server'
import {withTrace} from "@/server/share/libs/withTrace";
import {mapErrorToResponse} from "@/server/share/libs/error-mapper";
import {getAuthorizedActionContext} from "@/server/share/libs/actionContext";
import {tenantContainer} from "@/server/tenant/di/tenant.container";
import {TenantSummaryReadResult} from "@/server/tenant/applications/tenant-summary-read/tenantSummaryRead.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";

export const tenantSummaryReadAction = async () => {
    return withTrace(
        async (traceId): Promise<TenantSummaryReadResult | ResponseError> => {
            const {ip, userAgent, workSpaceId, actorId} = await getAuthorizedActionContext(traceId);
            const {tenantSummaryReadUseCase} = tenantContainer();
            return await tenantSummaryReadUseCase.handle(workSpaceId, traceId, {ip, userAgent, actorId});
        },
        (error, traceId) => mapErrorToResponse(error, traceId),
    );
};
